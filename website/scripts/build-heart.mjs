// Turns the HuBMAP male heart (CC BY 4.0) into the compact files the website loads.
// Adds what the model lacks: great vessels and coronary arteries laid along its own grooves.
//   node scripts/build-heart.mjs <path to VH_M_Heart.glb>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const glb = readFileSync(process.argv[2])
if (glb.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB file')
const jsonLen = glb.readUInt32LE(12)
const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen))
const bin = glb.subarray(20 + jsonLen + 8)

// part ids are shared with src/components/heart/engine.ts
export const PART = { mitral: 0, tricuspid: 1, aorticValve: 2, pulmonaryValve: 3, papillary: 4, leftAtrium: 5, rightAtrium: 6, rightVentricle: 7, septum: 8, leftVentricle: 9, aorta: 10, pulmonaryArtery: 11, venaCava: 12, pulmonaryVeins: 13, lad: 14, rca: 15, lcx: 16 }
const partOf = (name) => {
  const n = name.replace('VH_M_', '')
  if (n.startsWith('papillary')) return PART.papillary
  return { mitral_valve: 0, tricuspid_valve: 1, aortic_valve: 2, pulmonary_valve: 3, left_cardiac_atrium: 5, right_cardiac_atrium: 6, heart_right_ventricle: 7, interventricular_septum: 8, heart_left_ventricle: 9 }[n]
}

const READ = { 5126: [4, 'readFloatLE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5121: [1, 'readUInt8'] }
function accessor(i) {
  const a = gltf.accessors[i], view = gltf.bufferViews[a.bufferView]
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], [size, fn] = READ[a.componentType]
  const stride = view.byteStride || width * size, start = (view.byteOffset || 0) + (a.byteOffset || 0)
  return Array.from({ length: a.count }, (_, k) => Array.from({ length: width }, (_, c) => bin[fn](start + k * stride + c * size)))
}

const pos = [], nrm = [], part = [], idx = []
for (const node of gltf.nodes) {
  if (node.mesh == null) continue
  const id = partOf(node.name)
  if (id == null) throw new Error('unknown part ' + node.name)
  for (const prim of gltf.meshes[node.mesh].primitives) {
    const base = pos.length
    for (const p of accessor(prim.attributes.POSITION)) { pos.push(p); part.push(id) }
    for (const n of accessor(prim.attributes.NORMAL)) nrm.push(n)
    for (const [i] of accessor(prim.indices)) idx.push(base + i)
  }
}

// ─── centre on the origin and scale so the muscle is 1.7 units tall ───
const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
for (const p of pos) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]) }
const mid = lo.map((v, c) => (v + hi[c]) / 2), scale = 1.7 / Math.max(...hi.map((v, c) => v - lo[c]))
for (const p of pos) for (let c = 0; c < 3; c++) p[c] = (p[c] - mid[c]) * scale
const muscleCount = pos.length

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const len = (a) => Math.hypot(...a)
const norm = (a) => mul(a, 1 / (len(a) || 1))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const ofPart = (...ids) => pos.flatMap((p, i) => (i < muscleCount && ids.includes(part[i]) ? [i] : []))
const centre = (list) => mul(list.reduce((s, i) => add(s, pos[i]), [0, 0, 0]), 1 / list.length)
const far = (list, dir) => list.reduce((best, i) => (dot(pos[i], dir) > dot(pos[best], dir) ? i : best), list[0])

function spline(points, steps = 60) {
  const out = []
  for (let s = 0; s <= steps; s++) {
    const t = (s / steps) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(t)), f = t - i
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    out.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * f + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * f * f + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * f ** 3)))
  }
  return out
}

