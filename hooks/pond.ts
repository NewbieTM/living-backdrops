import {
  abs, atan, buffer, clamp, composer, cos, exp, floor, fract, max, min, mix, mod, picture, pointers,
  shader, sin, size, smoothstep, sqrt, table, time, vec2, vec4,
} from 'claude-code/shader'

// A painted pond, drawn in strokes. `paint` works out the color of each cell,
// `soft` and `glow` blur it into the light under the strokes, `stroke` turns
// each cell into a dash, a dot or a leaf that follows the form, and the picture
// lays the strokes over the light.

// Easy to change.
const CELL = 7 // one stroke, in points
const LIGHT = 1 // of the whole picture
const BEHIND_TEXT = 0.46 // how much of it stays behind the chat column
const FLOW = 1 // how fast the water moves
const SWIM = 1 // how fast the koi swim

// The grid holds a window of up to 3080 by 2205 points.
const GRID_W = 440
const GRID_H = 315
const PI2 = 6.28318

// What a cell is drawn with, kept with its angle in the last lane.
const WATER = 0
const SCALE = 1
const LINE = 2
const PAD = 3
const LEAF = 4
const SPARK = 5
const FIN = 6

// Waves: direction and length as x and y turns a point, speed, phase.
const WAVES = table([
  [0.016, 0.009, 0.42, 0.3],
  [-0.011, 0.021, 0.5, 2.1],
  [0.027, -0.014, 0.63, 4.4],
  [0.008, 0.038, 0.74, 1.2],
  [-0.036, 0.024, 0.86, 5.3],
  [0.052, 0.031, 1.02, 3.6],
])
// Lily pads: x, y, radius, turn, in units of `unit()`. A minus counts from the
// right or the top edge, a plus from the left or the bottom one.
const PADS = table([
  [-0.5, -0.27, 0.1, 0.6],
  [-0.16, -0.42, 0.18, 3.9],
  [-0.4, -0.68, 0.15, 5.6],
  [-0.06, -0.86, 0.155, 2.6],
  [-0.27, -0.98, 0.1, 0.9],
  [0.13, 0.36, 0.15, 5.4],
  [0.36, 0.17, 0.1, 0.7],
  [-0.05, 0.37, 0.14, 2.4],
  [-0.3, 0.17, 0.105, 0.8],
])
// Lotuses: x, y, radius, turn.
const LOTUS = table([
  [-0.17, -0.26, 0.16, 0.2],
  [-0.55, -0.55, 0.14, 0.5],
  [0.27, 0.31, 0.1, 0.1],
])
// Koi: the middle of each one's round (0 to 1 of the window) and how wide.
const KOI = table([
  [0.135, 0.66, 0.07, 0.17],
  [0.81, 0.4, 0.085, 0.27],
  [0.18, 0.3, 0.1, 0.15],
  [0.5, 0.5, 0.41, 0.33],
])
// Half length in points, speed, start, and coat (0 orange and white, 1 gold, 2 pale).
const COAT = table([
  [112, -0.13, 1.4, 1],
  [120, 0.1, 2.9, 0],
  [94, 0.12, 5.2, 2],
  [110, -0.05, 4.2, 0],
])

const hash2 = (x: number, y: number) => fract(sin(x * 1.271 + y * 3.117) * 437.585)

const noise = (x: number, y: number) => {
  const ix = floor(x)
  const iy = floor(y)
  const fx = smoothstep(0, 1, x - ix)
  const fy = smoothstep(0, 1, y - iy)
  return mix(
    mix(hash2(ix, iy), hash2(ix + 1, iy), fx),
    mix(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx),
    fy,
  )
}

// A kind and an angle (any, in radians) as one number for the last lane.
const mark = (kind: number, angle: number) => (kind * 32 + min(31, floor(fract(angle / 3.14159) * 32))) / 255

