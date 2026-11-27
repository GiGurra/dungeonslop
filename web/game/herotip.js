// The hover card: a small panel by the mouse saying who the hero under it is. Plain
// DOM, updated from the frame loop (game/main.js); its text comes from herotext.js.
import { heroCard } from './herotext.js';

export function createTip(parent) {
  const el = document.createElement('div');
  el.className = 'herotip panel';
  el.hidden = true;
  parent.appendChild(el);
  let last = '';
  // update shows hero h's card at viewport px (x, y), or hides it (h null).
  return function update(h, store, x, y) {
    if (!h) { el.hidden = true; last = ''; return; }
    const c = heroCard(h, store);
    const key = c.title + c.lines.join('|');
    if (key !== last) {
      el.replaceChildren();
      const b = document.createElement('b');
      b.textContent = c.title;
      el.appendChild(b);
      for (const l of c.lines) { const d = document.createElement('div'); d.textContent = l; el.appendChild(d); }
      last = key;
    }
    el.hidden = false;
    const w = el.offsetWidth, ht = el.offsetHeight;
    const left = x + 18 + w > window.innerWidth ? x - 18 - w : x + 18;
    el.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(4, y - ht - 12))}px)`;
  };
}
