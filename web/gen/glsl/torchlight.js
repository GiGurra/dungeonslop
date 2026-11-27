// Dungeon lighting: a dim warm ambient, a faint cold fill from above, and up to
// MAX_LIGHTS point lights (torches, the heart, the portal, the keeper's hand), with a
// flicker each light seeds from its own position. Distance fog into the dark.
export const MAX_LIGHTS = 32;

export const TORCHLIGHT = `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform vec4 uLightPos[MAX_LIGHTS]; // xyz, w: radius
uniform vec4 uLightCol[MAX_LIGHTS]; // rgb, w: flicker amount 0..1
uniform int uLightN;
uniform vec3 uEye; uniform float uTime; uniform vec3 uFocus; // the ground point looked at
vec3 torchLight(vec3 col, vec3 world, vec3 n, float ao){
  vec3 amb = mix(vec3(0.06, 0.05, 0.06), vec3(0.13, 0.11, 0.10), n.y*0.5 + 0.5);
  vec3 sum = amb * ao + vec3(0.09, 0.09, 0.11) * max(n.y, 0.0) * ao; // a cold glow from above: tops read
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightN) break;
    vec3 L = uLightPos[i].xyz - world; float d = length(L); float r = uLightPos[i].w;
    if (d > r) continue;
    L /= d;
    float seed = dot(uLightPos[i].xyz, vec3(1.7, 3.1, 2.3));
    float fl = 1.0 - uLightCol[i].w * (0.5 + 0.5*sin(uTime*9.0 + seed) * sin(uTime*5.3 + seed*1.7));
    float fall = 1.0 - smoothstep(0.0, r, d); fall *= fall;
    float diff = max(dot(n, L), 0.0) * 0.85 + 0.15;
    sum += uLightCol[i].rgb * diff * fall * fl * mix(1.0, ao, 0.6);
  }
  return col * sum;
}
// Darkness creeps in away from the place looked at, and with distance from the eye.
vec3 gloom(vec3 c, vec3 world){
  float d = length(world.xz - uFocus.xz);
  float k = exp(-max(0.0, length(world - uEye) - 14.0) * 0.035) * (1.0 - smoothstep(14.0, 34.0, d) * 0.7);
  return c * k;
}
`;