const paint = buffer({ size: [440, 315] }, p => {
  const x = (p.cell.x + 0.5) * CELL
  const y = (p.cell.y + 0.5) * CELL
  const u = clamp(min(size.x * 0.5, size.y * 0.62), 220, 600)
  const vx = x / size.x
  const vy = y / size.y
  const now = time * FLOW

  // The surface: a sum of waves, and how it leans here
  let nx = 0
  let ny = 0
  for (let i = 0; i < 6; i++) {
    const wave = WAVES.at(i)
    const lean = cos(x * wave.x + y * wave.y + now * wave.z + wave.w)
    const across = sqrt(wave.x * wave.x + wave.y * wave.y)
    nx = nx + (lean * wave.x) / across
    ny = ny + (lean * wave.y) / across
  }
  let press = 0
  for (const hand of pointers) {
    const hx = x - hand.at.x
    const hy = y - hand.at.y
    const far = sqrt(hx * hx + hy * hy) + 1
    if (hand.down > 0.5) {
      const ring = (far - 14 - hand.age * 130) / 16
      press = press + exp(-ring * ring) * (1 - smoothstep(0.15, 1, hand.age))
    } else {
      const wake = exp(-(far * far) / 9000) * smoothstep(0, 0.6, hand.age) * (1 - smoothstep(0, 0.9, hand.gone))
      nx = nx + (hx / far) * wake * 1.2
      ny = ny + (hy / far) * wake * 1.2
    }
  }
  nx = nx + press * 0.8
  ny = ny + press * 0.8

  // What the surface mirrors: the sky through the willow, bent by the waves.
  // Patches run down to the right, as the light falls.
  const qx = x + nx * 13
  const qy = y + ny * 13
  const along = (qx - qy) * 0.7071
  const over = (qx + qy) * 0.7071
  const sky = noise(along / 118 + now * 0.03 + 7, over / 50 - now * 0.045) * 0.52
    + noise(along / 47 - now * 0.05, over / 23 + now * 0.04 + 3) * 0.3
    + noise(qx / 19 + 5, qy / 17 + now * 0.07) * 0.18

  // Sun through the leaves, top left, with a ragged edge
  const sunX = (vx - 0.12) / 0.42
  const sunY = (1 - vy) / 0.62
  const sun = 1 - smoothstep(0.55, 1.05, sqrt(sunX * sunX + sunY * sunY) + (noise(qx / 70, qy / 70) - 0.5) * 0.45)

  const depth = smoothstep(0, 1, vy)
  let r = mix(0.27, 0.36, depth)
  let g = mix(0.45, 0.53, depth)
  let b = mix(0.38, 0.4, depth)
  // Bluer hollows and warm silt
  const cold = smoothstep(0.45, 0.8, noise(qx / 170 + 30, qy / 120 - now * 0.02))
  r = r - cold * 0.09
  b = b + cold * 0.05
  const silt = smoothstep(0.58, 0.82, noise(along / 62 + 50, over / 17 + now * 0.05)) * (1 - sun)
  r = r + silt * 0.28
  g = g + silt * 0.03
  b = b - silt * 0.08
  // The sunlit water is olive, with leaf shadows across it
  const leafy = smoothstep(0.3, 0.62, sky)
  r = mix(r, mix(0.36, 0.58, leafy), sun)
  g = mix(g, mix(0.43, 0.7, leafy), sun)
  b = mix(b, mix(0.27, 0.4, leafy), sun)
  // Glints: mint in the shade, cream in the sun
  const glint = smoothstep(mix(0.55, 0.47, sun), mix(0.79, 0.75, sun), sky) + press * 0.5
  r = mix(r, mix(0.42, 0.95, sun), min(1, glint) * 0.95)
  g = mix(g, mix(0.88, 0.98, sun), min(1, glint) * 0.92)
  b = mix(b, mix(0.7, 0.72, sun), min(1, glint) * 0.92)
  let kind = mark(WATER, 0)
  const spark = noise(qx / 15 + now * 0.12, qy / 13 - now * 0.1)
  if (sky > 0.52 && spark > 0.9) {
    r = 1
    g = 0.88
    b = 0.7
    kind = mark(SPARK, 0)
  }

  // Koi
  for (let i = 0; i < 4; i++) {
    const way = KOI.at(i)
    const coat = COAT.at(i)
    const turn = time * SWIM * coat.y + coat.z
    const s = sin(turn)
    const c = cos(turn)
    const round = coat.y > 0 ? 1 : -1
    const hx = -s * way.z * size.x * round
    const hy = c * way.w * size.y * round
    const pace = sqrt(hx * hx + hy * hy) + 0.001
    const fx = hx / pace
    const fy = hy / pace
    const ox = (x - (way.x + c * way.z) * size.x) / coat.x
    const oy = (y - (way.y + s * way.w) * size.y) / coat.x
    const a = ox * fx + oy * fy
    if (abs(a) < 1.7) {
      const beat = time * 1.6 + i * 2
      const lazy = clamp(0.55 - a, 0, 2)
      const curl = round * 0.3
      const side = oy * fx - ox * fy - 0.5 * curl * a * a - 0.11 * lazy * sin(a * 2.3 + beat)
      const tilt = atan(fy, fx) + curl * a + 0.25 * lazy * cos(a * 2.3 + beat) - 0.11 * sin(a * 2.3 + beat) * (a < 0.55 ? 1 : 0)
      const w = abs(side)

      // Its shadow, down and to the right
      const da = a - (0.11 * fx - 0.24 * fy)
      const ds = side - (-0.24 * fx - 0.11 * fy)
      const dark = (1 - smoothstep(0.1, 0.34, abs(ds))) * (1 - smoothstep(0.7, 1.05, abs(da + 0.05)))
      r = r * (1 - 0.5 * dark)
      g = g * (1 - 0.45 * dark)
      b = b * (1 - 0.4 * dark)

      // A blunt head, full shoulders and a long narrowing back
      const nose = clamp((a - 0.3) / 0.7, 0, 1)
      const back = clamp((0.3 - a) / 1.12, 0, 1)
      const body = a > -0.82 && a < 1 ? 0.25 * sqrt(max(0, 1 - nose * nose * nose)) * (1 - 0.66 * smoothstep(0, 1, back)) : 0

      const pale = coat.w > 1.5 ? 1 : 0
      const gold = coat.w > 0.5 && coat.w < 1.5 ? 1 : 0
      const finR = mix(mix(0.98, 1, gold), 0.9, pale)
      const finG = mix(mix(0.72, 0.8, gold), 0.84, pale)
      const finB = mix(mix(0.5, 0.42, gold), 0.74, pale)

      // Tail: two long lobes of thin skin, the water showing through
      const t = (-0.72 - a) / 0.78
      if (t > 0 && t < 1) {
        const lobe = 0.085 + 0.34 * sqrt(t)
        const fork = 0.42 * max(0, t - 0.45)
        if (w < lobe && w > fork) {
          const thin = (0.88 - 0.4 * t) * (0.82 + 0.18 * sin(w * 70))
          r = mix(r, finR, thin)
          g = mix(g, finG, thin)
          b = mix(b, finB, thin)
          kind = mark(FIN, tilt - (side / (t + 0.35)) * 0.95)
        }
      }
      // Fins, sculling
      const scull = 0.09 * sin(time * 1.1 + i * 1.7)
      const f1 = (a - 0.36 + (w - 0.2) * (0.95 + scull * 3)) / 0.16
      const f2 = (w - 0.31) / 0.19
      const f3 = (a + 0.3 + (w - 0.12) * 1.1) / 0.09
      const f4 = (w - 0.2) / 0.13
      if (w > body && (f1 * f1 + f2 * f2 < 1 || f3 * f3 + f4 * f4 < 1)) {
        const thin = 0.72 - 0.7 * (w - 0.2)
        r = mix(r, finR, thin)
        g = mix(g, finG, thin)
        b = mix(b, finB, thin)
        kind = mark(FIN, tilt + (side > 0 ? 2.35 : -2.35))
      }

      if (w < body) {
        const v = side / body
        // Round, and lit from the top left
        const up = sqrt(max(0, 1 - v * v))
        const facing = v * (0.55 * fy + 0.83 * fx)
        const lit = clamp(0.5 + 0.34 * up + 0.42 * facing, 0.3, 1.15)
        const shine = exp(-(v - 0.42 * (0.55 * fy + 0.83 * fx)) * (v - 0.42 * (0.55 * fy + 0.83 * fx)) * 22) * smoothstep(-0.8, 0.2, a)
        const spot = noise(a * 2.5 + i * 7 + 4, side * 3.6 + i * 5) + 0.1 * (1 - abs(v))
        const dye = mix(mix(smoothstep(0.44, 0.56, spot), 0.55 + 0.35 * abs(v), gold), 0.22 * smoothstep(0.5, 0.7, spot), pale)
        const rim = abs(v) * abs(v) * abs(v)
        let cr = mix(1, 1, dye)
        let cg = mix(0.93, mix(0.5, 0.7, gold), dye) - rim * 0.14
        let cb = mix(0.76, mix(0.2, 0.24, gold), dye) - rim * 0.12
        cr = cr * lit + shine * 0.12
        cg = cg * lit + shine * 0.17
        cb = cb * lit + shine * 0.2
        // The fin along the back, and the eyes
        if (w < 0.035 && a > -0.35 && a < 0.3) {
          cr = cr * 0.84
          cg = cg * 0.72
          cb = cb * 0.62
        }
        if (abs(a - 0.8) < 0.045 && abs(w - body * 0.72) < 0.04) {
          cr = 0.16
          cg = 0.12
          cb = 0.1
        }
        // A little of the water over it, and its light
        const veil = 0.07 + 0.1 * back + min(1, glint) * 0.12
        r = mix(cr, mix(0.4, 0.95, min(1, glint)), veil)
        g = mix(cg, mix(0.6, 1, min(1, glint)), veil)
        b = mix(cb, mix(0.5, 0.8, min(1, glint)), veil)
        kind = mark(SCALE, tilt)
      }
    }
  }

  // Petals adrift
  for (let i = 0; i < 5; i++) {
    const s = hash2(i + 2, 5)
    const s2 = hash2(i + 9, 3)
    const ox = x - (mod(s * 1.2 + now * 0.0035 * (0.6 + s2), 1.2) - 0.1) * size.x - nx * 3
    const oy = y - (0.12 + 0.72 * s2 + 0.03 * sin(now * 0.1 + i)) * size.y - ny * 3
    const spin = now * 0.06 + s * 6
    const a = (ox * cos(spin) + oy * sin(spin)) / 21
    const w = (oy * cos(spin) - ox * sin(spin)) / 9
    const d = a * a + w * w
    if (d < 1) {
      const lit = 1 - 0.2 * d
      r = lit
      g = lit * mix(0.62, 0.78, a * 0.5 + 0.5)
      b = lit * mix(0.66, 0.78, a * 0.5 + 0.5)
      kind = mark(SCALE, spin)
    }
  }

  // Lily pads
  for (let i = 0; i < 9; i++) {
    const pad = PADS.at(i)
    const ox = x - (pad.x < 0 ? size.x : 0) - pad.x * u - sin(time * 0.3 + i * 1.7) * 4
    const oy = y - (pad.y < 0 ? size.y : 0) - pad.y * u - cos(time * 0.26 + i * 2.3) * 3
    const wide = pad.z * u
    const far = sqrt(ox * ox + oy * oy)
    const sx = ox - 12
    const sy = oy + 17
    const angle = atan(oy, ox)
    const gap = 1 - cos(angle + pad.w + 0.04 * sin(time * 0.3 + i))
    const rim = wide * (1 + 0.025 * sin(angle * 5 + i * 2))
    if (far < rim && (gap > 0.04 || far < wide * 0.14)) {
      // Lit from the left, a touch cupped
      const lit = clamp(0.44 - 0.56 * (ox * 0.86 - oy * 0.5) / wide + (noise(ox / 26 + i * 9, oy / 26) - 0.5) * 0.3, 0, 1)
      const hot = smoothstep(0.7, 1, lit)
      r = mix(mix(0.2, 0.6, lit), 0.92, hot * 0.75)
      g = mix(mix(0.4, 0.82, lit), 0.98, hot * 0.75)
      b = mix(mix(0.3, 0.42, lit), 0.66, hot * 0.75)
      kind = mark(PAD, 0)
      const step = PI2 / 15
      const ray = abs(mod(angle + pad.w + step * 0.5, step) - step * 0.5) * far
      if (far > rim - 6) {
        r = r * 0.8 + 0.1
        g = g * 0.9 + 0.08
        b = b * 0.75
        kind = mark(LINE, angle + 1.5708)
      } else if (ray < 3.4 && far > wide * 0.24) {
        r = r * 0.75 + 0.28
        g = g * 0.72 + 0.3
        b = b * 0.8 + 0.1
        kind = mark(LINE, angle)
      }
    } else {
      const dark = 1 - smoothstep(wide * 0.8, wide * 1.12, sqrt(sx * sx + sy * sy))
      r = r * (1 - 0.55 * dark)
      g = g * (1 - 0.5 * dark)
      b = b * (1 - 0.42 * dark)
    }
  }

  // Lotuses: three rings of petals, each over the last
  for (let i = 0; i < 3; i++) {
    const f = LOTUS.at(i)
    const ox = x - (f.x < 0 ? size.x : 0) - f.x * u - sin(time * 0.3 + i * 1.9) * 4
    const oy = y - (f.y < 0 ? size.y : 0) - f.y * u - cos(time * 0.26 + i * 2.1) * 3
    const wide = f.z * u
    const far = sqrt(ox * ox + oy * oy) / wide
    if (far < 1.02) {
      const angle = atan(oy, ox)
      for (let ring = 0; ring < 3; ring++) {
        const reach = 1 - ring * 0.25 + 0.02 * sin(time * 0.4 + i + ring)
        const step = PI2 / (9 - ring)
        const off = (mod(angle + f.w + ring * 0.37, step) - step * 0.5) * far
        const t = far / reach
        const broad = 0.3 * reach * sqrt(max(0, 1 - t)) * (0.55 + t)
        if (t < 1 && abs(off) < broad) {
          const fold = abs(off) / broad
          const lit = clamp(0.62 + 0.3 * t - 0.42 * fold * fold - 0.22 * (ox * 0.8 - oy * 0.6) / wide + ring * 0.07, 0.25, 1.1)
          r = lit
          g = lit * mix(0.42, 0.74, smoothstep(0.25, 0.95, lit))
          b = lit * mix(0.5, 0.78, smoothstep(0.25, 0.95, lit))
          kind = mark(SCALE, angle)
        }
      }
      if (far < 0.17) {
        r = 1
        g = 0.83 - far
        b = 0.28
        kind = mark(SPARK, 0)
      }
    }
  }

  // Willow over the top edge, long and gold in the sun
  const drop = size.y - y
  const sway = (sin(time * 0.45 + x * 0.005) * 0.05 + sin(time * 0.8 + x * 0.012) * 0.018) * smoothstep(0, 260, drop)
  const wx = x + sway * drop
  const near = max(1 - smoothstep(0.1, 0.42, wx / size.x), 0.5 * smoothstep(0.8, 1, wx / size.x))
  const warm = 1 - smoothstep(0.02, 0.4, wx / size.x)
  const strand = floor(wx / 21)
  const off = wx - (strand + 0.5) * 21
  const pick = hash2(strand + 3, 8)
  const fringe = 14 + near * 46 + noise(wx / 34, 2) * (18 + near * 34)
  const reach = fringe + near * u * 0.72 * pick * pick + 26 * pick
  const leaf = hash2(strand * 3 + (off > 0 ? 2 : 1), p.cell.y * 1.7)
  const ember = smoothstep(0.35, 0.9, leaf * 0.6 + warm * 0.55)
  if (drop < fringe) {
    const lit = (0.5 + 0.35 * leaf) * (0.72 + 0.4 * warm) * (1 - 0.35 * smoothstep(fringe * 0.4, fringe, drop) * (1 - warm))
    r = lit * mix(0.5, 1.12, ember)
    g = lit * mix(0.92, 1, ember)
    b = lit * mix(0.42, 0.34, ember)
    kind = abs(off) < 3.6 ? mark(LINE, 1.5708) : mark(LEAF, off > 0 ? 1.95 : 1.2)
  } else if (drop < reach && pick > 0.18) {
    if (abs(off) < 3.6) {
      r = 0.46 + 0.12 * warm
      g = 0.74
      b = 0.38
      kind = mark(LINE, 1.5708)
    } else if (leaf < 0.42 + 0.2 * (1 - drop / reach)) {
      const lit = 0.72 + 0.6 * leaf
      r = lit * mix(0.62, 1.05, warm * smoothstep(0.05, 0.3, leaf))
      g = lit * 0.98
      b = lit * 0.4
      kind = mark(LEAF, off > 0 ? 2.25 : 0.9)
    }
  }

  return vec4(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), kind)
})

