/** Column-major 4×4 matrices, only what the mosaic needs. */
export type Mat4 = Float32Array

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k]
      out[c * 4 + r] = sum
    }
  return out
}

export function rotationX(angle: number): Mat4 {
  const c = Math.cos(angle), s = Math.sin(angle)
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1])
}

export function rotationZ(angle: number): Mat4 {
  const c = Math.cos(angle), s = Math.sin(angle)
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
}

export function translation(x: number, y: number, z: number): Mat4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1])
}

/** Point on the plane z = level that a clip-space position looks at. */
export function pointOnPlane(m: Mat4, clipX: number, clipY: number, level: number): [number, number] {
  // (row0 - x·row3)·p = 0 and (row1 - y·row3)·p = 0, two equations for x and y
  const row = (r: number, at: number) => [m[r] - at * m[3], m[4 + r] - at * m[7], m[8 + r] - at * m[11], m[12 + r] - at * m[15]]
  const [a, b, c, d] = row(0, clipX)
  const [e, f, g, h] = row(1, clipY)
  const p = -(c * level + d), q = -(g * level + h)
  const det = a * f - b * e
  return [(p * f - b * q) / det, (a * q - p * e) / det]
}
