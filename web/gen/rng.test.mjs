import test from "node:test";
import assert from "node:assert/strict";
import { mulberry32, mulberry32u } from "./rng.js";

test("mulberry32 matches internal/rng (Go) bit for bit", () => {
  const u = mulberry32u(42);
  assert.deepEqual([u(), u(), u(), u()], [2581720956, 1925393290, 3661312704, 2876485805]);
});

test("mulberry32: floats in [0, 1), seeded", () => {
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.ok(x >= 0 && x < 1);
    assert.equal(x, b());
  }
});