// The same picture out of focus, and wider still for the bloom.
const soft = buffer({ size: [220, 158] }, p => {
  const cx = (p.cell.x + 0.5) / 220
  const cy = (p.cell.y + 0.5) / 158
  let r = 0
  let g = 0
  let b = 0
  let all = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const w = (3 - abs(i - 2)) * (3 - abs(j - 2))
      const s = paint.sample(vec2(cx + ((i - 2) * 1.3) / GRID_W, cy + ((j - 2) * 1.3) / GRID_H))
      r = r + s.x * w
      g = g + s.y * w
      b = b + s.z * w
      all = all + w
    }
  }
  return vec4(r / all, g / all, b / all, 1)
})
const glow = buffer({ size: [110, 79] }, p => {
  const cx = (p.cell.x + 0.5) / 110
  const cy = (p.cell.y + 0.5) / 79
  let r = 0
  let g = 0
  let b = 0
  let all = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const w = (3 - abs(i - 2)) * (3 - abs(j - 2))
      const s = soft.sample(vec2(cx + ((i - 2) * 4) / GRID_W, cy + ((j - 2) * 4) / GRID_H))
      const over = smoothstep(0.45, 0.95, s.y * 0.6 + s.x * 0.4)
      r = r + s.x * over * w
      g = g + s.y * over * w
      b = b + s.z * over * w
      all = all + w
    }
  }
  return vec4(r / all, g / all, b / all, 1)
})

