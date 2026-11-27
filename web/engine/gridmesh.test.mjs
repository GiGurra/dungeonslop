import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridMesh, STRIDE } from './gridmesh.js';
import { cross, sub, dot } from './math.js';

const cellOf = (map) => (x, z) => ({ h: map[z][x] === '#' ? 1 : 0, mat: map[z][x] === '#' ? 1 : 2, a: [0, 0, 0] });

test('flat floor: one top quad per cell, no sides', () => {
  const m = gridMesh(3, 2, cellOf(['...', '...']));
  assert.equal(m.quads, 6);
  assert.equal(m.idx.length, 36);
  assert.equal(m.data.length, 24 * STRIDE);
});

test('a lone block: top + 4 sides; blocks side by side hide their shared faces', () => {
  assert.equal(gridMesh(3, 3, cellOf(['...', '.#.', '...'])).quads, 9 + 4);
  // Two blocks: 2 tops + 6 sides (the faces between them are not built).
  assert.equal(gridMesh(4, 3, cellOf(['....', '.##.', '....'])).quads, 12 + 6);
  // On the map's rim the outward sides are still built.
  assert.equal(gridMesh(1, 1, cellOf(['#'])).quads, 1 + 4);
});

test('faces wind counter-clockwise seen from outside (front faces for culling)', () => {
  const m = gridMesh(3, 3, cellOf(['...', '.#.', '...']));
  const P = (i) => [m.data[i * STRIDE], m.data[i * STRIDE + 1], m.data[i * STRIDE + 2]];
  const N = (i) => [m.data[i * STRIDE + 3], m.data[i * STRIDE + 4], m.data[i * STRIDE + 5]];
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    const fn = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    assert.ok(dot(fn, N(a)) > 0, `triangle ${t / 3} faces away from its normal`);
  }
});

test('floor corners next to walls are darker (ao), open floor is not', () => {
  const m = gridMesh(3, 1, cellOf(['#..']));
  const ao = (q, v) => m.data[(q * 4 + v) * STRIDE + 12];
  // Quads: cell 0 (top + its +x side and the rim sides...), then floor cells. Find the
  // top quad of cell (1, 0) by its position.
  const tops = [];
  for (let i = 0; i < m.data.length / STRIDE; i += 4) {
    const o = i * STRIDE;
    if (m.data[o + 4] === 1 && m.data[o + 1] === 0) tops.push({ x: m.data[o + 6], i });
  }
  const t1 = tops.find((t) => t.x === 1), t2 = tops.find((t) => t.x === 2);
  const aos = (t) => [0, 1, 2, 3].map((v) => ao(t.i / 4, v));
  assert.ok(Math.min(...aos(t1)) < 1);
  assert.deepEqual(aos(t2), [1, 1, 1, 1]);
});
