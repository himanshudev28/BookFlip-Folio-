/**
 * The premium page turn: a real folded sheet, on the GPU.
 *
 * ## Why this is not the strip renderer
 *
 * `Leaf.tsx` bends a sheet by cutting it into vertical strips and nesting their
 * rotations. That is a good approximation of a cylinder and it costs nothing —
 * but it can only ever bend about one axis, the spine, because the strips are
 * cut parallel to it. A corner peel needs the fold to run *diagonally* across
 * the sheet, and no arrangement of vertical strips can do that.
 *
 * ## The model
 *
 * A sheet of paper cannot stretch. Every convincing page-turn is therefore some
 * form of *developable surface*: a flat region, a curved crease, and possibly
 * another flat region folded back over the first. That is exactly what is built
 * here, and it is defined by only two things:
 *
 *   - a **fold line** in the page's own plane, and
 *   - a **crease radius** `R`.
 *
 * Take a material point at perpendicular distance `d` beyond the fold line.
 * It has to travel `d` of arc-length, so:
 *
 *     phi = d / R
 *     0 <= phi <= pi   the point is on the rounded crease:
 *                      in-plane offset  R*sin(phi),  height  R*(1 - cos(phi))
 *     phi >  pi        the crease is used up; the rest lies flat and mirrored,
 *                      at height 2R, running back the other way
 *
 * That single expression gives every stage of a turn. Early on, `R` is large
 * relative to the little material that is past the fold, so `phi` never reaches
 * pi and the page merely *bows*. Mid-turn the crease is a tall arch. At the end
 * `R` has shrunk to nothing and the page lies flat and mirrored on the far side
 * — which is a completed turn.
 *
 * ## Where the fold line comes from
 *
 * It is the perpendicular bisector of the sheet's free corner and wherever that
 * corner is being taken. Folding paper *is* mirroring it about a line, and the
 * mirror line between a point and its image is precisely that bisector. Two
 * consequences fall out for free rather than being programmed:
 *
 *   - Take the corner straight across and the bisector stays vertical: the
 *     whole sheet turns about the spine, like a button-press turn.
 *   - Take it up or down as well and the bisector tilts: the corner peels
 *     diagonally, and the rest of the page stays put. That is the gesture this
 *     renderer exists for.
 *
 * Better still, when the corner is held at its natural distance from the spine
 * — paper being inextensible, that distance cannot change — the bisector always
 * passes exactly through the spine, so the sheet pivots on its binding without
 * that ever being special-cased.
 *
 * ## Which face you see
 *
 * Not a branch on which side of the fold a point is, but the physical test: if
 * the surface normal faces the reader, they are looking at the front of the
 * sheet; otherwise they are looking at its back. The crease passes through
 * normal-perpendicular-to-view at exactly the silhouette, so the front/back
 * changeover lands pixel-perfect on the edge of the fold with no seam to tune.
 */

/** Fixed key light: high, to the reader's left, slightly in front. */
const LIGHT: [number, number, number] = [-0.42, -0.5, 0.76]

const VERTEX_SHADER = `
precision highp float;

attribute vec2 aUv;

uniform vec2 uPageSize;     // page width/height, CSS px
uniform vec2 uOrigin;       // container coords of the page's spine-side top corner
uniform vec2 uFoldPoint;    // a point on the fold line, page space
uniform vec2 uFoldNormal;   // unit normal, pointing toward the material that folds
uniform float uRadius;      // crease radius, page-space px
uniform float uFocal;       // camera distance, CSS px
uniform vec2 uViewCenter;   // vanishing point, container coords
uniform vec4 uRect;         // canvas rect in container coords: x0, y0, x1, y1
uniform float uZRange;
uniform float uFlatten;     // 1 for the shadow pass: project as if lying on the page
uniform vec2 uShadowSlip;   // how far the shadow slides per unit of height

varying vec2 vUv;
varying vec3 vNormal;
varying float vHeight;

const float PI = 3.14159265359;

void main() {
  vec2 q = aUv * uPageSize;
  float d = dot(q - uFoldPoint, uFoldNormal);

  vec3 nrm = vec3(0.0, 0.0, 1.0);
  vec2 flat2 = q;
  float z = 0.0;

  if (d > 0.0) {
    float phi = d / uRadius;
    float capped = min(phi, PI);
    // Offset from the fold line: around the crease, then flat and mirrored.
    float offset = uRadius * sin(capped) - max(0.0, d - PI * uRadius);
    flat2 = q - uFoldNormal * (d - offset);
    z = uRadius * (1.0 - cos(capped));
    // Rotating the flat normal (0,0,1) through the same angle the surface has
    // turned. Beyond the crease capped sticks at PI, so the mirrored flat
    // part correctly ends up facing away from the reader.
    nrm = normalize(vec3(uFoldNormal * (-sin(capped)), cos(capped)));
  }

  vUv = aUv;
  vNormal = nrm;
  vHeight = z;

  // The shadow is cast onto the page beneath, so it is drawn flat and slid
  // along the light direction by however far the sheet is standing off it.
  vec2 world = uOrigin + flat2 + uShadowSlip * z;
  float lift = mix(z, 0.0, uFlatten);
  float s = uFocal / max(uFocal - lift, 1.0);
  vec2 screen = uViewCenter + (world - uViewCenter) * s;

  vec2 ndc = vec2(
    (screen.x - uRect.x) / (uRect.z - uRect.x) * 2.0 - 1.0,
    1.0 - (screen.y - uRect.y) / (uRect.w - uRect.y) * 2.0
  );
  // Nearer the reader is smaller, to suit gl.LESS. The shadow is pushed to the
  // back of the range so the sheet always wins over its own shadow.
  float depth = mix(-lift / uZRange, 0.9, uFlatten);
  gl_Position = vec4(ndc, depth, 1.0);
}
`

