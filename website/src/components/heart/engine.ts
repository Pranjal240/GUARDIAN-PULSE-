// WebGL2 renderer for the anatomical heart. It beats (upper chambers first), turns, goes
// see-through, shows a blocked artery, and dissolves into points that form a heartbeat line and
// the Guardian Pulse shield. Geometry: public/models (see ATTRIBUTION.txt), built by scripts/build-heart.mjs.
import { beatValue } from '@/lib/ecg'

export const PART = { mitral: 0, tricuspid: 1, aorticValve: 2, pulmonaryValve: 3, papillary: 4, leftAtrium: 5, rightAtrium: 6, rightVentricle: 7, septum: 8, leftVentricle: 9, aorta: 10, pulmonaryArtery: 11, venaCava: 12, pulmonaryVeins: 13, lad: 14, rca: 15, lcx: 16 } as const

type V3 = [number, number, number]
export interface HeartInfo {
  vertices: number; indices: number; scale: number; credit: string
  centres: { atria: V3; ventricles: V3 }
  anchors: Record<string, V3>
  lad: V3[]
}
export interface HeartState {
  /** turn about the vertical axis and camera elevation, radians */
  spin: number; el: number
  /** heart radius as a share of the short side; centre offset in clip units */
  size: number; ox: number; oy: number
  /** squeeze of the upper and lower chambers 0..1 */
  atria: number; ventricles: number; time: number
  /** 0..1 progress: points gathering into the heart, heart → heartbeat line, line → shield */
  assemble: number; toLine: number; toLogo: number
  xray: number; arteries: number; attack: number
  /** highlighted part id, or -1 */
  focus: number; focusAmount: number
  /** colour of the surroundings (0..1 rgb); it wraps round the edges so the heart sits in the scene */
  tint?: [number, number, number]
}
export interface Heart {
  info: HeartInfo
  resize: () => void
  /** render at a lower resolution, for graphics chips that cannot hold the frame rate */
  lighten: () => void
  draw: (s: HeartState) => void
  /** where a model point lands on the canvas in CSS pixels, and whether it faces the viewer */
  project: (p: V3) => { x: number; y: number; front: boolean }
  destroy: () => void
}

// slow-changing colour variation is worked out per vertex, so each pixel pays for less
const NOISE = `float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aInfo;   // part, starved muscle weight, random
layout(location=3) in vec3 aLine;
layout(location=4) in vec3 aLogo;
layout(location=5) in vec3 aScatter;
uniform mat4 uVP, uModel;
uniform vec2 uOffset;
uniform vec3 uCentreA, uCentreV;
uniform float uAtria, uVent, uTime, uAssemble, uToLine, uToLogo, uAttack, uPoint, uPointScale, uFit;
out vec3 vN, vW, vObj;
flat out float vPart;
out float vStarved, vRand, vGone;
out vec2 vTone;
${NOISE}float stage(float t, float r) { return smoothstep(0.0, 1.0, clamp(t * 1.7 - r * 0.7, 0.0, 1.0)); }
void main() {
  vec3 p = aPos;
  float part = aInfo.x, starved = aInfo.y, r = aInfo.z;
  bool upper = part == 5.0 || part == 6.0;
  bool lower = part == 4.0 || (part >= 7.0 && part <= 9.0) || part >= 14.0;
  if (upper) {
    p = uCentreA + (p - uCentreA) * (1.0 - 0.08 * uAtria);
  } else if (lower) {
    // squeeze and wring, weaker where the muscle gets no blood
    float s = uVent * (1.0 - 0.9 * uAttack * starved);
    vec3 q = p - uCentreV;
    float a = s * 0.16 * q.y;
    q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.xz;
    q.xz *= 1.0 - 0.085 * s;
    q.y *= 1.0 - 0.05 * s;
    p = uCentreV + q;
  } else if (part <= 1.0) {
    p.y -= 0.035 * uVent;
  } else if (part == 10.0 || part == 11.0) {
    p += aNrm * 0.014 * uVent;
  }
  vec3 w = (uModel * vec4(p, 1.0)).xyz;
  float a = stage(uAssemble, r), l = stage(uToLine, r), g = stage(uToLogo, r);
  // Only the points travel; the surface stays put and dissolves. Moving the triangles vertex by vertex
  // stretches 185k of them across the screen, which times out the graphics card.
  if (uPoint > 0.5) {
    w = mix(aScatter, w, a);
    w = mix(w, vec3(aLine.x * uFit, aLine.yz), l);
    w = mix(w, aLogo, g);
    float travel = a * (1.0 - a) + l * (1.0 - l) + g * (1.0 - g);
    w += travel * 0.55 * vec3(sin(r * 40.0 + uTime * 2.0), cos(r * 31.0 + uTime * 1.7), sin(r * 53.0 + uTime * 1.3));
  }
  vGone = clamp(max(max(l, g), 1.0 - a), 0.0, 1.0);
  vW = w; vN = mat3(uModel) * aNrm; vObj = aPos; vPart = part; vStarved = starved; vRand = r;
  vTone = vec2(noise(aPos * 3.4), noise(aPos * 9.0 + 3.0) * 0.72 + noise(aPos * 24.0) * 0.28);
  gl_Position = uVP * vec4(w, 1.0);
  gl_Position.xy += uOffset * gl_Position.w;
  gl_PointSize = uPoint > 0.5 ? min(uPointScale * (0.55 + 0.9 * r) / max(gl_Position.w, 1.0), uPointScale * 0.3) : 1.0;
}`

