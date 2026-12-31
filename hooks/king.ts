import {
  abs, atan, buffer, clamp, composer, cos, exp, floor, fract, max, min, mix, mod, picture, shader, sin,
  size, smoothstep, sqrt, table, time, vec2, vec4, type Buffer,
} from 'claude-code/shader'

const CELL = 7 // one stroke, in points
const LIGHT = 1 // of the whole picture
const BEHIND_TEXT = 0.46 // how much of it stays behind the chat column

// The grid holds a window of up to 3080 by 2205 points.
const GRID_W = 440
const GRID_H = 315

// What a cell is drawn with, kept with its angle in the last lane.
const WATER = 0
const SCALE = 1
const LINE = 2
const PAD = 3
const LEAF = 4
const SPARK = 5
const FIN = 6
const BLADE = 7

const hash2 = (x: number, y: number) => fract(sin(x * 1.271 + y * 3.117) * 437.585)

// A kind and an angle (any, in radians) as one number for the last lane.
const mark = (kind: number, angle: number) => (kind * 32 + min(31, floor(fract(angle / 3.14159) * 32))) / 255

// How far a point is from the line between two others.
const seg = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const ex = bx - ax
  const ey = by - ay
  const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
  const ox = x - ax - ex * t
  const oy = y - ay - ey * t
  return sqrt(ox * ox + oy * oy)
}

// The skull of a drowned king in black water, grown over with glowing
// mushrooms. Souls ride the fall out of his eye, cross the pool to a lantern
// flower, and drift back over him as balloons. All of it repeats without a seam
// every LOOP seconds: whatever moves does so a whole number of times in one.

const LOOP = 36 // seconds
const TAU = 6.28319
const SOULS = 3

// Mushrooms: across and up from the foot of the skull (the last five: of the
// flower), size, and hue: 0 violet, 1 cyan, 2 amber.
const CAPS = table([
  [0.13, 0.9, 0.2, 0],
  [0.31, 0.8, 0.085, 0],
  [-0.06, 0.95, 0.07, 1],
  [-0.68, 0.02, 0.06, 1],
  [0.41, 0.36, 0.12, 1],
  [0.33, 0.21, 0.07, 0],
  [-0.46, 0.09, 0.085, 0],
  [-0.56, 0.04, 0.05, 2],
  [-0.24, 0.05, 0.13, 0],
  [-0.36, 0.05, 0.075, 1],
  [-0.12, 0.05, 0.05, 2],
  [0.15, 0.03, 0.06, 1],
  [0.31, 0.01, 0.045, 0],
])
const HUES = table([
  [0.56, 0.33, 0.86],
  [0.2, 0.62, 0.82],
  [0.9, 0.5, 0.24],
])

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

// The fall's middle at a height on the skull, and half its width.
const fallAt = (v: number) => -0.175 - 0.075 * (1 - smoothstep(0.33, 0.4, v)) - 0.1 * (1 - smoothstep(0.13, 0.2, v))
const fallHalf = (v: number) => 0.042 + 0.022 * (1 - smoothstep(0.33, 0.4, v)) + 0.036 * (1 - smoothstep(0.13, 0.2, v))

