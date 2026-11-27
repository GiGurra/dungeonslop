package sim

import "testing"

func TestHandCap(t *testing.T) {
	w := New(Config{Seed: 1})
	for range HandCap + 1 - len(w.Minions) {
		w.Minions = append(w.Minions, &Minion{ID: w.newID(), X: center(20), Y: center(15), HP: MinionMaxHP})
	}
	for i, m := range w.Minions {
		err := w.pickup(m.ID)
		if i < HandCap && err != nil {
			t.Fatalf("pickup %d: %v", i, err)
		}
		if i == HandCap && err == nil {
			t.Fatalf("picked up unit %d: the hand holds %d", i+1, HandCap)
		}
	}
	if err := w.pickup(w.Minions[0].ID); err == nil {
		t.Error("picked up a held gremlin twice")
	}
	if err := w.slap(w.Minions[0].ID); err == nil {
		t.Error("slapped a gremlin in the hand")
	}
	if err := w.drop(1, 1); err == nil {
		t.Error("dropped into rock")
	}
	if len(w.Hand.IDs) != HandCap {
		t.Fatalf("hand %d after a refused drop", len(w.Hand.IDs))
	}
}

// A slapped gremlin digs a tile in half the time.
func TestSlapHurriesDigging(t *testing.T) {
	ticks := func(slap bool) int {
		w := New(Config{Seed: 1})
		w.Queue(Cmd{T: "dig", X0: 23, Y0: 16, X1: 23, Y1: 16})
		if slap {
			for _, m := range w.Minions {
				w.Queue(Cmd{T: "slap", ID: m.ID})
			}
		}
		for w.TileAt(23, 16).Kind != Floor {
			w.Step()
		}
		return w.Tick
	}
	if a, b := ticks(false), ticks(true); b >= a {
		t.Fatalf("slapped dig took %d ticks, unslapped %d", b, a)
	}
}
