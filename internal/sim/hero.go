package sim

import "fmt"

// Hero is a visitor: it comes in through the portal, takes on challenges, and leaves
// to level up in town and come back. Or dies.
type Hero struct {
	ID    int
	Name  string
	Level int
	XP    int
	HP    int
	MaxHP int
	Gold  int
	State HeroState
	mover
	Bravery int // flees below this percent of max HP
	Greed   int // 0..10: how much treasure pulls
	Daring  int // 0..2: how many levels above its own a hero will take on
	Scars   int // bad memories (fled, died): each one lowers what it dares
	Mood    int // -5..5: how the visit is going

	Target   int   // tile index heading for / attempting (-1: none)
	Visited  []int // tiles attempted this visit
	Elapsed  int   // ticks into the current attempt
	Harm     int   // total damage the current attempt does (seeded)
	Dealt    int   // damage the current attempt has done so far
	VisitXP  int   // XP earned this visit
	VisitGP  int   // gold taken this visit
	Explored bool  // looked around this visit (wandered to the far end)
	wander   bool  // leaving via the far end
	ReturnAt int   // tick it comes back from town
	DiedAt   int   // tick it died (the resurrection window runs from here)
}

// HeroState is what a hero is doing.
type HeroState uint8

const (
	Seeking    HeroState = iota // walking to a challenge (or choosing one)
	Attempting                  // in a challenge
	Leaving                     // walking back to the portal
	InTown                      // away: healing, levelling, coming back
	Carried                     // in the keeper's hand
	Dead                        // a body: the keeper can still resurrect it (ResurrectTicks)
	Gone                        // dead for good
)

var heroStateNames = [...]string{"seeking", "attempting", "leaving", "town", "carried", "dead", "gone"}

func (s HeroState) String() string { return heroStateNames[s] }

// HeroSpeed is units per tick (1.5 tiles a second).
const HeroSpeed = 150

// XPToNext is the XP a hero of level l needs for the next level.
func XPToNext(l int) int { return 100 * l * l }

// HeroMaxHP is a hero's max HP at level l.
func HeroMaxHP(l int) int { return 50 + 25*l }

// TownTicks is the base time a hero spends in town between visits.
const TownTicks = 300

var heroNames = []string{
	"Sir Reginald", "Brenda the Bold", "Gary", "Thaddeus Quill", "Mildred",
	"Kevin of the Vale", "Ser Pantsalot", "Agnes Ironsock", "Bartholomew", "Dawn the Dim",
	"Percival Snood", "Ulla", "Grumbold", "Lady Fennel", "Tim",
}

func (w *World) heroesAlive() int {
	n := 0
	for _, h := range w.Heroes {
		if h.State != Dead && h.State != Gone {
			n++
		}
	}
	return n
}

// SpawnInterval is the ticks between new heroes at a reputation: 20 s at the start,
// faster when the surface likes us.
func SpawnInterval(rep int) int { return 200 * 1000 / (rep + 500) }

// Tier is the level of the heroes the dungeon's fame draws now: it grows with the
// square root of the experience handed out (tier t at TierXP*(t-1)^2), up to MaxLevel.
// New heroes arrive at most two levels below it.
func (w *World) Tier() int { return min(MaxLevel, 1+isqrt(w.Stats.XPGiven/TierXP)) }

// TierXP scales the fame curve.
const TierXP = 500

func isqrt(n int) int {
	r := 0
	for (r+1)*(r+1) <= n {
		r++
	}
	return r
}

// Reach is the hardest challenge level a hero will try: its own level, plus its
// daring less its scars.
func (h *Hero) Reach() int { return h.Level + max(0, h.Daring-h.Scars) }

// spawn lets a new hero in when one is due, and returning ones back from town.
func (w *World) spawn() {
	for _, h := range w.Heroes {
		if h.State == InTown && w.Tick >= h.ReturnAt {
			w.enter(h)
		}
	}
	if w.Tick < w.nextSpawn {
		return
	}
	w.nextSpawn = w.Tick + SpawnInterval(w.Reputation)
	if w.Reputation < 100 || w.heroesAlive() >= w.HeroCap() {
		return
	}
	name := heroNames[w.nameCursor%len(heroNames)]
	if k := w.nameCursor / len(heroNames); k > 0 {
		name = fmt.Sprintf("%s %d", name, k+1)
	}
	w.nameCursor++
	tier := w.Tier()
	h := &Hero{
		ID: w.newID(), Name: name, Level: w.Rng.Range(max(1, tier-2), tier),
		Bravery: w.Rng.Range(20, 40), Greed: w.Rng.Range(0, 10), Daring: w.Rng.Range(0, 2),
	}
	w.Heroes = append(w.Heroes, h)
	w.enter(h)
}

