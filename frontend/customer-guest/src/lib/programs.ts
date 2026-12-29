/** What every live scene here shares: its shaders become ready without stopping the page, and only one scene starts at a time. */

export type Linked = { program: WebGLProgram; at: (uniform: string) => WebGLUniformLocation | null };

export const nextFrame = () => new Promise<number>((done) => { requestAnimationFrame(done); });

/**
 * Compiles and links all programs of a scene. To ask a shader for its status right away is to wait for it, and on some
 * computers that stops the page for a second. So nothing is asked until the browser says that everything is done, and
 * a browser that cannot say so gets a few frames first.
 */
export async function linkPrograms<Name extends string>(gl: WebGL2RenderingContext, sources: Record<Name, [vertex: string, fragment: string]>): Promise<Record<Name, Linked>> {
  const tells = gl.getExtension('KHR_parallel_shader_compile');
  const begun = (Object.entries(sources) as [Name, [string, string]][]).map(([name, pair]) => {
    const program = gl.createProgram();
    const shaders = pair.map((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    return { name, program, shaders };
  });
  gl.flush();
  if (tells) do await nextFrame(); while (!gl.isContextLost() && begun.some(({ program }) => !gl.getProgramParameter(program, tells.COMPLETION_STATUS_KHR)));
  else for (let i = 0; i < 8; i += 1) await nextFrame();
  return Object.fromEntries(begun.map(({ name, program, shaders }) => {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`linkPrograms: ${name}: ${shaders.map((shader) => gl.getShaderInfoLog(shader)).join(' ')} ${gl.getProgramInfoLog(program)}`);
    const known = new Map<string, WebGLUniformLocation | null>();
    const at = (uniform: string) => {
      if (!known.has(uniform)) known.set(uniform, gl.getUniformLocation(program, uniform));
      return known.get(uniform)!;
    };
    return [name, { program, at }];
  })) as Record<Name, Linked>;
}

/**
 * The graphics card finishes a program when it first draws with it, and that takes time too. One pixel per program, each in
 * a frame of its own, gets it over with while the photograph still stands in front. The scene sets its blending before.
 */
export async function firstPixels(gl: WebGL2RenderingContext, drawn: [Linked, WebGLVertexArrayObject | null][]) {
  for (const [{ program }, shape] of drawn) {
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    gl.useProgram(program);
    gl.bindVertexArray(shape);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.flush();
    await nextFrame();
  }
}

let turn: Promise<unknown> = Promise.resolve();
/** Runs one start after the other, each with two frames of rest behind it. */
export function oneAtATime<Made>(start: () => Promise<Made>): Promise<Made> {
  const mine = turn.then(start);
  turn = mine.catch(() => { /* its own scene reports it */ }).then(nextFrame).then(nextFrame);
  return mine;
}
