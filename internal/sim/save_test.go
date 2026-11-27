package sim

import (
	"encoding/json"
	"testing"
)

// A dungeon saved and loaded mid-game plays on exactly as if it had never stopped.
func TestSaveLoadContinuesBitForBit(t *testing.T) {
	// The keeper bot is stateful (its pens); give both runs the same one.
	run := func(stopAt int) *World {
		w := New(Config{Seed: 5})
		k := &keeper{}
		for w.Tick < 6000 {
			if w.Tick == stopAt {
				b, err := w.Save()
				if err != nil {
					t.Fatal(err)
				}
				if w, err = Load(b); err != nil {
					t.Fatal(err)
				}
			}
			k.act(w)
			w.Step()
		}
		return w
	}
	a, _ := json.Marshal(run(-1).Snapshot())
	for _, at := range []int{1, 777, 3001} {
		b, _ := json.Marshal(run(at).Snapshot())
		if string(a) != string(b) {
			t.Fatalf("saved and loaded at tick %d: the game diverged", at)
		}
	}
}

func TestLoadRejectsJunk(t *testing.T) {
	for _, b := range []string{``, `{}`, `{"version": 99, "world": {}}`, `{"version": 1, "world": {"W": 3, "H": 3}}`} {
		if _, err := Load([]byte(b)); err == nil {
			t.Errorf("loaded %q", b)
		}
	}
}