func (w *World) enter(h *Hero) {
	h.MaxHP = HeroMaxHP(h.Level)
	h.HP = h.MaxHP
	h.State, h.Target, h.Visited, h.Mood, h.Explored = Seeking, -1, nil, 0, false
	h.VisitXP, h.VisitGP = 0, 0
	h.X, h.Y, h.Path = center(w.PortalAt.X), center(w.PortalAt.Y), nil
	w.Stats.Visits++
	w.emit(Event{T: "arrive", Hero: h.ID})
}

// mood changes a hero's mood, within -5..5.
func (h *Hero) mood(d int) { h.Mood = max(-5, min(5, h.Mood+d)) }

func (h *Hero) visited(i int) bool {
	for _, v := range h.Visited {
		if v == i {
			return true
		}
	}
	return false
}

func (w *World) occupied(i int, by *Hero) bool {
	for _, h := range w.Heroes {
		if h != by && h.Target == i && (h.State == Seeking || h.State == Attempting) {
			return true
		}
	}
	return false
}

// choose picks the hero's next room: the nearest one not tried this visit and not
// taken by another hero; greedy heroes see treasure as closer.
func (w *World) choose(h *Hero) {
	f := w.flood(h.tile())
	best, bestScore := -1, 0
	for _, i := range f.order {
		t := w.Tiles[i]
		if t.Room == NoRoom || h.visited(i) || w.occupied(i, h) {
			continue
		}
		if t.Room == Treasure && t.Gold == 0 {
			continue
		}
		if t.Room.isChallenge() && t.Level > h.Reach() {
			continue // "Nope."
		}
		score := f.dist[i] * 10
		if t.Room == Treasure {
			score -= h.Greed * 15
		}
		if best < 0 || score < bestScore {
			best, bestScore = i, score
		}
	}
	if best < 0 && !h.Explored && len(f.order) > 0 {
		// Nothing (left) to do: have a look around first, at the far end of the dungeon.
		h.Explored = true
		far := f.order[len(f.order)-1]
		if f.dist[far] > 0 {
			h.Target = -1
			h.goVia(f.pathTo(far))
			h.State = Leaving // walks there, then on to the portal
			h.wander = true
			return
		}
	}
	if best < 0 {
		w.leave(h)
		return
	}
	h.Target = best
	h.goVia(f.pathTo(best))
}

func (w *World) leave(h *Hero) {
	h.State, h.Target, h.wander = Leaving, -1, false
	f := w.flood(h.tile())
	h.goVia(f.pathTo(w.idx(w.PortalAt.X, w.PortalAt.Y)))
}

func (w *World) stepHero(h *Hero) {
	switch h.State {
	case Seeking:
		if h.Target < 0 && h.HP*2 < h.MaxHP {
			w.leave(h) // half dead: enough for one visit
			return
		}
		if h.Target < 0 {
			w.choose(h)
			if h.State != Seeking {
				return
			}
		}
		if t := w.Tiles[h.Target]; t.Room == NoRoom {
			h.Target, h.Path = -1, nil // sold under its feet
			return
		}
		if h.walk(HeroSpeed) {
			w.startAttempt(h)
		}
	case Attempting:
		w.stepAttempt(h)
	case Dead:
		if w.Tick-h.DiedAt >= ResurrectTicks {
			h.State = Gone
			w.emit(Event{T: "gone", Hero: h.ID})
		}
	case Leaving:
		if h.walk(HeroSpeed) {
			if h.wander {
				h.wander = false
				w.leave(h)
				return
			}
			w.exit(h)
		}
	}
}

func (w *World) startAttempt(h *Hero) {
	t := w.Tiles[h.Target]
	h.State, h.Elapsed, h.Dealt = Attempting, 0, 0
	h.Harm = 0
	if t.Room.isChallenge() {
		h.Harm = AttemptHarm(t.Room, t.Level, h.Level, h.MaxHP) * w.Rng.Range(80, 120) / 100
	}
}

func (w *World) stepAttempt(h *Hero) {
	t := &w.Tiles[h.Target]
	if t.Room == NoRoom {
		h.State, h.Target = Seeking, -1
		return
	}
	def := Rooms[t.Room]
	h.Elapsed++
	if t.Room.isChallenge() {
		burst := h.Harm * def.Burst / 100
		due := burst + (h.Harm-burst)*h.Elapsed/def.Ticks
		h.HP -= due - h.Dealt
		h.Dealt = due
		if h.HP <= 0 {
			w.die(h)
			return
		}
		if h.HP*100 < h.MaxHP*h.Bravery && h.Elapsed < def.Ticks {
			xp := AttemptXP(t.Room, t.Level, h.Level) * h.Elapsed / def.Ticks / 2
			w.gain(h, xp)
			h.mood(-2)
			h.Scars++
			w.Stats.Flees++
			w.emit(Event{T: "flee", Hero: h.ID, N: xp})
			h.Visited = append(h.Visited, h.Target)
			w.leave(h)
			return
		}
	}
	if h.Elapsed < def.Ticks {
		return
	}
	h.Visited = append(h.Visited, h.Target)
	x, y := h.Target%w.W, h.Target/w.W
	if t.Room == Treasure {
		if t.Gold > 0 {
			t.Gold--
			h.Gold++
			h.VisitGP++
			h.mood(1)
			w.changed()
			w.emit(Event{T: "loot", Hero: h.ID, X: x, Y: y})
		}
	} else {
		xp := AttemptXP(t.Room, t.Level, h.Level)
		w.gain(h, xp)
		if xp >= AttemptXP(t.Room, h.Level, h.Level) {
			h.mood(1)
		} else {
			h.mood(-1) // boring
		}
		w.Stats.Completions++
		w.emit(Event{T: "complete", Hero: h.ID, X: x, Y: y, N: xp})
	}
	h.State, h.Target = Seeking, -1
}

