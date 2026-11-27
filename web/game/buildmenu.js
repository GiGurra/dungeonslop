// The build menu: the keeper's panel along the bottom. Tabs (Rooms, Traps, Actions),
// a card per tool (icon drawn from code, name, key, mana cost, max room level), locked
// rooms as '???' until a relic, and a hover card with the numbers. What it shows comes
// from buildcards.js (pure); this only draws it.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import htm from 'htm';
import { TOOLS } from './tools.js';
import { TABS, openTab, cards, cardInfo, slots } from './buildcards.js';
import { iconOps } from './icons.js';
import { heldSummary } from './herotext.js';

const html = htm.bind(h);

export function Icon({ id }) {
  return html`<svg class="icon" viewBox="0 0 32 32" aria-hidden="true">${iconOps(id).map(([tag, a]) => h(tag, a))}</svg>`;
}

export function BuildMenu({ store, ui, hover = null }) { // hover: a card shown hovered (web/dev/menu.html)
  const [hov, setHov] = useState(hover); // {id, x}: the card under the mouse, its center
  const s = store.cur;
  const tab = openTab(ui);
  const list = tab === 'closed' ? [] : cards(TOOLS, s, ui, tab);
  const enter = (id) => (ev) => {
    const el = ev.currentTarget;
    setHov({ id, x: el.offsetLeft + el.offsetWidth / 2 });
  };
  const leave = () => setHov(null);
  const hovCard = hov && list.find((c) => c.id === hov.id);
  const info = hovCard && cardInfo(hovCard.tool, s, hovCard.slotKey);
  const pickTab = (id) => { ui.menuTab = id; setHov(null); ui.changed(); };
  const held = heldSummary(store);
  return html`
    <div class=${'buildmenu' + (tab === 'closed' ? ' closed' : '')}>
      <${HandSlot} held=${held} />
      ${info && html`
        <div class="cardtip panel" style=${{ left: `${hov.x}px` }}>
          <b>${info.title}</b>
          <div class="hint">${info.hint}</div>
          ${info.stats.length > 0 && html`<table>${info.stats.map(([k, v]) => html`<tr><th>${k}</th><td>${v}</td></tr>`)}</table>`}
          ${info.note && html`<div class="note">${info.note}</div>`}
        </div>`}
      <div class="tabs">
        ${TABS.map((t) => html`
          <button class=${tab === t.id ? 'on' : ''} data-action=${`tab:${t.id}`} onClick=${() => pickTab(t.id)}>${t.label}</button>`)}
        <span class="bhint" title="B: next tab, then closed (Shift+B: back)">B</span>
      </div>
      ${tab !== 'closed' && html`<div class="tools">
        ${list.map(({ tool: t, ...c }) => (c.locked
          ? html`
            <div class="card locked" onMouseEnter=${enter(c.id)} onMouseLeave=${leave}>
              <span class="key">${c.slotKey}</span>
              <${Icon} id="unknown" />
              <span class="name">???</span>
            </div>`
          : html`
            <button class=${'card' + (c.selected ? ' on' : '') + (c.affordable ? '' : ' poor')}
              data-action=${`toolbar:${t.id}`} onClick=${() => ui.setTool(t.id)}
              onMouseEnter=${enter(c.id)} onMouseLeave=${leave}>
              <span class="key">${c.slotKey}</span>
              ${c.maxLevel > 0 && html`<span class="lvl" title="rooms go up to this level">L${c.maxLevel}</span>`}
              <${Icon} id=${c.id} />
              <span class="name">${t.label}</span>
              ${c.cost > 0 && html`<span class="cost">${c.cost}</span>`}
            </button>`))}
        ${Array.from({ length: slots(TOOLS) - list.length }, () => html`<div class="card empty"></div>`)}
      </div>`}
    </div>`;
}

// HandSlot: what the hand holds (snapshot.held), by the build menu's left side.
function HandSlot({ held }) {
  const MAX = 3;
  return html`
    <div class=${'handslot' + (held.count ? '' : ' empty')} title="the hand: right click drops, last picked first">
      <div class="hicon"><${Icon} id="hand" />${held.count > 0 && html`<span class="count">${held.count}</span>`}</div>
      <div class="held">
        ${held.count === 0 && html`<span class="dim">empty hand</span>`}
        ${held.gremlins > 0 && html`<div>${held.gremlins}× gremlin</div>`}
        ${held.heroes.slice(0, MAX).map((n) => html`<div class="hero">${n}</div>`)}
        ${held.heroes.length > MAX && html`<div class="dim">+${held.heroes.length - MAX} more</div>`}
        ${held.count > 0 && html`<div class="next">next: ${held.next}</div>`}
      </div>
    </div>`;
}
