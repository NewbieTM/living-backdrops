import {
  abs, atan, buffer, clamp, composer, cos, exp, floor, fract, max, min, mix, mod, picture, pointers,
  shader, sin, size, smoothstep, sqrt, table, time, vec2, vec4,
} from 'claude-code/shader'

// Easy to change.
const CELL_W = 6 // one character, in points
const CELL_H = 10
const BRIGHTNESS = 0.8
const BEHIND_TEXT = 0.3 // how much of the picture stays behind the chat column
const PETALS = 34
const FALL_SPEED = 15 // points a second
const PUSH = 70 // how far the pointer pushes petals, in points

// 5x7 characters, one 5-bit row each: blank . : - + * o % # @ ~ /
const FONT = table([
  0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 12, 12,
  0, 12, 12, 0, 12, 12, 0,
  0, 0, 0, 31, 0, 0, 0,
  0, 4, 4, 31, 4, 4, 0,
  0, 4, 21, 14, 21, 4, 0,
  0, 0, 14, 17, 17, 17, 14,
  24, 25, 2, 4, 8, 19, 3,
  10, 10, 31, 10, 31, 10, 10,
  14, 17, 1, 13, 21, 21, 14,
  0, 0, 8, 21, 2, 0, 0,
  0, 1, 2, 4, 8, 16, 0,
])
const BIT = table([16, 8, 4, 2, 1])

// The branch, from the top right corner, in units of `unit()`: x1 y1 x2 y2.
const TWIGS = table([
  [0.12, -1.1, -0.26, -0.94],
  [-0.26, -0.94, -0.6, -0.97],
  [-0.6, -0.97, -0.94, -0.8],
  [-0.94, -0.8, -1.26, -0.85],
  [-0.26, -0.94, -0.42, -0.64],
  [-0.42, -0.64, -0.68, -0.5],
  [-0.6, -0.97, -0.78, -1.2],
  [-0.94, -0.8, -1.08, -0.58],
])
// Blossoms: x, y, radius, turn.
const BLOOMS = table([
  [-0.08, -1.06, 0.12, 0.3],
  [-0.31, -0.8, 0.135, 0.7],
  [-0.4, -0.5, 0.09, 1.7],
  [-0.7, -0.47, 0.13, 0.9],
  [-0.5, -1.06, 0.12, 1.3],
  [-0.8, -1.24, 0.115, 0],
  [-0.82, -0.8, 0.13, 1.5],
  [-1.1, -0.53, 0.105, 0.4],
  [-1.29, -0.86, 0.12, 0.6],
])

const hash = (n: number) => fract(sin(n * 12.9898 + 4.1) * 437.585)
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

const unit = () => clamp(min(size.x * 0.42, size.y * 0.46), 170, 470)

