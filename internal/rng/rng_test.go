package rng

import "testing"

func TestDeterministicPerSeed(t *testing.T) {
	a, b, c := New(42), New(42), New(43)
	same := true
	for range 100 {
		x, y, z := a.Uint32(), b.Uint32(), c.Uint32()
		if x != y {
			t.Fatal("same seed diverged")
		}
		same = same && x == z
	}
	if same {
		t.Fatal("different seeds gave the same sequence")
	}
}

// The first values of seed 1 are pinned (they match the reference JS mulberry32):
// changing the generator changes every replay.
func TestGolden(t *testing.T) {
	r := New(1)
	want := []uint32{2693262067, 11749833, 2265367787}
	for i, w := range want {
		if got := r.Uint32(); got != w {
			t.Fatalf("value %d: got %d, want %d", i, got, w)
		}
	}
}

func TestRange(t *testing.T) {
	r := New(7)
	seen := map[int]int{}
	for range 10000 {
		v := r.Range(1, 6)
		if v < 1 || v > 6 {
			t.Fatalf("Range %d outside [1, 6]", v)
		}
		seen[v]++
	}
	if len(seen) != 6 {
		t.Fatalf("not every value seen: %v", seen)
	}
	if r.Intn(0) != 0 {
		t.Fatal("Intn(0) != 0")
	}
}
