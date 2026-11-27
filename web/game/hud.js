// The HUD: mana and reputation, the tool bar, the hero list, the event log.
import { h, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import htm from 'htm';
import { heroStatus, describe } from './herotext.js';

export { describe };
import { BuildMenu } from './buildmenu.js';
import { helpRows } from './help.js';
import { SPEEDS } from './actions.js';

const html = htm.bind(h);

function Hud({ store, ui }) {
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((n) => n + 1);
    store.listeners.add(f);
    ui.listeners.add(f);
    f(); // effects run after a frame: a snapshot may have come in since the first render
    return () => { store.listeners.delete(f); ui.listeners.delete(f); };
  }, []);
  const toggleHelp = () => { ui.help = !ui.help; ui.changed(); };
  const s = store.cur;
  if (!s) return html`<div class="top panel">Waking the dungeon…</div>`;
  const name = (id) => s.heroes.find((x) => x.id === id)?.name || 'Someone';
  const lines = store.log.map((e) => ({ t: e.t, text: describe(e, name) })).filter((l) => l.text).slice(-12);
  const repWord = s.rep > 800 ? 'beloved' : s.rep > 600 ? 'popular' : s.rep > 400 ? 'known' : s.rep > 200 ? 'dodgy' : 'a death trap';
  return html`
    <div class="top panel">
      <span>Mana <b>${s.mana}</b></span>
      <span>Reputation ${s.rep} (${repWord})</span>
      <span>Visits ${s.stats.visits} · Deaths ${s.stats.deaths}</span>
      <span title="dig deeper for relics: each one lets rooms go higher">Relics ${s.found.length} · rooms up to L${s.maxLevel}</span>
      <span>
        ${SPEEDS.map((v) => html`<button class=${s.speed === v ? 'on' : ''} data-action=${`speed:${v}`} onClick=${() => ui.setSpeed(v)}>${v ? v + 'x' : '❚❚'}</button>`)}
      </span>
      <button class=${'helpbtn' + (ui.help ? ' on' : '')} title="controls" data-action="button:help" onClick=${toggleHelp}>?</button>
    </div>
    ${ui.help && html`
      <div class="help panel">
        <b>How to keep a dungeon</b>
        <table>${helpRows().map(([title, rows]) => html`
          <tr><td colspan="2"><h3>${title}</h3></td></tr>
          ${rows.map(([k, what]) => html`<tr><th>${k}</th><td>${what}</td></tr>`)}`)}
        </table>
        <button data-action="button:help" onClick=${toggleHelp}>Got it</button>
      </div>`}
    <div class="heroes panel">
      ${s.heroes.length === 0 && html`<div class="hint">No heroes yet. They'll come.</div>`}
      ${s.heroes.map((x) => html`
        <div class=${'hero ' + x.state + (ui.hover === x.id ? ' hover' : '')}>
          <span>${x.name}</span>
          ${x.state === 'dead'
            ? html`<button title="bring them back (they'll remember)" data-action="button:resurrect" onClick=${() => ui.send({ t: 'cmd', cmd: { t: 'resurrect', id: x.id } })}>Resurrect ${50 * x.lvl}</button>`
            : html`<span title=${`dares rooms up to L${x.reach}`}>L${x.lvl} ${x.state === 'gone' ? '☠' : `${x.hp}/${x.maxHp}`}</span>`}
          <small class="status">${heroStatus(x, store)}</small>
        </div>`)}
    </div>
    ${s.found.length > (ui.relicsSeen || 0) && html`
      <div class="relic panel">
        <b>${s.found[s.found.length - 1].name}</b>
        <p>${s.found[s.found.length - 1].lore}</p>
        ${s.found[s.found.length - 1].unlock && html`<p class="hint">Unlocked: ${s.found[s.found.length - 1].unlock}. Rooms now go up to level ${s.maxLevel}.</p>`}
        <button data-action="button:relics" onClick=${() => { ui.relicsSeen = s.found.length; ui.changed(); }}>Hmm.</button>
      </div>`}
    ${lines.length > 0 && html`<div class="log panel">${lines.map((l) => html`<div class=${l.t}>${l.text}</div>`)}</div>`}
    <${BuildMenu} store=${store} ui=${ui} />`;
}

export function mountHud(el, store, ui) {
  render(html`<${Hud} store=${store} ui=${ui} />`, el);
}
