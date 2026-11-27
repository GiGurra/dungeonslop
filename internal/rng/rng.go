// Package rng is the seeded PRNG of the simulation: mulberry32, integers only, so a
// seed replays the same dungeon on any machine (and in JS, if we ever need it there).
package rng

// Rand is a mulberry32 generator. The zero value is a valid generator (seed 0).
type Rand struct{ A uint32 }

// New returns a generator seeded with seed.
func New(seed uint32) Rand { return Rand{A: seed} }

// Uint32 returns the next 32 random bits.
func (r *Rand) Uint32() uint32 {
	r.A += 0x6d2b79f5
	t := r.A
	t = (t ^ t>>15) * (t | 1)
	t ^= t + (t^t>>7)*(t|61)
	return t ^ t>>14
}

// Intn returns an int in [0, n). n <= 0 returns 0.
func (r *Rand) Intn(n int) int {
	if n <= 0 {
		return 0
	}
	return int(uint64(r.Uint32()) * uint64(n) >> 32)
}

// Range returns an int in [a, b].
func (r *Rand) Range(a, b int) int { return a + r.Intn(b-a+1) }
