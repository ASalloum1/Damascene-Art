/** Uploads a picture that loadPicture brought, with its alpha already multiplied in, so that soft edges mix cleanly. */
export function createPicture(gl: WebGL2RenderingContext, unit: number, picture: ImageBitmap, anisotropy: EXT_texture_filter_anisotropic | null) {
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  return texture
}

export async function loadPicture(url: string): Promise<ImageBitmap> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`loadPicture: ${url} answered ${response.status}`)
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
}

export const pixelRatio = (width: number) => Math.min(devicePixelRatio || 1, width < 700 ? 1.75 : 2)