const FRAG = `#version 300 es
precision highp float;
uniform vec3 uEye, uCentreV, uOrigin, uTint;
uniform float uAlpha, uAttack, uArteries, uTime, uFocus, uFocusAmount, uPoint, uToLine, uToLogo;
in vec3 vN, vW, vObj;
flat in float vPart;
in float vStarved, vRand, vGone;
in vec2 vTone;
out vec4 color;
${NOISE}vec3 tissue(int part) {
  if (part <= 3) return vec3(0.84, 0.68, 0.53);
  if (part == 4) return vec3(0.52, 0.19, 0.16);
  if (part == 5 || part == 6) return vec3(0.47, 0.155, 0.15);
  if (part == 8) return vec3(0.55, 0.17, 0.14);
  if (part <= 9) return vec3(0.52, 0.115, 0.095);
  if (part == 10) return vec3(0.67, 0.37, 0.31);
  if (part == 11) return vec3(0.42, 0.24, 0.32);
  if (part <= 13) return vec3(0.31, 0.13, 0.20);
  return vec3(0.60, 0.07, 0.05);
}
void main() {
  int part = int(vPart + 0.5);
  if (uPoint > 0.5) {
    if (vGone < 0.03) discard;
    vec2 d = gl_PointCoord - 0.5;
    float disc = smoothstep(0.25, 0.04, dot(d, d));
    if (disc <= 0.0) discard;
    vec3 c = vec3(0.86, 0.20, 0.16);
    c = mix(c, vRand < 0.82 ? vec3(0.37, 0.84, 0.59) : vec3(0.93, 0.84, 0.66), uToLine);
    // the shield lands on beige, so it takes the deep brand green and ink
    c = mix(c, vRand < 0.84 ? vec3(0.09, 0.38, 0.235) : vec3(0.09, 0.07, 0.05), uToLogo);
    float alpha = min(1.0, vGone * 1.4) * disc * uAlpha;
    color = vec4(c * alpha, alpha);
    return;
  }
  if (vGone > 0.02 && hash(vObj * 173.0) < vGone) discard;
  // the great vessels melt away at their ends instead of stopping like cut pipes
  float alpha = uAlpha;
  if (part >= 10 && part <= 13) alpha *= 1.0 - smoothstep(0.70, 1.08, length((vObj - vec3(0.0, 0.12, 0.0)) * vec3(1.0, vObj.y < 0.12 ? 1.12 : 0.82, 1.0)));
  if (alpha < 0.004) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vW);
  if (dot(n, v) < 0.0) n = -n;
  vec3 base = tissue(part);
  // muscle fibres run obliquely round the chambers
  float fibre = noise(vec3(vObj.x * 38.0 + vObj.y * 24.0, vObj.y * 7.0, vObj.z * 38.0 - vObj.y * 24.0));
  float mottle = vTone.x;
  base *= 0.81 + 0.16 * fibre + 0.24 * mottle;
  // deeper, bluer muscle in patches keeps it from reading as one flat red
  if (part <= 9 && part >= 4) base = mix(base, base * vec3(0.80, 0.78, 0.94), smoothstep(0.55, 0.22, mottle));
  // fat along the groove between upper and lower chambers
  if (part == 5 || part == 6 || part == 7 || part == 9) {
    float band = exp(-pow((vObj.y - uCentreV.y - 0.40) * 3.8, 2.0));
    float fat = smoothstep(0.40, 0.80, vTone.y) * band;
    base = mix(base, vec3(0.80, 0.61, 0.39), fat * 0.70);
  }
  float sick = uAttack * vStarved;
  base = mix(base, vec3(0.27, 0.17, 0.22), sick * 0.9);
  // fine surface relief from the screen-space slope of a noise height
  float height = noise(vObj * 15.0) + 0.35 * fibre;
  vec3 dpx = dFdx(vW), dpy = dFdy(vW);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  n = normalize(abs(det) * n - 0.0042 * sign(det) * (dFdx(height) * r1 + dFdy(height) * r2));
  vec3 albedo = pow(base, vec3(2.2));
  vec3 key = normalize(vec3(-0.5, 0.72, 0.58)), side = normalize(vec3(0.86, 0.05, 0.3));
  float wrap = clamp((dot(n, key) + 0.45) / 1.45, 0.0, 1.0);
  vec3 light = vec3(0.13, 0.10, 0.10)
             + vec3(1.0, 0.92, 0.84) * 1.65 * wrap * wrap
             + vec3(0.55, 0.62, 0.76) * 0.40 * max(dot(n, side), 0.0)
             + vec3(0.45, 0.24, 0.18) * 0.34 * max(-n.y, 0.0);
  // light bleeding through tissue where it turns from the lamp
  vec3 bleed = albedo * vec3(0.9, 0.12, 0.06) * 0.55 * smoothstep(0.6, 0.0, abs(dot(n, key) - 0.05));
  vec3 col = albedo * light + bleed;
  // a wet surface: a tight glint over a broad sheen
  vec3 half1 = normalize(key + v);
  float glint = pow(max(dot(n, half1), 0.0), 64.0) * 0.22 + pow(max(dot(n, half1), 0.0), 12.0) * 0.045
              + pow(max(dot(n, normalize(side + v)), 0.0), 28.0) * 0.055;
  col += glint * vec3(1.0, 0.95, 0.92) * (1.0 - sick * 0.85);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += rim * uTint * uTint * 0.7 * (1.0 - sick * 0.5);
  if (uArteries > 0.0) {
    if (part >= 14) {
      float flow = pow(0.5 + 0.5 * sin(distance(vObj, uOrigin) * 17.0 - uTime * 5.0), 6.0);
      float open = part == 14 ? 1.0 - uAttack * vStarved : 1.0;
      col += uArteries * open * vec3(1.0, 0.34, 0.14) * (0.10 + flow * 0.95);
    } else col *= 1.0 - 0.38 * uArteries;
  }
  if (uFocus >= 0.0) {
    if (abs(float(part) - uFocus) < 0.5) col += uFocusAmount * (vec3(0.09, 0.065, 0.025) + rim * vec3(1.0, 0.75, 0.42));
    else col *= 1.0 - 0.55 * uFocusAmount;
  }
  // filmic roll-off so highlights stay soft, held back a little from full saturation
  col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 0.86);
  col = pow(col, vec3(1.0 / 2.2));
  color = vec4(col * alpha, alpha);
}`

