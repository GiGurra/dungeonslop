// The build menu's card icons, drawn from code: each is a list of SVG drawing ops
// ([tag, attrs]) on a 32x32 board, so they are testable in node (icons.test.mjs) and
// rendered by buildmenu.js as inline SVG. No image files.

const IRON = '#4a4248', IRON_HI = '#8a8088', GOLD = '#e8b440', GOLD_DK = '#9a6a1a', GOLD_HI = '#fff0a0';
const STONE = '#6a5a50', STONE_DK = '#3a2e28', BLOOD = '#c0283c', MANA = '#6ab0ff';

const rect = (x, y, w, h, fill, extra = {}) => ['rect', { x, y, width: w, height: h, fill, ...extra }];
const circle = (cx, cy, r, fill, extra = {}) => ['circle', { cx, cy, r, fill, ...extra }];
const ellipse = (cx, cy, rx, ry, fill, extra = {}) => ['ellipse', { cx, cy, rx, ry, fill, ...extra }];
const path = (d, fill, extra = {}) => ['path', { d, fill, ...extra }];
const line = (x1, y1, x2, y2, stroke, w = 2) => ['line', { x1, y1, x2, y2, stroke, 'stroke-width': w, 'stroke-linecap': 'round' }];

// A monster pen: a cage of bars, eyes glowing in the dark behind them.
function pen() {
  const ops = [rect(4, 6, 24, 22, '#1a1014', { rx: 2 }), circle(13, 17, 1.8, '#ff4a3a'), circle(19, 17, 1.8, '#ff4a3a'),
    path('M10 22 Q16 25 22 22', 'none', { stroke: '#7a2a2a', 'stroke-width': 1.2 })];
  for (let x = 7; x <= 25; x += 4.5) ops.push(line(x, 7, x, 27, IRON_HI, 1.8));
  ops.push(rect(3, 4, 26, 3.5, IRON, { rx: 1 }), rect(3, 26, 26, 3.5, IRON, { rx: 1 }));
  return ops;
}

// Spikes: a row of steel teeth on a floor plate, one bloodied.
function spikes() {
  const ops = [rect(2, 24, 28, 5, STONE, { rx: 1 }), rect(2, 28, 28, 1.5, STONE_DK)];
  for (let i = 0; i < 5; i++) {
    const x = 3 + i * 5.2, top = i % 2 ? 9 : 5;
    ops.push(path(`M${x} 24 L${x + 2.6} ${top} L${x + 5.2} 24 Z`, '#b8bcc8'));
    ops.push(path(`M${x + 2.6} ${top} L${x + 5.2} 24 L${x + 3.4} 24 Z`, '#6a6e7a'));
  }
  ops.push(path('M15.6 5 L16.6 10 L14.6 10 Z', BLOOD));
  return ops;
}

// Treasure: a heap of gold coins.
function treasure() {
  const ops = [ellipse(16, 26, 13, 3.5, GOLD_DK)];
  const coins = [[8, 22], [14, 23], [20, 22], [25, 23], [11, 18], [17, 18], [22, 18.5], [14, 13.5], [19.5, 14], [16.5, 9.5]];
  for (const [x, y] of coins) ops.push(ellipse(x, y + 1, 4, 2.2, GOLD_DK), ellipse(x, y, 4, 2.2, GOLD), ellipse(x - 0.8, y - 0.6, 1.6, 0.7, GOLD_HI));
  ops.push(path('M25 6 l1 2 l2 1 l-2 1 l-1 2 l-1 -2 l-2 -1 l2 -1 Z', GOLD_HI));
  return ops;
}

// Restock: a small heap with a coin dropping in, a green plus.
function restock() {
  const ops = [ellipse(14, 27, 11, 3, GOLD_DK)];
  for (const [x, y] of [[8, 23], [14, 24], [20, 23], [11, 19], [17, 19.5]]) ops.push(ellipse(x, y + 1, 4, 2.2, GOLD_DK), ellipse(x, y, 4, 2.2, GOLD));
  ops.push(ellipse(14, 9, 3.2, 3.6, GOLD), ellipse(13.2, 8.2, 1.2, 1.4, GOLD_HI), line(14, 13.5, 14, 16, GOLD_HI, 1.2));
  ops.push(rect(24, 4, 3, 10, '#5ad06a', { rx: 1 }), rect(20.5, 7.5, 10, 3, '#5ad06a', { rx: 1 }));
  return ops;
}

