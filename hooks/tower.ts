import {
  abs, atan, buffer, clamp, composer, cos, exp, floor, fract, max, min, mix, mod, picture, shader, sin,
  size, smoothstep, sqrt, table, time, vec2, vec4, type Buffer,
} from 'claude-code/shader'

// One stroke, in points: larger in a window the grid could not fill otherwise
const cell = () => max(6, max(size.x / 360, size.y / 240))
const LIGHT = 1 // of the whole picture
const BEHIND_TEXT = 0.46 // how much of it stays behind the chat column

const GRID_W = 360
const GRID_H = 240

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

// A page out of a book of dark tales, cut like an engraving: a tower whose
// windows are eyes, a crown of fire on it, and a small wanderer with a lantern
// on the way to its door. All of it repeats without a seam every LOOP seconds.

const LOOP = 40 // seconds
const TAU = 6.28319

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

// One line of the engraver's: lit where the tone is stronger than the hatch.
const hatch = (at: number, tone: number) => smoothstep(-0.12, 0.12, tone - abs(fract(at) - 0.5) * 2)

// The eyes of the tower: across and up (of its height), half its width, and
// when it blinks.
const EYES = table([
  [-0.035, 0.735, 0.036, 0.13],
  [0.052, 0.665, 0.03, 0.52],
  [-0.045, 0.565, 0.041, 0.31],
  [0.05, 0.47, 0.044, 0.74],
  [-0.05, 0.36, 0.05, 0.9],
  [0.07, 0.3, 0.034, 0.18],
])

// Limbs of the dead tree: from, to (of its height).
const LIMBS = table([
  [0.0, 0.62, 0.13, 0.76],
  [0.13, 0.76, 0.2, 0.95],
  [0.13, 0.76, 0.3, 0.79],
  [0.3, 0.79, 0.37, 0.88],
  [-0.01, 0.72, -0.11, 0.86],
  [-0.11, 0.86, -0.13, 1.02],
  [0.01, 0.46, 0.14, 0.55],
  [0.14, 0.55, 0.25, 0.54],
  [0.01, 0.8, 0.05, 1.08],
])

