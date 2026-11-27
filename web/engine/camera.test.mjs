import { test } from 'node:test';
import assert from 'node:assert/strict';
import { camera, matrices, ray, onPlane, dragPan, zoomAt, move, rotate, eye, LIMITS } from './camera.js';
import { project } from './math.js';
import { rayGrid, raySphere, rayCapsule } from './gridpick.js';

const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('the screen centre looks at the target', () => {
  const c = camera({ tx: 7, tz: 3, yaw: 0.4 });
  const m = matrices(c, 1.6);
  const p = onPlane(ray(m, 0, 0));
  near(p[0], 7); near(p[1], 0); near(p[2], 3);
});

test('a ray through an NDC point projects back onto it', () => {
  const c = camera({ yaw: -1.1, pitch: 0.8, dist: 22 });
  const m = matrices(c, 1.3);
  for (const [nx, ny] of [[0.5, -0.3], [-0.9, 0.9], [0.1, 0.7]]) {
    const p = onPlane(ray(m, nx, ny), 0.5);
    const q = project(m.vp, p);
    near(q[0], nx); near(q[1], ny);
  }
});

test('yaw 0 puts the eye on +z: tile y runs down the screen', () => {
  const c = camera({ tx: 0, tz: 0 });
  const e = eye(c);
  near(e[0], 0); assert.ok(e[2] > 0 && e[1] > 0);
  const m = matrices(c, 1);
  const far = project(m.vp, [0, 0, -5]), nearer = project(m.vp, [0, 0, 5]);
  assert.ok(far[1] > nearer[1]); // smaller z is higher up the screen
  const right = project(m.vp, [3, 0, 0]);
  assert.ok(right[0] > 0); // +x is to the right
});

test('dragPan keeps the grabbed ground point under the cursor', () => {
  const c = camera({ yaw: 0.7 });
  const a = [0.2, -0.1], b = [-0.4, 0.3];
  const grabbed = onPlane(ray(matrices(c, 1.5), ...a));
  const c2 = dragPan(c, 1.5, a, b);
  const now = onPlane(ray(matrices(c2, 1.5), ...b));
  near(now[0], grabbed[0]); near(now[2], grabbed[2]);
});

test('zoomAt keeps the point under the cursor and clamps the distance', () => {
  const c = camera();
  const p = [0.5, -0.4];
  const before = onPlane(ray(matrices(c, 1.5), ...p));
  const z = zoomAt(c, 1.5, 0.8, p);
  near(z.dist, c.dist * 0.8);
  const after = onPlane(ray(matrices(z, 1.5), ...p));
  near(after[0], before[0]); near(after[2], before[2]);
  assert.equal(zoomAt(c, 1.5, 1e-3, p).dist, LIMITS.dist[0]);
  assert.equal(zoomAt(c, 1.5, 1e3, p).dist, LIMITS.dist[1]);
});

test('move is relative to the view: forward is up the screen at any yaw', () => {
  for (const yaw of [0, 1, Math.PI / 2, -2.5]) {
    const c = camera({ tx: 0, tz: 0, yaw });
    const m = matrices(c, 1);
    const f = move(c, 0, 1), r = move(c, 1, 0);
    const pf = project(m.vp, [f.tx, 0, f.tz]), pr = project(m.vp, [r.tx, 0, r.tz]);
    assert.ok(pf[1] > 0.05 && Math.abs(pf[0]) < 1e-6, `yaw ${yaw}: ${pf}`);
    assert.ok(pr[0] > 0.05 && Math.abs(pr[1]) < 1e-6, `yaw ${yaw}: ${pr}`);
  }
  near(rotate(camera({ yaw: 1 }), 0.5).yaw, 1.5);
});

// A 5x3 grid: a block at (2, 1), the rest floor.
const H = (x, z) => (x === 2 && z === 1 ? 1 : 0);
const down = (x, z) => ({ o: [x, 10, z], d: [0, -1, 0] });

test('rayGrid straight down: floor and block tops', () => {
  const f = rayGrid(down(0.5, 0.5), 5, 3, H);
  assert.deepEqual([f.x, f.z, f.top], [0, 0, true]); near(f.p[1], 0);
  const b = rayGrid(down(2.5, 1.5), 5, 3, H);
  assert.deepEqual([b.x, b.z, b.top], [2, 1, true]); near(b.p[1], 1);
  assert.equal(rayGrid(down(6, 1), 5, 3, H), null);
});

test('rayGrid: a slanted ray hits the side of a block before the floor behind it', () => {
  // From the left, low: passes over (1, 1)'s floor at y 0.5 and meets the block's -x face.
  const r = { o: [0.2, 0.5, 1.5], d: [1, 0, 0] };
  const hit = rayGrid(r, 5, 3, H);
  assert.deepEqual([hit.x, hit.z, hit.top], [2, 1, false]); near(hit.p[0], 2);
  // Higher, it clears the block (top at 1) and has no floor to hit (horizontal): null.
  assert.equal(rayGrid({ o: [0.2, 1.5, 1.5], d: [1, 0, 0] }, 5, 3, H), null);
  // Coming down at 45 degrees from the left onto the block's top.
  const d = Math.SQRT1_2;
  const t = rayGrid({ o: [0.5, 3, 1.5], d: [d, -d, 0] }, 5, 3, H);
  assert.deepEqual([t.x, t.z, t.top], [2, 1, true]); near(t.p[0], 2.5); near(t.p[1], 1);
});

test('rayGrid from the camera agrees with the ground plane on a flat grid', () => {
  const c = camera({ tx: 10, tz: 10, yaw: 0.3 });
  const m = matrices(c, 1.6);
  for (const p of [[0, 0], [0.4, 0.2], [-0.6, -0.5]]) {
    const r = ray(m, ...p);
    const g = onPlane(r), hit = rayGrid(r, 20, 20, () => 0);
    assert.equal(hit.x, Math.floor(g[0])); assert.equal(hit.z, Math.floor(g[2]));
  }
});

test('raySphere and rayCapsule', () => {
  const r = { o: [0, 0, -5], d: [0, 0, 1] };
  near(raySphere(r, [0, 0, 0], 1), 4);
  assert.equal(raySphere(r, [3, 0, 0], 1), null);
  near(rayCapsule({ o: [0, 1.5, -5], d: [0, 0, 1] }, [0, 0, 0], 2, 0.5), 4.5);
  assert.equal(rayCapsule({ o: [0, 2.6, -5], d: [0, 0, 1] }, [0, 0, 0], 2, 0.5), null);
});

test('edgeDir: still inside, full speed at the edges, ramps between', async () => {
  const { edgeDir } = await import('./camera.js');
  assert.deepEqual(edgeDir(400, 300, 800, 600), [0, 0]);
  assert.deepEqual(edgeDir(0, 300, 800, 600), [-1, 0]);
  assert.deepEqual(edgeDir(799, 0, 800, 600), [1, 1]); // top-right: right and forward (up the screen)
  assert.deepEqual(edgeDir(400, 599, 800, 600), [0, -1]);
  const [r] = edgeDir(8, 300, 800, 600, 16);
  assert.ok(r < 0 && r > -1);
});
