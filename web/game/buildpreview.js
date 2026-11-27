// The drag-build preview: while a room is dragged out, which tiles take it, what it
// costs and whether the keeper can pay (tools.js buildPlan: the sim's rule and
// prices), as the views tint it and the label by the cursor says it. Pure.
import { ROOM_TOOLS, buildPlan } from './tools.js';

// dragPlan: the plan for the room being dragged now (null: no room drag).
export function dragPlan(store, ui) {
  if (!ui.drag || !ROOM_TOOLS.includes(ui.tool)) return null;
  return buildPlan(store, ui.drag.a, ui.drag.b, ui.tool);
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
  const tiles = `${plan.count} tile${plan.count === 1 ? '' : 's'}`;
  if (plan.count === 0) return { cls: 'none', tiles, cost: '', need: 'no dug floor here' };
  if (plan.afford) return { cls: 'ok', tiles, cost: `${plan.cost}`, need: '' };
  return { cls: 'poor', tiles, cost: `${plan.cost}`, need: `need ${plan.need} more` };
}

// planState: the plan as the test API shows it ({mode: 0}: no room drag).
export function planState(plan) {
  if (!plan) return { mode: 0 };
  return { count: plan.count, cost: plan.cost, afford: plan.afford, need: plan.need, bad: plan.tiles.length - plan.count, mode: planMode(plan) };
}