// Where each soul is: across, up, radius, and how much of it shows. The last
// cell holds how far the flower is swollen.
const state: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const tall = clamp(size.y * 0.405, 230, 440)
  const water = size.y * 0.24
  const kingX = size.x - clamp(size.y * 0.183, 150, 420)
  const bellX = clamp(size.y * 0.318, 100, 480) + tall * 0.25
  const bellY = water + tall * 0.33
  if (p.cell.x > SOULS - 0.5) {
    let swell = 0
    for (let i = 0; i < SOULS; i++) {
      const q = fract(time / LOOP + i / SOULS)
      swell = max(swell, smoothstep(0.47, 0.57, q) * (1 - smoothstep(0.58, 0.61, q)))
    }
    return vec4(swell, 0, 0, 1)
  }
  const q = fract(time / LOOP + p.cell.x / SOULS)
  const small = 16
  const large = 38
  const foot = kingX + fallAt(0) * tall
  let x = 0
  let y = 0
  let r = small
  let seen = 1
  if (q < 0.14) {
    const t = q / 0.14
    const v = mix(0.5, 0.03, smoothstep(0.12, 1, t))
    x = kingX + fallAt(v) * tall
    y = water + v * tall
    seen = smoothstep(0, 0.12, t)
  } else if (q < 0.44) {
    const t = smoothstep(0.14, 0.44, q)
    x = mix(foot, bellX, t)
    y = water + 10 + 3 * sin(TAU * 24 * q)
  } else if (q < 0.5) {
    const t = smoothstep(0.44, 0.5, q)
    x = bellX
    y = mix(water + 10, bellY, t)
    seen = 1 - smoothstep(0.85, 1, t)
  } else if (q < 0.58) {
    x = bellX
    y = bellY
    seen = 0
  } else if (q < 0.93) {
    const t = smoothstep(0.58, 0.95, q)
    const up = (q - 0.58) / 0.35
    r = mix(small, large, smoothstep(0.58, 0.63, q)) * mix(1, 0.7, smoothstep(0.85, 0.93, q))
    x = mix(bellX, kingX, t) + 16 * sin(TAU * 5 * q)
    y = mix(bellY, size.y * 0.87, smoothstep(0, 0.6, up)) + 9 * sin(TAU * 9 * q)
  } else {
    const t = smoothstep(0.93, 1, q)
    r = mix(large * 0.7, small * 0.7, t)
    x = mix(mix(bellX, kingX, 0.995), kingX - tall * 0.12, t) + 16 * sin(TAU * 5 * q) * (1 - t)
    y = mix(size.y * 0.87, water + tall * 0.99, t) + 9 * sin(TAU * 9 * q) * (1 - t)
    seen = 1 - smoothstep(0.8, 1, t)
  }
  return vec4(x, y, r, seen)
})

