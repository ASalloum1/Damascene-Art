// The signature scene: the real shell pieces of one real box, cut out of its approved photo.
// They sit in the wood, leave it to write a word on the page, and go back, each to its own place.
// Plain WebGL2, two draw calls per frame. When every piece is home the canvas shows the untouched photo.
import { firstPixels, linkPrograms, nextFrame, type Linked } from '../../lib/programs';

export type Piece = { c: [number, number]; area: number; angle: number; v: number[]; t: number[] };
export type BoxData = { width: number; height: number; heart: [number, number]; pieces: Piece[] };
/** The colour of the shadows on the wall, and how strong they are. */
export type Shade = [red: number, green: number, blue: number, strength: number];
export type Place = { x: number; y: number; scale: number };
/** `still`: 1 for a piece that lies flat in its carving, 0 for one that floats and rocks a little. */
export type Seat = { x: number; y: number; scale: number; turn: number; still: 0 | 1 };

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;    // offset from the piece's middle, in photo pixels
layout(location=1) in vec3 aNormal;
layout(location=2) in float aSide;  // +1 front, -1 back
layout(location=3) in float aPiece;
uniform sampler2D uSeats;           // per piece: 0 home, 1 word, 2 character, 3 live lift, 4 its middle in the photo and whether it lies still in the word
uniform vec2 uView; uniform vec3 uBox; uniform float uT, uTime, uShadow, uCamera; uniform vec2 uPhoto;
out vec2 vUv; out vec3 vNormal; out vec3 vWorld; out float vAway; flat out float vSeed; flat out float vFace;
const float PI = 3.14159265;
mat3 around(vec3 a, float r) { float c = cos(r), s = sin(r), k = 1. - c;
  return mat3(c+a.x*a.x*k, a.y*a.x*k+a.z*s, a.z*a.x*k-a.y*s, a.x*a.y*k-a.z*s, c+a.y*a.y*k, a.z*a.y*k+a.x*s, a.x*a.z*k+a.y*s, a.y*a.z*k-a.x*s, c+a.z*a.z*k); }