// Each cell's stroke: angle, half length, half width, and 1 for a square one.
const stroke = buffer({ size: [440, 315], filter: 'nearest' }, p => {
  const here = paint.at(p.cell)
  const code = floor(here.w * 255 + 0.5)
  const kind = floor(code / 32)
  const angle = (mod(code, 32) + 0.5) / 32
  const lum = here.x * 0.35 + here.y * 0.5 + here.z * 0.15
  if (kind > 0.5) {
    if (kind < SCALE + 0.5) return vec4(angle, 0.17, 0.27 + 0.1 * lum, 0)
    if (kind < LINE + 0.5) return vec4(angle, 0.44, 0.105, 0)
    if (kind < PAD + 0.5) return vec4(0, 0, 0.31 + 0.11 * lum, 1)
    if (kind < LEAF + 0.5) return vec4(angle, 0.3, 0.15, 0)
    if (kind < SPARK + 0.5) return vec4(0, 0, 0.4, 0)
    return vec4(angle, 0.27, 0.15 + 0.14 * lum, 0)
  }
  const left = soft.sample(vec2((p.cell.x - 1) / GRID_W, (p.cell.y + 0.5) / GRID_H))
  const right = soft.sample(vec2((p.cell.x + 2) / GRID_W, (p.cell.y + 0.5) / GRID_H))
  const low = soft.sample(vec2((p.cell.x + 0.5) / GRID_W, (p.cell.y - 1) / GRID_H))
  const high = soft.sample(vec2((p.cell.x + 0.5) / GRID_W, (p.cell.y + 2) / GRID_H))
  const gx = right.y + right.x - left.y - left.x
  const gy = high.y + high.x - low.y - low.x
  const slope = sqrt(gx * gx + gy * gy)
  const lie = slope > 0.22 ? fract(atan(gx, -gy) / 3.14159 + 1) : 0
  const full = smoothstep(0.46, 0.6, lum)
  const faint = lum < 0.3 && hash2(p.cell.x, p.cell.y) > 0.35 + lum * 2 ? 0 : 1
  return vec4(lie, mix(0.27, slope > 0.22 ? 0.16 : 0, full), faint * mix(0.07 + 0.09 * lum, 0.2 + 0.19 * lum, full), 0)
})

