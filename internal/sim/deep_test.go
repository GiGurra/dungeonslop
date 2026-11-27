package sim

import "testing"

func findKind(w *World, k Kind) []P {
	var out []P
	for i, t := range w.Tiles {
		if t.Kind == k {
			out = append(out, P{i % w.W, i / w.W})
		}
	}
	return out
}

// carve opens floor from the Heart's chamber straight down and across to just next to
// p, then marks p for digging.
func carve(w *World, p P) {
	for y := 19; y <= p.Y; y++ {
		*w.at(20, y) = Tile{Kind: Floor}
	}
	step := 1
	if p.X < 20 {
		step = -1
	}
	for x := 20; x != p.X; x += step {
		*w.at(x, p.Y) = Tile{Kind: Floor}
	}
	*w.at(p.X-step, p.Y) = Tile{Kind: Floor}
	w.at(p.X, p.Y).Mark = true
	w.changed()
}

func TestBuried(t *testing.T) {
	w := New(Config{Seed: 1})
	arts := findKind(w, Artifact)
	if len(arts) != len(Artifacts) {
		t.Fatalf("%d artifacts buried, want %d", len(arts), len(Artifacts))
	}
	for i, p := range arts {
		if d := DepthOf(p.Y); d != i+1 {
			t.Errorf("artifact %d at depth %d, want %d", i, d, i+1)
		}
	}
	if veins := findKind(w, GoldVein); len(veins) < 50 {
		t.Errorf("only %d gold vein tiles", len(veins))
	}
	for _, p := range findKind(w, GoldVein) {
		if p.Y < DepthTop {
			t.Fatalf("gold vein at %v, above the depth bands", p)
		}
	}
}

func TestDigArtifact(t *testing.T) {
	w := New(Config{Seed: 1})
	if w.RoomMaxLevel() != 3 || w.unlocked(Library) {
		t.Fatal("start: max level 3, library locked")
	}
	a := findKind(w, Artifact)[1] // depth 2: the Lattice, which unlocks the library
	carve(w, a)
	w.Mana, w.Reputation = 10000, 0 // no visitors: mana moves only by the trickle and the dig
	w.Run(400)
	if w.TileAt(a.X, a.Y).Kind != Floor {
		t.Fatalf("artifact tile not dug: %v", w.TileAt(a.X, a.Y).Kind)
	}
	if len(w.Found) != 1 || w.Found[0] != 1 {
		t.Fatalf("found %v", w.Found)
	}
	if w.RoomMaxLevel() != 5 || !w.unlocked(Library) || w.unlocked(Golem) {
		t.Errorf("after the Lattice: max level %d, library %v, golem %v", w.RoomMaxLevel(), w.unlocked(Library), w.unlocked(Golem))
	}
	if w.HeroCap() != MaxHeroes+2 {
		t.Errorf("hero cap %d", w.HeroCap())
	}
	if want := 10000 + 400/ManaTrickle - DigCostAt(2); w.Mana != want {
		t.Errorf("mana %d, want %d: the depth-2 dig costs %d", w.Mana, want, DigCostAt(2))
	}
}

func TestVeinPaysAndDigWaitsForMana(t *testing.T) {
	w := New(Config{Seed: 1})
	var v P
	for _, p := range findKind(w, GoldVein) {
		if DepthOf(p.Y) == 2 && p.X > 2 && p.X < w.W-3 {
			v = p
			break
		}
	}
	carve(w, v)
	w.Mana, w.Reputation = 0, 0
	w.Run(300) // the trickle brings 30 mana: still short of the 40 a depth-2 dig costs
	if w.TileAt(v.X, v.Y).Kind != GoldVein {
		t.Fatal("dug a depth-2 vein without the mana")
	}
	w.Mana = DigCostAt(2)
	w.Run(400)
	if w.TileAt(v.X, v.Y).Kind != Floor {
		t.Fatal("vein not dug once affordable")
	}
	if w.Mana < VeinGold(2) {
		t.Errorf("mana %d after the vein, want at least %d", w.Mana, VeinGold(2))
	}
}

func TestLockedRoom(t *testing.T) {
	w := New(Config{Seed: 1})
	if err := w.apply(Cmd{T: "build", X0: 18, Y0: 14, X1: 18, Y1: 14, Room: "golem"}); err == nil {
		t.Fatal("built a golem forge without the Ledger")
	}
	w.Found = []int{2}
	if err := w.apply(Cmd{T: "build", X0: 18, Y0: 14, X1: 18, Y1: 14, Room: "golem"}); err != nil {
		t.Fatal(err)
	}
}

func TestUpgradeCap(t *testing.T) {
	w := New(Config{Seed: 1})
	w.Mana = 100000
	w.apply(Cmd{T: "build", X0: 18, Y0: 14, X1: 18, Y1: 14, Room: "pen"})
	for range 5 {
		w.apply(Cmd{T: "upgrade", X: 18, Y: 14})
	}
	if l := w.TileAt(18, 14).Level; l != 3 {
		t.Fatalf("level %d without artifacts, want 3", l)
	}
}
