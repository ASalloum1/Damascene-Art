// The mirror is one flat piece in real perspective: twelve thin layers give it its thickness, the glass sits a little
// below the wood, and what it shows is a true reflection of a row of pictures standing behind the visitor.
export const VERTEX = `#version 300 es
layout(location=0) in vec2 corner;
uniform vec2 uView, uAt; uniform mat3 uTurn; uniform float uSize, uEye, uLift, uThick; uniform int uPart, uLayers; uniform vec2 uCast;
out vec2 vUv; out vec3 vLocal; out float vLayer;
void main() {
  vec3 p; vUv = corner; vLayer = 1.0;
  if (uPart == 0) {            // the shadow on the table
    vec2 l = vec2(corner.x * 1300.0 - 650.0, 580.0 - corner.y * 1660.0) * uSize;
    p = uTurn * vec3(l, 0.0); p = vec3(p.xy + uCast * uLift, -uLift); vLocal = vec3(l, 0.0);
  } else {
    vec2 l = vec2(corner.x * 940.0 - 470.0, 400.0 - corner.y * 1300.0) * uSize;
    vLayer = uLayers > 1 ? float(gl_InstanceID) / float(uLayers - 1) : 1.0;
    vLocal = vec3(l, 0.0);
    p = uTurn * vec3(l, -uThick * (1.0 - vLayer));
  }
  float w = (uEye - p.z) / uEye;
  gl_Position = vec4((uAt * w + p.xy) / (uView * 0.5), 0.0, w);
}`;

export const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; in vec3 vLocal; in float vLayer; out vec4 color;
uniform sampler2D uFace, uData, uShadow, uLeft, uMid, uRight, uLiveView;
uniform mat3 uTurn, uSwing; uniform float uSize, uEye, uLift, uThick, uSky, uNight, uLive, uLiveAspect, uFrac, uRush, uShine; uniform int uPart;
uniform vec4 uFitL, uFitM, uFitR; uniform vec3 uTint;
const float R = 245.0;

