import {
  abs, atan, buffer, clamp, composer, cos, dt, exp, floor, fract, max, min, mix, mod, picture, pointers,
  shader, sin, size, smoothstep, sqrt, time, vec2, vec4, type Buffer,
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

// A swordsman on a ledge before a red moon. A click swings the sword: the
// blade's arc, then a crescent of wind that crosses the valley.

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
const ridge = (x: number, seed: number) =>
  noise(x, seed) * 0.55 + (1 - abs(noise(x * 2.3 + 5, seed + 3) * 2 - 1)) * 0.3 + noise(x * 6.1, seed + 7) * 0.15

const SWING = 1.8 // seconds, the crescent's flight and all

// Seconds left of the swing. A press starts one, unless the blade is still moving.
const state: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, () => {
  let rest = max(0, state.at(vec2(0, 0)).x - dt)
  for (const hand of pointers) {
    const outside = hand.where.x < composer.x || hand.where.x > composer.z
    if (hand.down > 0.5 && hand.age <= 0 && (hand.over < 0.5 || outside) && rest < SWING - 0.8) {
      rest = SWING
    }
  }
  return vec4(rest, 0, 0, 1)
})

const paint = buffer({ size: [440, 315] }, p => {
  const x = (p.cell.x + 0.5) * CELL
  const y = (p.cell.y + 0.5) * CELL
  const rest = state.at(vec2(0, 0)).x
  const e = rest > 0 ? SWING - rest : 9
  const tall = clamp(size.y * 0.36, 210, 380)
  const manX = size.x - clamp(size.y * 0.19, 140, 420)
  const floorAt = size.y * 0.2
  const vy = y / size.y

  // Sky: indigo to a burning horizon, with long clouds
  const up = smoothstep(0.25, 1, vy)
  const cloud = noise(x / 260 + time * 0.012, y / 34) * 0.65 + noise(x / 90 - time * 0.02, y / 15) * 0.35
  let r = mix(0.86, 0.2, smoothstep(0, 0.75, up))
  let g = mix(0.4, 0.15, smoothstep(0, 0.8, up))
  let b = mix(0.36, 0.34, up)
  const band = smoothstep(0.48, 0.72, cloud)
  r = mix(r, mix(0.98, 0.42, up), band * 0.55)
  g = mix(g, mix(0.56, 0.22, up), band * 0.55)
  b = mix(b, mix(0.44, 0.4, up), band * 0.55)
  let kind = mark(WATER, 0)
  const star = hash2(p.cell.x * 1.7, p.cell.y * 2.9)
  if (star > 0.993 && vy > 0.55 && band < 0.3) {
    r = 0.75 + 0.15 * sin(time * 0.7 + star * 900)
    g = r * 0.86
    b = r * 0.95
    kind = mark(SPARK, 0)
  }

  // The moon, right behind the man
  const mx = (x - manX + tall * 0.1) / (tall * 0.86)
  const my = (y - floorAt - tall * 0.95) / (tall * 0.86)
  const m = sqrt(mx * mx + my * my)
  const halo = exp(-max(0, m - 1) * 2.4) * 0.55
  r = mix(r, 1, halo)
  g = mix(g, 0.42, halo)
  b = mix(b, 0.32, halo)
  if (m < 1) {
    const sea = noise(mx * 2.4 + 9, my * 2.4 + 3) * 0.6 + noise(mx * 6, my * 6 + 4) * 0.4
    const lit = 0.72 + 0.34 * smoothstep(0.3, 0.7, sea) - 0.16 * m * m
    const veil = band * 0.35 * (1 - smoothstep(-0.7, 0.4, my))
    r = mix(lit * 1.05, 0.9, veil)
    g = mix(lit * mix(0.5, 0.7, smoothstep(-0.6, 0.9, my)), 0.4, veil)
    b = mix(lit * mix(0.36, 0.52, smoothstep(-0.6, 0.9, my)), 0.36, veil)
    kind = mark(PAD, 0)
  }

  // Three ranges, each darker than the one behind, with mist between
  for (let i = 0; i < 3; i++) {
    const wide = 330 - i * 60
    const top = size.y * (0.52 - i * 0.12) * (0.55 + 0.75 * ridge(x / wide + i * 7.3, i * 11 + 2)) * (1 - 0.36 * exp(-((x - manX) / tall) * ((x - manX) / tall) * 0.8))
    if (y < top) {
      const deep = top - y
      const lean = ridge((x + 9) / wide + i * 7.3, i * 11 + 2) - ridge((x - 9) / wide + i * 7.3, i * 11 + 2)
      const rough = noise(x / 13 + i * 9, y / 21)
      const sunny = smoothstep(-0.02, 0.05, -lean + (rough - 0.5) * 0.05)
      const snow = i < 2 ? (1 - smoothstep(12, 74 - i * 26, deep + rough * 38)) : 0
      const mist = smoothstep(0, size.y * 0.24, deep) * (0.75 - i * 0.12) * (0.7 + 0.5 * noise(x / 120 + time * 0.03, y / 40 + i * 4))
      const shade = 1 - i * 0.26
      r = mix(mix(0.3, 0.52, sunny) * shade, mix(0.62, 0.98, sunny), snow)
      g = mix(mix(0.17, 0.25, sunny) * shade, mix(0.46, 0.72, sunny), snow)
      b = mix(mix(0.3, 0.32, sunny) * shade, mix(0.62, 0.7, sunny), snow)
      r = mix(r, 0.78, min(0.8, mist))
      g = mix(g, 0.36, min(0.8, mist))
      b = mix(b, 0.38, min(0.8, mist))
      kind = snow > 0.5 ? mark(SCALE, lean > 0 ? 0.9 : 2.2) : deep < 9 ? mark(LINE, atan(lean * 8, 1)) : mark(WATER, 0)
    }
  }

  // The ledge he stands on
  const near = (x - manX) / (tall * 1.25)
  const ledge = floorAt - size.y * 0.16 * smoothstep(0.35, 1.5, abs(near)) - (noise(x / 24, 3) - 0.5) * 16 * smoothstep(0.1, 0.5, abs(near))
  if (y < ledge) {
    const deep = ledge - y
    const crack = noise(x / 17 + y / 60, y / 11)
    const lit = (0.36 + 0.26 * crack) * (1 - 0.6 * smoothstep(0, 130, deep))
    const edge = 1 - smoothstep(3, 13, deep)
    r = mix(lit * 0.74, 0.98, edge * 0.75)
    g = mix(lit * 0.5, 0.48, edge * 0.75)
    b = mix(lit * 0.66, 0.4, edge * 0.75)
    kind = edge > 0.5 ? mark(LINE, 0) : crack > 0.6 ? mark(LEAF, 0.5 + crack) : mark(PAD, 0)
  } else if (y < ledge + 22 && hash2(p.cell.x, 4) > 0.55 && y < ledge + 22 * hash2(p.cell.x, 9)) {
    r = 0.3
    g = 0.14
    b = 0.18
    kind = mark(BLADE, 1.9 + 0.25 * sin(time * 1.6 + x * 0.03))
  }

  // The swing, in four parts: wind up, cut, hold, back to the shoulder
  const wind = smoothstep(0, 0.2, e) * (1 - smoothstep(0.2, 0.42, e))
  const cut = smoothstep(0.2, 0.42, e) * (1 - smoothstep(0.8, 1.35, e))
  const breath = sin(time * 1.3) * 0.006
  const blade = 2.5 + 0.35 * wind - 3.2 * cut + breath * 2
  const hx = 0.17 - 0.12 * wind + 0.2 * cut
  const hy = 0.63 + 0.2 * wind - 0.17 * cut + breath
  // He faces left, so x runs forward
  const ly = (y - floorAt) / tall
  const lx = -(x - manX) / tall - ly * (0.15 * cut - 0.06 * wind)
  const gust = 1 + 1.5 * cut

  const sx = lx - hx
  const sy = ly - hy
  const run = sx * cos(blade) + sy * sin(blade)
  const off = sy * cos(blade) - sx * sin(blade)
  const point = 1.18 - run
  const half = 0.078 * smoothstep(0, 0.13, point)
  const isBlade = run > 0.13 && point > 0 && abs(off) < half
  const isHilt = run > -0.13 && run <= 0.13 && abs(off) < (run > 0.095 ? 0.075 : 0.02)
  let isMan = false

  // Cloak, torn along the hem and streaming behind him
  const v = (0.82 - ly) / 0.76
  if (v > 0 && v < 1.05 && lx < 0.2) {
    const wave = sin(v * 5 - time * 2.6) * 0.05 + sin(v * 9 - time * 3.7 + 1) * 0.02
    const mid = -0.09 - (0.3 * v * v + wave * v) * gust
    const w = 0.15 + 0.2 * v
    const across = (lx - mid) / w
    const torn = 1 - 0.2 * hash2(floor(across * 7), 5) - 0.05 * sin(time * 3 + across * 9)
    if (abs(across) < 1 && v < torn) {
      const fold = 0.5 + 0.5 * sin(across * 9 + v * 4 - time * 1.5)
      const rim = smoothstep(0.72, 1, -across)
      r = 0.3 + 0.24 * fold + 0.55 * rim
      g = 0.07 + 0.05 * fold + 0.3 * rim
      b = 0.1 + 0.05 * fold + 0.2 * rim
      kind = mark(SCALE, 1.5708 - 0.55 * v * gust)
      isMan = true
    }
  }

  // Legs, body and arm: iron, lit along the back by the moon
  const step = 0.1 * cut
  const leg1 = min(seg(lx, ly, 0.02, 0.44, 0.12 + step, 0.24) - 0.07, seg(lx, ly, 0.12 + step, 0.24, 0.12 + step * 1.6, 0.03) - 0.056)
  const leg2 = min(seg(lx, ly, -0.03, 0.44, -0.1, 0.24) - 0.07, seg(lx, ly, -0.1, 0.24, -0.16 - step, 0.03) - 0.056)
  const trunk = seg(lx, ly, 0, 0.47, 0.01, 0.69 + breath) - 0.115 - 0.05 * smoothstep(0.52, 0.72, ly)
  const plate = sqrt((lx - 0.05) * (lx - 0.05) + (ly - 0.755 - breath) * (ly - 0.765 - breath)) - 0.105
  const arm = seg(lx, ly, 0.05, 0.74, hx, hy) - 0.058
  const body = min(min(leg1, leg2), min(trunk, min(plate, arm)))
  if (body < 0) {
    // Only the edges that face the moon catch it: the shoulders and his back
    const high = seg(lx + 0.016, ly + 0.016, 0.01, 0.47, 0.01, 0.69) > seg(lx, ly, 0.01, 0.47, 0.01, 0.69) ? 0.25 : 1
    const rim = smoothstep(-0.026, -0.004, body) * high * (0.4 + 0.6 * smoothstep(0.1, 0.8, ly))
    const steel = plate < 0 ? 0.4 : arm < 0 ? 0.34 : trunk < 0 ? 0.24 : 0.2
    const band2 = trunk < 0 && plate > 0 && abs(ly - 0.5) < 0.022 ? 0.2 : 0
    r = steel * 0.78 + rim * 0.55 + band2
    g = steel * 0.7 + rim * 0.26 + band2 * 0.6
    b = steel * 0.92 + rim * 0.2 + band2 * 0.3
    kind = plate < 0 ? mark(SCALE, 0.5) : mark(PAD, 0)
    isMan = true
  }

  // Head, with wind in the hair
  const ax = lx - 0.065
  const ay = ly - 0.915 - breath
  const head = sqrt(ax * ax + ay * ay)
  const turn = atan(ay, ax)
  const spikes = 0.074 + 0.056 * abs(sin(turn * 3.5 + 0.12 * sin(time * 3))) * (ax < 0.03 ? 1 : 0.4)
  if (head < spikes && (ay > -0.03 || ax < 0)) {
    const rim = smoothstep(0.045, 0.1, head)
    r = 0.14 + 0.5 * rim * (ay > 0 || ax < 0 ? 1 : 0)
    g = 0.09 + 0.2 * rim
    b = 0.13 + 0.16 * rim
    kind = mark(LEAF, turn)
    isMan = true
  }
  if (head < 0.058 && ax > 0.012 && ay < 0.03) {
    r = 0.74
    g = 0.5
    b = 0.42
    kind = mark(SCALE, 0.2)
  }

  if (isBlade || isHilt) {
    // A slab of raw iron with one bright edge
    const edge = smoothstep(0.35, 1, off / half)
    const nick = noise(run * 22, off * 40)
    const shine = exp(-(run - 0.2 - fract(time * 0.13) * 2.4) * (run - 0.2 - fract(time * 0.13) * 2.4) * 60)
    const lit = 0.36 + 0.16 * nick + 0.5 * edge + 0.35 * shine + 0.4 * (wind + cut) * edge
    r = isHilt ? 0.42 : lit
    g = isHilt ? 0.22 : lit * 0.9
    b = isHilt ? 0.17 : lit * 0.96
    kind = mark(SCALE, 3.14159 - blade)
    isMan = true
  }

  // The arc the blade leaves, brightest at its edge
  if (e > 0.2 && e < 0.85) {
    const reach = sqrt(sx * sx + sy * sy)
    const at = atan(sy, sx)
    const lag = at - blade
    const long = 2.3 * smoothstep(0.2, 0.4, e) * (1 - smoothstep(0.45, 0.85, e)) + 0.01
    if (lag > 0 && lag < long && reach > 0.5 && reach < 1.2) {
      const glow = (1 - lag / long) * smoothstep(0.5, 1.12, reach) * (1 - smoothstep(0.5, 0.85, e))
      r = mix(r, 1, glow)
      g = mix(g, 0.86, glow)
      b = mix(b, 0.78, glow)
      if (glow > 0.2 && !isMan) {
        kind = mark(SCALE, 1.5708 - at)
      }
    }
  }
  // And the crescent of wind it throws
  if (e > 0.36 && e < SWING) {
    const go = (e - 0.36) / 1.44
    const cx = manX - tall * 0.55 - go * size.x * 0.85
    const cy = floorAt + tall * 0.5
    const ox = x - cx - tall * 0.75
    const oy = (y - cy) * 0.8
    const d = sqrt(ox * ox + oy * oy) - tall * 0.95
    const open = 1 - smoothstep(0.5, 1.15, abs(atan(oy, -ox)))
    const thick = 26 * open + 1
    const glow = open * (1 - go) * (d > 0 ? 1 - smoothstep(0, 9, d) : 1 - smoothstep(0, thick, -d))
    if (glow > 0.05 && !isMan) {
      r = mix(r, 1, glow)
      g = mix(g, 0.8, glow)
      b = mix(b, 0.72, glow)
      kind = glow > 0.25 ? mark(SCALE, atan(ox, -oy)) : kind
    }
  }

  // Embers on the wind; a swing scatters them
  const push = e < SWING ? smoothstep(0.25, 0.7, e) * (1 - smoothstep(0.9, SWING, e)) : 0
  for (let i = 0; i < 26; i++) {
    const s = hash2(i + 1, 3)
    const s2 = hash2(i + 5, 8)
    const px = size.x * 1.05 - mod(s * size.x * 1.1 + time * (16 + 26 * s2), size.x * 1.1) - push * 90 * (0.4 + s)
    const py = mod(s2 * size.y + time * (7 + 9 * s), size.y) + sin(time * 0.8 + s * 30) * 16 + push * 40 * s2
    const ox = x - px
    const oy = y - py
    if (abs(ox) < 5 && abs(oy) < 5) {
      const lit = 0.75 + 0.25 * sin(time * 1.4 + s * 40)
      r = lit
      g = lit * 0.56
      b = lit * 0.28
      kind = mark(SPARK, 0)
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
