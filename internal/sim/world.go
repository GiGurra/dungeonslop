// Package sim is the whole game: a deterministic, seeded, tick-based simulation of one
// dungeon. Commands go in (Queue), Step advances one tick (TickHz per second of game
// time), Snapshot is the full state out. Integers only, no clocks, no map iteration:
// the same seed and commands replay the same dungeon bit for bit.
package sim

import "github.com/gigurra/dungeonslop/internal/rng"

// TickHz is how many ticks make one second of game time.
const TickHz = 10

// Unit is one tile in position units: positions are integers, a tile's centre is
// x*Unit + Unit/2.
const Unit = 1000

// Kind is what a tile is made of.
type Kind uint8

const (
	Bedrock  Kind = iota // the edge of the world: never dug
	Rock                 // diggable
	Floor                // dug out: walkable, buildable
	Heart                // the Dungeon Heart: walkable, not buildable
	Portal               // where heroes arrive and leave: walkable, not buildable
	GoldVein             // rock with gold in it: mana when dug
	Artifact             // rock with something in it (deep.go)
)

var kindNames = [...]string{"bedrock", "rock", "floor", "heart", "portal", "gold", "artifact"}

func (k Kind) String() string { return kindNames[k] }

// Walkable reports whether heroes and minions can stand on the kind.
func (k Kind) Walkable() bool { return k == Floor || k == Heart || k == Portal }

// Diggable reports whether minions can dig the kind out.
func (k Kind) Diggable() bool { return k == Rock || k == GoldVein || k == Artifact }

// Tile is one cell of the grid.
type Tile struct {
	Kind  Kind
	Room  RoomType
	Level int  // the room's level (challenge difficulty), 1..MaxLevel; 0 without a room
	Mark  bool // marked for digging
	Dig   int  // dig work left (ticks) once a minion started on it; 0 = untouched
	Gold  int  // treasure left (treasure rooms)
	Art   int  // the artifact buried here: index into Artifacts + 1 (0: none)
	Auto  bool // treasure: auto-restock on (treasure.go)
}

// Code packs the tile for the wire: kind + room*8 + level*64 + mark*1024 + auto*2048.
func (t Tile) Code() int {
	c := int(t.Kind) + int(t.Room)*8 + t.Level*64
	if t.Mark {
		c += 1024
	}
	if t.Auto {
		c += 2048
	}
	return c
}

// P is a tile coordinate.
type P struct {
	X int `json:"x"`
	Y int `json:"y"`
}

// Config is what a new world is made from.
type Config struct {
	Seed uint32
}

// World is one dungeon.
type World struct {
	W, H  int
	Tiles []Tile
	Tick  int
	Rng   rng.Rand

	Mana       int
	Reputation int // 0..MaxReputation: how the surface talks about us; drives visitors

	HeartAt  P
	PortalAt P

	Heroes  []*Hero // every hero ever seen, by ID order (dead ones too)
	Minions []*Minion
	Hand    Hand

	TilesVer int   // bumps on every tile change (the server resends tiles on a change)
	WorkVer  int   // bumps when the digs on offer change (tiles, or a gremlin letting one go)
	Found    []int // artifacts dug up, in order (indices into Artifacts)

	NextID     int
	NextSpawn  int
	Pending    []Cmd   // commands for the next tick
	Events     []Event `json:"-"` // what happened this tick (optional sugar for sounds and the log)
	Stats      Stats
	NameCursor int
}

// Stats are lifetime counters.
type Stats struct {
	Visits        int `json:"visits"`
	Deaths        int `json:"deaths"`
	Flees         int `json:"flees"`
	Completions   int `json:"completions"`
	XPGiven       int `json:"xpGiven"`
	Resurrections int `json:"resurrections"`
}

// Tunables.
const (
	StartMana       = 500
	MaxReputation   = 1000
	StartReputation = 500
	MaxLevel        = 9
	MaxHeroes       = 10 // heroes alive (in the dungeon or in town)
	MinionCount     = 4
	FirstSpawnTick  = 50
	DigTicks        = 15
	ManaTrickle     = 10 // ticks per free mana point
)

