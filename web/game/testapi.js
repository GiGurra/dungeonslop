// The test API, window.__ds, on ?test=1 pages only (main.js). cmd/sim drives the game
// through it; an agent with a browser can too. Against a server in --test mode the page
// steps the server's clock itself: step(n) runs n ticks, one at a time, each acked
// before the page's frames move on. With cmd/sim's virtual clock (cmd/sim/vclock.js,
// injected before the page loads) the frames run on game time too: 100 ms of frames
// per tick, so interpolation is the same on every run. Nothing here changes a rule.
import { TICK_MS } from './state.js';

// stateOf is what assertions read: the latest snapshot, its tiles decoded (tile x,y at
// tiles[y*w+x]), and the client's own state (tool, camera, the hand's hero).
export function stateOf(store, ui, cam) {
  const s = store.cur;
  if (!s) return null;
  return { ...s, tiles: store.tiles, ui: { tool: ui.tool, hover: ui.hover, cursor: ui.cursor }, cam: { ...cam } };
}

// heroPoint: from where a hero's feet are drawn (viewport px), the first point up
// the screen that the view's pick says is that hero, so a click lands where a
// player's would. A view without pick takes the feet.
export function heroPoint(feet, id, pickHero, canvas) {
  if (!canvas || !canvas.getBoundingClientRect) return feet;
  const r = canvas.getBoundingClientRect();
  for (let dy = 0; dy <= 80; dy += 2) {
    if (pickHero(feet.x - r.left, feet.y - dy - r.top) === id) return { x: feet.x, y: feet.y - dy };
  }
  return null;
}

export function install(d) {
  const { store, ui, cam, view, toScreen, send, onMsg } = d;
  const waiters = []; // [pred, resolve]
  onMsg((m) => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i][0](m)) { waiters[i][1](m); waiters.splice(i, 1); }
    }
  });
  const next = (pred) => new Promise((ok) => waiters.push([pred, ok]));
  const vclock = () => window.__vclock;

  const api = {
    // ready resolves once the first snapshot is in.
    async ready() {
      if (!store.cur) await next(() => !!store.cur);
      return true;
    },
    state: () => stateOf(store, ui, cam),
    // step runs n server ticks (needs --test) and, after each, a tick of frames.
    async step(n = 1) {
      for (let i = 0; i < n; i++) {
        const acked = next((m) => m.t === 'ticked');
        send({ t: 'tick', n: 1 });
        await acked;
        await api.frames(TICK_MS);
      }
      return store.cur.tick;
    },
    // frames moves the page's clock ms on (virtual clock: its frames run; else no-op).
    async frames(ms) {
      if (vclock()) await vclock().advance(ms);
      return true;
    },
    // send queues a command for the next tick, as a tool would.
    send(cmd) { send({ t: 'cmd', cmd }); return true; },
    setTool(id) { ui.setTool(id); return true; },
    // screen: a point in tiles (float) in viewport px, for real mouse input.
    screen(x, y) { return toScreen(x, y); },
    // heroScreen: a point in viewport px where a click hits hero id now (null: none).
    heroScreen(id) {
      const p = store.pos('heroes', id, d.now());
      return p && heroPoint(toScreen(p.x, p.y), id, (x, y) => view.pick?.(x, y, store, d.now())?.hero, view.canvas);
    },
    // draw renders one frame now (a snapshot's PNG shows this).
    draw() { view.draw(store, d.now(), ui); return true; },
  };
  window.__ds = api;
}
