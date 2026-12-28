import { firstPixels, linkPrograms, nextFrame, type Linked } from '../../lib/programs'
import { createPicture, loadPicture, pixelRatio } from './gl'
import * as shaders from './shaders'
import { multiply, pointOnPlane, rotationX, rotationZ, translation, type Mat4 } from './matrix'

/** The camera of the photograph, recovered from the lid's corners (tools/mosaic.py). */
const CAMERA = { focal: 1854.92, tilt: -0.862888, centreX: 560, centreY: 700, x: 0.00112, y: -0.356793, z: 4.391457 }
const BOX_DEPTH = 0.6016
const FOOT_SCALE = 1.0369
const STAR = { x: -0.004, y: -0.041, radius: 0.147 }
const COLUMN = 0.62
const SLICE = 0.045
const FIELD = 128
const FIELD_MAX = 0.6

interface MosaicData {
  sizes: number[]
  triangles: number[]
  shell: number[]
  lidToTexture: number[]
  lid: [number, number][]
  sides: { edge: [number, number]; top: [number, number][]; foot: [number, number][] }[]
}

export interface MosaicAssets {
  data: MosaicData
  points: Int16Array
  triangles: Uint8Array
  photo: ImageBitmap
}

/** Where the photograph lies in the canvas, in CSS pixels: scale and position of its top left corner. */
export interface Placement {
  scale: number
  x: number
  y: number
  /** Looks further down on the lid than the photograph does, in radians. */
  pitch: number
  /** Where cut slices are laid: beside the box, or in a row in front of it. */
  slices: 'beside' | 'row'
}

export interface Mosaic {
  place(placement: Placement): void
  point(x: number, y: number): boolean
  release(): void
  ripple(x?: number, y?: number, strength?: number): void
  cut(): Promise<void>
  restore(): Promise<void>
  destroy(): void
}

export async function loadMosaic(base: string): Promise<MosaicAssets> {
  const get = async (file: string) => {
    const response = await fetch(`${base}/${file}`)
    if (!response.ok) throw new Error(`loadMosaic: ${file} answered ${response.status}`)
    return response
  }
  const [data, points, triangles, photo] = await Promise.all([
    get('mosaic.json').then((r) => r.json() as Promise<MosaicData>),
    get('points.bin').then((r) => r.arrayBuffer()),
    get('triangles.bin').then((r) => r.arrayBuffer()),
    loadPicture(`${base}/box.webp`),
  ])
  return { data, points: new Int16Array(points), triangles: new Uint8Array(triangles), photo }
}

const easeOut = (t: number) => 1 - (1 - t) ** 4
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

