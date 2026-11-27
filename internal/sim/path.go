package sim

// dirs is the fixed neighbour order (N, E, S, W): every search visits in this order,
// so ties always break the same way.
var dirs = [4]P{{0, -1}, {1, 0}, {0, 1}, {-1, 0}}

// field is a breadth-first search from one tile over walkable tiles: dist -1 =
// unreachable.
type field struct {
	w     *World
	dist  []int
	from  []int
	order []int // tiles in visit order (nearest first)
}

func (w *World) flood(start P) *field {
	f := &field{w: w, dist: make([]int, len(w.Tiles)), from: make([]int, len(w.Tiles))}
	for i := range f.dist {
		f.dist[i] = -1
	}
	if !w.walkable(start.X, start.Y) {
		return f
	}
	s := w.idx(start.X, start.Y)
	f.dist[s], f.from[s] = 0, -1
	f.order = append(f.order, s)
	for head := 0; head < len(f.order); head++ {
		i := f.order[head]
		x, y := i%w.W, i/w.W
		for _, d := range dirs {
			nx, ny := x+d.X, y+d.Y
			if !w.walkable(nx, ny) {
				continue
			}
			n := w.idx(nx, ny)
			if f.dist[n] >= 0 {
				continue
			}
			f.dist[n], f.from[n] = f.dist[i]+1, i
			f.order = append(f.order, n)
		}
	}
	return f
}

// pathTo returns the tiles from the start (exclusive) to i (inclusive); nil when i is
// the start or unreachable.
func (f *field) pathTo(i int) []P {
	if f.dist[i] <= 0 {
		return nil
	}
	path := make([]P, f.dist[i])
	for k := len(path) - 1; k >= 0; k-- {
		path[k] = P{i % f.w.W, i / f.w.W}
		i = f.from[i]
	}
	return path
}

// mover is a position that walks a path of tile centres at a speed (units per tick).
type mover struct {
	X, Y int
	Path []P
}

// walk moves speed units along the path; true when the path is done.
func (m *mover) walk(speed int) bool {
	for speed > 0 && len(m.Path) > 0 {
		tx, ty := center(m.Path[0].X), center(m.Path[0].Y)
		dx, dy := tx-m.X, ty-m.Y
		d := abs(dx) + abs(dy) // paths are 4-connected: one of dx, dy is 0
		if d <= speed {
			m.X, m.Y = tx, ty
			speed -= d
			m.Path = m.Path[1:]
			continue
		}
		m.X += sign(dx) * speed
		m.Y += sign(dy) * speed
		speed = 0
	}
	return len(m.Path) == 0
}

func (m *mover) tile() P { return P{tileOf(m.X), tileOf(m.Y)} }

// go sets a path from where the mover is: back to its own tile's centre first, so
// every leg stays on the grid's axes.
func (m *mover) goVia(path []P) { m.Path = append([]P{m.tile()}, path...) }

func abs(a int) int {
	if a < 0 {
		return -a
	}
	return a
}

func sign(a int) int {
	switch {
	case a < 0:
		return -1
	case a > 0:
		return 1
	}
	return 0
}