const strokes = picture(p => {
  const cx = p.point.x / CELL
  const cy = p.point.y / CELL
  const at = vec2(floor(cx), floor(cy))
  const ink = paint.at(at)
  const s = stroke.at(at)
  const uv = vec2(cx / GRID_W, cy / GRID_H)
  const under = soft.sample(uv)
  const bloom = glow.sample(uv)

  const qx = fract(cx) - 0.5
  const qy = fract(cy) - 0.5
  const angle = s.x * 3.14159
  const a = max(0, abs(qx * cos(angle) + qy * sin(angle)) - s.y)
  const w = qy * cos(angle) - qx * sin(angle)
  const bx = max(0, abs(qx) - s.z + 0.12)
  const by = max(0, abs(qy) - s.z + 0.12)
  const d = s.w > 0.5 ? sqrt(bx * bx + by * by) - 0.12 : sqrt(a * a + w * w) - s.z
  const edge = 0.04 + (0.6 * p.px) / CELL
  const cover = s.z < 0.02 ? 0 : 1 - smoothstep(-edge, edge, d)

  // Quieter behind the words, darker towards the corners
  const vx = p.point.x / size.x
  const vy = p.point.y / size.y
  const left = composer.x * size.x
  const right = composer.z * size.x
  const inside = smoothstep(left - 90, left + 40, p.point.x) * (1 - smoothstep(right - 40, right + 90, p.point.x))
  const corner = 1 - 0.28 * smoothstep(0.35, 1, (vx - 0.4) * (vx - 0.4) * 1.6 + (vy - 0.75) * (vy - 0.75) * 1.1)
  const level = LIGHT * corner * mix(1, BEHIND_TEXT, inside)
  return vec4(
    clamp((mix(under.x * 0.46, ink.x * 1.06 + 0.03, cover) + bloom.x * 0.3) * level, 0, 1),
    clamp((mix(under.y * 0.46, ink.y * 1.06 + 0.03, cover) + bloom.y * 0.27) * level, 0, 1),
    clamp((mix(under.z * 0.46, ink.z * 1.06 + 0.03, cover) + bloom.z * 0.24) * level, 0, 1),
    1,
  )
})

export default shader({ fps: 30, passes: [paint, soft, glow, stroke, strokes] })
