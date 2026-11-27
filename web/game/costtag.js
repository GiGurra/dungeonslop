// The drag-build cost label: a small panel by the cursor while a room is dragged out
// (buildpreview.js says what). Plain DOM, updated from the frame loop (main.js).
import { costLabel } from './buildpreview.js';

export function createCostTag(parent) {
  const el = document.createElement('div');
  el.className = 'costtag panel';
  el.hidden = true;
  parent.appendChild(el);
  let last = '';
  // update shows plan's label at viewport px (x, y), or hides it (plan null).
  return function update(plan, x, y) {
    const l = costLabel(plan);
    if (!l) { el.hidden = true; last = ''; return; }
    const key = l.cls + l.tiles + l.cost + l.need;
    if (key !== last) {
      el.className = `costtag panel ${l.cls}`;
      el.replaceChildren();
      const tiles = document.createElement('span');
      tiles.textContent = l.tiles;
      el.appendChild(tiles);
      if (l.cost) {
        const c = document.createElement(l.cls === 'poor' ? 's' : 'b');
        c.textContent = `◆ ${l.cost}`;
        el.appendChild(c);
      }
      if (l.need) {
        const n = document.createElement('em');
        n.textContent = l.need;
        el.appendChild(n);
      }
      last = key;
    }
    el.hidden = false;
    el.style.transform = `translate(${Math.round(x + 18)}px, ${Math.round(y + 14)}px)`;
  };
}
