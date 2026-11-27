package sim

import (
	"os"
	"strings"
	"testing"
)

func TestAttemptXP(t *testing.T) {
	for _, c := range []struct{ p, l, want int }{
		{1, 1, 12}, // even: full pay
		{1, 3, 3},  // too easy: a quarter
		{2, 3, 12}, // one below: half
		{3, 2, 54}, // a stretch: 1.5x
	} {
		if got := AttemptXP(Pen, c.p, c.l); got != c.want {
			t.Errorf("AttemptXP(pen, %d, %d) = %d, want %d", c.p, c.l, got, c.want)
		}
	}
}

func TestAttemptHarm(t *testing.T) {
	if got := AttemptHarm(Pen, 1, 1, 100); got != 40 {
		t.Errorf("even fight: %d, want 40", got)
	}
	if got := AttemptHarm(Pen, 2, 1, 100); got != 160 {
		t.Errorf("twice the level: %d, want 160 (deadly)", got)
	}
}

// A hero's first visit to a single even pen: it completes it, earns XP, the dungeon
// earns the same in mana, and it leaves for town (and comes back later).
func TestHeroVisitLoop(t *testing.T) {
	w := New(Config{Seed: 3})
	w.Queue(Cmd{T: "build", X0: 19, Y0: 15, X1: 19, Y1: 15, Room: "pen"})
	w.Run(1)
	manaAfterBuild := w.Mana
	var sawTown, sawBack bool
	for range 2000 {
		w.Step()
		if len(w.Heroes) == 0 {
			continue
		}
		h := w.Heroes[0]
		if h.State == InTown {
			sawTown = true
		} else if sawTown {
			sawBack = true
			break
		}
	}
	h := w.Heroes[0]
	if !sawTown || !sawBack {
		t.Fatalf("hero never left and came back (state %v)", h.State)
	}
	if h.XP < AttemptXP(Pen, 1, 1) && h.Level == 1 {
		t.Errorf("hero XP %d after a visit", h.XP)
	}
	if w.Mana <= manaAfterBuild {
		t.Errorf("mana %d, was %d: the dungeon earned nothing", w.Mana, manaAfterBuild)
	}
}

// Heroes level up in town when they have the XP.
func TestLevelUpOnExit(t *testing.T) {
	w := New(Config{Seed: 1})
	h := &Hero{ID: 99, Level: 1, XP: 550, State: Leaving}
	w.Heroes = append(w.Heroes, h)
	w.exit(h)
	if h.Level != 3 || h.XP != 50 {
		t.Fatalf("level %d xp %d, want 3 and 50 (100 to reach 2, 400 more for 3)", h.Level, h.XP)
	}
}

// Nobody new comes once the surface thinks we're a death trap.
func TestNoNewHeroesAtLowReputation(t *testing.T) {
	w := New(Config{Seed: 1})
	w.Reputation = 50
	w.Run(500)
	if len(w.Heroes) != 0 {
		t.Fatalf("%d heroes came at reputation 50", len(w.Heroes))
	}
}

func TestPickupErrors(t *testing.T) {
	w := New(Config{Seed: 1})
	if err := w.pickup(42); err == nil {
		t.Error("picked up a hero that doesn't exist")
	}
	if err := w.drop(20, 16); err == nil {
		t.Error("dropped from an empty hand")
	}
	w.Run(FirstSpawnTick + 1)
	id := w.Heroes[0].ID
	if err := w.pickup(id); err != nil {
		t.Fatal(err)
	}
	if err := w.pickup(id); err == nil {
		t.Error("picked up a hero already in the hand")
	}
	if err := w.drop(1, 1); err == nil {
		t.Error("dropped a hero into rock")
	}
}

// The simulation never reads a clock: game time is ticks.
func TestNoWallClock(t *testing.T) {
	files, _ := os.ReadDir(".")
	for _, f := range files {
		if !strings.HasSuffix(f.Name(), ".go") || strings.HasSuffix(f.Name(), "_test.go") {
			continue
		}
		b, _ := os.ReadFile(f.Name())
		if strings.Contains(string(b), `"time"`) {
			t.Errorf("%s imports time: the sim runs on ticks only", f.Name())
		}
	}
}

func TestTier(t *testing.T) {
	w := New(Config{Seed: 1})
	for _, c := range []struct{ xp, want int }{{0, 1}, {499, 1}, {500, 2}, {1999, 2}, {2000, 3}, {4500, 4}, {1 << 30, MaxLevel}} {
		w.Stats.XPGiven = c.xp
		if got := w.Tier(); got != c.want {
			t.Errorf("Tier at %d XP = %d, want %d", c.xp, got, c.want)
		}
	}
}

func TestReach(t *testing.T) {
	h := &Hero{Level: 3, Daring: 2}
	if h.Reach() != 5 {
		t.Fatalf("reach %d", h.Reach())
	}
	h.Scars = 5
	if h.Reach() != 3 {
		t.Fatalf("scarred reach %d: a hero always dares its own level", h.Reach())
	}
}

func TestResurrectErrors(t *testing.T) {
	w := New(Config{Seed: 1})
	if err := w.resurrect(1); err == nil {
		t.Error("resurrected a minion id")
	}
	h := &Hero{ID: 50, Level: 5, State: Dead}
	w.Heroes = append(w.Heroes, h)
	w.Mana = 10
	if err := w.resurrect(50); err == nil {
		t.Error("resurrected without the mana")
	}
}