// ─── small matrix kit (column-major) ───
type M4 = Float32Array
const perspective = (fovy: number, aspect: number, near: number, far: number): M4 => {
  const f = 1 / Math.tan(fovy / 2)
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0])
}
const lookAt = (e: V3, a: V3): M4 => {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
  const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
  const z = unit([e[0] - a[0], e[1] - a[1], e[2] - a[2]]), x = unit(cross([0, 1, 0], z)), y = cross(z, x)
  const d = (v: V3) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2])
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1])
}
const multiply = (a: M4, b: M4): M4 => {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return o
}
const rotY = (t: number): M4 => new Float32Array([Math.cos(t), 0, -Math.sin(t), 0, 0, 1, 0, 0, Math.sin(t), 0, Math.cos(t), 0, 0, 0, 0, 1])

// ─── morph targets ───
/** Points spread evenly along two heartbeats, by length of the line. */
function lineTargets(count: number) {
  const pts: [number, number][] = []
  const rr = 0.85
  for (let i = 0; i <= 3000; i++) {
    const u = i / 3000
    pts.push([(u * 2 - 1) * 1.9, beatValue((u * rr * 2) % rr, rr) * 0.95 - 0.12])
  }
  const run = [0]
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = run[run.length - 1]
  let k = 1
  return Array.from({ length: count }, (_, i): V3 => {
    const at = (i / (count - 1)) * total
    while (k < run.length - 1 && run[k] < at) k++
    const f = (at - run[k - 1]) / (run[k] - run[k - 1] || 1)
    return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f + (Math.random() - 0.5) * 0.022, (Math.random() - 0.5) * 0.06]
  })
}
/** Points covering the dark pixels of the logo mark, left to right. */
async function logoTargets(count: number) {
  const img = new Image()
  img.src = '/logo/mark.png'
  await img.decode()
  const side = 200
  const c = document.createElement('canvas')
  c.width = c.height = side
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, side, side)
  const data = g.getImageData(0, 0, side, side).data
  const ink: [number, number][] = []
  for (let x = 0; x < side; x++) for (let y = 0; y < side; y++) {
    const i = (y * side + x) * 4
    if (data[i] < 180 && data[i + 1] < 190) ink.push([x, y])
  }
  if (!ink.length) ink.push([side / 2, side / 2])
  return Array.from({ length: count }, (_, i): V3 => {
    const [x, y] = ink[Math.floor((i / count) * ink.length)]
    return [((x + Math.random()) / side - 0.5) * 2.3, -((y + Math.random()) / side - 0.5) * 2.3 + 0.1, (Math.random() - 0.5) * 0.05]
  })
}

