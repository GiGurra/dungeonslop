// What the HUD says about a hero: a short status for the hero list and the lines of
// the hover card. Pure: a hero snapshot (and the store, for the room it is after) in.

const ROOM_WORDS = { pen: 'the monster pen', spikes: 'the spikes', treasure: 'the treasure', library: 'the library', golem: 'the golem forge' };

// target: the room the hero is heading for or attempting ('' when none).
function target(h, store) {
  if (!store?.cur || !(h.target >= 0)) return '';
  const w = store.cur.w;
  const t = store.tile(h.target % w, Math.floor(h.target / w));
  return t && ROOM_WORDS[t.room] ? ROOM_WORDS[t.room] : '';
}

// moodWord: -5..5 as a face and a word.
export function moodWord(m) {
  if (m >= 3) return '😀 thrilled';
  if (m >= 1) return '🙂 content';
  if (m > -1) return '😐 so-so';
  if (m > -3) return '😟 uneasy';
  return '😫 miserable';
}

// heroStatus: a few words on what the hero is doing.
export function heroStatus(h, store) {
  const room = target(h, store);
  switch (h.state) {
    case 'seeking': return room ? `off to ${room}` : 'looking for trouble';
    case 'attempting': return room ? `in ${room}` : 'in a fight';
    case 'leaving': return 'heading home';
    case 'town': return 'in town, bragging';
    case 'carried': return 'in your hand';
    case 'dead': return 'dead';
    case 'gone': return 'gone for good';
  }
  return h.state;
}

// heroCard: the hover card: {title, lines}.
export function heroCard(h, store) {
  const lines = [heroStatus(h, store)];
  if (h.state !== 'dead' && h.state !== 'gone') {
    lines.push(`HP ${h.hp}/${h.maxHp} · XP ${h.xp}/${h.next}`);
    lines.push(`dares rooms up to L${h.reach} · ${moodWord(h.mood)}`);
  }
  if (h.gold) lines.push(`carrying ${h.gold} gold`);
  return { title: `${h.name}, level ${h.lvl}`, lines };
}