const FRAGMENT_SHADER = `
precision highp float;

uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec3 uLight;
uniform float uSheen;
uniform float uShade;
uniform float uShadowAlpha;  // > 0 puts this draw into shadow mode
uniform float uPageWidth;

varying vec2 vUv;
varying vec3 vNormal;
varying float vHeight;

void main() {
  if (uShadowAlpha > 0.0) {
    // Only the lifted part of the sheet casts anything; the part still lying on
    // the book is in contact with it, and contact shadows have no penumbra.
    float rise = smoothstep(0.0, 0.02 * uPageWidth, vHeight);
    float spread = exp(-vHeight / (0.55 * uPageWidth));
    gl_FragColor = vec4(0.0, 0.0, 0.0, uShadowAlpha * rise * spread);
    return;
  }

  vec3 n = normalize(vNormal);
  bool front = n.z > 0.0;

  // The reverse of a sheet carries the next page, printed the other way round:
  // material a third of the way from the spine on this side is a third of the
  // way from the spine on that side, which is two thirds across its image.
  vec4 tex = front ? texture2D(uFront, vUv) : texture2D(uBack, vec2(1.0 - vUv.x, vUv.y));

  // Light the face that is actually pointed at the reader.
  vec3 lit = front ? n : -n;
  float diffuse = max(dot(lit, uLight), 0.0);
  vec3 half3 = normalize(uLight + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(lit, half3), 0.0), 34.0) * uSheen;

  // Calibrated so a flat, unturned sheet comes out at exactly 1.0 and is
  // therefore indistinguishable from the page beneath it at rest.
  float lambert = 0.354 + 0.85 * diffuse;
  float shade = mix(1.0, lambert, uShade);

  // Paper is thin. What is behind the sheet darkens the back of it a little,
  // which is most of why the reverse of a lifted page never looks like card.
  float paper = front ? 1.0 : 0.93;

  vec3 rgb = tex.rgb * shade * paper + spec;
  gl_FragColor = vec4(rgb, 1.0);
}
`

export interface FoldParams {
  /** Page size in CSS px. */
  width: number
  height: number
  /** Container coords of the page's spine-side top corner. */
  originX: number
  originY: number
  /** Where the sheet's free corner is being taken, in page space. */
  cornerX: number
  cornerY: number
  /** Which point on the fore edge is being held, in page space (0 = top). */
  grabY: number
  /** Peak crease radius as a fraction of page width. */
  curlRadius: number
  /** 0–1 along the turn, used only to open and close the crease. */
  progress: number
  focal: number
  sheen: number
  shade: number
  castShadow: number
}

export interface PageFlipTextures {
  front: HTMLCanvasElement | null
  back: HTMLCanvasElement | null
}

/** Grid resolution. The crease is the only place curvature is high, and at this
 *  density it spans enough cells to be smooth from any angle the sheet reaches. */
const COLS = 72
const ROWS = 40

/**
 * Everything a mounted sheet needs on the GPU. Created once per turn, disposed
 * when the turn ends — the same lifetime as the strip renderer's canvases.
 */