const paint = buffer({ size: [360, 240] }, p => {
  const CELL = cell()
  const beat = fract(time / LOOP)
  const x = (p.cell.x + 0.5) * CELL
  const y = (p.cell.y + 0.5) * CELL
  const high = size.y
  const ground = high * 0.27
  const tall = high * 0.6
  const towerX = size.x - clamp(high * 0.18, 150, 420)
  const u = (x - towerX) / tall
  const v = (y - ground) / tall
  const flick = 0.86 + 0.09 * sin(TAU * beat * 53) + 0.05 * sin(TAU * beat * 91 + 1)

  // Night above, a slate dusk by the ground
  const low = 1 - smoothstep(0, 0.75, v)
  let r = 0.028 + 0.05 * low
  let g = 0.027 + 0.085 * low
  let b = 0.034 + 0.125 * low
  let kind = mark(WATER, 0)
  const star = hash2(p.cell.x * 1.7, p.cell.y * 2.9)
  if (star > 0.9965 && v > 0.35) {
    r = 0.62 + 0.2 * sin(TAU * (beat * 9 + star * 700))
    g = r * 0.9
    b = r * 0.7
    kind = mark(SPARK, 0)
  }

  // Clouds the color of old paper: heaps of round puffs, each with a hard edge
  // and a hatched belly, nearer heaps over farther ones
  for (let i = 0; i < 3; i++) {
    const slide = (30 + 16 * i) * sin(TAU * (beat + i * 0.31))
    const cx = x - slide
    const step = 96 - 14 * i
    const one = floor(cx / step)
    let nearest = 9
    let px = 0
    let py = 0
    for (let k = -2; k < 3; k++) {
      const n = one + k
      const bank = smoothstep(0.42, 0.74, noise(n * 0.36 + i * 7.7, 3 + i * 5))
      for (let m = 0; m < 3; m++) {
        const s = hash2(n + m * 31, i * 9 + m)
        const s2 = hash2(n + m * 17, i * 5 + m + 40)
        const wide = step * (0.95 - 0.19 * m + 0.35 * s2) * bank
        const ox = (cx - (n + 0.5 + (s - 0.5) * 0.9) * step) / max(1, wide)
        const oy = (y - ground - high * (0.36 - 0.13 * i) * (0.55 + 0.75 * noise(n * 0.45, 20 + i)) - m * step * 0.62 * bank) / max(1, wide * 0.8)
        const d = ox * ox + oy * oy
        // The lowest puff lies in front
        if (bank > 0.1 && d < 1 && m + d * 0.5 < nearest) {
          nearest = m + d * 0.5
          px = ox
          py = oy
        }
      }
    }
    if (nearest < 8) {
      const d = sqrt(px * px + py * py)
      const rough = noise(cx / 15, y / 12 + i * 3)
      const tone = clamp(0.86 + 0.75 * py - 0.12 * i + (rough - 0.5) * 0.7, 0.06, 1)
      const cut = hatch((y + 10 * px * px + 7 * rough) / 23, tone)
      const line = d > 0.93 && py > -0.3 ? 0.3 : 1
      // Quieter behind the tree, so that its bark stands out
      const calm = 1 - 0.5 * exp(-((x - 400) / 230) * ((x - 400) / 230))
      const pale = (0.17 + 0.75 * cut) * line * (1 - 0.16 * i) * calm
      r = pale * 0.98
      g = pale * 0.86
      b = pale * 0.62 + 0.03
      kind = tone > 0.92 && line > 0.5 ? mark(PAD, 0) : mark(SCALE, atan(-px * 0.7, 1))
    }
  }

  // A black wood along the horizon
  const wood = 0.05 + 0.055 * noise(x / 70, 3) + 0.05 * abs(fract(x / 26 + 0.4 * noise(x / 60, 1)) - 0.5) + 0.018 * hash2(p.cell.x, 5)
  if (v < wood) {
    r = 0.02
    g = 0.024
    b = 0.03
    kind = mark(BLADE, 1.5708)
  }

  // Fire on the crown lights the smoke around it
  const fy = v - 0.955
  const glow = exp(-(u * u * 26 + fy * fy * 20)) * flick
  r = r + 0.62 * glow
  g = g + 0.24 * glow
  b = b + 0.06 * glow

  // The ground: boulders like sleeping backs, nearer ones in front
  if (v < 0.035) {
    r = 0.05
    g = 0.04
    b = 0.028
    kind = mark(WATER, 0)
    let found = 0
    for (let j = 0; j < 8; j++) {
      const near = j / 7
      const wide = 92 + 170 * near
      const line = ground * (0.97 - 0.15 * j) + 4
      const one = floor(x / wide + j * 0.37)
      for (let k = -1; k < 2; k++) {
        const n = one + k
        const s = hash2(n, j * 3 + 1)
        const s2 = hash2(n, j * 7 + 2)
        const ox = (x - (n - j * 0.37 + 0.5 + (s - 0.5) * 0.5) * wide) / (wide * (0.62 + 0.24 * s2))
        const rise = (34 + 62 * near) * (0.6 + 0.7 * s)
        const top = line - 16 + rise * sqrt(max(0, 1 - ox * ox)) + 7 * (noise(x / 26, j * 9 + n) - 0.5)
        if (abs(ox) < 1 && y < top) {
          const deep = (top - y) / rise
          // Lit from the tower's side
          const face = ox * (x < towerX ? 1 : -1)
          const rough = noise(x / 19 + n * 3, y / 9 + j)
          const tone = clamp(1.12 - deep * 1.25 + face * 0.42 + (rough - 0.5) * 0.7 - 0.12 * near, 0, 1)
          const cut = hatch((y + ox * ox * rise * 0.9 + 6 * rough) / 24, tone)
          const edge = top - y < CELL * 1.1 ? 0.08 : 1
          const lit = (0.07 + 0.72 * cut) * edge * (1 - 0.35 * near)
          r = lit * 0.98 + 0.02
          g = lit * 0.78 + 0.018
          b = lit * 0.47 + 0.02
          kind = mark(SCALE, atan(-ox * 0.8, 1))
          found = 1
        }
      }
    }
    const fire = exp(-abs(u) * 3.2) * smoothstep(-0.42, 0.02, v) * found * flick
    r = r * (1 + 0.8 * fire)
    g = g * (1 + 0.25 * fire)
  }

  // The way to the door: a pale trodden path
  const path = (v + 0.02 + 0.012 * sin(x / 60)) / 0.018
  if (abs(path) < 1 && x < towerX + 20 && x > 250) {
    const worn = noise(x / 22, 4 + floor(y / CELL))
    r = 0.42 + 0.34 * worn
    g = 0.34 + 0.27 * worn
    b = 0.2 + 0.17 * worn
    kind = mark(LINE, 0)
  }

  // The tower, stacked of rings, a little crooked, rooted like a tree
  const crook = 0.012 * sin(v * 9 + 0.6) + 0.006 * sin(v * 23)
  const ring = v * 8.6 + 0.4 * noise(u * 9, 3)
  const step = fract(ring)
  const root = 0.13 * exp(-max(0, v) * 9) + 0.05 * exp(-max(0, v) * 26) * (0.5 + sin(u * 60))
  const ledge = 0.017 * smoothstep(0.72, 0.95, step) + 0.012 * noise(floor(ring), 7)
  const half = 0.105 + root - 0.022 * v + ledge + 0.028 * smoothstep(0.86, 0.92, v) + 0.009 * (noise(u * 20 + 9, v * 46) - 0.5)
  const tu = u - crook
  const crenel = 0.93 + (abs(fract(tu * 17 + 0.5) - 0.5) < 0.27 ? 0.026 : 0)
  if (v > -0.035 && v < crenel && abs(tu) < half) {
    const round = tu / half
    const course = floor(v * 60 + 0.6 * round * round)
    const joint = abs(fract(tu * 26 / (0.45 + 0.75 * sqrt(max(0, 1 - round * round))) + hash2(course, 3)) - 0.5)
    const rough = noise(tu * 36 + 4, v * 60) * 0.6 + noise(tu * 90, v * 130) * 0.4
    // Fire above, the paper clouds to the left
    const tone = 0.16 + 0.75 * smoothstep(-0.25, -0.95, round) + 0.17 * smoothstep(0.6, 1, round) + 0.5 * smoothstep(0.7, 0.96, v) * (0.5 + 0.5 * step) + 0.36 * smoothstep(0.72, 0.95, step) + (rough - 0.5) * 0.62
    const cut = hatch(v * 41 + round * round * 0.7 + 0.5 * rough, clamp(tone, 0, 1))
    const isJoint = step < 0.09 || joint > 0.46
    const lit = isJoint ? 0.04 : 0.055 + 0.5 * cut
    const hot = smoothstep(0.72, 0.97, v) * flick
    r = lit * (0.86 + 0.5 * hot) + 0.03 * hot
    g = lit * (0.69 - 0.1 * hot)
    b = lit * (0.5 - 0.3 * hot) + 0.015
    kind = isJoint ? mark(LINE, 0) : mark(SCALE, 0.25 * round)

    // Its eyes. They keep to the wanderer, and blink each in its own time
    for (let i = 0; i < 6; i++) {
      const e = EYES.at(i)
      const ex = (tu - e.x) / e.z
      const ey = (v - e.y) / e.z
      const blink = 1 - fract(beat * 3 + e.w)
      const open = 1 - smoothstep(0.018, 0.0, abs(blink - 0.5)) * 0.97
      const lid = 0.62 * (1 - ex * ex) * open
      if (abs(ex) < 1.25 && abs(ey) < 1.05) {
        const d = abs(ey) - lid
        if (abs(ex) < 1 && d < 0) {
          const look = mix(-0.42, 0.1, smoothstep(0.0, 0.8, beat))
          const ix = ex - look
          const iy = ey + 0.13
          const iris = sqrt(ix * ix + iy * iy)
          const pupil = abs(ix) < 0.1 + 0.03 * flick && abs(iy) < 0.36
          const lit = iris < 0.43 ? 1 : 0.94 - 0.35 * abs(ex)
          r = pupil ? 0.04 : lit
          g = pupil ? 0.02 : iris < 0.43 ? 0.5 + 0.2 * flick : lit * 0.88
          b = pupil ? 0.02 : iris < 0.43 ? 0.12 : lit * 0.64
          kind = mark(PAD, 0)
        } else if (d < 0.3) {
          // Folds of stone around the lids
          const fold = d < 0.14 ? 0.02 : 0.34 + 0.2 * (ey > 0 ? 1 : 0)
          r = fold
          g = fold * 0.8
          b = fold * 0.55
          kind = mark(SCALE, atan(-1.24 * ex * (ey > 0 ? 1 : -1), 1))
        }
      }
    }

    // The door
    const dx = (tu + 0.005) / 0.047
    const dy = (v + 0.03) / 0.15
    if (abs(dx) < 1.3 && dy < 1.2) {
      const arch = dx * dx + max(0, dy - 0.45) * max(0, dy - 0.45) * 3.3
      const wait = smoothstep(0.7, 0.8, beat) * (1 - smoothstep(0.88, 0.94, beat))
      if (arch < 1) {
        const bar = abs(fract(dx * 2 + 0.5) - 0.5) < 0.13 * (1 - wait)
        const lit = (bar ? 0.3 : 0.82) * (0.78 + 0.3 * wait) * flick * (1 - 0.25 * dy)
        r = lit * 1.18
        g = lit * 0.72
        b = lit * 0.3
        kind = mark(PAD, 0)
      } else if (arch < 1.75) {
        const stone = hash2(floor(atan(dy - 0.4, dx) * 3), 8)
        r = 0.36 + 0.2 * stone
        g = 0.26 + 0.14 * stone
        b = 0.14 + 0.08 * stone
        kind = mark(PAD, 0)
      }
    }
  }

  // The fire itself, in tongues with ink between them
  if (v > 0.925 && v < 1.32 && abs(u) < 0.19) {
    const h = (v - 0.93) / 0.3
    const wag = 0.03 * sin(TAU * beat * 37 - h * 5) * h + 0.02 * sin(TAU * beat * 58 - h * 9 + 2) * h
    const fu = (u - crook - wag) / 0.115
    const tongues = 0.62 + 0.38 * abs(sin(fu * 4.4 + 0.7 * sin(TAU * beat * 31))) + 0.14 * sin(TAU * beat * 44 + fu * 7)
    const reach = (1 - fu * fu * 0.95) * tongues
    if (abs(fu) < 1 && h < reach) {
      const heat = 1 - h / max(0.05, reach)
      const lick = sin(fu * 15 + 2.4 * sin(h * 6 - TAU * beat * 40))
      const lit = heat > 0.24 ? 1 : 0.8
      const isInk = lick > 0.86 && heat < 0.8
      r = isInk ? 0.62 : lit
      g = isInk ? 0.2 : mix(0.42, 0.95, smoothstep(0.08, 0.5, heat))
      b = isInk ? 0.04 : mix(0.1, 0.72, smoothstep(0.2, 0.75, heat))
      kind = heat > 0.3 ? mark(PAD, 0) : mark(SCALE, 1.5708 + 0.4 * fu)
    }
  }

  // The dead tree on the left, its bark in long cuts, and what hangs from it
  const treeX = 372 * clamp(high / 1085, 0.8, 1.3)
  const size2 = high * 0.62
  const tu2 = (x - treeX) / size2
  const tv = (y - ground * 0.62) / size2
  if (tu2 > -0.45 && tu2 < 0.45 && tv > -0.1) {
    const sway = 0.04 * sin(tv * 6.5 + 1) + 0.012 * sin(tv * 17)
    const trunk = 0.058 - 0.05 * tv + 0.07 * exp(-max(0, tv) * 16) * (1 + 0.5 * sin(tu2 * 95)) + 0.006 * (noise(tu2 * 40, tv * 34) - 0.5)
    let body = tv < 1.02 ? (abs(tu2 - sway) - trunk) : 1
    let lean = 1.5708 - 0.26 * cos(tv * 6.5 + 1)
    let across = (tu2 - sway) / trunk
    for (let i = 0; i < 9; i++) {
      const l = LIMBS.at(i)
      const thin = i < 0.5 ? 0.022 : i < 2.5 || (i > 5.5 && i < 6.5) || (i > 3.5 && i < 4.5) ? 0.014 : 0.008
      const d = seg(tu2, tv, l.x + sway * 0.6, l.y, l.z + sway * 0.6, l.w) - thin * (0.85 + 0.4 * noise(tu2 * 60, tv * 60))
      if (d < body) {
        body = d
        lean = atan(l.w - l.y, l.z - l.x)
        across = ((tu2 - l.x) * (l.w - l.y) - (tv - l.y) * (l.z - l.x)) / (thin * 0.2)
      }
    }
    if (body < 0) {
      const side = clamp(across, -1, 1)
      const bark = noise(side * 3.4 + 20, tv * 13) * 0.6 + noise(side * 8 + 3, tv * 33) * 0.4
      const tone = clamp(0.56 + 0.62 * side + (bark - 0.5) * 1.5, 0, 1)
      const cut = hatch(side * 2.4 + 1.7 * bark, tone)
      const knot = (side + 0.1) * (side + 0.1) * 0.6 + (tv - 0.4) * (tv - 0.4) * 900
      const lit = knot < 0.5 ? 0.03 : 0.1 + 0.68 * cut
      r = lit * 0.93 + 0.02
      g = lit * 0.77 + 0.016
      b = lit * 0.5 + 0.02
      kind = mark(SCALE, lean)
    } else if (body < 0.013) {
      r = 0.02
      g = 0.016
      b = 0.014
      kind = mark(PAD, 0)
    }

    // Three lanterns on long cords
    for (let i = 0; i < 3; i++) {
      const lx = (i < 0.5 ? 0.225 : i < 1.5 ? 0.34 : -0.125) + 0.0
      const from = i < 0.5 ? 0.54 : i < 1.5 ? 0.84 : 0.88
      const long = i < 0.5 ? 0.15 : i < 1.5 ? 0.33 : 0.22
      const swing = 0.07 * sin(TAU * (beat * (8 + i) + i * 0.3))
      const down = from - tv
      const cord = lx + swing * down
      if (down > 0 && down < long && abs(tu2 - cord) < 0.0045) {
        r = 0.5
        g = 0.4
        b = 0.24
        kind = mark(BLADE, 1.5708 + swing)
      }
      const ox = tu2 - lx - swing * long
      const oy = tv - from + long + 0.022
      const d = ox * ox + oy * oy * 0.62
      const near = exp(-d * 320) * 0.5 * flick
      r = r + near
      g = g + near * 0.5
      b = b + near * 0.14
      if (d < 0.00052) {
        const cage = abs(abs(ox) - 0.0115) < 0.004 || oy > 0.022
        r = cage ? 0.16 : 1
        g = cage ? 0.09 : 0.82
        b = cage ? 0.03 : 0.42
        kind = mark(PAD, 0)
      }
    }
  }

  // The wanderer: out from behind the tree, along the path, in at the door
  const walked = smoothstep(0, 0.8, beat) * 0.35 + clamp(beat / 0.8, 0, 1) * 0.65
  const wx = mix(treeX + 30, towerX - 2, walked)
  const pace = TAU * 46 * walked
  const seen = smoothstep(0, 0.03, beat) * (1 - smoothstep(0.79, 0.82, beat))
  if (seen > 0.3) {
    const scale = 122 * (high / 1085)
    const mu = (x - wx) / scale
    const mv = (y - ground * 0.9) / scale - 0.022 * abs(sin(pace))
    const lamp = (mu - 0.44) * (mu - 0.44) + (mv - 0.42 - 0.02 * sin(pace)) * (mv - 0.42 - 0.02 * sin(pace))
    const shine = exp(-lamp * 1.1) * 0.95 * flick * seen
    r = r + shine * (0.35 + r)
    g = g + shine * (0.17 + g * 0.6)
    b = b + shine * 0.05
    // Cloak and hood
    const hem = 0.27 + 0.05 * sin(pace) * (mu > 0 ? 1 : -1)
    const w = mix(hem, 0.1, smoothstep(0, 0.78, mv))
    const hood = (mu - 0.03) * (mu - 0.03) + (mv - 0.84) * (mv - 0.84) * 0.75
    const isBody = mv > 0.04 && mv < 0.8 && abs(mu + 0.02) < w
    const isPeak = mv > 0.84 && mv < 1.1 && abs(mu + 0.02 + (mv - 0.84) * 0.45) < 0.13 * (1 - (mv - 0.84) / 0.27)
    if (hood < 0.024 || isBody || isPeak) {
      const rim = smoothstep(-0.12, 0.2, mu)
      const fold = hatch(mu * 7 + mv * 2, 0.25 + 0.75 * rim)
      r = 0.34 + 0.8 * rim * fold
      g = 0.1 + 0.38 * rim * fold
      b = 0.07 + 0.1 * rim * fold
      kind = mark(PAD, 0)
      if (hood < 0.024 && mu > 0.06 && mv < 0.92 && mv > 0.76) {
        r = 0.98
        g = 0.86
        b = 0.6
      }
    }
    if (abs(mv - 0.6 - 0.02 * sin(pace)) < 0.035 && mu > 0.1 && mu < 0.46) {
      r = 0.5
      g = 0.3
      b = 0.12
      kind = mark(LINE, 0)
    }
    if (lamp < 0.009) {
      r = 1
      g = 0.86
      b = 0.5
      kind = mark(PAD, 0)
    }
  }

  // Sparks from the crown
  for (let i = 0; i < 20; i++) {
    const s = hash2(i + 1, 3)
    const s2 = hash2(i + 5, 8)
    const go = fract(beat * (4 + floor(s * 4)) + s2)
    const sx = towerX + tall * ((s - 0.5) * 0.14 - go * (0.1 + 0.5 * s2) + 0.03 * sin(TAU * (go * 3 + s)))
    const sy = ground + tall * (1.02 + go * (0.2 + 0.3 * s))
    if (abs(x - sx) < 3.2 && abs(y - sy) < 3.2) {
      const lit = 1 - go
      r = mix(r, 1, lit)
      g = mix(g, 0.62, lit)
      b = mix(b, 0.2, lit)
      kind = mark(SPARK, 0)
    }
  }

  return vec4(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), kind)
})

// The same picture out of focus, and wider still for the bloom.
const soft = buffer({ size: [180, 120] }, p => {
  const cx = (p.cell.x + 0.5) / 180
  const cy = (p.cell.y + 0.5) / 120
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
const glow = buffer({ size: [90, 60] }, p => {
  const cx = (p.cell.x + 0.5) / 90
  const cy = (p.cell.y + 0.5) / 60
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
const stroke = buffer({ size: [360, 240], filter: 'nearest' }, p => {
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
  const CELL = cell()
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
