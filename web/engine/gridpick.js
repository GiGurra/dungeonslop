// Picking on a height grid: a ray against a w x h grid of cells [x, x+1] x [z, z+1],
// each a column from y = 0 up to height(x, z) (0: a sunken floor, > 0: a block).
// Pure: no DOM, testable headless.

// rayGrid returns the first cell the ray hits: {x, z, p: [x, y, z], top} or null.
// height(x, z) is called only inside the grid.
export function rayGrid(r, w, h, height, maxT = 1000) {
  const [ox, oy, oz] = r.o, [dx, dy, dz] = r.d;
  // Clip the ray to the grid's box in xz and to y >= 0 (the floor).
  let t0 = 0, t1 = maxT;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-12) return o >= lo && o <= hi;
    let a = (lo - o) / d, b = (hi - o) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    return t0 <= t1;
  };
  if (!slab(ox, dx, 0, w) || !slab(oz, dz, 0, h)) return null;
  if (dy < 0) t1 = Math.min(t1, -oy / dy); // nothing below the floor
  if (t0 > t1) return null;
  const eps = 1e-9;
  let x = Math.min(w - 1, Math.floor(ox + dx * (t0 + eps)));
  let z = Math.min(h - 1, Math.floor(oz + dz * (t0 + eps)));
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const next = (o, d, c, s) => (Math.abs(d) < 1e-12 ? Infinity : ((s > 0 ? c + 1 : c) - o) / d);
  let tx = next(ox, dx, x, sx), tz = next(oz, dz, z, sz);
  const ddx = Math.abs(dx) < 1e-12 ? Infinity : 1 / Math.abs(dx);
  const ddz = Math.abs(dz) < 1e-12 ? Infinity : 1 / Math.abs(dz);
  let tIn = t0;
  for (let i = 0; i < 4 * (w + h) + 4; i++) {
    if (x < 0 || z < 0 || x >= w || z >= h) return null;
    const tOut = Math.min(tx, tz, t1);
    const hc = height(x, z);
    const yIn = oy + dy * tIn, yOut = oy + dy * tOut;
    // The column's top face (y = hc) or its side (entered below the top).
    if (yIn <= hc + eps) return { x, z, p: [ox + dx * tIn, yIn, oz + dz * tIn], top: hc === 0 };
    if (dy < 0 && yOut <= hc + eps) {
      const t = (hc - oy) / dy;
      return { x, z, p: [ox + dx * t, hc, oz + dz * t], top: true };
    }
    if (tOut >= t1) return null;
    tIn = tOut;
    if (tx < tz) { x += sx; tx += ddx; } else { z += sz; tz += ddz; }
  }
  return null;
}

// raySphere: the distance along the ray to the sphere (centre c, radius rad), or null.
export function raySphere(r, c, rad) {
  const ox = r.o[0] - c[0], oy = r.o[1] - c[1], oz = r.o[2] - c[2];
  const b = ox * r.d[0] + oy * r.d[1] + oz * r.d[2];
  const cc = ox * ox + oy * oy + oz * oz - rad * rad;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : cc <= 0 ? 0 : null;
}

// rayCapsule: distance to a vertical capsule (feet at c, height ht, radius rad), or null.
// Tested as a few stacked spheres: plenty for picking a figure.
export function rayCapsule(r, c, ht, rad) {
  let best = null;
  const n = Math.max(2, Math.ceil(ht / rad));
  for (let i = 0; i < n; i++) {
    const y = c[1] + rad + ((ht - 2 * rad) * i) / (n - 1);
    const t = raySphere(r, [c[0], y, c[2]], rad);
    if (t != null && (best == null || t < best)) best = t;
  }
  return best;
}