export class PageFlipRenderer {
  private gl: WebGLRenderingContext
  private program: WebGLProgram
  private uvBuffer: WebGLBuffer
  private indexBuffer: WebGLBuffer
  private indexCount: number
  private frontTex: WebGLTexture
  private backTex: WebGLTexture
  private loc: Record<string, WebGLUniformLocation | null>
  private aUv: number
  private disposed = false

  private constructor(gl: WebGLRenderingContext, program: WebGLProgram) {
    this.gl = gl
    this.program = program

    const { uv, indices } = buildGrid()
    this.uvBuffer = mustCreate(gl.createBuffer(), 'buffer')
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)

    this.indexBuffer = mustCreate(gl.createBuffer(), 'buffer')
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    this.indexCount = indices.length

    this.frontTex = createTexture(gl)
    this.backTex = createTexture(gl)

    this.aUv = gl.getAttribLocation(program, 'aUv')
    const names = [
      'uPageSize', 'uOrigin', 'uFoldPoint', 'uFoldNormal', 'uRadius', 'uFocal',
      'uViewCenter', 'uRect', 'uZRange', 'uFlatten', 'uShadowSlip',
      'uFront', 'uBack', 'uLight', 'uSheen', 'uShade', 'uShadowAlpha', 'uPageWidth',
    ]
    this.loc = {}
    for (const n of names) this.loc[n] = gl.getUniformLocation(program, n)
  }

  /**
   * Returns null rather than throwing when WebGL is unavailable or the shaders
   * will not build. Every such case is a device the reader is *already* holding,
   * so the only useful response is to hand the turn back to the strip renderer.
   */
  static create(canvas: HTMLCanvasElement): PageFlipRenderer | null {
    let gl: WebGLRenderingContext | null = null
    try {
      const opts: WebGLContextAttributes = {
        alpha: true,
        antialias: true,
        depth: true,
        premultipliedAlpha: true,
        // The sheet is redrawn from scratch every frame, so there is nothing to
        // preserve, and saying so lets the driver skip a copy per frame.
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      }
      gl = (canvas.getContext('webgl', opts) ??
        canvas.getContext('experimental-webgl', opts)) as WebGLRenderingContext | null
    } catch {
      return null
    }
    if (!gl) return null

    const program = buildProgram(gl)
    if (!program) return null
    try {
      return new PageFlipRenderer(gl, program)
    } catch {
      // Allocating a buffer or a texture can still fail after a context has
      // been handed over — a machine low on GPU memory, most often. Returning
      // null keeps that on the same path as "no WebGL at all" rather than
      // letting it throw out of a layout effect and take the reader down.
      gl.deleteProgram(program)
      return null
    }
  }

  /** Uploads the two page bitmaps. Called once, when the sheet mounts. */
  setTextures({ front, back }: PageFlipTextures): void {
    if (this.disposed) return
    uploadTexture(this.gl, this.frontTex, front)
    uploadTexture(this.gl, this.backTex, back)
  }

  /**
   * Sizes the drawing buffer. `rect` is the region of the book the canvas
   * covers, in container coordinates — wider than the page itself, because a
   * turning sheet swings clear across the spine and its shadow further still.
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    if (this.disposed) return
    const w = Math.max(1, Math.round(cssWidth * dpr))
    const h = Math.max(1, Math.round(cssHeight * dpr))
    const canvas = this.gl.canvas as HTMLCanvasElement
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    this.gl.viewport(0, 0, w, h)
  }

  draw(p: FoldParams, rect: { x0: number; y0: number; x1: number; y1: number }): void {
    if (this.disposed) return
    const gl = this.gl

    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    // Both faces of a sheet of paper are worth drawing.
    gl.disable(gl.CULL_FACE)

    gl.useProgram(this.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer)
    gl.enableVertexAttribArray(this.aUv)
    gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)

    const fold = foldLine(p)
    const u = this.loc

    gl.uniform2f(u.uPageSize, p.width, p.height)
    gl.uniform2f(u.uOrigin, p.originX, p.originY)
    gl.uniform2f(u.uFoldPoint, fold.px, fold.py)
    gl.uniform2f(u.uFoldNormal, fold.nx, fold.ny)
    gl.uniform1f(u.uRadius, fold.radius)
    gl.uniform1f(u.uFocal, p.focal)
    // The book's own centre, so the sheet lifts toward the reader rather than
    // toward the corner of whatever region the canvas happens to cover.
    gl.uniform2f(u.uViewCenter, rect.x0 + (rect.x1 - rect.x0) / 2, p.originY + p.height / 2)
    gl.uniform4f(u.uRect, rect.x0, rect.y0, rect.x1, rect.y1)
    gl.uniform1f(u.uZRange, Math.max(1, p.width * 2))
    gl.uniform3f(u.uLight, LIGHT[0], LIGHT[1], LIGHT[2])
    gl.uniform1f(u.uSheen, p.sheen)
    gl.uniform1f(u.uShade, p.shade)
    gl.uniform1f(u.uPageWidth, p.width)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.uniform1i(u.uFront, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.uniform1i(u.uBack, 1)

    // --- shadow, first, so the sheet lands on top of it ---
    if (p.castShadow > 0) {
      gl.depthMask(false)
      gl.uniform1f(u.uFlatten, 1)
      // Three offset copies. A real blur would need a second framebuffer and a
      // separable pass for a shape that is never in focus anyway; three taps at
      // a third of the strength are indistinguishable at this softness.
      const taps: Array<[number, number]> = [
        [0.26, 0.2],
        [0.32, 0.26],
        [0.2, 0.15],
      ]
      gl.uniform1f(u.uShadowAlpha, (p.castShadow / taps.length) * 1.15)
      for (const [sx, sy] of taps) {
        gl.uniform2f(u.uShadowSlip, sx, sy)
        gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
      }
      gl.depthMask(true)
    }

    // --- the sheet ---
    gl.uniform1f(u.uShadowAlpha, 0)
    gl.uniform1f(u.uFlatten, 0)
    gl.uniform2f(u.uShadowSlip, 0, 0)
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
  }

  /** Clears the sheet without tearing anything down, for between turns. */
  clear(): void {
    if (this.disposed) return
    this.gl.clearColor(0, 0, 0, 0)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const gl = this.gl
    gl.deleteTexture(this.frontTex)
    gl.deleteTexture(this.backTex)
    gl.deleteBuffer(this.uvBuffer)
    gl.deleteBuffer(this.indexBuffer)
    gl.deleteProgram(this.program)
    // Frees the drawing buffer immediately rather than at the whim of the GC.
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

/**
 * The one WebGL surface, shared by every turn for the life of the page.
 *
 * A sheet is mounted and unmounted on *every single page turn*, and building a
 * context per turn would mean creating a drawing buffer and compiling two
 * shaders each time — tens of milliseconds, spent exactly when the reader has
 * just asked for something to move. Browsers also cap live contexts at around
 * sixteen and silently drop the oldest past that, which at one per turn is not
 * a theoretical limit.
 *
 * So the canvas outlives the component and is simply re-parented into whichever
 * sheet is currently mounted. Moving a canvas in the DOM does not disturb its
 * context; only detaching it from the document entirely would.
 */
let shared: { canvas: HTMLCanvasElement; renderer: PageFlipRenderer } | null = null
let unsupported = false

export function acquirePageFlipSurface(): { canvas: HTMLCanvasElement; renderer: PageFlipRenderer } | null {
  if (unsupported) return null
  if (shared) return shared

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const renderer = PageFlipRenderer.create(canvas)
  if (!renderer) {
    // Nothing about this device is going to change during the session, so the
    // answer is cached and every later turn goes straight to the strip sheet.
    unsupported = true
    return null
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    // Without preventDefault the context can never be restored. Dropping the
    // shared surface means the next turn builds a fresh one; the turn that was
    // in flight loses its sheet, which is rare enough to be worth not treating
    // a recoverable blip as "this device cannot do WebGL".
    event.preventDefault()
    shared = null
  })

  shared = { canvas, renderer }
  return shared
}

