// The UI action registry: every way a player acts on the game. A full cmd/sim run
// fails when one has no passing scenario that performed it with real input (or an
// exemption with a reason in sim/registry-exempt.json). The HUD's controls carry
// data-action="<id>"; testapi.js records what real input reaches (TESTING.md).
import { TOOLS } from './tools.js';
import { TABS } from './buildcards.js';

export const SPEEDS = [0, 1, 2, 4]; // the HUD's speed buttons (0: pause)
export const SPEED_KEY = ' '; // toggles pause
export const MUTE_KEY = 'm';
// The camera keys (main.js feeds held keys to view.nudge): move, turn.
export const CAMERA_KEYS = ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'q', 'e'];
// HUD controls that are not per tool or speed.
export const CONTROLS = ['button:resurrect', 'button:relics', 'button:mute', 'input:volume'];

// keyName is a key event's key as the registry names it (letters lower case, Space).
export const keyName = (k) => (k === ' ' ? 'Space' : k.length === 1 ? k.toLowerCase() : k);

export const BOUND_KEYS = [...TOOLS.map((t) => t.key), SPEED_KEY, MUTE_KEY, ...CAMERA_KEYS];

// actionList: every action id. use:<tool> is the tool used on the map (a click or
// drag with it); toolbar:<tool> its button; key:<k> a key bind; speed:<n> a speed
// button; mouse:pan, mouse:zoom and mouse:edge (the pointer at the view's edge) the
// camera's mouse controls; tab:<id> a build menu tab.
export function actionList() {
  return [
    ...TOOLS.flatMap((t) => [`use:${t.id}`, `toolbar:${t.id}`]),
    ...BOUND_KEYS.map((k) => `key:${keyName(k)}`),
    ...SPEEDS.map((v) => `speed:${v}`),
    ...CONTROLS,
    ...TABS.map((t) => `tab:${t.id}`),
    'mouse:pan', 'mouse:zoom', 'mouse:edge',
  ];
}