vec3 cell(sampler2D pic, vec4 fit, vec2 uv) { return texture(pic, clamp((uv - 0.5) * fit.xy + fit.zw, vec2(0.003), vec2(0.997))).rgb; }
vec3 stand(float k, vec2 uv) { return k < 0.0 ? cell(uLeft, uFitL, uv) : k < 1.0 ? cell(uMid, uFitM, uv) : cell(uRight, uFitR, uv); }
// the pictures stand side by side and melt into each other where they meet
vec3 row(vec2 uv) {
  float x = uv.x + uFrac, k = clamp(floor(x), -1.0, 1.0), f = x - k, soft = 0.09;
  vec3 c = stand(k, vec2(clamp(f, 0.002, 0.998), uv.y));
  if (f > 1.0 - soft && k < 1.0) c = mix(c, stand(k + 1.0, vec2(0.004, uv.y)), 0.5 * smoothstep(1.0 - soft, 1.0, f));
  if (f < soft && k > -1.0) c = mix(c, stand(k - 1.0, vec2(0.996, uv.y)), 0.5 * smoothstep(soft, 0.0, f));
  return c;
}
void main() {
  if (uPart == 0) {
    vec3 s = texture(uShadow, vUv).rgb; float far = clamp(uLift / (uSize * 170.0), 0.0, 1.0);
    float a = far < 0.35 ? mix(s.b, s.g, far / 0.35) : mix(s.g, s.r, (far - 0.35) / 0.65);
    a *= mix(0.62, 0.38, far) * mix(1.0, 1.25, uNight);
    color = vec4(uTint * a, a); return;
  }
  vec4 face = texture(uFace, vUv); vec3 data = texture(uData, vUv).rgb;
  float shell = data.r, piece = texelFetch(uData, ivec2(vUv * vec2(textureSize(uData, 0))), 0).b; vec2 g = vLocal.xy / uSize; float rim = length(g);
  float px = fwidth(rim), hole = 1.0 - smoothstep(R - px, R + px, rim), solid = max(face.a, hole);
  float day = mix(1.0, 0.60, uNight);
  if (vLayer < 0.999) {        // the side of the wood, two boards glued together
    float a = max(face.a, hole); if (a < 0.02) discard;
    vec3 wood = vec3(0.235, 0.135, 0.095) * (0.62 + 0.5 * vLayer); wood *= abs(vLayer - 0.45) < 0.06 ? 0.55 : 1.0;
    color = vec4(wood * day * a, a); return;
  }
  if (solid < 0.004) discard;
  vec3 eye = transpose(uTurn) * vec3(0.0, 0.0, uEye), ray = normalize(vLocal - eye);
  vec3 N = uTurn * vec3(0.0, 0.0, 1.0), V = -(uTurn * ray), L = normalize(vec3(-0.50, 0.62, 0.72)), H = normalize(L + V);
  // wood: the photo's own light, a little brighter when it turns to the window, and a slow lacquer sheen
  float turn = dot(N, L) / 0.67; vec3 deep0 = mix(face.rgb * face.rgb * 1.42, face.rgb, 0.45);
  vec3 c = deep0 * mix(0.74, 1.04, clamp(turn, 0.0, 1.35)) * day;
  float sheen = pow(max(dot(N, H), 0.0), 26.0); c += vec3(1.0, 0.86, 0.72) * sheen * 0.10 * (1.0 - shell) * mix(1.0, 0.7, uNight);
  // shell: every petal is its own cut, so each one catches the light at its own angle
  if (shell > 0.01) {
    float lum = dot(face.rgb, vec3(0.3, 0.6, 0.1)); vec2 lean = vec2(fract(piece * 41.0) - 0.5, fract(piece * 97.0) - 0.5);
    vec3 n = normalize(N + uTurn * vec3(lean * 0.34 + (lum - 0.75) * vec2(0.18, -0.12), 0.0));
    float flash = pow(max(dot(n, H), 0.0), 150.0), wave = dot(n, V) * 5.0 + lum * 2.2 + piece * 3.0;
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (wave + vec3(0.0, 0.33, 0.67)));
    // at rest the shell keeps the photo's own pale colour; only turning wakes the film of colour in it
    vec3 pearl = face.rgb * mix(1.0, 0.82, uNight) * mix(vec3(1.0), 0.74 + 0.52 * film, 0.07 + 0.30 * uShine);
    pearl += (0.78 * vec3(1.0, 0.985, 0.95) + 0.22 * film) * flash * (0.34 + 0.6 * uShine);
    c = mix(c, pearl, shell);
  }
  if (hole > 0.0) {
    // the glass lies deeper than the frame: look past the edge of the opening first
    float deep = uThick * 0.42; vec3 q = vLocal + ray * (deep / max(-ray.z, 0.2)); float in2 = length(q.xy) / uSize;
    vec3 look = normalize(vec3(q.xy, -deep) - transpose(uSwing) * vec3(0.0, 0.0, uEye)), back = uSwing * vec3(look.xy, -look.z), from = uSwing * vec3(q.xy, -deep);
    float far = uEye * 0.5; vec2 hit = from.xy + back.xy * ((far - from.z) / max(back.z, 0.25));
    float wide = 2.0 * R * uSize * 1.5 * 1.20; vec2 uv = vec2(hit.x / wide, -hit.y / (wide / 0.8)) + 0.5;
    vec3 seen = vec3(0.0);
    if (abs(uRush) > 0.004) { for (int i = 0; i < 9; i++) seen += row(uv + vec2(uRush * (float(i) / 8.0 - 0.5), 0.0)); seen /= 9.0; } else seen = row(uv);
    vec2 me = vec2(-hit.x, -hit.y) / (2.0 * R * uSize * 1.5 * 1.06) + 0.5;
    me = (me - 0.5) * (uLiveAspect > 1.0 ? vec2(1.0 / uLiveAspect, 1.0) : vec2(1.0, uLiveAspect)) + 0.5;
    seen = mix(seen, texture(uLiveView, me).rgb, uLive);
    seen = mix(seen, mix(vec3(0.60, 0.67, 0.76), vec3(0.42, 0.45, 0.50), smoothstep(-0.2, 0.9, uv.y)), uSky);
    seen = seen * mix(vec3(0.97, 0.985, 0.98), vec3(0.86, 0.87, 0.90), uNight) + 0.012;
    float glare = exp(-pow((dot(q.xy / (uSize * R), normalize(vec2(0.82, -0.57))) - 0.15 + N.x * 5.0 - N.y * 2.0) * 3.2, 2.0)); seen += glare * 0.075;
    float lip = smoothstep(R, R - 26.0, in2), shade = smoothstep(R + 2.0, R - 60.0, length(q.xy / uSize - vec2(-16.0, 20.0)));
    seen *= mix(0.62, 1.0, lip) * mix(0.70, 1.0, shade);
    vec3 wall = vec3(0.17, 0.115, 0.09) * day * (0.6 + 0.8 * clamp(dot(normalize(vec2(-q.x, -q.y)), vec2(-0.6, 0.75)), 0.0, 1.0));
    vec3 inner = mix(seen, wall, smoothstep(R - 1.5, R + 0.5, in2)); inner = mix(inner, vec3(0.93, 0.95, 0.97) * mix(1.0, 0.6, uNight), 0.30 * smoothstep(R - 7.0, R - 5.0, in2) * smoothstep(R - 1.0, R - 3.0, in2));
    c = mix(c, inner, hole);
  }
  color = vec4(c * solid, solid);
}`;
