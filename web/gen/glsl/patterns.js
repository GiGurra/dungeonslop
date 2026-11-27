// Reusable 2D patterns for materials (from counterslop's gen/glsl/patterns.js, trimmed).
export const PATTERNS = `
// 1 on grid lines (integer crossings of x), antialiased; w is the half width in x units.
float gridLine(float x, float w){ float d = abs(fract(x - 0.5) - 0.5); float fw = fwidth(x); return 1.0 - smoothstep(w - fw, w + fw, d); }
float tiles(vec2 uv, float size, float w){ return max(gridLine(uv.x/size, w), gridLine(uv.y/size, w)); }
// Running-bond bricks. Returns (mortar mask, per-brick random 0..1).
vec2 bricks(vec2 uv, vec2 brick, float mortarU, float mortarV){
  float row = floor(uv.y / brick.y);
  float u = uv.x / brick.x + mod(row, 2.0)*0.5;
  float mortar = max(gridLine(u, mortarU), gridLine(uv.y/brick.y, mortarV));
  return vec2(mortar, hash(vec2(floor(u), row)));
}
// Diagonal stripes, 0/1, 'freq' stripes per unit.
float stripes(vec2 uv, float freq){ return step(0.5, fract((uv.x + uv.y) * freq)); }
// Cellular noise: (distance to the nearest feature point, its random id).
vec2 cells(vec2 p){
  vec2 i = floor(p), f = fract(p); float d = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 o = vec2(hash(i + g), hash(i + g + 17.3));
    float e = length(g + o - f);
    if (e < d) { d = e; id = hash(i + g + 41.7); }
  }
  return vec2(d, id);
}
// Ridged noise: thin bright lines where the noise crosses 0.5 (veins, cracks).
float ridge(vec2 p, float w){ return 1.0 - smoothstep(0.0, w, abs(noise(p) - 0.5)); }
`;
