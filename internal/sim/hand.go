package sim

import "fmt"

// Hand is the keeper's hand of god: it holds a stack of up to HandCap units (heroes
// and gremlins), drops them last picked first, and slaps.
type Hand struct {
	IDs []int // the units held, bottom first
}

// HandCap is how many units the hand holds.
const HandCap = 16

// Top is the unit that the next drop releases (0: empty).
func (h Hand) Top() int {
	if len(h.IDs) == 0 {
		return 0
	}
	return h.IDs[len(h.IDs)-1]
}

// The slap: a gremlin works faster for a while and loses a little health (slapped
// too low, it sulks instead); a hero hurries for a while, sulkily, and the surface
// hears the keeper hits visitors.
const (
	SlapTicks     = 30 * TickHz // how long a slap's hurry lasts
	SlapMinionHP  = 4           // a slap's damage to a gremlin
	SulkTicks     = 20 * TickHz // how long a gremlin slapped too low sulks
	MinionHeal    = 30          // ticks per HP a gremlin heals
	SlapHeroHP    = 3           // a slap's damage to a hero
	SlapHeroRep   = 5           // reputation a hero slap costs
	SlapHeroMood  = 2           // mood a hero slap costs
	HasteSpeedPct = 160         // hurried units move this percent of their speed
)

func (w *World) minion(id int) *Minion {
	for _, m := range w.Minions {
		if m.ID == id {
			return m
		}
	}
	return nil
}

func (w *World) heroSpeed(h *Hero) int {
	if w.Tick < h.HasteTo {
		return HeroSpeed * HasteSpeedPct / 100
	}
	return HeroSpeed
}

func (w *World) minionSpeed(m *Minion) int {
	if w.Tick < m.HasteTo {
		return MinionSpeed * HasteSpeedPct / 100
	}
	return MinionSpeed
}

// minionWork is the dig work a minion does per tick: double while hurried.
func (w *World) minionWork(m *Minion) int {
	if w.Tick < m.HasteTo {
		return 2
	}
	return 1
}

func (w *World) pickup(id int) error {
	if len(w.Hand.IDs) >= HandCap {
		return fmt.Errorf("the hand is full (%d)", HandCap)
	}
	if m := w.minion(id); m != nil {
		if m.State == MinionCarried {
			return fmt.Errorf("already in the hand")
		}
		if m.State == MinionWalking || m.State == MinionDigging {
			w.workChanged() // its claim is free again
		}
		m.State, m.Path = MinionCarried, nil
		w.Hand.IDs = append(w.Hand.IDs, id)
		w.emit(Event{T: "pickup", N: id})
		return nil
	}
	h := w.hero(id)
	if h == nil || h.State == Dead || h.State == Gone || h.State == InTown {
		return fmt.Errorf("no hero %d in the dungeon", id)
	}
	if h.State == Carried {
		return fmt.Errorf("already in the hand")
	}
	h.State, h.Target, h.Path = Carried, -1, nil
	w.Hand.IDs = append(w.Hand.IDs, id)
	w.emit(Event{T: "pickup", Hero: id, N: id})
	return nil
}

func (w *World) drop(x, y int) error {
	top := w.Hand.Top()
	if top == 0 {
		return fmt.Errorf("the hand is empty")
	}
	if !w.walkable(x, y) {
		return fmt.Errorf("can't drop that into rock")
	}
	w.Hand.IDs = w.Hand.IDs[:len(w.Hand.IDs)-1]
	if m := w.minion(top); m != nil {
		m.X, m.Y = center(x), center(y)
		m.State, m.searched = MinionIdle, 0
		w.emit(Event{T: "drop", N: m.ID, X: x, Y: y})
		return nil
	}
	h := w.hero(top)
	h.X, h.Y = center(x), center(y)
	h.State, h.Target, h.Wander = Seeking, -1, false
	h.mood(-1) // "Put me down!"
	w.emit(Event{T: "drop", Hero: h.ID, N: h.ID, X: x, Y: y})
	if i := w.idx(x, y); w.Tiles[i].Room.isChallenge() && !w.occupied(i, h) {
		// Dropped into a challenge: no choice, no matter how hard. Keepers, mind this.
		h.Target, h.Path = i, nil
		w.startAttempt(h)
	}
	return nil
}

// slap hits a gremlin or a hero (see the constants above).
func (w *World) slap(id int) error {
	if m := w.minion(id); m != nil {
		if m.State == MinionCarried {
			return fmt.Errorf("can't slap what you're holding")
		}
		if m.HP <= SlapMinionHP {
			// One slap too many: it sulks.
			m.HP = 1
			if m.State == MinionWalking || m.State == MinionDigging {
				w.workChanged()
			}
			m.State, m.Path, m.HasteTo = MinionSulking, nil, 0
			m.SulkTo = w.Tick + SulkTicks
			w.emit(Event{T: "sulk", N: id})
			return nil
		}
		m.HP -= SlapMinionHP
		m.HasteTo = w.Tick + SlapTicks
		w.emit(Event{T: "slap", N: id})
		return nil
	}
	h := w.hero(id)
	if h == nil || (h.State != Seeking && h.State != Attempting && h.State != Leaving) {
		return fmt.Errorf("nobody there to slap")
	}
	h.HP = max(1, h.HP-SlapHeroHP)
	h.HasteTo = w.Tick + SlapTicks
	h.mood(-SlapHeroMood)
	w.rep(-SlapHeroRep)
	w.emit(Event{T: "slap", Hero: id, N: id})
	return nil
}

// mark marks or unmarks rock for digging over a rectangle, the way a hand drag does:
// the first tile (X0, Y0) decides. If it is marked, every tile in the rectangle is
// unmarked; otherwise every diggable tile is marked.
func (w *World) mark(c Cmd) {
	unmark := w.in(c.X0, c.Y0) && w.at(c.X0, c.Y0).Mark
	n := 0
	w.rect(c, func(t *Tile) {
		if t.Kind.Diggable() && t.Mark == unmark {
			t.Mark = !unmark
			n++
		}
	})
	if n > 0 {
		w.changed()
	}
}
