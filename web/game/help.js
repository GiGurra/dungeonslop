// The controls help (the HUD's '?' panel): what every mouse button and key does.
// Pure data (help.test.mjs checks it covers every tool key and bound key).
import { TOOLS } from './tools.js';

const toolKeys = () => TOOLS.map((t) => t.key).sort((a, b) => (a === '0') - (b === '0') || a.localeCompare(b)).join('/');

// HELP: sections of [keys, what] rows.
export function helpRows() {
  return [
    ['Mouse', [
      ['left click a hero or gremlin', 'pick it up (the hand holds a stack)'],
      ['left click / drag on rock', 'mark it for digging (starting on a marked tile unmarks)'],
      ['right click', 'drop what you hold, last picked first'],
      ['right click, empty hand', 'slap the unit under the cursor'],
      ['left drag with a room', 'build it (the cost shows as you drag)'],
      ['middle drag', 'pan'],
      ['middle click', 'reset the camera over the Heart'],
      ['wheel', 'zoom'],
      ['screen edge', 'pan that way'],
    ]],
    ['Keys', [
      ['W A S D / arrows', 'move the camera'],
      ['Q / E', 'rotate'],
      ['Home', 'reset the camera'],
      [toolKeys(), 'pick a tool (1: the Hand)'],
      ['Escape', 'back to the Hand'],
      ['Space', 'pause / play'],
      ['M', 'mute'],
    ]],
  ];
}