export async function createHeart(canvas: HTMLCanvasElement): Promise<Heart | null> {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
  if (!gl) return null
  const [info, buffer] = await Promise.all([
    fetch('/models/heart.json').then((r) => r.json() as Promise<HeartInfo>),
    fetch('/models/heart.bin').then((r) => { if (!r.ok) throw new Error('heart model missing'); return r.arrayBuffer() }),
  ])
  const n = info.vertices
  const pos = new Int16Array(buffer, 0, n * 3)
  const nrm = new Int8Array(buffer, n * 6, n * 3)
  const part = new Uint8Array(buffer, n * 9, n)
  const starved = new Uint8Array(buffer, n * 10, n)
  const head = n * 11
  const source = new Uint32Array(buffer, head + ((4 - (head % 4)) % 4), info.indices)

  // vertices travel to targets in left-to-right order, so morphs flow instead of boiling
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pos[a * 3] - pos[b * 3] + (Math.random() - 0.5) * 900)
  const line = lineTargets(n)
  const logo = await logoTargets(n)
  const STRIDE = 18
  const data = new Float32Array(n * STRIDE)
  order.forEach((i, rank) => {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), rad = 2.2 + Math.random() * 2.2
    data.set([
      pos[i * 3] / info.scale, pos[i * 3 + 1] / info.scale, pos[i * 3 + 2] / info.scale,
      nrm[i * 3] / 127, nrm[i * 3 + 1] / 127, nrm[i * 3 + 2] / 127,
      part[i], starved[i] / 255, Math.random(),
      ...line[rank], ...logo[rank],
      rad * Math.sin(ph) * Math.cos(th), rad * Math.cos(ph), rad * Math.sin(ph) * Math.sin(th),
    ], i * STRIDE)
  })

  // group triangles: inside structures, chamber walls, vessels
  const groups: number[][] = [[], [], []]
  for (let t = 0; t < source.length; t += 3) {
    const p = part[source[t]]
    const g = p <= 4 || p === PART.septum ? 0 : p <= 9 ? 1 : 2
    groups[g].push(source[t], source[t + 1], source[t + 2])
  }
  const indices = new Uint32Array(source.length)
  let off = 0
  const ranges = groups.map((g) => { indices.set(g, off); const r = { at: off, count: g.length }; off += g.length; return r })

  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader failed')
    return s
  }
  const program = gl.createProgram()!
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed')
  gl.useProgram(program)

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const vbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  ;[[0, 0], [1, 3], [2, 6], [3, 9], [4, 12], [5, 15]].forEach(([loc, at]) => {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, STRIDE * 4, at * 4)
  })
  const ibo = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)

  const names = ['uVP', 'uModel', 'uOffset', 'uCentreA', 'uCentreV', 'uOrigin', 'uEye', 'uAtria', 'uVent', 'uTime', 'uAssemble', 'uToLine', 'uToLogo', 'uAttack', 'uArteries', 'uPoint', 'uPointScale', 'uFit', 'uAlpha', 'uFocus', 'uFocusAmount', 'uTint'] as const
  const u = Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(program, k)])) as Record<(typeof names)[number], WebGLUniformLocation | null>
  gl.uniform3fv(u.uCentreA, info.centres.atria)
  gl.uniform3fv(u.uCentreV, info.centres.ventricles)
  gl.uniform3fv(u.uOrigin, info.anchors.aorticValve)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  let W = 1, H = 1, dpr = 1, quality = 1
  let mvp: M4 = new Float32Array(16), model: M4 = rotY(0), offset: [number, number] = [0, 0]
  const resize = () => {
    W = Math.max(1, canvas.clientWidth)
    H = Math.max(1, canvas.clientHeight)
    dpr = Math.min(window.devicePixelRatio || 1, 1.5) * quality
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
  }
  resize()

  return {
    info,
    resize,
    lighten() {
      if (quality < 0.75) return // two steps at most, so it never turns soft
      quality -= 0.15
      resize()
    },
    draw(s) {
      const fov = (30 * Math.PI) / 180, radius = 1.2, minSide = Math.min(W, H)
      const dist = (radius * H) / (s.size * minSide * Math.tan(fov / 2))
      const eye: V3 = [0, 0.12 + Math.sin(s.el) * dist, Math.cos(s.el) * dist]
      mvp = multiply(perspective(fov, W / H, Math.max(0.1, dist - 7), dist + 9), lookAt(eye, [0, 0.12, 0]))
      model = rotY(s.spin)
      offset = [s.ox, s.oy]
      // bound every frame: a second createHeart on this canvas (re-mount, context restore) rebinds its own
      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.depthMask(true)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniformMatrix4fv(u.uVP, false, mvp)
      gl.uniformMatrix4fv(u.uModel, false, model)
      gl.uniform2fv(u.uOffset, offset)
      gl.uniform3fv(u.uEye, eye)
      gl.uniform1f(u.uAtria, s.atria)
      gl.uniform1f(u.uVent, s.ventricles)
      gl.uniform1f(u.uTime, s.time)
      gl.uniform1f(u.uAssemble, s.assemble)
      gl.uniform1f(u.uToLine, s.toLine)
      gl.uniform1f(u.uToLogo, s.toLogo)
      gl.uniform1f(u.uAttack, s.attack)
      gl.uniform1f(u.uArteries, s.arteries)
      gl.uniform1f(u.uFocus, s.focus)
      gl.uniform1f(u.uFocusAmount, s.focusAmount)
      gl.uniform3fv(u.uTint, s.tint ?? [0.45, 0.2, 0.12])
      const halfWidth = dist * Math.tan(fov / 2) * (W / H)
      gl.uniform1f(u.uFit, Math.min(1, (halfWidth * 0.94) / 1.9))
      gl.uniform1f(u.uPointScale, minSide * dpr * 0.034)

      const solid = Math.max(s.toLine, s.toLogo) < 0.999 && s.assemble > 0.001
      gl.uniform1f(u.uPoint, 0)
      if (solid) {
        gl.enable(gl.DEPTH_TEST)
        const alphas = [1, 1 - s.xray * 0.84, 1 - s.xray * 0.66]
        ranges.forEach((range, g) => {
          gl.depthMask(alphas[g] > 0.99)
          gl.uniform1f(u.uAlpha, alphas[g])
          gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.at * 4)
        })
      }
      if (s.assemble < 0.999 || s.toLine > 0.001 || s.toLogo > 0.001) {
        gl.depthMask(false)
        gl.disable(gl.DEPTH_TEST)
        gl.uniform1f(u.uPoint, 1)
        gl.uniform1f(u.uAlpha, 0.92)
        gl.drawArrays(gl.POINTS, 0, n)
      }
    },
    project(p) {
      const at = (m: M4, v: number[]) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3])
      const world = at(model, [...p, 1])
      const c = at(mvp, world)
      return { x: ((c[0] / c[3] + offset[0]) * 0.5 + 0.5) * W, y: (0.5 - (c[1] / c[3] + offset[1]) * 0.5) * H, front: world[2] > -0.4 }
    },
    destroy() {
      gl.deleteBuffer(vbo)
      gl.deleteBuffer(ibo)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(program)
    },
  }
}
