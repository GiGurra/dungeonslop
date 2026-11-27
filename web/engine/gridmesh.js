// A tile grid as one triangle mesh: every cell is a column from y = 0 to its height,
// its top face always built, its side faces only where a neighbour is lower (the rest
// are never seen). Game-agnostic: cell(x, z) -> {h, mat, a: [a0, a1, a2]} supplies the
// height, a material id and three free attributes (mark, level, ...) for the shader.
//
// Vertex layout (STRIDE floats): pos 3, normal 3, cell 2 (x, z), mat 1, attr 3, ao 1.
export const STRIDE = 13;

// Side faces: normal, and the two top corners as offsets in the cell (dx, dz).
const SIDES = [
  { n: [1, 0, 0], nb: [1, 0], c: [[1, 1], [1, 0]] },
  { n: [-1, 0, 0], nb: [-1, 0], c: [[0, 0], [0, 1]] },
  { n: [0, 0, 1], nb: [0, 1], c: [[0, 1], [1, 1]] },
  { n: [0, 0, -1], nb: [0, -1], c: [[1, 0], [0, 0]] },
];

// gridMesh builds {data: Float32Array, idx: Uint32Array, quads}.
// Outside the grid counts as height 0 (so the map's rim shows its sides).
export function gridMesh(w, h, cell) {
  const cells = new Array(w * h);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) cells[z * w + x] = cell(x, z);
  const hAt = (x, z) => (x < 0 || z < 0 || x >= w || z >= h ? 0 : cells[z * w + x].h);
  const data = [], idx = [];
  let nv = 0;
  const vert = (p, n, x, z, c, ao) => { data.push(p[0], p[1], p[2], n[0], n[1], n[2], x, z, c.mat, c.a[0], c.a[1], c.a[2], ao); };
  const quad = () => { idx.push(nv, nv + 1, nv + 2, nv, nv + 2, nv + 3); nv += 4; };
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const c = cells[z * w + x], y = c.h;
      // Top: corners darkened by the higher neighbours around them (ambient occlusion).
      const ao = (dx, dz) => {
        const sx = dx ? 1 : -1, sz = dz ? 1 : -1;
        const a = hAt(x + sx, z) > y, b = hAt(x, z + sz) > y, d = hAt(x + sx, z + sz) > y;
        return 1 - 0.22 * ((a ? 1 : 0) + (b ? 1 : 0) + (d && !(a && b) ? 1 : 0));
      };
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [1, 0]]) vert([x + dx, y, z + dz], [0, 1, 0], x, z, c, ao(dx, dz));
      quad();
      for (const s of SIDES) {
        const lo = hAt(x + s.nb[0], z + s.nb[1]);
        if (lo >= y) continue;
        const [[ax, az], [bx, bz]] = s.c;
        vert([x + ax, y, z + az], s.n, x, z, c, 1);
        vert([x + ax, lo, z + az], s.n, x, z, c, lo > 0 ? 1 : 0.55);
        vert([x + bx, lo, z + bz], s.n, x, z, c, lo > 0 ? 1 : 0.55);
        vert([x + bx, y, z + bz], s.n, x, z, c, 1);
        quad();
      }
    }
  }
  return { data: new Float32Array(data), idx: new Uint32Array(idx), quads: nv / 4 };
}