/**
 * The fold line, and how rounded its crease is, for one frame.
 *
 * Exported because it is the whole geometric argument of this file and is worth
 * being able to check on its own: given a corner position, where does the paper
 * bend?
 */
export function foldLine(p: FoldParams): {
  px: number
  py: number
  nx: number
  ny: number
  radius: number
} {
  // The corner as it starts: on the fore edge, level with wherever it is held.
  const c0x = p.width
  const c0y = p.grabY

  let dx = c0x - p.cornerX
  let dy = c0y - p.cornerY
  let len = Math.hypot(dx, dy)
  if (len < 1e-4) {
    // Nothing has moved: park the fold line just off the fore edge, where it
    // folds nothing at all.
    return { px: p.width + 1, py: p.grabY, nx: 1, ny: 0, radius: Math.max(1, p.curlRadius * p.width) }
  }

  // Normal points back toward the corner's starting position — the side of the
  // line the material that lifts is on.
  const nx = dx / len
  const ny = dy / len
  const px = (c0x + p.cornerX) / 2
  const py = (c0y + p.cornerY) / 2

  // The crease opens as the turn begins and closes as it completes: a sheet
  // lying flat on either side has no crease at all, and one standing at the top
  // of its arc has the most. Anything that did not return to zero at the end
  // would leave the turned page permanently bowed.
  const swing = Math.sin(Math.PI * Math.min(1, Math.max(0, p.progress)))
  const radius = Math.max(0.5, p.curlRadius * p.width * swing)

  return { px, py, nx, ny, radius }
}

