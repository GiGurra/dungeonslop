// The dungeon's tile materials: one GLSL function per material id, all procedural
// (seeded noise per tile, no textures). Called by the tile shader (game/render3d.js)
// with the shaded point, its normal, the cell and the per-tile attributes.
//   attr.x: marked for digging (0/1), attr.y: room level, attr.z: dig progress 0..1
export const MAT = { bedrock: 0, rock: 1, floor: 2, pen: 3, spikes: 4, treasure: 5, heart: 6, portal: 7 };

// matOf maps a decoded tile (game/tiles.js) to its material id.
export function matOf(t) {
  if (t.room && t.room !== 'none') return MAT[t.room];
  return MAT[t.kind] ?? MAT.rock;
}

export const TILE_GLSL = `
// Face coordinates: tops use xz, x-facing sides zy, z-facing sides xy.
vec2 faceUV(vec3 w, vec3 n){ return abs(n.y) > 0.5 ? w.xz : abs(n.x) > 0.5 ? w.zy : w.xy; }

vec3 dirt(vec2 p, float seed){
  float f = fbm(p*3.0 + seed*13.0);
  vec3 c = mix(vec3(0.26, 0.17, 0.10), vec3(0.42, 0.29, 0.17), f);
  vec2 pb = cells(p*5.0 + seed*7.0);
  float pebble = 1.0 - smoothstep(0.18, 0.26, pb.x);
  c = mix(c, vec3(0.45, 0.38, 0.30) * (0.7 + 0.5*pb.y), pebble * step(0.7, pb.y));
  return c;
}

vec3 rockMat(vec3 w, vec3 n, vec2 cell, bool bed){
  vec2 p = faceUV(w, n);
  float seed = hash(cell + 3.7);
  float f = fbm(p*2.2 + seed*9.0);
  vec3 c = bed ? mix(vec3(0.06, 0.06, 0.08), vec3(0.15, 0.14, 0.17), f)
               : mix(vec3(0.24, 0.19, 0.16), vec3(0.42, 0.34, 0.27), f);
  // strata on the sides, veins everywhere
  if (abs(n.y) < 0.5) c *= 0.82 + 0.18*sin(w.y*21.0 + fbm(p*3.0)*4.0);
  float vein = ridge(p*1.6 + seed*5.0, 0.035);
  c = mix(c, bed ? vec3(0.25, 0.3, 0.45) : vec3(0.62, 0.45, 0.25), vein * (bed ? 0.5 : 0.6));
  // a rare glint of ore
  vec2 g = cells(p*6.0 + seed*3.0);
  if (!bed && g.y > 0.94) c = mix(c, vec3(1.0, 0.8, 0.3), (1.0 - smoothstep(0.05, 0.12, g.x)) * 0.8);
  // block tops: a bevel so each block reads
  if (n.y > 0.5) {
    vec2 e = abs(fract(w.xz) - 0.5);
    c *= 1.0 - 0.35*smoothstep(0.40, 0.5, max(e.x, e.y));
  }
  return c;
}

vec3 straw(vec2 p, float seed){
  vec3 c = dirt(p, seed) * 0.8;
  for (int i = 0; i < 3; i++) {
    float a = hash(vec2(float(i), seed)) * 3.14;
    vec2 d = vec2(cos(a), sin(a));
    float s = noise(vec2(dot(p, d)*3.0, dot(p, vec2(-d.y, d.x))*38.0) + float(i)*11.0);
    c = mix(c, vec3(0.78, 0.64, 0.28) * (0.6 + 0.5*s), smoothstep(0.55, 0.75, s));
  }
  return c;
}

vec3 metal(vec2 p, vec2 cell){
  vec2 q = fract(p);
  float f = fbm(p*8.0);
  vec3 c = mix(vec3(0.22, 0.23, 0.25), vec3(0.36, 0.37, 0.40), f);
  c *= 1.0 - 0.5*tiles(p, 0.5, 0.02);
  float rivet = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 r = vec2(i < 2 ? 0.08 : 0.42, mod(float(i), 2.0) < 1.0 ? 0.08 : 0.42);
    rivet = max(rivet, 1.0 - smoothstep(0.02, 0.035, length(mod(q, 0.5) - r)));
  }
  c = mix(c, vec3(0.6, 0.6, 0.65), rivet);
  // rust stains
  c = mix(c, vec3(0.35, 0.16, 0.08), smoothstep(0.55, 0.8, fbm(p*1.5 + hash(cell)*5.0)) * 0.6);
  return c;
}

vec3 treasureFloor(vec2 p){
  vec2 b = bricks(p*2.0, vec2(1.0, 0.5), 0.05, 0.08);
  vec3 c = mix(vec3(0.42, 0.10, 0.10), vec3(0.55, 0.16, 0.12), b.y);
  c *= 0.85 + 0.3*fbm(p*6.0);
  c = mix(c, vec3(0.55, 0.42, 0.15), b.x);
  return c;
}

vec3 fleshFloor(vec2 p, float t){
  float beat = pow(max(0.0, sin(t*3.0)), 8.0);
  float v = ridge(p*2.0 + vec2(0.0, t*0.1), 0.08);
  vec3 c = mix(vec3(0.25, 0.05, 0.07), vec3(0.4, 0.08, 0.1), fbm(p*3.0));
  return c + vec3(0.9, 0.15, 0.2) * v * (0.35 + 0.5*beat);
}

vec3 portalFloor(vec2 p, vec2 cell, float t){
  vec2 q = p - cell - 0.5;
  float r = length(q), a = atan(q.y, q.x);
  vec3 c = mix(vec3(0.12, 0.12, 0.16), vec3(0.22, 0.22, 0.28), fbm(p*4.0));
  float ring = 1.0 - smoothstep(0.02, 0.05, abs(r - 0.38));
  float runes = step(0.5, fract(a*3.0/3.14159 + t*0.2)) * (1.0 - smoothstep(0.01, 0.04, abs(r - 0.3)));
  gEmit = max(ring, runes*0.7);
  return mix(c, vec3(0.4, 0.75, 1.3), gEmit);
}

// The level shown as little brass studs along a room tile's top-left edge.
float levelStuds(vec2 q, float level){
  float m = 0.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= level - 1.0) break;
    m = max(m, 1.0 - smoothstep(0.03, 0.045, length(q - vec2(0.12 + float(i)*0.12, 0.1))));
  }
  return m;
}

vec3 tileShade(int mat, vec3 w, vec3 n, vec2 cell, vec3 attr){
  vec2 p = faceUV(w, n);
  float seed = hash(cell);
  vec3 c;
  if (mat == ${MAT.bedrock}) c = rockMat(w, n, cell, true);
  else if (mat == ${MAT.rock}) c = rockMat(w, n, cell, false);
  else if (mat == ${MAT.pen}) c = straw(p, seed);
  else if (mat == ${MAT.spikes}) c = metal(p, cell);
  else if (mat == ${MAT.treasure}) c = treasureFloor(p);
  else if (mat == ${MAT.heart}) c = fleshFloor(p, uTime);
  else if (mat == ${MAT.portal}) c = portalFloor(p, cell, uTime);
  else c = dirt(p, seed);
  // floor tiles: faint seams
  if (n.y > 0.5 && mat >= ${MAT.floor}) c *= 1.0 - 0.25*tiles(w.xz, 1.0, 0.012);
  if (n.y > 0.5 && attr.y > 1.0) c = mix(c, vec3(1.0, 0.8, 0.35), levelStuds(fract(w.xz), attr.y));
  // being dug: cracks spread with the progress
  if (attr.z > 0.0) {
    float cr = ridge(p*3.0 + seed*7.0, 0.02 + 0.06*attr.z) * step(noise(p*2.0), attr.z*1.2);
    c *= 1.0 - 0.8*cr;
  }
  // marked for digging: gold hazard stripes that pulse
  if (attr.x > 0.5) {
    float pulse = 0.5 + 0.5*sin(uTime*4.0);
    float st = stripes(p, 2.5);
    c = mix(c, vec3(1.0, 0.75, 0.2), (0.18 + 0.2*pulse) * (0.4 + 0.6*st));
    gEmit = max(gEmit, 0.12 + 0.12*pulse);
  }
  return c;
}
`;