const paint = buffer({ size: [440, 315] }, p => {
  const beat = fract(time / LOOP)
  const px = (p.cell.x + 0.5) * CELL
  const py = (p.cell.y + 0.5) * CELL
  const tall = clamp(size.y * 0.405, 230, 440)
  const water = size.y * 0.24
  const kingX = size.x - clamp(size.y * 0.183, 150, 420)
  const flowerX = clamp(size.y * 0.318, 100, 480)

  // Below the waterline the world is upside down, and shivers
  const isPool = py < water
  const depth = max(0, water - py)
  const x = isPool ? px + sin(depth * 0.21 + TAU * beat * 18) * min(9, depth * 0.1) : px
  const y = isPool ? water + depth * 1.12 : py
  const u = (x - kingX) / tall
  const v = (y - water) / tall

  // Night, with a cold breath of mist behind the king
  const fog = noise(x / 150 + 0.7 * sin(TAU * beat), y / 60 + 0.4 * sin(TAU * beat + 1.6))
  const back = exp(-(u * u * 1.1 + (v - 0.55) * (v - 0.55) * 1.6)) * (0.5 + 0.7 * fog)
  const low = exp(-v * 3.2) * (0.35 + 0.8 * fog)
  let r = 0.018 + 0.05 * back + 0.03 * low
  let g = 0.02 + 0.055 * back + 0.055 * low
  let b = 0.045 + 0.13 * back + 0.1 * low
  let kind = mark(WATER, 0)
  const star = hash2(floor(x / CELL) * 1.7, floor(y / CELL) * 2.9)
  if (star > 0.9972 && v > 0.5) {
    const lit = 0.45 + 0.25 * sin(TAU * (beat * 7 + star * 900))
    r = lit * 0.8
    g = lit * 0.88
    b = lit
    kind = mark(SPARK, 0)
  }

  // His ribs stand out of the pool, fading into the dark
  for (let k = 0; k < 6; k++) {
    const h = 0.62 - 0.05 * k
    const ax = (u + 1.02 + k * 0.4) / 0.27
    const ay = v / h
    if (ax > -0.25 && ax < 1.4 && ay < 1.2) {
      const ring = sqrt(ax * ax + ay * ay) - 1
      const thick = 0.12 * smoothstep(-0.25, 0.5, ax) + 0.02 * noise(y / 13, k)
      if (abs(ring) < thick) {
        const far = 1 - k * 0.12
        const lit = (0.5 + 0.6 * smoothstep(-0.2, 1, ring / thick) + 0.3 * (noise(x / 15, y / 19) - 0.5)) * far
        r = 0.02 + 0.15 * lit
        g = 0.025 + 0.195 * lit
        b = 0.05 + 0.32 * lit
        kind = mark(PAD, 0)
      }
    }
  }

  // How the light falls: cyan from the water, violet from the great cap
  const fallU = u - fallAt(v)
  const wet = exp(-abs(fallU) * 7) * (1 - smoothstep(0.5, 0.75, v))
  const cap = exp(-((u - 0.13) * (u - 0.13) + (v - 1.02) * (v - 1.02)) * 9)
  const patch = noise((x + y * 0.4) / 40, y / 29) * 0.62 + noise(x / 15 + 9, (y - x * 0.3) / 13) * 0.38
  const facet = clamp(floor((patch - 0.2) * 7.5) / 4, 0, 1)

  // The skull
  const lean = u + 0.09 * (v - 0.45)
  const side = abs(lean)
  const dome = (lean / 0.42) * (lean / 0.42) + ((v - 0.62) / 0.35) * ((v - 0.62) / 0.35)
  const jaw = 0.215 + 0.09 * smoothstep(0.14, 0.32, v) - 0.03 * smoothstep(0.34, 0.45, v)
  const isSkull = dome < 1 || (v < 0.46 && side < jaw)
  if (isSkull) {
    const round = max(sqrt(max(0, 1 - dome)), v < 0.46 ? sqrt(max(0, 1 - (side / jaw) * (side / jaw))) : 0)
    const rim = 1 - smoothstep(0.1, 0.55, round)
    const brow = exp(-((v - 0.625 - 0.12 * (side - 0.17)) / 0.022) * ((v - 0.625 - 0.12 * (side - 0.17)) / 0.022)) * smoothstep(0.03, 0.08, side) * (1 - smoothstep(0.27, 0.34, side))
    const cheek = exp(-((v - 0.37 - 0.2 * (side - 0.2)) / 0.025) * ((v - 0.37 - 0.2 * (side - 0.2)) / 0.025)) * smoothstep(0.1, 0.16, side)
    const temple = exp(-((side - 0.33) * (side - 0.33) * 160 + (v - 0.5) * (v - 0.5) * 90))
    const hollow = exp(-((side - 0.2) * (side - 0.2) * 220 + (v - 0.27) * (v - 0.27) * 130))
    const lit = (0.35 + 0.65 * round) * (0.42 + 0.85 * facet) * (0.8 + 0.37 * smoothstep(0.1, 0.9, v)) * (1 - 0.6 * temple) * (1 - 0.5 * hollow) * (1 - 0.25 * smoothstep(0.05, 0.4, lean)) + 0.65 * brow + 0.55 * cheek
    r = 0.17 * lit + 0.05 * wet + 0.24 * cap * (0.4 + facet)
    g = 0.215 * lit + 0.3 * wet * (0.5 + 0.7 * facet) + 0.17 * cap * (0.4 + facet)
    b = 0.37 * lit + 0.38 * wet * (0.5 + 0.7 * facet) + 0.42 * cap * (0.4 + facet)
    const moon = rim * (lean < 0 ? 1 : 0.35)
    r = r + 0.1 * moon
    g = g + 0.16 * moon
    b = b + 0.24 * moon
    kind = mark(PAD, 0)

    // Teeth, a few of them lost, each three cells wide
    if (v < 0.2 && side < 0.215) {
      const row = (x - kingX) / 28 + 40
      const across = abs(fract(row) - 0.5)
      const upper = v > 0.105
      const reach = upper ? v - 0.112 : 0.092 - v
      const isTooth = across < 0.38 && reach > 0 && v < 0.19 && hash2(floor(row), upper ? 2 : 6) > 0.16
      const shade = isTooth ? (0.8 + 0.45 * smoothstep(0.07, 0, reach)) * (1 - 0.45 * smoothstep(0, 0.2, lean)) : 0.07
      r = (0.36 + 0.05 * wet) * shade
      g = (0.43 + 0.3 * wet) * shade
      b = (0.54 + 0.36 * wet) * shade
    }

    // A crack down the brow
    const zig = 0.2 + 0.035 * (abs(fract(v * 6) - 0.5) * 4 - 1) - 0.25 * (v - 0.75)
    if (v > 0.62 && abs(lean - zig) < 0.011) {
      r = 0.02
      g = 0.02
      b = 0.05
    }

    // Nose
    const nose = 0.062 * (1 - smoothstep(0.27, 0.43, v)) + 0.008
    if (v > 0.275 + 0.03 * (1 - smoothstep(0, 0.02, side)) && v < 0.42 && side < nose) {
      r = 0.012
      g = 0.015
      b = 0.035
    }

    // Eyes: the fall wells up in one, an ember still burns in the other
    const ex = (side - 0.175) / 0.115
    const ey = (v - 0.51 + 0.22 * (side - 0.175)) / 0.092
    const eye = ex * ex + ey * ey
    if (eye < 1) {
      const deep = smoothstep(0.35, 1, eye)
      if (lean < 0) {
        const well = 1 - smoothstep(-0.6, 0.5, ey)
        r = 0.02 + 0.1 * well
        g = 0.04 + 0.42 * well
        b = 0.08 + 0.52 * well
      } else {
        const breath = 0.75 + 0.25 * sin(TAU * beat * 6)
        const ember = exp(-((lean - 0.17) * (lean - 0.17) + (v - 0.5) * (v - 0.5)) * 900) * breath
        const warm = exp(-eye * 2.2) * breath
        r = 0.02 + 0.05 * deep + 0.34 * warm + 1.0 * ember
        g = 0.02 + 0.05 * deep + 0.09 * warm + 0.6 * ember
        b = 0.04 + 0.08 * deep + 0.03 * warm + 0.25 * ember
        if (ember > 0.35) {
          kind = mark(SPARK, 0)
        }
      }
    }
  }

  // The crown, tarnished, with one point broken off
  const sag = v + 0.55 * lean * lean
  if (side < 0.345 && sag > 0.855 && sag < 1.12) {
    // Seven points; the fifth is broken off
    const n = (lean + 0.345) / 0.0986
    const one = floor(n)
    const off = abs(fract(n) - 0.5) * 2
    const isStump = one > 3.5 && one < 4.5
    const top = isStump ? 0.95 + 0.02 * fract(n) : 0.945 + (mod(one, 2) < 0.5 ? 0.17 : 0.1) * max(0, 1 - off * 1.35)
    if (sag < top) {
      const isBand = sag < 0.945
      const gem = isBand && abs(sag - 0.9) < 0.017 && off < 0.3
      const bead = isBand && (sag > 0.928 || sag < 0.872)
      const at = lean + 0.6 - fract(beat * 3) * 3
      const glint = exp(-at * at * 240)
      const lit = (gem ? 0.9 : bead ? 1 : isBand ? 0.45 : 0.62 + 0.4 * smoothstep(0.06, 0, top - sag)) * (0.75 + 0.35 * facet) * (1 - 0.3 * smoothstep(-0.1, 0.3, lean)) + 0.6 * glint
      r = gem ? 0.85 * lit : 0.7 * lit
      g = gem ? 0.13 * lit : 0.44 * lit
      b = gem ? 0.2 * lit : 0.18 * lit
      kind = mark(PAD, 0)
    }
  }

  // Rocks heaped around him, and the flower's bank
  const f = (x - flowerX) / tall
  const jag = noise(x / 31, 4) * 0.6 + noise(x / 12, 8) * 0.4
  const heap =
    0.44 * exp(-((u - 0.5) / 0.15) * ((u - 0.5) / 0.15)) +
    0.2 * exp(-((u - 0.33) / 0.1) * ((u - 0.33) / 0.1)) +
    0.17 * exp(-((u + 0.52) / 0.15) * ((u + 0.52) / 0.15)) +
    0.09 * exp(-((f + 0.12) / 0.32) * ((f + 0.12) / 0.32))
  const top = heap * (0.6 + 0.8 * jag) - 0.012
  if (v < top) {
    const deep = top - v
    const edge = 1 - smoothstep(0.004, 0.03, deep)
    const lit = 0.3 + 0.95 * facet + 0.75 * edge
    r = 0.085 * lit + 0.03 * wet
    g = 0.115 * lit + 0.2 * wet
    b = 0.24 * lit + 0.26 * wet
    kind = mark(PAD, 0)
  } else if (v < top + 0.05 * hash2(floor(x / CELL), 9) && heap > 0.03 && hash2(floor(x / CELL), 4) > 0.45) {
    r = 0.05
    g = 0.1
    b = 0.17
    kind = mark(BLADE, 1.57 + 0.3 * sin(TAU * beat * 9 + x * 0.04))
  }

  // The fall
  const half = fallHalf(v) * (0.92 + 0.12 * noise(y / 16, 3))
  if (v < 0.5 && abs(fallU) < half) {
    const across = fallU / half
    const lane = floor(across * 5.5 + 20)
    const run = v * (1.9 + 0.5 * hash2(lane, 1)) + hash2(lane, 5)
    const flow = 0.5 + 0.5 * sin(TAU * (run + beat * (22 + floor(hash2(lane, 7) * 9))))
    const thin = hash2(lane, 12)
    const lip = exp(-((v - 0.355) / 0.02) * ((v - 0.355) / 0.02)) + exp(-((v - 0.16) / 0.02) * ((v - 0.16) / 0.02))
    const lit = clamp(0.2 + 0.4 * thin + 0.26 * flow + 0.35 * lip - 0.18 * abs(across), 0, 1)
    r = mix(0.05, 0.68, lit * lit)
    g = mix(0.24, 0.98, lit)
    b = mix(0.4, 0.98, lit)
    kind = mark(SCALE, 1.5708)
  }
  // Its spray
  const splash = exp(-((u - fallAt(0)) * (u - fallAt(0)) * 60 + v * v * 500))
  r = r + 0.25 * splash
  g = g + 0.5 * splash
  b = b + 0.55 * splash

  // Mushrooms, each with its own light
  for (let i = 0; i < 13; i++) {
    const c = CAPS.at(i)
    const wide = c.z
    const mx = ((i < 7.5 ? u : f) - c.x) / wide
    const my = (v - c.y) / wide - 0.95
    const far = mx * mx + my * my
    if (far < 9) {
      const hue = HUES.at(c.w)
      const pulse = 0.88 + 0.12 * sin(TAU * (beat * 5 + i * 0.37))
      const halo = exp(-far * 0.75) * 0.3 * pulse
      r = r + hue.x * halo
      g = g + hue.y * halo
      b = b + hue.z * halo
      const bend = mx - 0.12 * sin(my * 2 + i)
      if (my < 0 && my > -1.05 && abs(bend) < 0.15 + 0.1 * my * my) {
        const lit = (0.3 + 0.45 * smoothstep(-1, 0, my) + 0.25 * smoothstep(0, 0.2, -bend)) * pulse
        r = hue.x * lit
        g = hue.y * lit
        b = hue.z * lit
        kind = mark(SCALE, 1.5708)
      }
      const slope = my - 0.1 * mx
      const over = mx * mx + (slope / 0.62) * (slope / 0.62)
      const under = mx * mx + (slope / 0.3) * (slope / 0.3)
      if (slope > -0.04 && over < 1) {
        const spot = noise(mx * 4 + i * 5, slope * 5 + i) > 0.7 ? 0.3 : 0
        const lit = (0.5 + 0.35 * smoothstep(0.55, 1, over) + 0.35 * smoothstep(0.35, 0, slope) + spot) * pulse
        r = hue.x * lit
        g = hue.y * lit
        b = hue.z * lit
        kind = mark(PAD, 0)
      } else if (slope <= -0.04 && under < 1) {
        const gill = wide > 0.1 ? smoothstep(0.2, 0.5, abs(fract((mx / (1.25 + slope)) * 6) - 0.5) * 1.6) : 0.7
        const lit = 0.5 + 0.55 * gill * pulse
        r = mix(hue.x, 0.95, 0.5 * gill) * lit
        g = mix(hue.y, 0.92, 0.5 * gill) * lit
        b = mix(hue.z, 1, 0.5 * gill) * lit
        kind = mark(PAD, 0)
      }
    }
  }

  // The lantern flower
  const swell = state.at(vec2(3, 0)).x
  const sway = 0.012 * sin(TAU * beat * 7)
  if (f > -0.3 && f < 0.5 && v < 0.75) {
    const bow = f - sway * smoothstep(0, 0.6, v)
    const stem = min(
      min(seg(bow, v, 0, 0, 0.0, 0.24), seg(bow, v, 0.0, 0.24, 0.035, 0.44)),
      min(min(seg(bow, v, 0.035, 0.44, 0.095, 0.545), seg(bow, v, 0.095, 0.545, 0.17, 0.57)), min(seg(bow, v, 0.17, 0.57, 0.23, 0.53), seg(bow, v, 0.23, 0.53, 0.25, 0.46))),
    )
    const twig = min(seg(bow, v, 0.005, 0.27, -0.06, 0.35), seg(bow, v, -0.06, 0.35, -0.11, 0.32))
    if (stem < 0.0115 || twig < 0.009) {
      const lit = 0.5 + 0.35 * smoothstep(0.1, 0.55, v)
      r = lit * 0.86
      g = lit * 0.86
      b = lit
      kind = mark(PAD, 0)
    }
    for (let i = 0; i < 2; i++) {
      const puff = i < 0.5 ? swell : 0
      const long = i < 0.5 ? 0.17 : 0.105
      const bx = bow - (i < 0.5 ? 0.25 : -0.11)
      const t = ((i < 0.5 ? 0.47 : 0.325) - v) / long
      const light = exp(-(bx * bx + (t - 0.6) * (t - 0.6) * long * long) * 90) * (0.16 + 0.4 * puff)
      r = r + light * 0.8
      g = g + light * 0.75
      b = b + light
      const body = long * (0.4 + 0.3 * puff) * sqrt(max(0, sin(min(1, t * 0.86 + 0.02) * 3.14159))) + (t > 0.88 ? 0.012 : 0)
      if (t > 0 && t < 1 && abs(bx) < body) {
        const vein = abs(fract((bx / body) * 1.6 + 0.5) - 0.5) < 0.12 ? 0.18 : 0
        const lit = 0.62 + 0.25 * t + 0.25 * puff - vein - 0.2 * smoothstep(0.3, 1, bx / body)
        r = lit * 0.92
        g = lit * 0.86
        b = lit * 1.05
        kind = mark(PAD, 0)
      }
    }
  }

  // Fireflies
  for (let i = 0; i < 22; i++) {
    const s = hash2(i + 1, 3)
    const s2 = hash2(i + 5, 8)
    const s3 = hash2(i + 9, 2)
    const home = i < 9 ? flowerX + (s - 0.4) * tall * 1.1 : i < 18 ? kingX + (s - 0.62) * tall * 1.5 : s * size.x
    const fx = home + 34 * sin(TAU * (beat * (1 + floor(s2 * 3)) + s)) + 12 * sin(TAU * (beat * 4 + s3))
    const fy = water + tall * (0.04 + 0.95 * s2 * s2) + 26 * sin(TAU * (beat * (1 + floor(s3 * 3)) + s2))
    const ox = x - fx
    const oy = y - fy
    const d = ox * ox + oy * oy
    if (d < 900) {
      const on = smoothstep(-0.3, 0.8, sin(TAU * (beat * (4 + floor(s * 4)) + s3)))
      const near = exp(-d / 130) * 0.3 * on
      r = r + near * 0.6
      g = g + near * 0.95
      b = b + near
      if (abs(ox) < 3.6 && abs(oy) < 3.6 && on > 0.15) {
        r = mix(r, 0.85, on)
        g = mix(g, 1, on)
        b = mix(b, 0.95, on)
        kind = mark(SPARK, 0)
      }
    }
  }

  // The souls. Kept on the grid, so that their faces stay whole
  for (let i = 0; i < SOULS; i++) {
    const s = state.at(vec2(i, 0))
    const ox = x - (floor(s.x / CELL) + 0.5) * CELL
    const oy = y - (floor(s.y / CELL) + 0.5) * CELL
    const d = sqrt(ox * ox + oy * oy)
    if (d < s.z * 5 + 40) {
      const light = exp(-max(0, d - s.z) / (s.z * 0.9 + 8)) * 0.34 * s.w
      r = r + light * 0.72
      g = g + light * 0.86
      b = b + light
      const isBig = s.z > 22
      const skirt = isBig && oy < -s.z * 0.55 ? 0.72 + 0.3 * abs(sin(ox * 0.23)) : 1
      if (d < s.z * skirt + 1 && s.w > 0.05) {
        const eyeX = isBig ? 14 : 7
        const isEye = abs(abs(ox) - eyeX) < 3.5 && (isBig ? oy > -3.5 && oy < 10.5 : abs(oy) < 3.5)
        const lit = isEye ? 0.08 : 0.97 - 0.28 * smoothstep(0.1, 1, (ox * 0.5 - oy * 0.8) / s.z)
        r = mix(r, lit * 0.95, s.w)
        g = mix(g, lit * 0.97, s.w)
        b = mix(b, min(1, lit * 1.04), s.w)
        kind = mark(PAD, 0)
      }
    }
  }

  // The pool: darker, bluer, with rings and long glints
  if (isPool) {
    const far = 1 - smoothstep(0, water, depth)
    const dim = 0.36 + 0.3 * far
    r = r * dim + 0.008
    g = g * dim + 0.016
    b = b * (dim + 0.06) + 0.034
    let ring = 0
    const fromFall = sqrt((px - kingX - fallAt(0) * tall) * (px - kingX - fallAt(0) * tall) + depth * depth * 14)
    ring = ring + smoothstep(0.75, 1, sin(fromFall * 0.12 - TAU * beat * 30)) * exp(-fromFall / 130) * 0.6
    for (let i = 0; i < SOULS; i++) {
      const s = state.at(vec2(i, 0))
      if (s.y < water + 24) {
        const ox = px - s.x
        const d = sqrt(ox * ox + (depth - 5) * (depth - 5) * 16)
        ring = ring + smoothstep(0.7, 1, sin(d * 0.16 - TAU * beat * 24)) * exp(-d / 60) * 0.7 * s.w
      }
    }
    const dash = noise(px / 46 + 2 * sin(TAU * beat + depth * 0.1), floor(depth / CELL) * 3.7)
    const glint = smoothstep(0.8, 0.92, dash) * far * 0.3 + (depth < CELL ? 0.1 : 0)
    const lit = ring * (0.5 + 0.7 * noise(px / 17, depth / 8)) + glint
    r = r + lit * 0.4
    g = g + lit * 0.78
    b = b + lit * 0.88
    kind = lit > 0.1 ? mark(LINE, 0) : kind
  }

  // The near bank, all but black
  const bank = size.y * (0.03 + 0.05 * noise(px / 170, 6) + 0.02 * noise(px / 40, 2))
  if (py < bank + 26 * hash2(p.cell.x, 5) * (hash2(p.cell.x, 11) > 0.4 ? 1 : 0.2)) {
    r = 0.012
    g = 0.016
    b = 0.032
    kind = py < bank ? mark(PAD, 0) : mark(BLADE, 1.57 + 0.22 * sin(TAU * beat * 8 + px * 0.03))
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
    if (kind < FIN + 0.5) return vec4(angle, 0.27, 0.15 + 0.14 * lum, 0)
    return vec4(angle, 0.42, 0.075 + 0.05 * lum, 0)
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

export default shader({ fps: 30, passes: [state, paint, soft, glow, stroke, strokes] })