// New makes the base map: bedrock edge, rock, a portal at the top, a tunnel down to
// the Heart's chamber.
func New(cfg Config) *World {
	w := &World{W: 40, H: 92, Rng: rng.New(cfg.Seed), Mana: StartMana, Reputation: StartReputation}
	w.Tiles = make([]Tile, w.W*w.H)
	for y := range w.H {
		for x := range w.W {
			k := Rock
			if x == 0 || y == 0 || x == w.W-1 || y == w.H-1 {
				k = Bedrock
			}
			w.Tiles[w.idx(x, y)] = Tile{Kind: k}
		}
	}
	w.PortalAt = P{20, 2}
	w.HeartAt = P{20, 16}
	for y := 3; y <= 13; y++ {
		w.at(20, y).Kind = Floor
	}
	for y := 14; y <= 18; y++ {
		for x := 18; x <= 22; x++ {
			w.at(x, y).Kind = Floor
		}
	}
	w.at(w.PortalAt.X, w.PortalAt.Y).Kind = Portal
	w.at(w.HeartAt.X, w.HeartAt.Y).Kind = Heart
	for i := range MinionCount {
		p := P{18 + 4*(i%2), 14 + 4*(i/2)}
		w.Minions = append(w.Minions, &Minion{ID: w.newID(), X: center(p.X), Y: center(p.Y), HP: MinionMaxHP})
	}
	mapRng := rng.New(cfg.Seed ^ 0x9e3779b9) // its own stream: map changes don't reshuffle the heroes
	w.bury(&mapRng)
	w.NextSpawn = FirstSpawnTick
	return w
}

func (w *World) newID() int { w.NextID++; return w.NextID }

func (w *World) idx(x, y int) int { return y*w.W + x }

func (w *World) in(x, y int) bool { return x >= 0 && y >= 0 && x < w.W && y < w.H }

func (w *World) at(x, y int) *Tile { return &w.Tiles[w.idx(x, y)] }

// TileAt returns the tile at x, y (bedrock outside the map).
func (w *World) TileAt(x, y int) Tile {
	if !w.in(x, y) {
		return Tile{Kind: Bedrock}
	}
	return w.Tiles[w.idx(x, y)]
}

func (w *World) walkable(x, y int) bool { return w.in(x, y) && w.at(x, y).Kind.Walkable() }

func (w *World) changed() { w.TilesVer++; w.WorkVer++ }

// workChanged: the work on offer changed without a tile changing (a gremlin let go of
// a dig): idle gremlins look again.
func (w *World) workChanged() { w.WorkVer++ }

func center(i int) int { return i*Unit + Unit/2 }

func tileOf(u int) int { return u / Unit }

func (w *World) emit(e Event) { e.Tick = w.Tick; w.Events = append(w.Events, e) }

// Event is something that happened, for sounds, effects and the log. Correctness never
// depends on one: the snapshot carries all state.
type Event struct {
	Tick int    `json:"tick"`
	T    string `json:"t"`
	Hero int    `json:"hero,omitempty"`
	X    int    `json:"x,omitempty"`
	Y    int    `json:"y,omitempty"`
	N    int    `json:"n,omitempty"`
	Msg  string `json:"msg,omitempty"`
}

// Step advances the world one tick: queued commands first, then minions, heroes,
// arrivals and the mana trickle.
func (w *World) Step() {
	w.Events = w.Events[:0]
	q := w.Pending
	w.Pending = nil
	for _, c := range q {
		if err := w.apply(c); err != nil {
			w.emit(Event{T: "error", Msg: err.Error()})
		}
	}
	for _, m := range w.Minions {
		w.stepMinion(m)
	}
	for _, h := range w.Heroes {
		w.stepHero(h)
	}
	w.spawn()
	w.stepTreasure()
	if w.Tick%ManaTrickle == 0 {
		w.Mana++
	}
	w.Tick++
}

// Run steps n ticks.
func (w *World) Run(n int) {
	for range n {
		w.Step()
	}
}
