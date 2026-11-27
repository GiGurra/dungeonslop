// Seeded PRNG: mulberry32, the same algorithm as internal/rng (Go), so a seed gives the
// same numbers in the sim, in Node tests and in the browser.

// uint32 stream: each call returns the next 32 random bits (matches rng.Rand.Uint32).
export function mulberry32u(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0))) >>> 0;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

// A generator function: each call returns the next value in [0, 1).
export function mulberry32(seed) {
  const u = mulberry32u(seed);
  return () => u() / 4294967296;
}
