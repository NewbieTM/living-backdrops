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

// A swordsman stands in silver grass before the setting sun, his cloak in the
// wind. All of it repeats without a seam every LOOP seconds: whatever moves does
// so a whole number of times in one.

const LOOP = 24 // seconds
const TAU = 6.28319

const pow4 = (x: number) => x * x * x * x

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

// The man without his cloak: his left and right edge at every twentieth of his
// height, from the feet up to the shoulders.
const EDGES = table([
  [-0.215, 0.125],
  [-0.222, 0.13],
  [-0.212, 0.122],
  [-0.2, 0.126],
  [-0.196, 0.12],
  [-0.18, 0.118],
  [-0.172, 0.12],
  [-0.16, 0.128],
  [-0.152, 0.158],
  [-0.148, 0.163],
  [-0.15, 0.176],
  [-0.152, 0.172],
  [-0.155, 0.158],
  [-0.158, 0.152],
  [-0.15, 0.142],
  [-0.12, 0.118],
  [-0.06, 0.082],
])

const paint = buffer({ size: [360, 240] }, p => {
  const CELL = cell()
  const beat = fract(time / LOOP)
  const x = (p.cell.x + 0.5) * CELL
  const y = (p.cell.y + 0.5) * CELL
  const high = size.y
  const tall = clamp(high * 0.56, 320, 760)
  const ground = high * 0.115
  const manX = size.x - clamp(high * 0.2, 170, 460)
  const vy = y / high
  const u = (x - manX) / tall
  const v = (y - ground) / tall
  // Gusts cross the field from right to left
  const gust = 0.5 + 0.5 * sin(TAU * (beat * 4 + x / 900))

  // Dusk: brown above, slate by the horizon
  const up = clamp((vy - 0.4) / 0.6, 0, 1)
  const warm = smoothstep(0.02, 0.4, up) * (1 - 0.35 * smoothstep(0.55, 1, up))
  const grain = noise(x / 210, y / 26) - 0.5
  let r = mix(0.31, 0.56, warm) + 0.04 * grain
  let g = mix(0.32, 0.385, warm) + 0.03 * grain
  let b = mix(0.38, 0.32, warm) + 0.02 * grain
  let kind = mark(WATER, 0)

  // The sun
  const wide = high * 0.198
  const sx = (x - manX + tall * 0.015) / wide
  const sy = (y - high * 0.7) / wide
  const far = sqrt(sx * sx + sy * sy)
  const halo = exp(-max(0, far - 1) * 1.9) * 0.42
  r = mix(r, 0.86, halo)
  g = mix(g, 0.4, halo)
  b = mix(b, 0.27, halo)
  if (far < 1) {
    const low = smoothstep(0.5, -1, sy)
    r = 0.99 - 0.07 * low
    g = mix(0.47, 0.33, low) + 0.05 * (1 - far)
    b = mix(0.31, 0.24, low) + 0.03 * (1 - far)
    kind = mark(PAD, 0)
  }

  // A bank of cloud stands far off, and long thin ones cross the sun
  const hill = high * (0.4 + 0.15 * exp(-((x - 470) / 210) * ((x - 470) / 210)) * (0.6 + 0.8 * noise(x / 52, 3)) + 0.02 * noise(x / 20, 7))
  if (y < hill) {
    const t = smoothstep(0, 40, hill - y)
    r = mix(0.33, 0.235, t)
    g = mix(0.31, 0.25, t)
    b = mix(0.33, 0.3, t)
  }
  for (let i = 0; i < 4; i++) {
    const slide = 26 * sin(TAU * (beat + i * 0.27))
    const rise = high * (i < 0.5 ? 0.775 : i < 1.5 ? 0.735 : i < 2.5 ? 0.62 : 0.865) + (x - manX) * (i < 0.5 ? 0.05 : i < 1.5 ? 0.028 : -0.03)
    const mid = i < 0.5 ? size.x * 0.27 : i < 1.5 ? manX + 40 : i < 2.5 ? manX - 330 : size.x * 0.52
    const long = i < 0.5 ? 430 : i < 1.5 ? 390 : i < 2.5 ? 330 : 300
    const at = (x - mid - slide) / long
    const thick = (i < 0.5 ? 20 : i < 1.5 ? 15 : 9) * max(0, 1 - at * at) * (0.45 + 1.1 * noise((x - slide) / 74, i * 5 + 2))
    const off = abs(y - rise - 9 * sin(at * 5 + i * 2)) - thick
    if (abs(at) < 1 && off < 5) {
      const t = 0.82 * (1 - smoothstep(-7, 5, off))
      r = mix(r, 0.25, t)
      g = mix(g, 0.2, t)
      b = mix(b, 0.21, t)
      kind = t > 0.3 ? mark(LINE, 0) : kind
    }
  }

  // The last light along the horizon
  const strip = exp(-((y - high * 0.405) / 7) * ((y - high * 0.405) / 7)) * (0.5 + 0.6 * noise(x / 120, 5))
  r = r + 0.5 * strip
  g = g + 0.22 * strip
  b = b + 0.14 * strip

  // The field, lit from behind: rows of plumes, each row nearer and larger
  if (y < high * 0.42) {
    const deep = (high * 0.4 - y) / (high * 0.4)
    if (deep > 0) {
      const sunny = exp(-((x - manX) / (high * 0.75)) * ((x - manX) / (high * 0.75)))
      const t = noise(x / 34, y / 11)
      const lit = (0.34 + 0.62 * sunny) * (0.6 + 0.6 * t) * (1 - smoothstep(0.3, 0.72, deep))
      r = 0.1 + 0.8 * lit
      g = 0.07 + 0.47 * lit
      b = 0.075 + 0.36 * lit
      kind = mark(SCALE, 0.5)
    }
  }
  for (let j = 0; j < 7; j++) {
    const near = j / 6
    // The last two rows are the great clumps at the sides
    const isClump = j > 4.5
    const step = isClump ? (j < 5.5 ? 33 : 43) : 15 + 25 * near
    const big = isClump ? (j < 5.5 ? 116 : 142) * (high / 1085) : 17 + 42 * near
    const one = floor(x / step)
    for (let k = -1; k < 4; k++) {
      const n = one + k
      const s = hash2(n, j * 3 + 1)
      const s2 = hash2(n, j * 5 + 2)
      const foot = (n + 0.2 + 0.6 * s) * step
      const blow = sin(TAU * (beat * 4 + foot / 900)) * 0.6 + sin(TAU * (beat * (9 + floor(s * 4)) + s2)) * 0.25
      const side = max(1 - smoothstep(330, 690, foot), smoothstep(manX + tall * 0.17, manX + tall * 0.36, foot))
      const top = isClump
        ? high * (0.1 + (j < 5.5 ? 0.4 : 0.3) * side) + (s2 - 0.5) * high * 0.13
        : high * (0.385 - 0.036 * j) + (s2 - 0.5) * 24
      if (!isClump || side > 0.12) {
        const long = big * (0.8 + 0.45 * s)
        const tipX = foot - blow * big * 0.16
        const t = (tipX - x) / long
        // The plume leaves its stem upward, then the wind lays it over
        const droop = 1.0 + 0.24 * blow
        const arch = top + long * (0.62 * t - droop * t * t)
        const off = y - arch
        if (t > 0 && t < 1) {
          // Fine hair hangs from its spine, combed by the wind
          const hair = hash2(floor((x + off * 0.75) / (CELL * 1.3)), n * 3 + j)
          const body = long * (0.1 + 0.36 * hair) * smoothstep(0, 0.3, t) * (1 - 0.55 * t * t)
          const crest = long * 0.055 * hash2(floor((x - off) / CELL), n + j)
          if (off < crest && off > -body) {
            const rim = smoothstep(-body, crest, off)
            const sunny = exp(-((x - manX) / (high * 0.8)) * ((x - manX) / (high * 0.8)))
            const lit = (0.3 + 0.62 * rim + 0.36 * (hair - 0.5)) * (isClump ? 1 + 0.15 * sunny : (0.8 + 0.5 * sunny) * (1 - 0.35 * near)) * (0.9 + 0.14 * gust)
            r = 0.1 + 0.98 * lit
            g = 0.05 + 0.71 * lit
            b = 0.045 + 0.59 * lit
            kind = mark(rim > 0.45 || !isClump ? FIN : LEAF, rim > 0.75 ? atan(0.62 - 2 * droop * t, -1) : atan(-1.35, -1))
          }
        }
        // Its stem, and dry leaves around it
        if (isClump && y < top) {
          const down = (top - y) / high
          const bend = foot - blow * big * 0.16 * exp(-down * 5) + (s - 0.5) * 60 * down
          if (abs(x - bend) < 3.4) {
            const fire = smoothstep(0.62, 1, hash2(n * 7 + j, floor(y / 31)))
            const lit = (0.17 + 0.2 * s2 + 0.36 * fire) * (1 - 0.6 * smoothstep(0.1, 0.42, down))
            r = 0.05 + 0.86 * lit
            g = 0.03 + 0.4 * lit
            b = 0.03 + 0.27 * lit
            kind = mark(BLADE, 1.5708 + (s - 0.5) * 0.5 + blow * 0.12)
          } else if (y < top - big * (0.35 + 1.1 * hash2(p.cell.x, n + j)) && abs(x - bend) < step * 0.5) {
            const shade = 0.075 + 0.05 * hash2(p.cell.x, floor(y / 44))
            r = mix(r, shade * 1.25, 0.75)
            g = mix(g, shade * 0.72, 0.75)
            b = mix(b, shade * 0.66, 0.75)
            kind = mark(BLADE, 1.35 + 0.5 * s)
          }
        }
      }
    }
  }

  // The dark earth, with the sun caught in the short grass
  const soil = high * (0.125 + 0.022 * noise(x / 60, 2)) + 34 * hash2(p.cell.x, 9) * hash2(p.cell.x, 4)
  if (y < soil) {
    const deep = smoothstep(0, high * 0.12, soil - y)
    const lick = smoothstep(0.7, 1, noise(x / 23, y / 13)) * (1 - deep)
    r = 0.085 + 0.4 * lick + 0.05 * noise(x / 50, y / 20)
    g = 0.05 + 0.13 * lick + 0.025 * noise(x / 50, y / 20)
    b = 0.045 + 0.07 * lick
    kind = mark(BLADE, 1.2 + 0.7 * hash2(p.cell.x, p.cell.y) + 0.1 * sin(TAU * beat * 7 + x * 0.03))
  }
  for (let i = 0; i < 26; i++) {
    const s = hash2(i + 1, 13)
    const s2 = hash2(i + 5, 18)
    const ox = x - s * size.x
    const oy = (y - high * (0.012 + 0.085 * s2)) * 1.4
    const d = sqrt(ox * ox + oy * oy) / (7 + 9 * hash2(i, 6))
    if (d < 1) {
      const lit = (0.25 + 0.75 * s2) * (0.75 + 0.25 * sin(TAU * (beat * (3 + floor(s * 4)) + s2))) * (1 - 0.5 * d)
      r = r + 0.8 * lit
      g = g + 0.25 * lit
      b = b + 0.12 * lit
      kind = mark(PAD, 0)
    }
  }

  // The man. All but black; only his edges know about the sun
  const breath = 0.004 * sin(TAU * beat * 6)
  let ink = 0
  let rim = 0
  let lie = 1.5708
  // Cloak: out from the shoulders, a long wave running through it
  const s = (-0.02 - u + 0.02 * sin(v * 31 + TAU * beat * 8)) / (0.5 + 0.035 * sin(TAU * beat * 2))
  if (s > 0 && s < 1.02) {
    const wave = sin(TAU * beat * 8 - s * 5) * 0.055 * s + sin(TAU * beat * 13 - s * 9 + 1) * 0.02 * s
    const mid = mix(0.61, 0.47, smoothstep(0, 1, s)) - 0.05 * s * s + wave + 0.045 * sin(TAU * beat * 2 + 1) * s
    const end = sqrt(max(0, 1 - pow4(s) * pow4(s)))
    const upper = mid + (mix(0.225, 0.085, smoothstep(0, 0.6, s)) + 0.035 * smoothstep(0.5, 0.9, s)) * end
    const lower = mid - (mix(0.23, 0.13, s) + 0.03 * sin(s * 13 - TAU * beat * 8) + 0.018 * sin(s * 31)) * end
    if (v < upper && v > lower) {
      ink = 1
      const fold = sin((v - mid) * 46 + s * 7 - TAU * beat * 8)
      rim = 0.85 * smoothstep(0.022, 0.0, upper - v) + 0.3 * smoothstep(0.7, 1, fold) * s
      lie = 0.35 + 0.8 * s * cos(TAU * beat * 8 - s * 5)
    }
  }
  // Scabbard, under the cloak
  if (seg(u, v, -0.12, 0.4, -0.35 + 0.01 * sin(TAU * beat * 8), 0.265) < 0.0125) {
    ink = 1
    rim = 0.25
    lie = 0.52
  }
  if (v > 0 && v < 0.8) {
    const at = v * 20
    const row = EDGES.at(floor(at))
    const next = EDGES.at(min(16, floor(at) + 1))
    const left = mix(row.x, next.x, fract(at)) + 0.012 * sin(TAU * beat * 8 + v * 16) * (1 - smoothstep(0.1, 0.4, v))
    const right = mix(row.y, next.y, fract(at)) + 0.008 * sin(TAU * beat * 8 + v * 18 + 2) * (1 - smoothstep(0.1, 0.35, v))
    if (u > left && u < right) {
      ink = 1
      const fold = smoothstep(0.75, 1, sin(u * 70 + v * 9)) * (1 - smoothstep(0.25, 0.42, v))
      const belt = abs(v - 0.485 - 0.1 * u) < 0.012 ? 0.16 : 0
      rim = max(0.95 * smoothstep(0.018, 0.0, right - u) * smoothstep(0.25, 0.6, v), max(0.26 * fold, belt))
      rim = max(rim, u < 0 ? 0.6 * smoothstep(0.014, 0, u - left) * smoothstep(0.3, 0, v) : 0)
      lie = 1.5708
    }
  }
  // Hilts at his hip
  if (min(seg(u, v, 0.13, 0.565, 0.222, 0.59), seg(u, v, 0.13, 0.535, 0.2, 0.545)) < 0.0095 || seg(u, v, 0.178, 0.6, 0.184, 0.555) < 0.007) {
    ink = 1
    rim = 0.3
    lie = 0.2
  }
  // Head, and the ribbon of his hair
  const hv = v - breath
  const hu = u - 0.012
  if ((hu - 0.004) * (hu - 0.004) + (hv - 0.848) * (hv - 0.848) * 0.6 < 0.0033 || (abs(hu - 0.004) < 0.043 && hv > 0.76 && hv < 0.86)) {
    ink = 1
    rim = 0.75 * smoothstep(0.03, 0.055, hu)
    lie = 1.5708
  }
  const tail = (-0.03 - hu) / 0.17
  if (tail > 0 && tail < 1) {
    const mid = 0.84 + 0.02 * sin(tail * 3) + 0.045 * tail * sin(TAU * beat * 9 - tail * 4)
    if (abs(hv - mid) < 0.009 + 0.016 * tail * (1 - smoothstep(0.85, 1, tail))) {
      ink = 1
      rim = 0.2
      lie = 0.2 * cos(TAU * beat * 9 - tail * 4)
    }
  }
  // The hat: wide, woven, tipped a little toward the wind
  const cu = hu - 0.006
  const brim = 0.892 - 0.07 * cu
  const cone = brim + 0.108 * (1 - abs(cu) / 0.2) - 0.03 * sin(clamp(abs(cu) / 0.2, 0, 1) * 3.14159)
  if (abs(cu) < 0.2 && hv < cone && hv > brim - 0.018 * sqrt(max(0, 1 - (cu / 0.2) * (cu / 0.2)))) {
    ink = 1
    const weave = abs(fract((cu / max(0.02, 1.02 - hv)) * 1.7) - 0.5) < 0.13 ? 0.16 : 0
    rim = max(0.95 * smoothstep(0.016, 0, cone - hv), hv > brim ? 0.1 + weave : 0)
    lie = cu > 0 ? 2.6 : 0.52
  }
  if (ink > 0.5) {
    r = 0.045 + 0.72 * rim
    g = 0.033 + 0.27 * rim
    b = 0.04 + 0.17 * rim
    kind = rim > 0.5 ? mark(PAD, 0) : mark(SCALE, lie)
  }

  // Grass in front of his feet
  if (v < 0.13 && abs(u) < 0.55) {
    const lean = 0.35 * sin(TAU * beat * 4 + x / 140)
    const root = floor((x + (y - ground) * lean) / CELL)
    const h = 0.03 + 0.1 * hash2(root, 21) * hash2(root, 22)
    if (v < h) {
      const lit = hash2(root, 23) > 0.72 ? 0.42 : 0.1
      r = 0.05 + 0.85 * lit
      g = 0.03 + 0.34 * lit
      b = 0.03 + 0.22 * lit
      kind = mark(BLADE, 1.5708 + lean)
    }
  }

  // Seeds torn loose, carried off to the left
  for (let i = 0; i < 24; i++) {
    const a = hash2(i + 1, 3)
    const c = hash2(i + 5, 8)
    const go = fract(a - beat * (1 + floor(c * 3)))
    const fx = go * (size.x + 80) - 40
    const fy = high * (0.16 + 0.5 * c * c + 0.1 * a) + 26 * sin(TAU * (beat * (3 + floor(a * 4)) + c)) - 40 * go
    if (abs(x - fx) < 4.2 && abs(y - fy) < 3.2) {
      const lit = 0.55 + 0.4 * sin(TAU * (beat * 5 + a))
      r = mix(r, 1, lit)
      g = mix(g, 0.74, lit)
      b = mix(b, 0.6, lit)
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