// One texel a character: its color, and which character in the last lane.
// The grid is fixed, and holds a window of up to 3072 by 2200 points.
const cells = buffer({ size: [512, 220], filter: 'nearest' }, p => {
  const x = (p.cell.x + 0.5) * CELL_W
  const y = (p.cell.y + 0.5) * CELL_H
  const u = unit()
  const rx = (x - size.x) / u
  const ry = (y - size.y) / u

  let r = 0
  let g = 0
  let b = 0
  let glyph = 0

  // Stars
  const star = hash2(p.cell.x * 1.7 + 3, p.cell.y * 2.3 + 7)
  if (star > 0.988) {
    const seed = hash2(p.cell.y + 5, p.cell.x + 11)
    const glow = 0.3 + 0.2 * sin(time * (0.3 + seed * 0.5) + seed * 40)
    r = glow * 0.95
    g = glow * 0.85
    b = glow
    glyph = seed > 0.85 ? 4 : 1
  }

  // Moon
  const mx = (rx + 0.62) / 0.43
  const my = (ry + 0.54) / 0.43
  const m = sqrt(mx * mx + my * my)
  if (m < 1) {
    const sea = noise(mx * 2.6 + 9, my * 2.6 + 4) * 0.6 + noise(mx * 7 + 2, my * 7 + 8) * 0.4
    const round = sqrt(max(0, 1 - m * m))
    const light = (0.28 + 0.3 * round) * (0.55 + 0.75 * smoothstep(0.3, 0.65, sea)) * (0.85 - 0.2 * mx)
    r = light * 0.98
    g = light * 0.86
    b = light * 0.82
    glyph = light > 0.46 ? 8 : light > 0.38 ? 7 : light > 0.3 ? 5 : light > 0.22 ? 4 : light > 0.15 ? 3 : 2
  } else if (glyph < 0.5) {
    const halo = exp(-(m - 1) * 5) * 0.2
    if (halo > 0.035) {
      r = halo
      g = halo * 0.75
      b = halo * 0.95
      glyph = halo > 0.11 ? 2 : 1
    }
  }

  // Branch and blossoms, swaying more towards the tip
  const reach = max(0, -rx)
  const sy = ry - sin(time * 0.55 + rx * 1.5) * 0.014 * reach
  const sx = rx - sin(time * 0.4) * 0.008 * reach
  for (let i = 0; i < 8; i++) {
    const t = TWIGS.at(i)
    const ex = t.z - t.x
    const ey = t.w - t.y
    const along = clamp(((sx - t.x) * ex + (sy - t.y) * ey) / (ex * ex + ey * ey), 0, 1)
    const ox = sx - t.x - ex * along
    const oy = sy - t.y - ey * along
    const thick = 0.016 + 0.026 * clamp(1 + sx * 0.8, 0, 1)
    if (ox * ox + oy * oy < thick * thick) {
      const lit = oy > 0 ? 0.62 : 0.4
      r = lit
      g = lit * 0.56
      b = lit * 0.46
      glyph = oy > 0 ? 8 : 11
    }
  }
  for (let i = 0; i < 9; i++) {
    const f = BLOOMS.at(i)
    const ox = sx - f.x
    const oy = sy - f.y
    const d = sqrt(ox * ox + oy * oy) / (f.z * 1.12)
    if (d < 1) {
      const fold = abs(cos(2.5 * (atan(oy, ox) + f.w + 0.05 * sin(time * 0.5 + i))))
      const edge = 0.45 + 0.55 * sqrt(fold)
      const q = d / edge
      if (q < 1) {
        const light = (0.5 + 0.45 * q) * (0.45 + 0.55 * fold) * (0.88 + 0.3 * oy / f.z)
        const pale = smoothstep(0.15, 0.85, q)
        r = light * mix(0.75, 1, pale)
        g = light * mix(0.24, 0.72, pale)
        b = light * mix(0.36, 0.8, pale)
        glyph = q < 0.24 ? 5 : light > 0.72 ? 9 : light > 0.56 ? 8 : light > 0.42 ? 7 : 6
      }
    }
  }

  // Petals on the wind
  const wide = size.x + 120
  const high = size.y + 120
  // The pointer bends the air the petals are in, worked out once for them all.
  let ax = x
  let ay = y
  for (const hand of pointers) {
    if (hand.down < 0.5) {
      const hx = x - hand.at.x
      const hy = y - hand.at.y
      const far = sqrt(hx * hx + hy * hy) + 1
      const push = PUSH * exp(-(far * far) / 16000) * smoothstep(0, 0.6, hand.age) * (1 - smoothstep(0, 0.9, hand.gone))
      ax = ax - (hx / far) * push
      ay = ay - (hy / far) * push
    }
  }
  for (let i = 0; i < PETALS; i++) {
    const s = hash(i + 1)
    const s2 = hash(i + 51)
    const s3 = hash(i + 101)
    const speed = FALL_SPEED * (0.6 + s3 * 0.9)
    const px = mod(s * wide - time * speed * 0.8, wide) - 60 + sin(time * (0.35 + s2 * 0.4) + s * 30) * 24
    const py = mod(s2 * high - time * speed, high) - 60
    const spin = time * (0.25 + s * 0.45) + s2 * 6.3
    const c = cos(spin)
    const n = sin(spin)
    const ox = ax - px
    const oy = ay - py
    const long = 9 + s3 * 8
    const short = long * (0.45 + 0.2 * sin(spin * 1.3))
    const a = (ox * c + oy * n) / long
    const w = (oy * c - ox * n) / short
    const d = a * a + w * w
    if (d < 1) {
      const light = (0.5 + s3 * 0.35) * (1 - 0.35 * d)
      r = light
      g = light * 0.62
      b = light * 0.74
      glyph = d < 0.35 ? 9 : d < 0.7 ? 6 : 10
    }
  }

  // Quieter behind the words
  const left = composer.x * size.x
  const right = composer.z * size.x
  const inside = smoothstep(left - 50, left + 30, x) * (1 - smoothstep(right - 30, right + 50, x))
  const level = BRIGHTNESS * mix(1, BEHIND_TEXT, inside)
  return vec4(clamp(r * level, 0, 1), clamp(g * level, 0, 1), clamp(b * level, 0, 1), glyph / 15)
})

const letters = picture(p => {
  const cx = p.point.x / CELL_W
  const cy = p.point.y / CELL_H
  const cell = cells.at(vec2(floor(cx), floor(cy)))
  const glyph = floor(cell.w * 15 + 0.5)
  const col = floor(fract(cx) * 6)
  const row = floor((1 - fract(cy)) * 9) - 1
  let ink = 0
  if (col < 5 && row >= 0 && row < 7) {
    ink = mod(floor(FONT.at(glyph * 7 + row) / BIT.at(col)), 2)
  }
  const k = glyph < 0.5 ? 0 : (glyph < 4.5 ? 0 : 0.18) + 0.82 * ink
  return vec4(0.043 + cell.x * k, 0.035 + cell.y * k, 0.059 + cell.z * k, 1)
})

export default shader({ fps: 30, passes: [cells, letters] })