// gain gives a hero XP; the dungeon feeds on the effort as mana, one for one.
func (w *World) gain(h *Hero, xp int) {
	h.XP += xp
	h.VisitXP += xp
	w.Mana += xp
	w.Stats.XPGiven += xp
}

func (w *World) die(h *Hero) {
	h.HP, h.State, h.Path, h.DiedAt = 0, Dead, nil, w.Tick
	w.Mana += 25 * h.Level // a little, once
	w.rep(-DeathRep)
	w.Stats.Deaths++
	w.emit(Event{T: "death", Hero: h.ID})
}

// Death and resurrection.
const (
	DeathRep       = 150           // reputation a death costs
	ResurrectRep   = 100           // of which a resurrection wins back
	ResurrectTicks = 60 * TickHz   // how long a body waits for one
	ResurrectCost  = 50            // mana per hero level
	ResurrectTown  = 2 * TownTicks // the recovery in town takes longer
)

// resurrect brings a dead hero back: it wakes in town (minus this visit's XP, with a
// new scar and a grudge) and the surface forgives most of the death.
func (w *World) resurrect(id int) error {
	h := w.hero(id)
	if h == nil || h.State != Dead {
		return fmt.Errorf("no body of hero %d to resurrect", id)
	}
	cost := ResurrectCost * h.Level
	if cost > w.Mana {
		return fmt.Errorf("not enough mana: %d needed", cost)
	}
	w.Mana -= cost
	h.XP = max(0, h.XP-h.VisitXP)
	h.Scars++
	h.State, h.Target, h.Path = InTown, -1, nil
	h.ReturnAt = w.Tick + ResurrectTown
	w.rep(ResurrectRep)
	w.Stats.Resurrections++
	w.emit(Event{T: "resurrect", Hero: h.ID, N: cost})
	return nil
}

// exit sends a hero to town through the portal: it levels up there, and the surface
// hears how the visit went.
func (w *World) exit(h *Hero) {
	switch {
	case h.VisitXP > 0 || h.VisitGP > 0:
		w.rep(20 + 5*h.Mood)
	default:
		w.rep(-10) // nothing to do here
	}
	for h.XP >= XPToNext(h.Level) {
		h.XP -= XPToNext(h.Level)
		h.Level++
		w.emit(Event{T: "levelup", Hero: h.ID, N: h.Level})
	}
	if h.Scars > 0 {
		h.Scars-- // time in town heals a bad memory
	}
	h.State, h.Target, h.Path = InTown, -1, nil
	h.ReturnAt = w.Tick + TownTicks + w.Rng.Intn(100)
	w.emit(Event{T: "leave", Hero: h.ID})
}

func (w *World) rep(d int) { w.Reputation = max(0, min(MaxReputation, w.Reputation+d)) }

// Hand is the keeper's hand of god: it holds one hero at a time.
type Hand struct {
	Hero int // 0: empty
}

func (w *World) hero(id int) *Hero {
	for _, h := range w.Heroes {
		if h.ID == id {
			return h
		}
	}
	return nil
}

func (w *World) pickup(id int) error {
	if w.Hand.Hero != 0 {
		return fmt.Errorf("the hand is full")
	}
	h := w.hero(id)
	if h == nil || h.State == Dead || h.State == InTown {
		return fmt.Errorf("no hero %d in the dungeon", id)
	}
	h.State, h.Target, h.Path = Carried, -1, nil
	w.Hand.Hero = id
	w.emit(Event{T: "pickup", Hero: id})
	return nil
}

func (w *World) drop(x, y int) error {
	h := w.hero(w.Hand.Hero)
	if h == nil {
		return fmt.Errorf("the hand is empty")
	}
	if !w.walkable(x, y) {
		return fmt.Errorf("can't drop a hero into rock")
	}
	h.X, h.Y = center(x), center(y)
	h.State, h.Target, h.wander = Seeking, -1, false
	h.mood(-1) // "Put me down!"
	w.Hand.Hero = 0
	w.emit(Event{T: "drop", Hero: h.ID, X: x, Y: y})
	if i := w.idx(x, y); w.Tiles[i].Room.isChallenge() && !w.occupied(i, h) {
		// Dropped into a challenge: no choice, no matter how hard. Keepers, mind this.
		h.Target, h.Path = i, nil
		w.startAttempt(h)
	}
	return nil
}