// A library: a stack of books, one open on top.
function library() {
  const books = [[4, 22, 24, '#6a2a3a'], [6, 17, 21, '#2a4a6a'], [3, 12, 23, '#3a5a2a']];
  const ops = [];
  for (const [x, y, w, c] of books) {
    ops.push(rect(x, y, w, 5, c, { rx: 1 }), rect(x + w - 3, y + 0.8, 2.2, 3.4, '#e8dcc0'), line(x + 2, y + 2.5, x + w - 6, y + 2.5, GOLD, 0.8));
  }
  ops.push(path('M6 11 Q11 7 16 9 Q21 7 26 11 L16 12 Z', '#f0e6cc'), line(16, 9, 16, 12, '#a09070', 0.8));
  ops.push(circle(24, 5, 1.6, MANA, { opacity: 0.8 }), circle(9, 4, 1, MANA, { opacity: 0.6 }));
  return ops;
}

// A golem forge: an anvil with a glowing ingot.
function golem() {
  return [
    path('M3 10 L25 10 Q29 10 29 13 L20 14 L19 19 L23 26 L9 26 L13 19 L12 14 L6 14 Q3 13 3 10 Z', IRON),
    path('M3 10 L25 10 Q29 10 29 12 L4 12 Z', IRON_HI),
    rect(7, 26, 18, 3, STONE_DK, { rx: 1 }),
    rect(12, 6, 9, 4, '#ff7a2a', { rx: 1 }), rect(13, 6.5, 5, 1.5, '#ffd070'),
    circle(24, 5, 1, '#ffb040'), circle(8, 6, 0.8, '#ffb040'),
  ];
}

// Upgrade: a fat arrow going up, with a sparkle.
function upgrade() {
  return [
    path('M16 3 L28 16 L21 16 L21 29 L11 29 L11 16 L4 16 Z', '#3a8a3a'),
    path('M16 6 L25 15 L19 15 L19 27 L13 27 L13 15 L7 15 Z', '#8bd36a'),
    path('M16 6 L13 9.2 L19 9.2 Z', '#d8ffc0'),
  ];
}

// Sell: a coin with an arrow curling back to you.
function sell() {
  return [
    circle(17, 17, 10, GOLD_DK), circle(16, 16, 10, GOLD), circle(16, 16, 7, 'none', { stroke: GOLD_DK, 'stroke-width': 1.2 }),
    path('M13 12 Q16 10 19 12 Q16 15 13 15 Q10 17 13 20 Q16 22 19 20', 'none', { stroke: GOLD_DK, 'stroke-width': 1.8 }),
    path('M3 9 Q4 2 11 3', 'none', { stroke: '#ff6a4a', 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
    path('M1 6 L3 10.5 L6.5 7 Z', '#ff6a4a'),
  ];
}

// The hand of the keeper: a grabby gauntlet.
function hand() {
  return [
    rect(9, 14, 15, 13, '#c89878', { rx: 4 }),
    rect(9, 5, 3.4, 12, '#d8a888', { rx: 1.7 }), rect(13, 3, 3.4, 13, '#d8a888', { rx: 1.7 }),
    rect(17, 4, 3.4, 12, '#d8a888', { rx: 1.7 }), rect(21, 7, 3.2, 10, '#d8a888', { rx: 1.6 }),
    path('M9 18 Q4 15 5 12 Q7 11 10 15 Z', '#d8a888'),
    rect(9, 25, 15, 4, '#7a4a30', { rx: 1 }), line(12, 20, 20, 20, '#a87858', 0.8),
  ];
}

// Locked: a rune of a question mark in a stone disk.
function unknown() {
  return [
    circle(16, 16, 13, STONE_DK), circle(16, 16, 11, 'none', { stroke: '#5a4a40', 'stroke-width': 1.2, 'stroke-dasharray': '2 2' }),
    path('M11.5 12 Q11.5 7 16 7 Q20.5 7 20.5 11.5 Q20.5 14 17.5 15.5 Q16 16.5 16 19', 'none', { stroke: '#9a8ac8', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    circle(16, 23.5, 1.7, '#9a8ac8'),
  ];
}

const ICONS = { pen, spikes, treasure, restock, library, golem, upgrade, sell, hand, unknown };

// iconOps: the drawing ops for a tool's icon (an unknown id gets the locked rune).
export function iconOps(id) {
  return (ICONS[id] || unknown)();
}

export const ICON_IDS = Object.keys(ICONS);
