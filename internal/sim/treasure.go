package sim

import "fmt"

// Treasure upkeep: heroes take the gold, the keeper puts it back. A treasure tile's
// level sets how much it holds (TreasurePerLevel coins per level: upgrading makes
// room for more, it doesn't add gold) and how much a hero takes per visit (its level
// in coins). The keeper refills by hand with the restock command (every treasure tile
// in a rectangle to its cap, all or nothing, like building), or automatically: a
// treasure room with auto-restock on tops up one coin per tile every
// AutoRestockTicks while the mana lasts. Auto is off until the keeper switches it on,
// per room (a connected patch of treasure tiles).
const (
	TreasurePerLevel = 6          // coins a treasure tile holds per level
	CoinCost         = 27         // mana per coin restocked (about what a build's 3 coins cost)
	AutoRestockTicks = 5 * TickHz // how often auto-restock tops up a coin per tile
)

// GoldCap is how much gold a treasure tile holds: TreasurePerLevel per level.
func (t Tile) GoldCap() int {
	if t.Room != Treasure {
		return 0
	}
	return TreasurePerLevel * t.Level
}

// RestockCost is what filling every treasure tile in the rectangle to the cap costs,
// and how many coins that is.
func (w *World) RestockCost(c Cmd) (cost, coins int) {
	w.rect(c, func(t *Tile) {
		if t.Room == Treasure && t.Gold < t.GoldCap() {
			coins += t.GoldCap() - t.Gold
		}
	})
	return coins * CoinCost, coins
}

func (w *World) restock(c Cmd) error {
	cost, coins := w.RestockCost(c)
	if coins == 0 {
		return fmt.Errorf("no treasure to restock there (all full)")
	}
	if cost > w.Mana {
		return fmt.Errorf("not enough mana: %d needed", cost)
	}
	w.Mana -= cost
	w.rect(c, func(t *Tile) {
		if t.Room == Treasure {
			t.Gold = t.GoldCap()
		}
	})
	w.changed()
	w.emit(Event{T: "restock", N: coins})
	return nil
}

// treasureRoom returns the tile indices of the treasure room (4-connected treasure
// tiles) holding tile i, in index order.
func (w *World) treasureRoom(i int) []int {
	if w.Tiles[i].Room != Treasure {
		return nil
	}
	seen := map[int]bool{i: true}
	queue := []int{i}
	for head := 0; head < len(queue); head++ {
		j := queue[head]
		x, y := j%w.W, j/w.W
		for _, d := range dirs {
			nx, ny := x+d.X, y+d.Y
			if !w.in(nx, ny) {
				continue
			}
			n := w.idx(nx, ny)
			if !seen[n] && w.Tiles[n].Room == Treasure {
				seen[n] = true
				queue = append(queue, n)
			}
		}
	}
	room := make([]int, 0, len(queue))
	for j := range w.Tiles {
		if seen[j] {
			room = append(room, j)
		}
	}
	return room
}

// autoRestock switches auto-restock for the treasure room at x, y.
func (w *World) autoRestock(c Cmd) error {
	if !w.in(c.X, c.Y) || w.at(c.X, c.Y).Room != Treasure {
		return fmt.Errorf("no treasure room there")
	}
	on := c.On
	for _, i := range w.treasureRoom(w.idx(c.X, c.Y)) {
		w.Tiles[i].Auto = on
	}
	w.changed()
	return nil
}

// stepTreasure tops up the auto-restock tiles, one coin each, in tile order, while
// the mana lasts.
func (w *World) stepTreasure() {
	if w.Tick%AutoRestockTicks != 0 {
		return
	}
	n := 0
	for i := range w.Tiles {
		t := &w.Tiles[i]
		if t.Room != Treasure || !t.Auto || t.Gold >= t.GoldCap() || w.Mana < CoinCost {
			continue
		}
		w.Mana -= CoinCost
		t.Gold++
		n++
	}
	if n > 0 {
		w.changed()
	}
}
