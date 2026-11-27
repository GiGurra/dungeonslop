// An orbit camera over a ground plane: the keeper's angled 3/4 view. Pure math, no DOM:
// screen points come in as NDC (-1..1, y up), so it is testable headless.
//   cam: {tx, tz (the ground point looked at), dist, yaw, pitch, fov}
// yaw 0 looks towards -z (tile y up the screen, as in the 2D view); pitch is the angle
// down from the horizon.
import { perspective, lookAt, mul, invert, add, scl, norm, sub, clamp } from './math.js';

export const DEFAULT = { tx: 20, tz: 20, dist: 15, yaw: 0, pitch: 0.95, fov: 0.75 };
export const LIMITS = { dist: [5, 60], pitch: [0.55, 1.45] };

export function camera(o = {}) { return { ...DEFAULT, ...o }; }

export function eye(c) {
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  return [c.tx + Math.sin(c.yaw) * cp * c.dist, sp * c.dist, c.tz + Math.cos(c.yaw) * cp * c.dist];
}

// matrices: {view, proj, vp, inv (of vp), eye}.
export function matrices(c, aspect) {
  const e = eye(c);
  const view = lookAt(e, [c.tx, 0, c.tz], [0, 1, 0]);
  const proj = perspective(c.fov, aspect, 0.1, 400);
  const vp = mul(proj, view);
  return { view, proj, vp, inv: invert(vp), eye: e };
}

// ray through NDC point (nx, ny): {o, d} (d unit), from the near plane.
export function ray(m, nx, ny) {
  const un = (z) => {
    const v = m.inv;
    const x = v[0] * nx + v[4] * ny + v[8] * z + v[12];
    const y = v[1] * nx + v[5] * ny + v[9] * z + v[13];
    const zz = v[2] * nx + v[6] * ny + v[10] * z + v[14];
    const w = v[3] * nx + v[7] * ny + v[11] * z + v[15];
    return [x / w, y / w, zz / w];
  };
  const a = un(-1), b = un(1);
  return { o: a, d: norm(sub(b, a)) };
}

// Where the ray meets the plane y = h (null if it never does, ahead).
export function onPlane(r, h = 0) {
  if (Math.abs(r.d[1]) < 1e-9) return null;
  const t = (h - r.o[1]) / r.d[1];
  return t < 0 ? null : add(r.o, scl(r.d, t));
}

// NDC of a CSS pixel in a w x h canvas.
export const ndc = (px, py, w, h) => [(px / w) * 2 - 1, 1 - (py / h) * 2];

// dragPan moves the camera so the ground point that was under NDC a is under NDC b
// (grab-the-ground panning). Returns a new camera.
export function dragPan(c, aspect, a, b) {
  const m = matrices(c, aspect);
  const pa = onPlane(ray(m, a[0], a[1])), pb = onPlane(ray(m, b[0], b[1]));
  if (!pa || !pb) return c;
  return { ...c, tx: c.tx + pa[0] - pb[0], tz: c.tz + pa[2] - pb[2] };
}

// zoomAt scales the distance by k, keeping the ground point under NDC p in place.
export function zoomAt(c, aspect, k, p) {
  const m0 = matrices(c, aspect);
  const before = onPlane(ray(m0, p[0], p[1]));
  const z = { ...c, dist: clamp(c.dist * k, LIMITS.dist[0], LIMITS.dist[1]) };
  if (!before) return z;
  const after = onPlane(ray(matrices(z, aspect), p[0], p[1]));
  if (!after) return z;
  return { ...z, tx: z.tx + before[0] - after[0], tz: z.tz + before[2] - after[2] };
}

// move pans by (right, forward) in ground units relative to the view's yaw (WASD).
export function move(c, right, fwd) {
  const s = Math.sin(c.yaw), co = Math.cos(c.yaw);
  return { ...c, tx: c.tx + co * right - s * fwd, tz: c.tz - s * right - co * fwd };
}

// rotate turns the camera by da about the ground point it looks at.
export const rotate = (c, da) => ({ ...c, yaw: c.yaw + da });

// clampTo keeps the target inside the w x h map.
export const clampTo = (c, w, h) => ({ ...c, tx: clamp(c.tx, 0, w), tz: clamp(c.tz, 0, h) });

// footprint: the ground (y = 0) the view covers, as the four screen corners' points
// [x, z] (bottom-left, bottom-right, top-right, top-left). A corner ray that misses the
// ground (looking above the horizon) is cut off at maxDist from the eye.
export function footprint(c, aspect, maxDist = 80) {
  const m = matrices(c, aspect);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
    const r = ray(m, x, y);
    const p = onPlane(r);
    if (p && Math.hypot(p[0] - r.o[0], p[2] - r.o[2]) <= maxDist) return [p[0], p[2]];
    const h = Math.hypot(r.d[0], r.d[2]) || 1;
    return [r.o[0] + (r.d[0] / h) * maxDist, r.o[2] + (r.d[2] / h) * maxDist];
  });
}

// edgeDir: the pan direction for a mouse at (x, y) in a w x h view: [right, forward]
// each -1..1, ramping up over the last 'margin' px at each edge (0 inside).
export function edgeDir(x, y, w, h, margin = 16) {
  const ramp = (d) => clamp(1 - d / margin, 0, 1);
  return [ramp(w - 1 - x) - ramp(x), ramp(y) - ramp(h - 1 - y)];
}
