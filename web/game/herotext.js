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

// describe turns an event into a log line (null: not worth a line). heroName(id)
// names a hero; pickup, drop and slap without e.hero are about a gremlin (e.n its id).
export function describe(e, heroName) {
  const n = heroName(e.hero);
  switch (e.t) {
    case 'arrive': return `${n} arrives, full of hope.`;
    case 'complete': return `${n} beat a challenge (+${e.n} XP, +${e.n} mana).`;
    case 'flee': return `${n} flees, sobbing (+${e.n} XP).`;
    case 'death': return `${n} died. The surface will hear of this.`;
    case 'leave': return `${n} heads home to brag.`;
    case 'levelup': return `${n} is now level ${e.n}!`;
    case 'loot': return `${n} found treasure. Delighted.`;
    case 'pickup': return e.hero ? `You grab ${n}. "Hey!"` : 'You grab a gremlin.';
    case 'drop': return e.hero ? `You put ${n} down. "Rude."` : 'You put a gremlin down. It gets back to work.';
    case 'slap': return e.hero ? `You slap ${n}. They hurry along, offended.` : 'You slap a gremlin. It works faster, resentfully.';
    case 'sulk': return 'The gremlin sulks.';
    case 'resurrect': return `${n} is pulled back from the brink (-${e.n} mana). They'll remember.`;
    case 'gone': return `${n} is gone for good.`;
    case 'vein': return `A gold vein! +${e.n} mana.`;
    case 'artifact': return `The gremlins dug up something: ${e.msg}.`;
    case 'error': return e.msg;
  }
  return null;
}

const GREMLIN_STATE = { idle: 'idle, scratching itself', walking: 'off to the rock', digging: 'digging', carried: 'in your hand', sulking: 'sulking: no work from this one' };

// gremlinCard: a gremlin's hover card: {title, lines}.
export function gremlinCard(m, store) {
  let what = GREMLIN_STATE[m.state] || m.state;
  if (m.state === 'digging' && m.face && m.face.x >= 0) {
    const t = store?.tile(m.face.x, m.face.y);
    what = `digging ${t?.kind === 'gold' ? 'a gold vein' : 'rock'} at ${m.face.x},${m.face.y}`;
  }
  const lines = [what, `HP ${m.hp}/${m.maxHp}`];
  if (m.hasted) lines.push('slapped: working double time');
  return { title: `Gremlin #${m.id}`, lines };
}

// unitCard: the hover card for hero or gremlin id (null: no such unit).
export function unitCard(id, store) {
  const h = store?.hero(id);
  if (h) return heroCard(h, store);
  const m = store?.cur?.minions?.find((x) => x.id === id);
  return m ? gremlinCard(m, store) : null;
}

// heldSummary: what the hand holds (snapshot.held, bottom first): {count, gremlins,
// heroes: [names, last picked first], next: what a drop releases ('a gremlin' or a name)}.
export function heldSummary(store) {
  const s = store?.cur;
  const held = s?.held || [];
  let gremlins = 0;
  const heroes = [];
  for (let i = held.length - 1; i >= 0; i--) {
    const h = store.hero(held[i]);
    if (h) heroes.push(h.name);
    else gremlins++;
  }
  const top = held[held.length - 1];
  const next = top ? store.hero(top)?.name || 'a gremlin' : '';
  return { count: held.length, gremlins, heroes, next };
}
