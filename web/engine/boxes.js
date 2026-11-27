// A growing list of box instances for instanced drawing: per box a model matrix
// (a unit cube centred on the origin, scaled and placed) and a colour + emissive.
// Pure (no GL): the renderer uploads .data.
import { mul, translate, scale } from './math.js';

export const BOX_FLOATS = 20; // mat4 + rgba (a: emissive 0..1)

export class Boxes {
  constructor() { this.arr = new Float32Array(BOX_FLOATS * 256); this.n = 0; }
  clear() { this.n = 0; return this; }
  get data() { return this.arr.subarray(0, this.n * BOX_FLOATS); }
  // push a box: frame (mat4 or null), centre c and size s in that frame.
  push(frame, c, s, col, emit = 0) {
    let m = mul(translate(c[0], c[1], c[2]), scale(s[0], s[1], s[2]));
    if (frame) m = mul(frame, m);
    this.pushM(m, col, emit);
  }
  pushM(m, col, emit = 0) {
    if ((this.n + 1) * BOX_FLOATS > this.arr.length) {
      const a = new Float32Array(this.arr.length * 2);
      a.set(this.arr);
      this.arr = a;
    }
    const o = this.n++ * BOX_FLOATS;
    this.arr.set(m, o);
    this.arr[o + 16] = col[0]; this.arr[o + 17] = col[1]; this.arr[o + 18] = col[2]; this.arr[o + 19] = emit;
  }
  append(other) { for (let i = 0; i < other.n; i++) { const o = i * BOX_FLOATS; this.pushM(other.arr.subarray(o, o + 16), other.arr.subarray(o + 16, o + 19), other.arr[o + 19]); } }
}

// The unit cube (-0.5..0.5) as positions + normals and indices, counter-clockwise outside.
export function unitCube() {
  const F = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const v = [], idx = [];
  for (const [n, u, w] of F) {
    const b = v.length / 6;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.push(n[0] / 2 + (u[0] * a + w[0] * c) / 2, n[1] / 2 + (u[1] * a + w[1] * c) / 2, n[2] / 2 + (u[2] * a + w[2] * c) / 2, ...n);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { data: new Float32Array(v), idx: new Uint16Array(idx) };
}