/** A tube along a path, on a parallel-transport frame so it never twists. */
function tube(id, path, r0, r1, seg = 14) {
  const tan = (i) => norm(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]))
  let N = norm(cross(tan(0), Math.abs(tan(0)[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]))
  const start = pos.length
  path.forEach((p, i) => {
    const T = tan(i)
    N = norm(sub(N, mul(T, dot(N, T))))
    const B = cross(T, N), r = r0 + (r1 - r0) * (i / (path.length - 1))
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, n = add(mul(N, Math.cos(a)), mul(B, Math.sin(a)))
      pos.push(add(p, mul(n, r))); nrm.push(n); part.push(id)
    }
  })
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = start + i * (seg + 1) + k, b = a + seg + 1
    idx.push(a, a + 1, b, a + 1, b + 1, b)
  }
}

// ─── great vessels, rooted on the model's own valves and chambers ───
const aorticRoot = centre(ofPart(PART.aorticValve)), pulmRoot = centre(ofPart(PART.pulmonaryValve))
const aortaPath = spline([aorticRoot, add(aorticRoot, [-0.04, 0.36, 0.02]), add(aorticRoot, [0.02, 0.62, -0.08]), add(aorticRoot, [0.2, 0.74, -0.26]), add(aorticRoot, [0.34, 0.58, -0.46]), add(aorticRoot, [0.34, 0.15, -0.56]), add(aorticRoot, [0.3, -0.35, -0.58])], 90)
tube(PART.aorta, aortaPath, 0.13, 0.095, 22)
for (const [at, dx, r] of [[34, -0.09, 0.048], [41, 0.02, 0.04], [47, 0.13, 0.042]]) {
  const o = aortaPath[at]
  tube(PART.aorta, spline([o, add(o, [dx * 0.5, 0.2, 0]), add(o, [dx, 0.36, -0.02])], 20), r, r * 0.82, 12)
}
const trunk = spline([pulmRoot, add(pulmRoot, [0.03, 0.2, 0]), add(pulmRoot, [0.1, 0.36, -0.12]), add(pulmRoot, [0.13, 0.42, -0.24])], 40)
tube(PART.pulmonaryArtery, trunk, 0.125, 0.1, 20)
const fork = trunk[trunk.length - 1]
tube(PART.pulmonaryArtery, spline([fork, add(fork, [0.2, 0.05, -0.08]), add(fork, [0.42, 0.04, -0.12])], 24), 0.09, 0.06)
tube(PART.pulmonaryArtery, spline([fork, add(fork, [-0.22, -0.02, -0.14]), add(fork, [-0.6, 0.0, -0.18])], 30), 0.085, 0.06)

const ra = ofPart(PART.rightAtrium), la = ofPart(PART.leftAtrium)
const raTop = pos[far(ra, [0.05, 1, -0.2])], raLow = pos[far(ra, [-0.1, -1, -0.5])]
const svcRoot = add(raTop, [0.02, -0.07, -0.02])
tube(PART.venaCava, spline([svcRoot, add(raTop, [-0.01, 0.2, -0.03]), add(raTop, [-0.02, 0.5, -0.05])], 30), 0.1, 0.082, 18)
tube(PART.venaCava, spline([add(raLow, [0.02, 0.07, 0.04]), add(raLow, [-0.01, -0.18, 0]), add(raLow, [0, -0.42, -0.02])], 24), 0.105, 0.09, 18)
const laC = centre(la)
for (const [dir, out] of [[[0.7, 0.35, -0.6], [0.36, 0.06, -0.08]], [[0.7, -0.25, -0.6], [0.36, -0.04, -0.08]], [[-0.5, 0.35, -0.8], [-0.34, 0.07, -0.14]], [[-0.5, -0.25, -0.8], [-0.34, -0.03, -0.14]]]) {
  const o = pos[far(la, dir)], from = add(o, mul(sub(laC, o), 0.25))
  tube(PART.pulmonaryVeins, spline([from, o, add(o, out)], 18), 0.062, 0.048, 12)
}

