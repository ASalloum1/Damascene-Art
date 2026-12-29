const heightField = `
uniform sampler2D uField;
uniform float uFieldMax;
float field(vec2 p) { return texture(uField, p * .5 + .5).r * uFieldMax; }
// How much of the light (from the back left) the raised rods take away at a point.
float shade(vec2 p, float level) {
  float dark = 0.;
  for (int i = 1; i <= 9; i++) {
    float d = float(i) * .02;
    vec2 q = p + vec2(-.62, -.78) * d;
    if (abs(q.x) > 1. || abs(q.y) > 1.) break;
    dark = max(dark, smoothstep(0., .05, field(q) - level - d * .95));
  }
  float around = 0.;
  around += field(p + vec2(.018, 0.)) + field(p - vec2(.018, 0.)) + field(p + vec2(0., .018)) + field(p - vec2(0., .018));
  float pit = clamp((around * .25 - level) * 6., 0., 1.);
  return dark * .5 + pit * .22;
}`

export const boxVertex = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aUv;
uniform mat4 uCamera;
out vec3 vUv; out vec3 vWorld;
void main() { vUv = aUv; vWorld = aPosition; gl_Position = uCamera * vec4(aPosition, 1.); }`

export const boxFragment = `#version 300 es
precision highp float;
uniform sampler2D uPhoto; uniform float uTop;
in vec3 vUv; in vec3 vWorld; out vec4 colour;
${heightField}
void main() {
  vec4 photo = texture(uPhoto, vUv.xy / vUv.z);
  if (photo.a < .02) discard;
  float dark = uTop > .5 ? shade(vWorld.xy, 0.) : 0.;
  colour = vec4(photo.rgb * (1. - dark), photo.a);
}`

export const rodVertex = `#version 300 es
layout(location=0) in vec2 aRest;    // where the point lies on the lid
layout(location=1) in vec2 aCentre;  // centre of its rod
layout(location=2) in vec2 aNormal;  // wall direction, zero on the cap
layout(location=3) in vec3 aKind;    // rod index, 1 at the top, 1 for shell
uniform mat4 uCamera; uniform sampler2D uHeights; uniform float uColumn;
out vec2 vRest; out vec2 vInner; out vec3 vLight; out float vLevel; out float vRise;
void main() {
  int id = int(aKind.x);
  vec2 rod = texelFetch(uHeights, ivec2(id % 64, id / 64), 0).rg; // height, 1 inside the star
  float ground = rod.g * uColumn;
  float level = ground + (aKind.y > .5 ? rod.r : 0.);
  bool wall = dot(aNormal, aNormal) > 0.;
  vRest = aRest;
  vInner = mix(aRest, aCentre, wall ? .16 : 0.);
  vRise = rod.r;
  vLevel = level;
  // x: 1 on a wall, y: how directly the wall faces the light, z: shell
  vLight = vec3(wall ? 1. : 0., dot(aNormal, normalize(vec2(-.62, -.5))), aKind.z);
  gl_Position = uCamera * vec4(aRest, -level, 1.);
  if (rod.r < .0015) gl_Position = vec4(2., 2., 2., 1.); // flush: the photograph itself shows
}`

export const rodFragment = `#version 300 es
precision highp float;
uniform sampler2D uPhoto; uniform mat3 uLidToTexture; uniform vec2 uTilt;
in vec2 vRest; in vec2 vInner; in vec3 vLight; in float vLevel; in float vRise; out vec4 colour;
${heightField}
void main() {
  vec3 uv = uLidToTexture * vec3(vInner, 1.);
  vec3 photo = texture(uPhoto, uv.xy / uv.z).rgb;
  if (vLight.x > .5) {
    float facing = .62 + .3 * vLight.y;
    photo *= facing * (1. - shade(vRest, vLevel) * .7);
    photo *= mix(.5, 1., smoothstep(0., max(vRise, .02), vLevel));
  } else {
    float lift = min(vRise, .3);
    photo *= (1. + lift * .55) * (1. - shade(vRest, vLevel + .004));
    if (vLight.z > .5) {
      // shell answers the angle: a soft sweep that is zero while the piece lies flat
      float sweep = sin(dot(vRest, vec2(9., 5.)) + uTilt.x * 14. + vRise * 22.);
      photo += (vec3(.16, .11, .2) + .1 * vec3(sweep, sin(sweep * 2.), -sweep)) * smoothstep(0., .12, vRise) * (.5 + .5 * sweep);
    }
  }
  colour = vec4(photo, 1.);
}`

export const columnVertex = `#version 300 es
layout(location=0) in vec2 aRest;
layout(location=1) in vec2 aNormal;
layout(location=2) in float aTop;
uniform mat4 uCamera; uniform mat4 uModel; uniform float uLength; uniform vec2 uStar;
out vec2 vRest; out vec2 vNormal; out float vAlong;
void main() {
  vRest = aRest; vNormal = aNormal; vAlong = aTop * uLength;
  vec4 p = uModel * vec4(aRest - uStar, -aTop * uLength, 1.);
  gl_Position = uCamera * p;
}`

export const columnFragment = `#version 300 es
precision highp float;
uniform sampler2D uPhoto; uniform mat3 uLidToTexture; uniform vec2 uStar; uniform float uLength; uniform float uSaw; uniform float uSawAt;
in vec2 vRest; in vec2 vNormal; in float vAlong; out vec4 colour;
void main() {
  bool wall = dot(vNormal, vNormal) > .1;
  vec2 at = wall ? mix(vRest, uStar, .1) : vRest;
  vec3 uv = uLidToTexture * vec3(at, 1.);
  vec3 photo = texture(uPhoto, uv.xy / uv.z).rgb;
  if (wall) {
    photo *= .66 + .3 * dot(normalize(vNormal), normalize(vec2(-.62, -.5)));
    photo *= mix(.55, 1., smoothstep(0., .12, vAlong));
    float line = exp(-pow((vAlong - uSawAt) * 260., 2.)) * smoothstep(uSaw - .1, uSaw, .5 - vNormal.x * .5) * step(uSaw, 1.02);
    photo = mix(photo, vec3(1., .95, .82), line * step(.001, uSaw));
  }
  colour = vec4(photo, 1.);
}`

export const groundVertex = `#version 300 es
layout(location=0) in vec2 aAt;
uniform mat4 uCamera; uniform float uDepth;
out vec2 vAt;
void main() { vAt = aAt; gl_Position = uCamera * vec4(aAt, uDepth, 1.); }`

export const groundFragment = `#version 300 es
precision highp float;
uniform vec3 uShadow;
in vec2 vAt; out vec4 colour;
float octagon(vec2 p) { p = abs(p); return max(max(p.x, p.y) - .97, (p.x + p.y - 1.4) * .7071); }
void main() {
  float contact = 1. - smoothstep(-.05, .07, octagon(vAt));
  float thrown = 1. - smoothstep(-.35, .5, octagon((vAt - vec2(.16, .1)) * .96));
  float a = max(contact * .75, thrown * thrown * .5);
  colour = vec4(uShadow * a, a);
}`
