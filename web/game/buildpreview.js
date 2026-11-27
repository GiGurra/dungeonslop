// The drag preview: while a room is dragged out (or treasure dragged over to restock
// it), which tiles it takes, what it costs and whether the keeper can pay (tools.js
// buildPlan / restockPlan: the sim's rules and prices), as the views tint it and the
// label by the cursor says it. Pure.
import { ROOM_TOOLS, buildPlan, restockPlan } from './tools.js';

// dragPlan: the plan for the drag now (null: not a room or restock drag).
export function dragPlan(store, ui) {
  if (!ui.drag) return null;
  if (ui.tool === 'restock') return restockPlan(store, ui.drag.a, ui.drag.b);
  if (!ROOM_TOOLS.includes(ui.tool)) return null;
  return buildPlan(store, ui.drag.a, ui.drag.b, ui.tool);
}

// planMask: the plan per map tile for the 3D view's shader (one byte per tile, row-
// major): 255 takes it, 128 under the drag but doesn't, 0 outside the drag.
export function planMask(plan, w, h) {
  const m = new Uint8Array(w * h);
  for (const t of plan?.tiles || []) if (t.x >= 0 && t.y >= 0 && t.x < w && t.y < h) m[t.y * w + t.x] = t.ok ? 255 : 128;
  return m;
}

// planMode: how the views tint a plan: 0 none, 1 affordable (blue), 2 too dear (red,
// hatched). Tiles that can't take the room show as such either way.
export const planMode = (plan) => (!plan ? 0 : plan.afford ? 1 : 2);

// PLAN_COLORS: the tints, [r, g, b] 0..1, by mode (ok tiles; bad tiles are grey).
export const PLAN_COLORS = { 1: [0.35, 0.65, 1], 2: [1, 0.22, 0.18] };

// costLabel: the words by the cursor: {cls, tiles, cost, need} (cost struck through
// when unaffordable, need: 'need N more' or a reason).
export function costLabel(plan) {
  if (!plan) return null;
  const restock = plan.coins !== undefined;
  let tiles = `${plan.count} tile${plan.count === 1 ? '' : 's'}`;
  if (restock && plan.count) tiles += ` · ${plan.coins} coin${plan.coins === 1 ? '' : 's'}`;
  if (plan.count === 0) return { cls: 'none', tiles, cost: '', need: restock ? 'no treasure to fill here' : 'no dug floor here' };
  if (plan.afford) return { cls: 'ok', tiles, cost: `${plan.cost}`, need: '' };
  return { cls: 'poor', tiles, cost: `${plan.cost}`, need: `need ${plan.need} more` };
}

// planState: the plan as the test API shows it ({mode: 0}: no room drag).
export function planState(plan) {
  if (!plan) return { mode: 0 };
  return { count: plan.count, cost: plan.cost, afford: plan.afford, need: plan.need, bad: plan.tiles.length - plan.count, mode: planMode(plan) };
}