// ─── coronary arteries along the real grooves ───
const ventricles = ofPart(PART.rightVentricle, PART.leftVentricle, PART.septum)
const surface = ofPart(PART.rightVentricle, PART.leftVentricle, PART.septum, PART.leftAtrium, PART.rightAtrium)
const septum = ofPart(PART.septum)
const sy = septum.map((i) => pos[i][1]), sTop = Math.max(...sy), sBottom = Math.min(...sy)
const lift = (i, out = 0.022) => add(pos[i], mul(norm(sub(pos[i], [0, pos[i][1], 0])), out))
const frontAt = (x, y) => {
  let best = null
  for (const i of surface) if (Math.abs(pos[i][0] - x) < 0.07 && Math.abs(pos[i][1] - y) < 0.07 && (best == null || pos[i][2] > pos[best][2])) best = i
  return best
}
// left anterior descending: down the front edge of the septum to the apex
const ladGuide = []
for (let k = 0; k <= 9; k++) {
  const y = sTop - 0.04 - ((sTop - sBottom - 0.07) * k) / 9
  const band = septum.filter((i) => Math.abs(pos[i][1] - y) < 0.07)
  if (!band.length) continue
  const edge = pos[far(band, [0.15, 0, 1])]
  const hit = frontAt(edge[0], y)
  if (hit != null) ladGuide.push(add(pos[hit], [0, 0, 0.02]))
}
const leftOrigin = add(aorticRoot, [0.1, 0.03, 0.02])
const ladPath = spline([leftOrigin, ...ladGuide], 90)
tube(PART.lad, ladPath, 0.034, 0.008, 10)

/** Outermost points of the groove where a ventricle meets its atrium, ordered around the heart. */
function groove(ventricle, atrium, from, to) {
  const v = ofPart(ventricle).filter((_, k) => k % 3 === 0), a = ofPart(atrium).filter((_, k) => k % 5 === 0)
  const near = v.filter((i) => a.some((j) => len(sub(pos[i], pos[j])) < 0.09))
  const c = centre(near)
  const out = []
  for (let k = 0; k <= 8; k++) {
    const t = from + ((to - from) * k) / 8, dir = [Math.cos(t), 0, Math.sin(t)]
    const sector = near.filter((i) => dot(norm([pos[i][0] - c[0], 0, pos[i][2] - c[2]]), dir) > 0.9)
    if (sector.length) out.push(lift(far(sector, dir)))
  }
  return out
}
// angles are measured in the x–z plane: 90° is the front, 180° the patient's right, 0° the left
const rcaGuide = groove(PART.rightVentricle, PART.rightAtrium, Math.PI * 0.45, Math.PI * 1.5)
const rightOrigin = add(aorticRoot, [-0.08, 0.02, 0.09])
tube(PART.rca, spline([rightOrigin, ...rcaGuide], 80), 0.03, 0.01, 10)
const lcxGuide = groove(PART.leftVentricle, PART.leftAtrium, Math.PI * 0.35, -Math.PI * 0.4)
tube(PART.lcx, spline([leftOrigin, ...lcxGuide], 60), 0.026, 0.009, 10)
// side branches over the free walls
for (const [id, path, at, dir] of [[PART.lad, ladPath, 28, [0.9, -0.5, -0.2]], [PART.lad, ladPath, 46, [0.9, -0.6, -0.4]], [PART.lad, ladPath, 62, [-0.8, -0.5, 0]]]) {
  const o = path[at], guide = [o]
  for (let k = 1; k <= 4; k++) {
    const target = add(o, mul(norm(dir), 0.12 * k))
    let best = ventricles[0], score = 1e9
    for (const i of ventricles) {
      const s = Math.hypot(pos[i][0] - target[0], pos[i][1] - target[1]) - pos[i][2] * 0.45
      if (s < score) { score = s; best = i }
    }
    guide.push(lift(best, 0.012))
  }
  tube(id, spline(guide, 30), 0.014, 0.004, 8)
}

// ─── muscle fed by the left anterior descending below the blockage ───
const blockAt = 34, downstream = ladPath.slice(blockAt + 2)
const ischemia = pos.map((p, i) => {
  if (part[i] === PART.lad) {
    let nearest = 1e9, at = 0
    ladPath.forEach((q, k) => { const d = len(sub(p, q)); if (d < nearest) { nearest = d; at = k } })
    return at > blockAt + 1 || nearest > 0.05 ? 1 : 0
  }
  if (![PART.rightVentricle, PART.leftVentricle, PART.septum, PART.papillary].includes(part[i])) return 0
  let d = 1e9
  for (const q of downstream) d = Math.min(d, len(sub(p, q)))
  const t = Math.max(0, Math.min(1, (0.46 - d) / 0.34))
  return t * t * (3 - 2 * t)
})

