// Assemble GLSL from chunks: a tiny #include by concatenation, no build step.
import { NOISE } from './noise.js';
import { PATTERNS } from './patterns.js';
import { TORCHLIGHT } from './torchlight.js';

export { NOISE, PATTERNS, TORCHLIGHT };

// Fragment shader prelude shared by every lit shader.
export const prelude = () => `#version 300 es
precision highp float;
${NOISE}
${PATTERNS}
${TORCHLIGHT}`;
