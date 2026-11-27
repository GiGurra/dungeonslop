package sim

// Minion is a gremlin: it digs the tiles the keeper marks.
type Minion struct {
	ID int
	mover
	Target int // tile index it digs (-1: none)
	State  MinionState

	searched int // WorkVer+1 of its last fruitless search (0: never searched); a cache, not saved
	Wait     int // ticks to wait before looking for work again (after it couldn't afford a dig)

	HP      int // slaps hurt; it heals slowly
	HasteTo int // slapped: works faster until this tick
	SulkTo  int // sulking until this tick
}

// MinionMaxHP is a gremlin's health.
const MinionMaxHP = 20

// ManaWait is how long a minion waits after a dig it couldn't afford.
const ManaWait = 20

// MinionState is what a minion is doing.
type MinionState uint8

const (
	MinionIdle MinionState = iota
	MinionWalking
	MinionDigging
	MinionCarried // in the keeper's hand
	MinionSulking // slapped once too often: won't work for a while
)

var minionStateNames = [...]string{"idle", "walking", "digging", "carried", "sulking"}

func (s MinionState) String() string { return minionStateNames[s] }

// MinionSpeed is units per tick (2 tiles a second).
const MinionSpeed = 200

func (w *World) claimed(i int, by *Minion) bool {
	for _, m := range w.Minions {
		if m != by && (m.State == MinionWalking || m.State == MinionDigging) && m.Target == i {
			return true
		}
	}
	return false
}

func (w *World) stepMinion(m *Minion) {
	if m.HP < MinionMaxHP && w.Tick%MinionHeal == 0 {
		m.HP++
	}
	switch m.State {
	case MinionCarried:
		return
	case MinionSulking:
		if w.Tick < m.SulkTo {
			return
		}
		m.State, m.searched = MinionIdle, 0
	}
	if m.State != MinionIdle {
		t := &w.Tiles[m.Target]
		if !t.Kind.Diggable() || !t.Mark {
			m.State, m.Path = MinionIdle, nil // unmarked or dug by someone else
			w.workChanged()
		}
	}
	switch m.State {
	case MinionIdle:
		if m.Wait > 0 {
			m.Wait--
			return
		}
		w.findDig(m)
	case MinionWalking:
		if m.walk(w.minionSpeed(m)) {
			m.State = MinionDigging
		}
	case MinionDigging:
		t := &w.Tiles[m.Target]
		if t.Dig == 0 {
			d := DepthOf(m.Target / w.W)
			if cost := DigCostAt(d); cost > w.Mana {
				m.State, m.Path = MinionIdle, nil // can't afford it; wait for mana
				m.searched = 0
				w.workChanged() // its claim is free again
				m.Wait = ManaWait
				return
			} else {
				w.Mana -= cost
			}
			t.Dig = DigTicksAt(d)
		}
		t.Dig -= min(t.Dig, w.minionWork(m))
		if t.Dig == 0 {
			w.dug(m.Target)
			m.State = MinionIdle
		}
	}
}

// findDig sends an idle minion to the nearest marked rock next to a tile it can reach.
func (w *World) findDig(m *Minion) {
	if m.searched == w.WorkVer+1 {
		return // nothing changed since it last found no work
	}
	f := w.flood(m.tile())
	skipped := false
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
			if w.closerIdle(m, x, y) {
				skipped = true // leave it to the closer one
				continue
			}
			m.Target, m.State = n, MinionWalking
			m.goVia(f.pathTo(i))
			return
		}
	}
	if !skipped {
		m.searched = w.WorkVer + 1
	}
}

// closerIdle reports whether another idle gremlin, free to work, stands strictly
// closer (Manhattan, in tiles) to the tile x, y than m does.
func (w *World) closerIdle(m *Minion, x, y int) bool {
	d := func(o *Minion) int { p := o.tile(); return abs(p.X-x) + abs(p.Y-y) }
	mine := d(m)
	for _, o := range w.Minions {
		if o != m && o.State == MinionIdle && o.Wait == 0 && d(o) < mine {
			return true
		}
	}
	return false
}
