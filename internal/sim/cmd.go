package sim

import (
	"errors"
	"fmt"
)

// Cmd is one player command. T names it (one of Commands); the other fields are its
// arguments: a rectangle X0,Y0..X1,Y1 (inclusive, any corner order), a tile X,Y, a
// hero ID, a room name.
type Cmd struct {
	T    string `json:"t"`
	X0   int    `json:"x0,omitempty"`
	Y0   int    `json:"y0,omitempty"`
	X1   int    `json:"x1,omitempty"`
	Y1   int    `json:"y1,omitempty"`
	X    int    `json:"x,omitempty"`
	Y    int    `json:"y,omitempty"`
	ID   int    `json:"id,omitempty"`
	On   bool   `json:"on,omitempty"`
	Room string `json:"room,omitempty"`
}

// Commands lists every command: the registry test wants a case for each.
var Commands = []string{"dig", "undig", "mark", "build", "sell", "upgrade", "pickup", "drop", "slap", "resurrect", "restock", "autorestock"}

// Queue adds a command for the next tick.
func (w *World) Queue(c Cmd) { w.Pending = append(w.Pending, c) }

func (w *World) apply(c Cmd) error {
	switch c.T {
	case "dig", "undig":
		n := 0
		w.rect(c, func(t *Tile) {
			if t.Kind.Diggable() && t.Mark != (c.T == "dig") {
				t.Mark = c.T == "dig"
				n++
			}
		})
		if n > 0 {
			w.changed()
		}
		return nil
	case "restock":
		return w.restock(c)
	case "autorestock":
		return w.autoRestock(c)
	case "mark":
		w.mark(c)
		return nil
	case "slap":
		return w.slap(c.ID)
	case "build":
		r, ok := RoomByName(c.Room)
		if !ok {
			return fmt.Errorf("no room type %q", c.Room)
		}
		if !w.unlocked(r) {
			return fmt.Errorf("the %s is not unlocked yet: dig deeper", c.Room)
		}
		var tiles []*Tile
		w.rect(c, func(t *Tile) {
			if t.Kind == Floor && t.Room == NoRoom {
				tiles = append(tiles, t)
			}
		})
		if len(tiles) == 0 {
			return errors.New("nothing to build on: rooms go on empty dug floor")
		}
		cost := Rooms[r].Cost * len(tiles)
		if cost > w.Mana {
			return fmt.Errorf("not enough mana: %d needed", cost)
		}
		w.Mana -= cost
		for _, t := range tiles {
			t.Room, t.Level, t.Gold = r, 1, Rooms[r].Gold
		}
		w.changed()
		return nil
	case "sell":
		n := 0
		w.rect(c, func(t *Tile) {
			if t.Room == NoRoom {
				return
			}
			w.Mana += Rooms[t.Room].Cost / 2
			*t = Tile{Kind: t.Kind}
			n++
		})
		if n == 0 {
			return errors.New("nothing to sell")
		}
		w.changed()
		return nil
	case "upgrade":
		if !w.in(c.X, c.Y) || w.at(c.X, c.Y).Room == NoRoom {
			return errors.New("nothing to upgrade there")
		}
		t := w.at(c.X, c.Y)
		def := Rooms[t.Room]
		cost := def.Cost * t.Level
		if t.Level >= w.RoomMaxLevel() {
			return fmt.Errorf("level %d is the most this dungeon can hold: dig deeper", t.Level)
		}
		if cost > w.Mana {
			return fmt.Errorf("not enough mana: %d needed", cost)
		}
		w.Mana -= cost
		t.Level++ // (treasure: room for more gold; restock fills it)
		w.changed()
		return nil
	case "pickup":
		return w.pickup(c.ID)
	case "drop":
		return w.drop(c.X, c.Y)
	case "resurrect":
		return w.resurrect(c.ID)
	}
	return fmt.Errorf("unknown command %q", c.T)
}

// rect calls f for every tile of the command's rectangle inside the map.
func (w *World) rect(c Cmd, f func(*Tile)) {
	x0, x1 := min(c.X0, c.X1), max(c.X0, c.X1)
	y0, y1 := min(c.Y0, c.Y1), max(c.Y0, c.Y1)
	for y := max(y0, 0); y <= min(y1, w.H-1); y++ {
		for x := max(x0, 0); x <= min(x1, w.W-1); x++ {
			f(w.at(x, y))
		}
	}
}
