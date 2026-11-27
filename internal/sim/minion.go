package sim

// Minion is a gremlin: it digs the tiles the keeper marks.
type Minion struct {
	ID int
	mover
	Target int // tile index it digs (-1: none)
	State  MinionState

	searched int // TilesVer+1 of its last fruitless search (0: never searched)
	wait     int // ticks to sulk before looking for work again (after it couldn't afford a dig)
}

// ManaWait is how long a minion waits after a dig it couldn't afford.
const ManaWait = 20

// MinionState is what a minion is doing.
type MinionState uint8

const (
	MinionIdle MinionState = iota
	MinionWalking
	MinionDigging
)

var minionStateNames = [...]string{"idle", "walking", "digging"}

func (s MinionState) String() string { return minionStateNames[s] }

// MinionSpeed is units per tick (2 tiles a second).
const MinionSpeed = 200

func (w *World) claimed(i int, by *Minion) bool {
	for _, m := range w.Minions {
		if m != by && m.State != MinionIdle && m.Target == i {
			return true
		}
	}
	return false
}

func (w *World) stepMinion(m *Minion) {
	if m.State != MinionIdle {
		t := &w.Tiles[m.Target]
		if !t.Kind.Diggable() || !t.Mark {
			m.State, m.Path = MinionIdle, nil // unmarked or dug by someone else
		}
	}
	switch m.State {
	case MinionIdle:
		if m.wait > 0 {
			m.wait--
			return
		}
		w.findDig(m)
	case MinionWalking:
		if m.walk(MinionSpeed) {
			m.State = MinionDigging
		}
	case MinionDigging:
		t := &w.Tiles[m.Target]
		if t.Dig == 0 {
			d := DepthOf(m.Target / w.W)
			if cost := DigCostAt(d); cost > w.Mana {
				m.State, m.Path = MinionIdle, nil // can't afford it; wait for mana
				m.searched = 0
				m.wait = ManaWait
				return
			} else {
				w.Mana -= cost
			}
			t.Dig = DigTicksAt(d)
		}
		t.Dig--
		if t.Dig == 0 {
			w.dug(m.Target)
			m.State = MinionIdle
		}
	}
}

// findDig sends an idle minion to the nearest marked rock next to a tile it can reach.
func (w *World) findDig(m *Minion) {
	if m.searched == w.TilesVer+1 {
		return // nothing changed since it last found no work
	}
	f := w.flood(m.tile())
	for _, i := range f.order {
		x, y := i%w.W, i/w.W
		for _, d := range dirs {
			nx, ny := x+d.X, y+d.Y
			if !w.in(nx, ny) {
				continue
			}
			n := w.idx(nx, ny)
			if t := w.Tiles[n]; !t.Kind.Diggable() || !t.Mark || w.claimed(n, m) {
				continue
			}
			m.Target, m.State = n, MinionWalking
			m.goVia(f.pathTo(i))
			return
		}
	}
	m.searched = w.TilesVer + 1
}