/** Makes the scene step by step, one piece of work per frame, so that the page never stops for it. */
export async function createMosaic(canvas: HTMLCanvasElement, assets: MosaicAssets, options: { calm: boolean; side: 1 | -1; shadow: [number, number, number] }): Promise<Mosaic | null> {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true })
  if (!context) return null
  const gl = context
  const { data } = assets

  function geometry(values: Float32Array, sizes: number[]) {
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW)
    const stride = sizes.reduce((a, b) => a + b, 0)
    let offset = 0
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4)
      offset += size
    })
    return { array, count: values.length / stride }
  }

  // Asked first: an answer from the graphics card waits for everything that was sent before the question.
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
  const programs = await linkPrograms(gl, {
    ground: [shaders.groundVertex, shaders.groundFragment],
    box: [shaders.boxVertex, shaders.boxFragment],
    rod: [shaders.rodVertex, shaders.rodFragment],
    column: [shaders.columnVertex, shaders.columnFragment],
  })

  // ---- rods ----
  const count = data.sizes.length
  const centres = new Float32Array(count * 2)
  const inStar = new Uint8Array(count)
  const jitter = new Float32Array(count)
  const rodMesh = (() => {
    const values: number[] = []
    let first = 0, triangle = 0
    for (let id = 0; id < count; id++) {
      const size = data.sizes[id]
      const px = (i: number) => assets.points[(first + (i % size)) * 2] / 30000
      const py = (i: number) => assets.points[(first + (i % size)) * 2 + 1] / 30000
      let cx = 0, cy = 0
      for (let i = 0; i < size; i++) { cx += px(i) / size; cy += py(i) / size }
      centres[id * 2] = cx
      centres[id * 2 + 1] = cy
      inStar[id] = Math.hypot(cx - STAR.x, cy - STAR.y) < STAR.radius * 0.97 ? 1 : 0
      jitter[id] = 0.55 + 0.45 * Math.abs(Math.sin(id * 12.9898) * 43758.5453 % 1)
      const shell = data.shell[id]
      const push = (i: number, nx: number, ny: number, top: number) => values.push(px(i), py(i), cx, cy, nx, ny, id, top, shell)
      for (let t = 0; t < data.triangles[id] * 3; t++) push(assets.triangles[triangle++], 0, 0, 1)
      for (let i = 0; i < size; i++) {
        const dx = px(i + 1) - px(i), dy = py(i + 1) - py(i), length = Math.hypot(dx, dy) || 1
        const nx = dy / length, ny = -dx / length
        push(i, nx, ny, 0); push(i + 1, nx, ny, 0); push(i + 1, nx, ny, 1)
        push(i, nx, ny, 0); push(i + 1, nx, ny, 1); push(i, nx, ny, 1)
      }
      first += size
    }
    return geometry(new Float32Array(values), [2, 2, 2, 3])
  })()

  await nextFrame()

  // ---- box: the lid and the three sides that the photograph shows ----
  const lidUv = (x: number, y: number) => {
    const m = data.lidToTexture
    return [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5], m[6] * x + m[7] * y + m[8]]
  }
  const lidMesh = geometry(new Float32Array(data.lid.slice(1, -1).flatMap((_, i) => [0, i + 1, i + 2].flatMap((k) => [...data.lid[k], 0, ...lidUv(...data.lid[k])]))), [3, 3])
  const sideMesh = geometry(new Float32Array(data.sides.flatMap(({ edge, top, foot }) => {
    // Weights that keep the picture straight across a side seen at an angle.
    const [a, b, c, d] = [top[0], top[1], foot[1], foot[0]]
    const cross = (p: number[], q: number[]) => p[0] * q[1] - p[1] * q[0]
    const ac = [c[0] - a[0], c[1] - a[1]], bd = [d[0] - b[0], d[1] - b[1]], ab = [b[0] - a[0], b[1] - a[1]]
    const s = cross(ab, bd) / cross(ac, bd), t = cross(ab, ac) / cross(ac, bd)
    const w = [1 / (1 - s), 1 / (1 - t), 1 / s, 1 / t]
    const corner = (k: number) => {
      const lid = data.lid[edge[k === 0 || k === 3 ? 0 : 1]], uv = [a, b, c, d][k]
      const low = k > 1
      return [lid[0] * (low ? FOOT_SCALE : 1), lid[1] * (low ? FOOT_SCALE : 1), low ? BOX_DEPTH : 0, uv[0] * w[k], uv[1] * w[k], w[k]]
    }
    return [0, 1, 2, 0, 2, 3].flatMap(corner)
  })), [3, 3])
  const groundMesh = geometry(new Float32Array([-2, -2, 2, -2, 2, 2, -2, -2, 2, 2, -2, 2]), [2])

  // ---- the star as one column ----
  const columnMesh = (() => {
    const values: number[] = [], sides = 96
    const ring = (i: number) => [STAR.x + Math.cos((i / sides) * Math.PI * 2) * STAR.radius, STAR.y + Math.sin((i / sides) * Math.PI * 2) * STAR.radius]
    for (let i = 0; i < sides; i++) {
      const p = ring(i), q = ring(i + 1), angle = ((i + 0.5) / sides) * Math.PI * 2, n = [Math.cos(angle), Math.sin(angle)]
      values.push(STAR.x, STAR.y, 0, 0, 1, ...p, 0, 0, 1, ...q, 0, 0, 1)
      values.push(...p, ...n, 0, ...q, ...n, 0, ...q, ...n, 1, ...p, ...n, 0, ...q, ...n, 1, ...p, ...n, 1)
    }
    return geometry(new Float32Array(values), [2, 2, 1])
  })()

  // ---- textures ----
  await nextFrame()
  createPicture(gl, 0, assets.photo, anisotropy)
  await nextFrame()

  const rows = Math.ceil(count / 64)
  const heights = new Float32Array(64 * rows * 2)
  for (let id = 0; id < count; id++) heights[id * 2 + 1] = inStar[id]
  const heightTexture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, heightTexture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, 64, rows)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)

  // A small map of the raised heights, so that rods can shade their neighbours.
  const owner = new Int16Array(FIELD * FIELD).fill(-1)
  {
    let first = 0
    for (let id = 0; id < count; id++) {
      const size = data.sizes[id]
      const xs: number[] = [], ys: number[] = []
      for (let i = 0; i < size; i++) {
        xs.push((assets.points[(first + i) * 2] / 60000 + 0.5) * FIELD)
        ys.push((assets.points[(first + i) * 2 + 1] / 60000 + 0.5) * FIELD)
      }
      first += size
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(FIELD - 1, Math.max(...ys)); y++)
        for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(FIELD - 1, Math.max(...xs)); x++) {
          let inside = false
          for (let i = 0, j = size - 1; i < size; j = i++)
            if (ys[i] > y + 0.5 !== ys[j] > y + 0.5 && x + 0.5 < ((xs[j] - xs[i]) * (y + 0.5 - ys[i])) / (ys[j] - ys[i]) + xs[i]) inside = !inside
          if (inside) owner[y * FIELD + x] = id
        }
    }
  }
  await nextFrame()
  const field = new Uint8Array(FIELD * FIELD)
  const fieldTexture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, fieldTexture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, FIELD, FIELD)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  await firstPixels(gl, [[programs.ground, groundMesh.array], [programs.box, sideMesh.array], [programs.rod, rodMesh.array], [programs.column, columnMesh.array]])
  if (gl.isContextLost()) return null

  // ---- state ----
  const height = new Float32Array(count)
  const speed = new Float32Array(count)
  let placement: Placement = { scale: 1, x: 0, y: 0, pitch: 0, slices: 'beside' }
  let width = 1, tall = 1
  let hand: { x: number; y: number } | null = null
  const tilt = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, lean: 0 }
  let rings: { x: number; y: number; age: number; strength: number }[] = []
  let column = 0, saw = 0
  let slices: { t: number; slot: number }[] = []
  const running = new Set<{ start: number; duration: number; step: (t: number) => void; done: () => void }>()
  let frame = 0, last = 0, lost = false

  function camera(): Mat4 {
    const s = placement.scale, near = 1.5, far = 9
    const ox = placement.x + s * CAMERA.centreX, oy = placement.y + s * CAMERA.centreY
    const projection = new Float32Array([
      (2 * s * CAMERA.focal) / width, 0, 0, 0,
      0, (-2 * s * CAMERA.focal) / tall, 0, 0,
      (2 * ox) / width - 1, 1 - (2 * oy) / tall, (far + near) / (far - near), 1,
      0, 0, (-2 * far * near) / (far - near), 0,
    ])
    const view = multiply(translation(CAMERA.x, CAMERA.y, CAMERA.z), multiply(rotationX(CAMERA.tilt + placement.pitch + tilt.pitch + tilt.lean), rotationZ(tilt.yaw)))
    return multiply(projection, view)
  }

  function simulate(dt: number) {
    let moving = false
    for (const ring of rings) ring.age += dt
    rings = rings.filter((ring) => ring.age < 2.4)
    for (let id = 0; id < count; id++) {
      const x = centres[id * 2], y = centres[id * 2 + 1]
      let target = 0
      if (hand) {
        const d2 = (x - hand.x) ** 2 + (y - hand.y) ** 2
        if (d2 < 0.36) target += 0.27 * Math.exp(-d2 / 0.042) * jitter[id]
      }
      for (const ring of rings) {
        const away = Math.hypot(x - ring.x, y - ring.y) - ring.age * 1.05
        if (Math.abs(away) < 0.4) target += ring.strength * Math.exp(-(away * away) / 0.016) * jitter[id] * (1 - ring.age / 2.4)
      }
      const h = height[id]
      if (target < 1e-4 && h < 1e-4 && Math.abs(speed[id]) < 1e-3) { height[id] = 0; speed[id] = 0; continue }
      moving = true
      speed[id] += ((target - h) * 150 - speed[id] * 17) * dt
      height[id] = Math.max(0, h + speed[id] * dt)
    }
    for (const [from, to] of [['yaw', 'toYaw'], ['pitch', 'toPitch']] as const) {
      const gap = tilt[to] - tilt[from]
      if (Math.abs(gap) > 1e-4) { tilt[from] += gap * Math.min(1, dt * 5); moving = true }
    }
    return moving || rings.length > 0
  }

  function sliceModel(t: number, slot: number): Mat4 {
    // Off the top of the column first, then over to the side, turned to face the visitor.
    const lift = easeOut(clamp01(t * 2.2)), go = easeInOut(clamp01((t - 0.18) / 0.82))
    const row = slot - 1
    const beside = placement.slices === 'beside'
    const x = mix(STAR.x, beside ? options.side * (1.28 - row * 0.1) : row * 0.52, go)
    const y = mix(STAR.y, beside ? 0.27 + row * 0.47 : 1.16, go)
    const z = -(COLUMN - SLICE + lift * 0.16) + go * (beside ? 0.5 : 0.36)
    return multiply(translation(x, y, z), multiply(rotationX(go * (beside ? 0.6 : 0.2)), rotationZ(go * options.side * -0.5)))
  }

  function draw() {
    const view = camera()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    for (let id = 0; id < count; id++) heights[id * 2] = height[id]
    gl.activeTexture(gl.TEXTURE1)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, rows, gl.RG, gl.FLOAT, heights)
    for (let i = 0; i < owner.length; i++) {
      const id = owner[i]
      const inColumn = column > 0.001 && Math.hypot(((i % FIELD) + 0.5) / FIELD * 2 - 1 - STAR.x, (Math.floor(i / FIELD) + 0.5) / FIELD * 2 - 1 - STAR.y) < STAR.radius
      const h = (id < 0 ? 0 : height[id]) + (inColumn ? column : 0)
      field[i] = Math.min(255, (h / FIELD_MAX) * 255)
    }
    gl.activeTexture(gl.TEXTURE2)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FIELD, FIELD, gl.RED, gl.UNSIGNED_BYTE, field)

    const bind = ({ program, at }: Linked) => {
      gl.useProgram(program)
      gl.uniformMatrix4fv(at('uCamera'), false, view)
      gl.uniform1i(at('uPhoto'), 0)
      gl.uniform1i(at('uHeights'), 1)
      gl.uniform1i(at('uField'), 2)
      gl.uniform1f(at('uFieldMax'), FIELD_MAX)
      gl.uniformMatrix3fv(at('uLidToTexture'), true, data.lidToTexture)
      return at
    }

    gl.disable(gl.DEPTH_TEST)
    let at = bind(programs.ground)
    gl.uniform1f(at('uDepth'), BOX_DEPTH)
    gl.uniform3fv(at('uShadow'), options.shadow)
    gl.bindVertexArray(groundMesh.array)
    gl.drawArrays(gl.TRIANGLES, 0, groundMesh.count)

    gl.enable(gl.DEPTH_TEST)
    at = bind(programs.box)
    gl.uniform1f(at('uTop'), 0)
    gl.bindVertexArray(sideMesh.array)
    gl.drawArrays(gl.TRIANGLES, 0, sideMesh.count)
    gl.uniform1f(at('uTop'), 1)
    gl.bindVertexArray(lidMesh.array)
    gl.drawArrays(gl.TRIANGLES, 0, lidMesh.count)

    if (column > 0.001 || slices.length > 0) {
      at = bind(programs.column)
      gl.uniform2f(at('uStar'), STAR.x, STAR.y)
      gl.uniform1f(at('uSaw'), saw)
      gl.uniform1f(at('uSawAt'), COLUMN - SLICE)
      gl.bindVertexArray(columnMesh.array)
      if (column > 0.001) {
        gl.uniformMatrix4fv(at('uModel'), false, translation(STAR.x, STAR.y, 0))
        gl.uniform1f(at('uLength'), column)
        gl.drawArrays(gl.TRIANGLES, 0, columnMesh.count)
      }
      gl.uniform1f(at('uSaw'), 0)
      gl.uniform1f(at('uLength'), SLICE)
      for (const slice of slices) {
        gl.uniformMatrix4fv(at('uModel'), false, sliceModel(slice.t, slice.slot))
        gl.drawArrays(gl.TRIANGLES, 0, columnMesh.count)
      }
    }

    at = bind(programs.rod)
    gl.uniform1f(at('uColumn'), column)
    gl.uniform2f(at('uTilt'), tilt.yaw, tilt.pitch)
    gl.bindVertexArray(rodMesh.array)
    gl.drawArrays(gl.TRIANGLES, 0, rodMesh.count)
  }

  function tick(now: number) {
    frame = 0
    if (lost) return
    const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016)
    last = now
    for (const animation of [...running]) {
      const t = clamp01((now - animation.start) / animation.duration)
      animation.step(t)
      if (t === 1) { running.delete(animation); animation.done() }
    }
    // Two half steps keep the springs steady when frames are slow.
    const early = simulate(dt / 2)
    const moving = simulate(dt / 2) || early
    draw()
    if (moving || running.size > 0 || hand) wake()
    else last = 0
  }
  const wake = () => { if (!frame && !lost) frame = requestAnimationFrame(tick) }

  function animate(duration: number, step: (t: number) => void) {
    return new Promise<void>((done) => {
      running.add({ start: performance.now(), duration: options.calm ? 1 : duration, step, done })
      wake()
    })
  }

  function resize() {
    const box = canvas.getBoundingClientRect()
    width = Math.max(1, box.width)
    tall = Math.max(1, box.height)
    const ratio = pixelRatio(width)
    const across = Math.round(width * ratio), down = Math.round(tall * ratio)
    // A new size makes the browser build the whole sheet again, so the same size is not set twice.
    if (canvas.width !== across || canvas.height !== down) { canvas.width = across; canvas.height = down }
    wake()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  const onLost = (event: Event) => { event.preventDefault(); lost = true; canvas.dataset.lost = '' }
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    place(next) { placement = next; resize() },
    point(x, y) {
      const [px, py] = pointOnPlane(camera(), (x / width) * 2 - 1, 1 - (y / tall) * 2, -0.08)
      const on = Math.abs(px) < 1.12 && Math.abs(py) < 1.12
      hand = on ? { x: px, y: py } : null
      if (!options.calm) {
        tilt.toYaw = clamp01((px + 1.4) / 2.8) * 0.14 - 0.07
        tilt.toPitch = clamp01((py + 1.4) / 2.8) * -0.08 + 0.04
      }
      wake()
      return on
    },
    release() { hand = null; tilt.toYaw = 0; tilt.toPitch = 0; wake() },
    ripple(x, y, strength = 0.2) {
      if (options.calm) return
      const [px, py] = x === undefined || y === undefined ? [STAR.x, STAR.y] : pointOnPlane(camera(), (x / width) * 2 - 1, 1 - (y / tall) * 2, 0)
      rings.push({ x: px, y: py, age: 0, strength })
      wake()
    },
    async cut() {
      const from = column, lean = tilt.lean
      await animate(from > 0.5 ? 260 : 950, (t) => {
        column = mix(from, COLUMN, easeOut(t))
        tilt.lean = mix(lean, 0.12, easeOut(t))
      })
      await animate(420, (t) => { saw = Math.max(0.002, t * 1.1) })
      saw = 0
      column = COLUMN - SLICE
      const slice = { t: 0, slot: slices.length }
      slices.push(slice)
      await animate(1050, (t) => { slice.t = t })
    },
    async restore() {
      const from = column, lean = tilt.lean
      await animate(700, (t) => { for (const slice of slices) slice.t = Math.min(slice.t, 1 - t) })
      slices = []
      column = from
      await animate(600, (t) => {
        column = mix(from, 0, easeInOut(t))
        tilt.lean = mix(lean, 0, easeInOut(t))
      })
    },
    destroy() {
      cancelAnimationFrame(frame)
      lost = true
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