// ─── anchors for labels ───
const front = (ids, bias = [0, 0, 1]) => pos[far(ofPart(...ids), bias)]
const anchors = {
  aorta: add(aortaPath[34], [0, 0.1, 0.09]),
  pulmonaryArtery: add(trunk[22], [0.04, 0, 0.12]),
  venaCava: add(raTop, [-0.1, 0.3, 0.03]),
  rightAtrium: front([PART.rightAtrium], [-0.8, 0, 0.7]),
  leftAtrium: front([PART.leftAtrium], [0.9, 0.15, 0.35]),
  rightVentricle: front([PART.rightVentricle], [-0.2, -0.1, 1]),
  leftVentricle: front([PART.leftVentricle], [0.85, -0.25, 0.5]),
  septum: centre(septum),
  mitral: centre(ofPart(PART.mitral)),
  tricuspid: centre(ofPart(PART.tricuspid)),
  aorticValve: aorticRoot,
  pulmonaryValve: pulmRoot,
  pacemaker: add(raTop, [-0.06, -0.08, 0.05]),
  lad: ladPath[58],
  rca: rcaGuide[Math.floor(rcaGuide.length * 0.35)],
  lcx: lcxGuide[Math.floor(lcxGuide.length * 0.45)],
  blockage: ladPath[blockAt],
}
const round = (v) => v.map((x) => Math.round(x * 1e4) / 1e4)

// ─── write: int16 positions, int8 normals, part, ischemia, uint32 indices ───
const n = pos.length, SCALE = 16000
const head = n * 6 + n * 3 + n + n
const pad = (4 - (head % 4)) % 4
const out = Buffer.alloc(head + pad + idx.length * 4)
let o = 0
for (const p of pos) for (const v of p) { out.writeInt16LE(Math.round(Math.max(-2, Math.min(2, v)) * SCALE), o); o += 2 }
for (const q of nrm) for (const v of norm(q)) { out.writeInt8(Math.round(v * 127), o); o += 1 }
for (const p of part) out.writeUInt8(p, o++)
for (const w of ischemia) out.writeUInt8(Math.round(w * 255), o++)
o += pad
for (const i of idx) { out.writeUInt32LE(i, o); o += 4 }

mkdirSync('public/models', { recursive: true })
writeFileSync('public/models/heart.bin', out)
writeFileSync('public/models/heart.json', JSON.stringify({
  vertices: n, indices: idx.length, muscleVertices: muscleCount, scale: SCALE,
  centres: { atria: round(centre(ofPart(PART.leftAtrium, PART.rightAtrium))), ventricles: round(centre(ventricles)) },
  anchors: Object.fromEntries(Object.entries(anchors).map(([k, v]) => [k, round(v)])),
  lad: ladPath.filter((_, i) => i % 3 === 0).map(round),
  credit: 'Heart model: HuBMAP Human Reference Atlas, VH_M_Heart (CC BY 4.0), modified; vessels added.',
}))
writeFileSync('public/models/ATTRIBUTION.txt',
  'heart.bin / heart.json are derived from "VH_M_Heart.glb" (v1.2), HuBMAP Human Reference Atlas 3D reference objects,\n' +
  'https://github.com/hubmapconsortium/ccf-releases — licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\n' +
  'Changes: re-centred, scaled, re-encoded; great vessels and coronary arteries added procedurally.\n')
console.log('vertices', n, 'triangles', idx.length / 3, 'bytes', out.length, 'lad guide', ladGuide.length, 'rca', rcaGuide.length, 'lcx', lcxGuide.length)
console.log('ischaemic vertices', ischemia.filter((w) => w > 0.5).length)
