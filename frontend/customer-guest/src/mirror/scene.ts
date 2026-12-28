import { firstPixels, linkPrograms, nextFrame, oneAtATime, type Linked } from '../lib/programs';
import { photoAt } from '../lib/picture';
import { surfaceOf } from '../lib/surface';
import { FRAGMENT, VERTEX } from './shaders';

type Slot = { url: string; texture: WebGLTexture | null; fit: [number, number, number, number]; ready: boolean };
export type Place = { x: number; y: number; height: number; roll: number };
type Options = { night: boolean; lift: boolean; onDrawn?: () => void; onFail: () => void };

const LAYERS = 10;
/** Names of renderers that draw without a graphics card. One picture takes them a quarter of a second. */
const BY_SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const TABLE = { roll: 37.7, pitch: -38.6, yaw: 0 }; // how it lies in the photo
const rad = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const bitmap = async (url: string, width?: number) => {
  const small = photoAt(url, 960); // the glass is never wider
  let answer = await fetch(small);
  if (!answer.ok && small !== url) answer = await fetch(url);
  if (!answer.ok) throw new Error(`mirror: ${url} answered ${answer.status}`);
  return createImageBitmap(await answer.blob(), width ? { resizeWidth: width, resizeQuality: 'high', premultiplyAlpha: 'none' } : { premultiplyAlpha: 'none' });
};
/** x, then y, then z: world tilt over the roll of the hand. Column-major for GLSL. */
function turn(pitch: number, yaw: number, roll: number) {
  const [a, b, c] = [pitch * rad, yaw * rad, roll * rad], [cx, sx, cy, sy, cz, sz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return new Float32Array([cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz, -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz, sy, -sx * cy, cx * cy]);
}

export class MirrorScene {
  private gl: WebGL2RenderingContext;
  private linked!: Linked;
  private textures: Record<'face' | 'data' | 'shadow' | 'empty' | 'live', WebGLTexture | null> = { face: null, data: null, shadow: null, empty: null, live: null };
  private slots = new Map<number, Slot>();
  private place: Place = { x: 0, y: 0, height: 800, roll: 0 };
  private night: number; private nightGoal: number;
  private held: number; private heldSpeed = 0; private startAt = 0;
  private pan = 0; private panSpeed = 0; private goal = 0; private pull: number | null = null;
  private lean = { x: 0, y: 0, vx: 0, vy: 0, gx: 0, gy: 0 };
  private live = 0; private video: HTMLVideoElement | null = null; private wantsLive = false; private liveAspect = 1.33;
  private frame = 0; private last = 0; private late = 0; private visible = true; private ready = false; private dead = false;
  private seen: IntersectionObserver;
  private later: (() => void)[] = []; // pictures that wait until the lift is over, so it never drops a frame for them

  constructor(private canvas: HTMLCanvasElement, private options: Options) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('mirror: no WebGL2');
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    if (BY_SOFTWARE.test(String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) throw new Error('mirror: no graphics card');
    this.gl = gl;
    this.night = this.nightGoal = options.night ? 1 : 0;
    this.held = options.lift ? 0 : 1;
    this.textures.empty = this.upload(new ImageData(new Uint8ClampedArray([120, 122, 128, 255]), 1, 1), false);
    this.seen = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.wake(); });
    this.seen.observe(canvas);
    document.addEventListener('visibilitychange', this.wake);
    canvas.addEventListener('webglcontextlost', this.lost);
    void this.load();
  }

  private lost = (event: Event) => { event.preventDefault(); this.ready = false; this.options.onFail(); };

  private build(linked: Linked) {
    const { gl } = this;
    gl.useProgram(linked.program); this.linked = linked;
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    ['uFace', 'uData', 'uShadow', 'uLeft', 'uMid', 'uRight', 'uLiveView'].forEach((name, unit) => gl.uniform1i(linked.at(name), unit));
  }

  private at(name: string) { return this.linked.at(name); }

  private upload(source: TexImageSource, mip = true, nearest = false) {
    const { gl } = this, texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : nearest ? gl.NEAREST : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  private async load() {
    try {
      const [{ mirror }, face, data, shadow] = await Promise.all([linkPrograms(this.gl, { mirror: [VERTEX, FRAGMENT] }), ...['mirror', 'mirror-data', 'mirror-shadow'].map((name) => bitmap(`/mirror/${name}.webp`))]);
      await oneAtATime(async () => {
        if (this.dead) return;
        this.build(mirror);
        this.textures.face = this.upload(face); this.textures.data = this.upload(data, false); this.textures.shadow = this.upload(shadow, false);
        await nextFrame();
        if (!this.dead) await firstPixels(this.gl, [[mirror, null]]);
        if (this.dead) return;
        this.ready = true; this.startAt = performance.now() + 450; this.wake();
      });
    } catch (error) { console.error('MirrorScene.load', error); if (!this.dead) this.options.onFail(); }
  }

  /** Puts a picture at one place of the row that stands behind the visitor. */
  put(index: number, url: string) {
    const old = this.slots.get(index);
    if (old?.url === url) return;
    if (old?.texture) this.gl.deleteTexture(old.texture);
    const slot: Slot = { url, texture: null, fit: [1, 1, 0.5, 0.5], ready: false };
    this.slots.set(index, slot);
    const width = Math.min(960, Math.round((this.place.height * 0.377 * Math.min(window.devicePixelRatio || 1, 2)) * 1.3)) || 640; // what the glass can show, no more
    const fetchIt = () => { if (this.slots.get(index) === slot && !this.dead) Promise.all([bitmap(url, width), surfaceOf(url)]).then(([picture, { x, y }]) => {
      if (this.dead || this.slots.get(index) !== slot) return;
      const aspect = picture.width / picture.height;
      const [w, h] = aspect > 0.8 ? [0.8 / aspect, 1] : [1, aspect / 0.8];
      // the piece itself comes to the middle of the glass, as far as the photo reaches
      const [sx, sy] = [w * 0.42, h * 0.34];
      slot.fit = [w, h, clamp(x, Math.min(0.5, sx), Math.max(0.5, 1 - sx)), clamp(y, Math.min(0.5, sy), Math.max(0.5, 1 - sy))];
      slot.texture = this.upload(picture); slot.ready = true; picture.close(); this.wake();
    }).catch((error) => console.error('MirrorScene.put', error)); };
    if (this.held > 0.985 || index === this.goal) fetchIt(); else this.later.push(fetchIt);
    for (const key of this.slots.keys()) if (Math.abs(key - index) > 4) { const gone = this.slots.get(key); if (gone?.texture) this.gl.deleteTexture(gone.texture); this.slots.delete(key); }
  }

  goTo(index: number) { this.goal = index; this.pull = null; this.wake(); }
  setPlace(place: Place) { this.place = place; this.resize(); this.wake(); }
  setNight(night: boolean) { this.nightGoal = night ? 1 : 0; this.wake(); }
  setLive(video: HTMLVideoElement | null) { if (video) { this.video = video; this.textures.live ??= this.upload(new ImageData(1, 1), false); } this.wantsLive = Boolean(video); this.wake(); }
  leanTo(x: number, y: number) { this.lean.gx = clamp(x, -1, 1); this.lean.gy = clamp(y, -1, 1); this.wake(); }
  /** Dragging the mirror sideways turns it by hand; letting go settles on the nearest picture. */
  drag(offset: number | null, start = this.goal) { this.pull = offset === null ? null : start + offset; this.wake(); }
  get showing() { return this.pan; }

  private resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2), { clientWidth: w, clientHeight: h } = this.canvas;
    const limit = Math.min(1, Math.sqrt(5_200_000 / Math.max(1, w * h * ratio * ratio)));
    const [W, H] = [Math.round(w * ratio * limit), Math.round(h * ratio * limit)];
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  private wake = () => {
    if (this.frame || this.dead || !this.ready || !this.visible || document.hidden) return;
    this.last = performance.now(); this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = 0;
    const took = now - this.last, dt = Math.min(0.034, took / 1000 || 0.016); this.last = now;
    // A slow card, or a software renderer under another name, holds up the whole page. The still mirror is better then.
    this.late = took > 130 ? this.late + 1 : 0;
    if (this.late === 5) { this.options.onFail(); return; }
    const busy = this.step(dt, now);
    this.draw();
    if (this.options.onDrawn) { this.options.onDrawn(); this.options.onDrawn = undefined; }
    if (busy && this.visible && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  };

  private step(dt: number, now: number) {
    // Four small steps keep the springs steady when a frame is late.
    const s = dt / 4, l = this.lean, rising = now > this.startAt && this.held < 1;
    for (let i = 0; i < 4; i += 1) {
      const to = this.pull ?? this.goal, stiff = this.pull === null ? 46 : 420, damp = this.pull === null ? 11.5 : 40;
      this.panSpeed += ((to - this.pan) * stiff - this.panSpeed * damp) * s; this.pan += this.panSpeed * s;
      l.vx += ((l.gx - l.x) * 60 - l.vx * 13) * s; l.x += l.vx * s;
      l.vy += ((l.gy - l.y) * 60 - l.vy * 13) * s; l.y += l.vy * s;
      if (rising) { this.heldSpeed += ((1 - this.held) * 9.5 - this.heldSpeed * 5.6) * s; this.held += this.heldSpeed * s; }
    }
    if (rising && this.held > 0.9995 && Math.abs(this.heldSpeed) < 0.002) this.held = 1;
    if (this.held > 0.985 && this.later.length) this.later.splice(0).forEach((fetchIt) => fetchIt());
    const ease = (from: number, to: number, rate: number) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-rate * dt)));
    this.night = ease(this.night, this.nightGoal, 7); this.live = ease(this.live, this.wantsLive && this.video && this.video.readyState >= 2 ? 1 : 0, 6);
    if (this.pull === null && Math.abs(this.goal - this.pan) < 0.0006 && Math.abs(this.panSpeed) < 0.002) { this.pan = this.goal; this.panSpeed = 0; }
    const still = this.pan === this.goal && Math.abs(l.vx) + Math.abs(l.vy) < 0.002 && Math.abs(l.gx - l.x) + Math.abs(l.gy - l.y) < 0.002;
    return !still || this.held !== 1 || this.pull !== null || this.night !== this.nightGoal || this.wantsLive || this.live > 0;
  }

  private draw() {
    const { gl, place, lean } = this, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const size = place.height / 1300, eye = place.height * 1.9, up = this.held, swing = clamp(this.panSpeed * 7, -26, 26);
    const mix = (a: number, b: number) => a + (b - a) * up;
    const pitch = mix(TABLE.pitch, -lean.y * 8), yaw = mix(TABLE.yaw, lean.x * 11 + swing) + Math.sin(up * Math.PI) * 16 * Math.sign(place.roll || 1);
    const roll = mix(TABLE.roll, place.roll + lean.x * 1.6);
    const lift = size * (12 + 150 * up + Math.sin(clamp(up, 0, 1) * Math.PI) * 90);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.linked.program);
    const f = (name: string, value: number) => gl.uniform1f(this.at(name), value), i = (name: string, value: number) => gl.uniform1i(this.at(name), value);
    gl.uniform2f(this.at('uView'), w, h); gl.uniform2f(this.at('uAt'), place.x - w / 2, h / 2 - place.y);
    gl.uniformMatrix3fv(this.at('uTurn'), false, turn(pitch, yaw, roll));
    gl.uniformMatrix3fv(this.at('uSwing'), false, turn(mix(pitch, -lean.y * 1.5), lean.x * 1.1 + swing * 0.12, roll));
    f('uSize', size); f('uEye', eye); f('uLift', lift); f('uThick', size * 34); f('uNight', this.night); f('uLive', this.live); f('uLiveAspect', this.liveAspect);
    f('uSky', 1 - clamp((up - 0.35) / 0.5, 0, 1)); f('uShine', clamp(Math.abs(yaw) / 14 + Math.abs(pitch) / 14, 0, 1)); i('uLayers', 1); gl.uniform2f(this.at('uCast'), 0.42, -0.62);
    gl.uniform3f(this.at('uTint'), 0.11 * (1 - this.night), 0.065 * (1 - this.night), 0.045 * (1 - this.night));
    const middle = Math.round(this.pan); f('uFrac', this.pan - middle); f('uRush', clamp(this.panSpeed * 0.035, -0.2, 0.2));
    const bind = (unit: number, texture: WebGLTexture | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture ?? this.textures.empty); };
    bind(0, this.textures.face); bind(1, this.textures.data); bind(2, this.textures.shadow);
    (['L', 'M', 'R'] as const).forEach((side, n) => { const slot = this.slots.get(middle + n - 1); bind(3 + n, slot?.ready ? slot.texture : null); gl.uniform4f(this.at(`uFit${side}`), ...(slot?.fit ?? [1, 1, 0.5, 0.5] as Slot['fit'])); });
    bind(6, this.textures.live);
    if (this.video && this.video.readyState >= 2 && (this.wantsLive || this.live > 0)) {
      this.liveAspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.video);
    }
    i('uPart', 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    i('uPart', 1); i('uLayers', LAYERS); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, LAYERS);
  }

  destroy() {
    this.dead = true; cancelAnimationFrame(this.frame); this.seen.disconnect();
    document.removeEventListener('visibilitychange', this.wake); this.canvas.removeEventListener('webglcontextlost', this.lost);
    for (const slot of this.slots.values()) if (slot.texture) this.gl.deleteTexture(slot.texture);
    Object.values(this.textures).forEach((texture) => texture && this.gl.deleteTexture(texture)); if (this.linked) this.gl.deleteProgram(this.linked.program);
  }
}