/**
 * Where the free corner is taken, for a given point in the turn.
 *
 * Straight across the book, with a slight rise: real pages do not travel on a
 * rail, and the tilt this puts into the fold line is what stops a button-press
 * turn from looking mechanical. `peel` is the reader's own vertical drag, and
 * it is added on top.
 */
export function cornerFor(
  progress: number,
  width: number,
  height: number,
  grabY: number,
  peel: number,
): { x: number; y: number } {
  const p = Math.min(1, Math.max(0, progress))
  const x = width * (1 - 2 * p)
  // The same envelope the crease radius uses: nothing at either rest position,
  // everything at the top of the arc. Both ends matter. A sheet still lying
  // flat has no lifted corner to peel, and dragging up before dragging across
  // would otherwise fold the whole bottom of the page over on a horizontal
  // crease — a paper aeroplane, not a page turn. A sheet that has landed is
  // flat by definition, and any tilt left in the fold lands it visibly crooked.
  const lift = Math.sin(Math.PI * p)
  const drift = -lift * height * 0.05
  const y = grabY + drift + peel * height * lift

  // Paper does not stretch: the corner cannot get further from the point on the
  // spine it is anchored to than it started. Pulling it past that just slides it
  // around the circle, which is exactly what the corner of a real page does.
  const dx = x
  const dy = y - grabY
  const reach = Math.hypot(dx, dy)
  if (reach > width && reach > 1e-4) {
    const k = width / reach
    return { x: dx * k, y: grabY + dy * k }
  }
  return { x, y }
}

// ------------------------------------------------------------------ plumbing

function buildGrid(): { uv: Float32Array; indices: Uint16Array } {
  const uv = new Float32Array((COLS + 1) * (ROWS + 1) * 2)
  let i = 0
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      uv[i++] = c / COLS
      uv[i++] = r / ROWS
    }
  }

  const indices = new Uint16Array(COLS * ROWS * 6)
  let k = 0
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c
      const b = a + 1
      const d = a + (COLS + 1)
      const e = d + 1
      indices[k++] = a
      indices[k++] = d
      indices[k++] = b
      indices[k++] = b
      indices[k++] = d
      indices[k++] = e
    }
  }
  return { uv, indices }
}

function buildProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  if (!vs || !fs) return null

  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createTexture(gl: WebGLRenderingContext): WebGLTexture {
  const tex = mustCreate(gl.createTexture(), 'texture')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  // A page bitmap is never a power of two, so no mipmaps and no repeat: WebGL 1
  // renders such a texture as solid black otherwise, which on a turning page is
  // unmistakable and completely silent.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  // One white pixel until the real page arrives — blank paper, not a black hole.
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([255, 255, 255, 255]))
  return tex
}

function uploadTexture(
  gl: WebGLRenderingContext,
  tex: WebGLTexture,
  source: HTMLCanvasElement | null,
): void {
  gl.bindTexture(gl.TEXTURE_2D, tex)
  if (!source || source.width === 0 || source.height === 0) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]))
    return
  }

  // A page rendered at a high zoom can exceed what the driver will accept, and
  // an oversized upload is not an error — it is a black page.
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const longest = Math.max(source.width, source.height)
  const image = longest > max ? downscale(source, max / longest) : source

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
}

function downscale(source: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.floor(source.width * scale))
  out.height = Math.max(1, Math.floor(source.height * scale))
  const ctx = out.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, out.width, out.height)
  }
  return out
}

function mustCreate<T>(value: T | null, what: string): T {
  if (!value) throw new Error(`could not create WebGL ${what}`)
  return value
}
