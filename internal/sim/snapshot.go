package sim

// Snapshot is the full state of the world after a tick: everything the client draws.
// It is complete on its own (no deltas, no reliance on events), so a lost or skipped
// snapshot never matters; Events are optional sugar.
type Snapshot struct {
	Tick     int           `json:"tick"`
	W        int           `json:"w"`
	H        int           `json:"h"`
	Mana     int           `json:"mana"`
	Rep      int           `json:"rep"`
	TilesVer int           `json:"tilesVer"`
	Tiles    []int         `json:"tiles,omitempty"` // Tile.Code per tile, row-major; omitted by the server when unchanged
	Gold     [][2]int      `json:"gold"`            // [tile index, gold] per treasure tile
	Digs     [][2]int      `json:"digs"`            // [tile index, work left] per tile being dug
	Heroes   []HeroSnap    `json:"heroes"`
	Minions  []MinionSnap  `json:"minions"`
	Hand     int           `json:"hand"`     // the unit the next drop releases (hero or gremlin ID), 0 = empty
	Held     []int         `json:"held"`     // every unit in the hand, bottom first (up to HandCap)
	Rooms    []RoomSnap    `json:"rooms"`    // the room types and their rules, for the build menu
	Tier     int           `json:"tier"`     // the level of heroes the dungeon draws
	MaxLevel int           `json:"maxLevel"` // how high rooms can be upgraded now
	HeroCap  int           `json:"heroCap"`
	Found    []ArtifactDef `json:"found"`    // artifacts dug up, in order
	Locked   []string      `json:"locked"`   // room types not unlocked yet
	Treasure TreasureRules `json:"treasure"` // restock prices and caps (the build menu, the drag preview)
	Heart    P             `json:"heart"`
	Portal   P             `json:"portal"`
	Stats    Stats         `json:"stats"`
	Events   []Event       `json:"events"`
}

// HeroSnap is a hero on the wire. Positions are in Units (a tile = 1000).
type HeroSnap struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Level  int    `json:"lvl"`
	XP     int    `json:"xp"`
	Next   int    `json:"next"` // XP for the next level
	HP     int    `json:"hp"`
	MaxHP  int    `json:"maxHp"`
	Gold   int    `json:"gold"`
	Mood   int    `json:"mood"`
	State  string `json:"state"`
	X      int    `json:"x"`
	Y      int    `json:"y"`
	Target int    `json:"target"`
	Reach  int    `json:"reach"` // the hardest challenge level it will try
	Hasted bool   `json:"hasted,omitempty"`
	DiedAt int    `json:"diedAt,omitempty"`
}

// TreasureRules are the treasure rules on the wire.
type TreasureRules struct {
	PerLevel int `json:"perLevel"` // a tile holds PerLevel * its level coins
	CoinCost int `json:"coinCost"`
	Every    int `json:"autoEvery"` // ticks between auto-restock coins
}

// RoomSnap is a room type on the wire.
type RoomSnap struct {
	RoomDef
	Unlocked bool `json:"unlocked"`
}

// MinionSnap is a minion on the wire.
type MinionSnap struct {
	ID     int    `json:"id"`
	State  string `json:"state"`
	HP     int    `json:"hp"`
	MaxHP  int    `json:"maxHp"`
	Hasted bool   `json:"hasted,omitempty"`
	Face   P      `json:"face"` // the tile it works on, faced while digging (-1,-1: none)
	X      int    `json:"x"`
	Y      int    `json:"y"`
}

// Snapshot returns the full state (tiles included).
func (w *World) Snapshot() Snapshot {
	s := Snapshot{
		Tick: w.Tick, W: w.W, H: w.H, Mana: w.Mana, Rep: w.Reputation, TilesVer: w.TilesVer,
		Tiles: make([]int, len(w.Tiles)), Gold: [][2]int{}, Digs: [][2]int{},
		Heroes: []HeroSnap{}, Minions: []MinionSnap{}, Treasure: TreasureRules{TreasurePerLevel, CoinCost, AutoRestockTicks}, Hand: w.Hand.Top(), Held: append([]int{}, w.Hand.IDs...), Tier: w.Tier(), MaxLevel: w.RoomMaxLevel(), HeroCap: w.HeroCap(),
		Found: []ArtifactDef{}, Locked: []string{}, Rooms: []RoomSnap{},
		Heart: w.HeartAt, Portal: w.PortalAt, Stats: w.Stats,
		Events: append([]Event{}, w.Events...),
	}
	for _, a := range w.Found {
		s.Found = append(s.Found, Artifacts[a])
	}
	for r := range Rooms {
		if r > 0 {
			s.Rooms = append(s.Rooms, RoomSnap{Rooms[r], w.unlocked(RoomType(r))})
		}
		if r > 0 && !w.unlocked(RoomType(r)) {
			s.Locked = append(s.Locked, Rooms[r].Name)
		}
	}
	for i, t := range w.Tiles {
		s.Tiles[i] = t.Code()
		if t.Room == Treasure {
			s.Gold = append(s.Gold, [2]int{i, t.Gold})
		}
		if t.Dig > 0 {
			s.Digs = append(s.Digs, [2]int{i, t.Dig})
		}
	}
	for _, h := range w.Heroes {
		s.Heroes = append(s.Heroes, HeroSnap{
			ID: h.ID, Name: h.Name, Level: h.Level, XP: h.XP, Next: XPToNext(h.Level),
			HP: h.HP, MaxHP: h.MaxHP, Gold: h.Gold, Mood: h.Mood, State: h.State.String(),
			X: h.X, Y: h.Y, Target: h.Target, Reach: h.Reach(), DiedAt: h.DiedAt, Hasted: w.Tick < h.HasteTo,
		})
	}
	for _, m := range w.Minions {
		face := P{-1, -1}
		if m.State == MinionDigging || m.State == MinionWalking {
			face = P{m.Target % w.W, m.Target / w.W}
		}
		s.Minions = append(s.Minions, MinionSnap{ID: m.ID, State: m.State.String(), X: m.X, Y: m.Y,
			HP: m.HP, MaxHP: MinionMaxHP, Hasted: w.Tick < m.HasteTo, Face: face})
	}
	return s
}