void main() {
  int id = int(aPiece + .5);
  vec4 home = texelFetch(uSeats, ivec2(id, 0), 0), word = texelFetch(uSeats, ivec2(id, 1), 0);
  vec4 who = texelFetch(uSeats, ivec2(id, 2), 0), live = texelFetch(uSeats, ivec2(id, 3), 0), cut = texelFetch(uSeats, ivec2(id, 4), 0);
  // every piece has its own start, so the flight reads as one hand placing them one after another
  float span = .42, t = clamp((uT - who.x * (1. - span)) / span, 0., 1.);
  float e = t * t * t * (t * (t * 6. - 15.) + 10.), air = sin(PI * e);
  vec2 from = word.xy, to = home.xy, mid = (from + to) * .5;
  vec2 bend = vec2(-(to.y - from.y), to.x - from.x) * (who.y - .5) * .9;
  vec2 xy = mix(mix(from, mid + bend, e), mix(mid + bend, to, e), e);
  float lift = live.z, z = air * (160. + 260. * who.z) + lift + (1. - e) * (5. + 9. * who.z * (1. - cut.z));
  float scale = mix(word.z, home.z, e), away = clamp(1. - e + lift * .02, 0., 1.);
  float idle = (1. - e) * (1. - cut.z) * .30 * sin(uTime * (.7 + who.y) + who.z * 40.);
  vec3 axis = normalize(vec3(cos(who.z * 6.28), sin(who.z * 6.28), .15));
  mat3 turn = around(axis, air * PI * 2. * (who.y > .5 ? 1. : -1.) + idle + live.w)
            * around(vec3(0., 0., 1.), (1. - e) * word.w);
  vec3 local = vec3(aPos, aSide * 1.7) * scale;
  vec3 at = turn * local;
  vec3 world = vec3(xy + live.xy, z) + at;
  if (uShadow > .5) { world = vec3(world.xy + vec2(-.16, .34) * world.z, 0.); }
  float w = 1. - world.z / uCamera;
  vec2 centre = vec2(uView.x * .5, uView.y * .5);
  vec2 screen = (world.xy - centre) / w + centre;
  gl_Position = vec4((screen / uView * 2. - 1.) * vec2(1., -1.) , -world.z / 4000., 1.);
  vUv = (aPos + cut.xy) / uPhoto;
  vNormal = turn * aNormal; vWorld = world; vAway = away; vSeed = who.z; vFace = aSide * step(.5, abs(aNormal.z));
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D uPhotoTex; uniform float uShadow, uTime; uniform vec2 uLight, uView; uniform vec4 uShade;
in vec2 vUv; in vec3 vNormal; in vec3 vWorld; in float vAway; flat in float vSeed; flat in float vFace;
out vec4 colour;
void main() {
  if (uShadow > .5) { float a = uShade.a * smoothstep(0., .25, vAway) ; colour = vec4(uShade.rgb * a, a); return; }
  vec3 shell = texture(uPhotoTex, vUv).rgb;
  vec3 n = normalize(vNormal);
  vec3 toLight = normalize(vec3(uLight - vWorld.xy, 520.)), toEye = normalize(vec3(uView * .5 - vWorld.xy, 1500.));
  float facing = abs(dot(n, toEye));
  // thin layers of nacre: white first, and a soft rose, green and blue that slides over it as the piece turns
  float bands = facing * 2.6 + vSeed * .8 + vUv.x * 3.2 + vUv.y * 2.4;
  vec3 film = .5 + .5 * cos(6.28318 * (vec3(.02, .34, .66) + bands));
  vec3 up = n * sign(n.z + .0001);
  float glint = pow(max(dot(reflect(-toLight, up), toEye), 0.), 34.);
  float day = .80 + .20 * max(dot(up, toLight), 0.);
  vec3 body = vFace > .5 ? shell : mix(shell, vec3(.93, .92, .89), .75) * (abs(vFace) < .5 ? .66 : .94);
  // the photo's own shadows fade while a piece is in the air
  float grey = dot(body, vec3(.3, .5, .2));
  vec3 lit = (mix(body, vec3(grey), .5) * .66 + vec3(.36, .355, .34)) * day;
  lit *= mix(vec3(1.), .88 + .20 * film, .30 + .55 * smoothstep(.99, .72, facing));
  lit += glint * .26 * (1. - .6 * lit);
  lit = min(lit, vec3(.985));
  colour = vec4(mix(shell, lit, smoothstep(0., .35, vAway)), 1.);
}`;

const boxVertex = `#version 300 es
layout(location=0) in vec2 aPos; uniform vec2 uView; uniform vec3 uBox; uniform vec2 uPhoto; out vec2 vUv;
void main() { vec2 p = uBox.xy + aPos * uPhoto * uBox.z; vUv = aPos; gl_Position = vec4((p / uView * 2. - 1.) * vec2(1., -1.), .9, 1.); }`;
const boxFragment = `#version 300 es
precision highp float; uniform sampler2D uPhotoTex, uCarved; uniform float uWhole; in vec2 vUv; out vec4 colour;
void main() { vec4 whole = texture(uPhotoTex, vUv), carved = texture(uCarved, vUv); vec3 c = mix(carved.rgb, whole.rgb, uWhole); colour = vec4(c * whole.a, whole.a); }`;

const CAMERA = 1500;

export class ShellScene {
  t = 1;
  private count: number;
  private pieceVao; private boxVao;
  private frontCount = 0; private allCount = 0;
  private seats: Float32Array; private seatTexture;
  private live: { x: number; y: number; z: number; r: number; vz: number; vr: number; vx: number; vy: number }[];
  private view = { width: 1, height: 1 };
  private place: Place = { x: 0, y: 0, scale: 1 };
  private light = { x: 0, y: 0 };
  private whole = 1;
  private frame = 0; private last = 0; private shade: Shade = [0.12, 0.05, 0.02, 0.26];
  private textures: WebGLTexture[] = [];
  onFrame?: (seconds: number) => boolean;

  /** Makes the scene step by step, one piece of work per frame, so that the page never stops for it. */
  static async open(canvas: HTMLCanvasElement, data: BoxData, photo: TexImageSource, carved: TexImageSource) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('no WebGL2');
    const { pieces, box } = await linkPrograms(gl, { pieces: [vertex, fragment], box: [boxVertex, boxFragment] });
    const made = new ShellScene(canvas, gl, pieces, box, data);
    await nextFrame();
    made.hang(0, photo);
    await nextFrame();
    made.hang(1, carved);
    await firstPixels(gl, [[box, made.boxVao], [pieces, made.pieceVao]]);
    if (gl.isContextLost()) throw new Error('the graphics were taken back');
    return made;
  }

  private constructor(private canvas: HTMLCanvasElement, private gl: WebGL2RenderingContext, private pieces: Linked, private box: Linked, private data: BoxData) {
    this.count = data.pieces.length;
    this.live = data.pieces.map(() => ({ x: 0, y: 0, z: 0, r: 0, vz: 0, vr: 0, vx: 0, vy: 0 }));

    const numbers: number[] = [], front: number[] = [], rest: number[] = [];
    let n = 0;
    data.pieces.forEach((piece, id) => {
      const points = piece.v.length / 2, start = n;
      for (const side of [1, -1]) for (let i = 0; i < points; i++, n++) numbers.push(piece.v[i * 2], piece.v[i * 2 + 1], 0, 0, side, side, id);
      for (let i = 0; i < piece.t.length; i += 3) {
        front.push(start + piece.t[i], start + piece.t[i + 1], start + piece.t[i + 2]);
        rest.push(start + points + piece.t[i], start + points + piece.t[i + 2], start + points + piece.t[i + 1]);
      }
      for (let i = 0; i < points; i++) {
        const j = (i + 1) % points, x = piece.v[i * 2], y = piece.v[i * 2 + 1], dx = piece.v[j * 2] - x, dy = piece.v[j * 2 + 1] - y, long = Math.hypot(dx, dy) || 1;
        for (const [px, py, side] of [[x, y, 1], [x + dx, y + dy, 1], [x, y, -1], [x + dx, y + dy, -1]]) numbers.push(px, py, dy / long, -dx / long, 0, side, id);
        rest.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
        n += 4;
      }
    });
    this.frontCount = front.length;
    this.allCount = front.length + rest.length;
    this.pieceVao = gl.createVertexArray();
    gl.bindVertexArray(this.pieceVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.STATIC_DRAW);
    for (const [slot, size, offset] of [[0, 2, 0], [1, 3, 8], [2, 1, 20], [3, 1, 24]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 28, offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array([...front, ...rest]), gl.STATIC_DRAW);
    this.boxVao = gl.createVertexArray();
    gl.bindVertexArray(this.boxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.seats = new Float32Array(this.count * 5 * 4);
    this.seatTexture = gl.createTexture()!;
    this.textures.push(this.seatTexture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.seatTexture);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    const [hx, hy] = data.heart;
    const reach = data.pieces.map((piece) => Math.hypot(piece.c[0] - hx, (piece.c[1] - hy) * 1.25)), far = Math.max(...reach);
    reach.forEach((away, id) => {
      // the flower in the middle of the lid is set first, then the branches around it
      this.write(2, id, (away / far) * 0.86 + random(id, 1) * 0.14, random(id, 2), random(id, 3), 0);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Uploads one of the two photos: the whole box, and the same box with empty carvings. */
  private hang(unit: 0 | 1, source: TexImageSource) {
    const { gl } = this, texture = gl.createTexture()!;
    this.textures.push(texture);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
  }

  private write(row: number, id: number, a: number, b: number, c: number, d: number) {
    this.seats.set([a, b, c, d], (row * this.count + id) * 4);
  }

  /** The size of the canvas. A new size makes the browser build the whole sheet again, so the same size is not set twice. */
  size(width: number, height: number, density: number) {
    this.view = { width, height };
    const across = Math.round(width * density), down = Math.round(height * density);
    if (this.canvas.width !== across || this.canvas.height !== down) { this.canvas.width = across; this.canvas.height = down; }
  }

  /** Where the box stands on the canvas and where each piece sits in the word (CSS pixels). */
  layout(width: number, height: number, density: number, place: Place, seats: Seat[]) {
    this.size(width, height, density);
    this.place = place;
    this.light = { x: place.x + this.data.width * place.scale * 0.5, y: place.y - 60 };
    this.data.pieces.forEach((piece, id) => {
      this.write(0, id, place.x + piece.c[0] * place.scale, place.y + piece.c[1] * place.scale, place.scale, 0);
      const seat = seats[id];
      // a still piece is 5 px above its carving, and the camera stands in the middle: this draws it over its own place
      const nearer = seat.still ? 1 - 5 / CAMERA : 1;
      this.write(1, id, width / 2 + (seat.x - width / 2) * nearer, height / 2 + (seat.y - height / 2) * nearer, seat.scale, seat.turn);
      this.write(4, id, piece.c[0], piece.c[1], seat.still, 0);
    });
    this.wake();
  }

  setShade(shade: Shade) { this.shade = shade; this.wake(); }

  /** A hand passing over the box: nearby pieces come up out of the wood and settle again. */
  brush(x: number, y: number, dx: number, dy: number) {
    this.light = { x, y };
    const reach = Math.max(46, 92 * this.place.scale);
    this.data.pieces.forEach((piece, id) => {
      const px = this.place.x + piece.c[0] * this.place.scale - x, py = this.place.y + piece.c[1] * this.place.scale - y, far = Math.hypot(px, py);
      if (far > reach) return;
      const pull = (1 - far / reach) ** 1.4, live = this.live[id];
      live.vz += pull * 620; live.vr += pull * (random(id, 4) - 0.5) * 26;
      live.vx += dx * pull * 9 + (px / (far + 8)) * pull * 90; live.vy += dy * pull * 9 + (py / (far + 8)) * pull * 90;
    });
    this.wake();
  }

  wake() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } }
  sleep() { cancelAnimationFrame(this.frame); this.frame = 0; }

  private tick = (now: number) => {
    const step = Math.min(0.034, (now - this.last) / 1000);
    this.last = now;
    const more = this.onFrame?.(step) ?? false;
    let moving = false;
    this.live.forEach((live, id) => {
      if (live.z || live.vz || live.x || live.y || live.r) {
        const pull = 46, drag = 7.5;
        for (const [at, speed] of [['x', 'vx'], ['y', 'vy'], ['z', 'vz'], ['r', 'vr']] as const) {
          live[speed] += (-pull * live[at] - drag * live[speed]) * step;
          live[at] += live[speed] * step;
        }
        if (live.z < 0) { live.z = 0; live.vz *= -0.25; }
        if (live.z < 0.35 && Math.abs(live.vz) < 4 && Math.abs(live.r) < 0.01 && Math.abs(live.x) + Math.abs(live.y) < 0.4) Object.assign(live, { x: 0, y: 0, z: 0, r: 0, vx: 0, vy: 0, vz: 0, vr: 0 });
        else moving = true;
      }
      this.write(3, id, live.x, live.y, Math.min(live.z, 260), live.r);
    });
    const home = this.t >= 1 && !moving;
    this.whole += ((home ? 1 : 0) - this.whole) * (home ? 0.12 : 1);
    if (home && this.whole > 0.995) this.whole = 1;
    this.draw(now / 1000);
    this.frame = more || moving || this.t < 1 || this.whole < 1 ? requestAnimationFrame(this.tick) : 0;
  };

  private draw(time: number) {
    const { gl, view } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.box.program);
    gl.bindVertexArray(this.boxVao);
    gl.uniform2f(this.box.at('uView'), view.width, view.height);
    gl.uniform2f(this.box.at('uPhoto'), this.data.width, this.data.height);
    gl.uniform3f(this.box.at('uBox'), this.place.x, this.place.y, this.place.scale);
    gl.uniform1i(this.box.at('uPhotoTex'), 0);
    gl.uniform1i(this.box.at('uCarved'), 1);
    gl.uniform1f(this.box.at('uWhole'), this.whole);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (this.whole >= 1) return;
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, this.count, 5, 0, gl.RGBA, gl.FLOAT, this.seats);
    const { program, at } = this.pieces;
    gl.useProgram(program);
    gl.bindVertexArray(this.pieceVao);
    gl.uniform2f(at('uView'), view.width, view.height);
    gl.uniform2f(at('uPhoto'), this.data.width, this.data.height);
    gl.uniform1f(at('uCamera'), CAMERA);
    gl.uniform1f(at('uT'), this.t);
    gl.uniform1f(at('uTime'), time);
    gl.uniform2f(at('uLight'), this.light.x, this.light.y);
    gl.uniform4f(at('uShade'), ...this.shade);
    gl.uniform1i(at('uPhotoTex'), 0);
    gl.uniform1i(at('uSeats'), 2);
    gl.uniform1f(at('uShadow'), 1);
    gl.drawElements(gl.TRIANGLES, this.frontCount, gl.UNSIGNED_INT, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(at('uShadow'), 0);
    gl.drawElements(gl.TRIANGLES, this.allCount, gl.UNSIGNED_INT, 0);
  }

  destroy() {
    this.sleep();
    for (const texture of this.textures) this.gl.deleteTexture(texture);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** The same "random" number for the same piece every time. */
export function random(id: number, salt: number) {
  const s = Math.sin(id * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The separate shapes of the word, largest first, each as a list of x, y points. A dot is a small one. */
function shapesOf(mask: Uint8ClampedArray, width: number, height: number) {
  const seen = new Uint8Array(width * height), shapes: number[][] = [];
  const solid = (at: number) => mask[at * 4 + 3] > 127 && !seen[at];
  for (let start = 0; start < seen.length; start++) {
    if (!solid(start)) continue;
    const points: number[] = [], queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const at = queue.pop()!, x = at % width;
      points.push(x, (at - x) / width);
      for (const [next, ok] of [[at - 1, x > 0], [at + 1, x < width - 1], [at - width, at >= width], [at + width, at < seen.length - width]] as const) if (ok && solid(next)) { seen[next] = 1; queue.push(next); }
    }
    shapes.push(points);
  }
  return shapes.sort((a, b) => b.length - a.length);
}

/** The petals of the flower on the lid that make the dot of the word: two wide ones up and down, two slender ones beside them. */
const PETALS = { top: 37, bottom: 62, right: 55, left: 56 };

/**
 * The dot of the word, in the cells of its canvas. The reed pen leaves a slanted diamond, not a circle, so a small flower
 * fills it: each petal lies from the middle to one corner.
 */
function flowerInDot(dot: number[], pieces: Piece[]) {
  const size = dot.length / 2;
  let x = 0, y = 0, xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < dot.length; i += 2) { x += dot[i] / size; y += dot[i + 1] / size; }
  for (let i = 0; i < dot.length; i += 2) { const dx = dot[i] - x, dy = dot[i + 1] - y; xx += (dx * dx) / size; yy += (dy * dy) / size; xy += (dx * dy) / size; }
  // the straight-sided shape with the same spread: half its length and half its width, and from them its corners
  const lean = 0.5 * Math.atan2(2 * xy, xx - yy), even = (xx + yy) / 2, more = Math.hypot((xx - yy) / 2, xy), c = Math.cos(lean), s = Math.sin(lean);
  const long = Math.sqrt(3 * (even + more)), wide = Math.sqrt(3 * (even - more));
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({ x: c * long * a - s * wide * b, y: s * long * a + c * wide * b })).sort((a, b) => a.y - b.y);
  const [left, right] = corners.slice(1, 3).sort((a, b) => a.x - b.x);
  const petal = (id: number, corner: { x: number; y: number }) => {
    const { v, angle } = pieces[id], along: number[] = [], across: number[] = [];
    for (let i = 0; i < v.length; i += 2) { along.push(v[i] * Math.cos(angle) + v[i + 1] * Math.sin(angle)); across.push(v[i + 1] * Math.cos(angle) - v[i] * Math.sin(angle)); }
    const ends = [Math.min(...along), Math.max(...along)], sides = [Math.min(...across), Math.max(...across)];
    const reach = Math.hypot(corner.x, corner.y), scale = (reach * 0.9) / (ends[1] - ends[0]), ux = corner.x / reach, uy = corner.y / reach;
    const off = ((ends[0] + ends[1]) / 2) * scale, aside = ((sides[0] + sides[1]) / 2) * scale; // from the piece's own middle to the middle of its outline
    return { id, scale, turn: Math.atan2(uy, ux) - angle, x: x + corner.x / 2 - (ux * off - uy * aside), y: y + corner.y / 2 - (uy * off + ux * aside) };
  };
  return [petal(PETALS.top, corners[0]), petal(PETALS.bottom, corners[3]), petal(PETALS.right, right), petal(PETALS.left, left)];
}

/** Share the letters' surface between the pieces: one even cell each, and the piece lies along its cell. A dot gets a flower. */
export function seatsInWord(mask: Uint8ClampedArray, width: number, height: number, unit: number, left: number, top: number, pieces: Piece[]): Seat[] {
  const shapes = shapesOf(mask, width, height), whole = shapes.reduce((sum, shape) => sum + shape.length, 0), seats: Seat[] = new Array(pieces.length);
  const spare = pieces.map((piece, id) => ({ id, area: piece.area })), inside: number[] = [];
  for (const shape of shapes) {
    if (shape.length > whole * 0.09) { for (const n of shape) inside.push(n); continue; }
    for (const { id, x, y, scale, turn } of flowerInDot(shape, pieces)) {
      spare.splice(spare.findIndex((one) => one.id === id), 1);
      seats[id] = { x: left + (x + 0.5) * unit, y: top + (y + 0.5) * unit, scale: scale * unit, turn, still: 1 };
    }
  }
  const total = inside.length / 2, count = spare.length, cx = new Float32Array(count), cy = new Float32Array(count);
  for (let i = 0; i < count; i++) { const pick = Math.floor(((i + random(i, 9)) / count) * total) % total; cx[i] = inside[pick * 2]; cy[i] = inside[pick * 2 + 1]; }
  let sums = new Float64Array(0);
  for (let round = 0; round < 9; round++) {
    sums = new Float64Array(count * 6);
    for (let p = 0; p < total; p++) {
      const x = inside[p * 2], y = inside[p * 2 + 1];
      let best = Infinity, who = 0;
      for (let i = 0; i < count; i++) { const dx = cx[i] - x, dy = cy[i] - y, d = dx * dx + dy * dy; if (d < best) { best = d; who = i; } }
      const s = who * 6;
      sums[s]++; sums[s + 1] += x; sums[s + 2] += y; sums[s + 3] += x * x; sums[s + 4] += y * y; sums[s + 5] += x * y;
    }
    for (let i = 0; i < count; i++) if (sums[i * 6]) { cx[i] = sums[i * 6 + 1] / sums[i * 6]; cy[i] = sums[i * 6 + 2] / sums[i * 6]; }
  }
  const cells = Array.from({ length: count }, (_, i) => {
    const n = sums[i * 6] || 1, x = cx[i], y = cy[i], xx = sums[i * 6 + 3] / n - x * x, yy = sums[i * 6 + 4] / n - y * y, xy = sums[i * 6 + 5] / n - x * y;
    return { x, y, area: n, angle: 0.5 * Math.atan2(2 * xy, xx - yy) };
  }).sort((a, b) => b.area - a.area);
  spare.sort((a, b) => b.area - a.area).forEach(({ id }, rank) => {
    const cell = cells[rank], piece = pieces[id];
    seats[id] = { x: left + (cell.x + 0.5) * unit, y: top + (cell.y + 0.5) * unit, scale: Math.min(2.4, Math.sqrt((cell.area * unit * unit * 1.02) / piece.area)), turn: cell.angle - piece.angle, still: 0 };
  });
  return seats;
}
