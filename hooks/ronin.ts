import {
  abs, atan, buffer, clamp, composer, cos, dt, exp, floor, fract, max, min, mix, mod, picture, pointers,
  shader, sin, size, smoothstep, sqrt, time, values, vec2, vec4, type Buffer,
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

// A night walk without an end. The mod says where the ronin is headed, and he
// walks there; the land is worked out from where he stands, so there is always
// more of it. It is 1024 steps across and joins up with itself at the edges.

const SPAN = 1024 // steps, a power of two, as every scale below is
const STEP = 17 // points
const PACE = 4 // steps a second
const SLASH = 0.75 // seconds

// Where he is headed, and how many times the person has asked for a cut.
const go = values({ x: [0, 1023], y: [0, 1023], cut: [0, 7] })

const wrap = (d: number) => mod(d + SPAN / 2, SPAN) - SPAN / 2

// 0: where he is, which way he faces, and 1 once set. 1: seconds left of the
// cut, the last one asked for, how far he has walked, and how much he moves.
const state: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const was = state.at(vec2(0, 0))
  const did = state.at(vec2(1, 0))
  if (was.w < 0.5) {
    return p.cell.x < 0.5 ? vec4(go.x, go.y, -1.5708, 1) : vec4(0, go.cut, 0, 0)
  }
  const ox = wrap(go.x - was.x)
  const oy = wrap(go.y - was.y)
  const far = sqrt(ox * ox + oy * oy)
  const pace = min(far, PACE * dt)
  const moves = far > 0.15 ? 1 : 0
  if (p.cell.x < 0.5) {
    const to = moves > 0.5 ? atan(oy, ox) : was.z
    const turn = mod(to - was.z + 3.14159, 6.28318) - 3.14159
    return vec4(
      mod(was.x + (ox / max(far, 0.001)) * pace, SPAN),
      mod(was.y + (oy / max(far, 0.001)) * pace, SPAN),
      mod(was.z + turn * min(1, dt * 9) + 3.14159, 6.28318) - 3.14159,
      1,
    )
  }
  let rest = max(0, did.x - dt)
  let asked = abs(go.cut - did.y) > 0.6
  for (const hand of pointers) {
    const outside = hand.where.x < composer.x || hand.where.x > composer.z
    if (hand.down > 0.5 && hand.age <= 0 && (hand.over < 0.5 || outside)) {
      asked = true
    }
  }
  if (asked && rest < 0.25) {
    rest = SLASH
  }
  return vec4(rest, floor(go.cut + 0.5), mod(did.z + pace, 1000), mix(did.w, moves, min(1, dt * 7)))
})

// Noise that repeats every SPAN steps
const noise = (x: number, y: number, scale: number) => {
  const n = SPAN / scale
  const ix = floor(x / scale)
  const iy = floor(y / scale)
  const fx = smoothstep(0, 1, x / scale - ix)
  const fy = smoothstep(0, 1, y / scale - iy)
  const x0 = mod(ix, n)
  const x1 = mod(ix + 1, n)
  const y0 = mod(iy, n) + scale
  const y1 = mod(iy + 1, n) + scale
  return mix(mix(hash2(x0, y0), hash2(x1, y0), fx), mix(hash2(x0, y1), hash2(x1, y1), fx), fy)
}

const paint = buffer({ size: [440, 315] }, p => {
  const x = (p.cell.x + 0.5) * CELL
  const y = (p.cell.y + 0.5) * CELL
  const him = state.at(vec2(0, 0))
  const does = state.at(vec2(1, 0))
  const manX = size.x - clamp(size.y * 0.19, 130, 420)
  const manY = size.y * 0.46
  // Steps from his feet, and the spot in the world
  const ox = (x - manX) / STEP
  const oy = (y - manY) / STEP
  const wx = mod(him.x + ox, SPAN)
  const wy = mod(him.y + oy, SPAN)
  const cellX = floor(wx * 2)
  const cellY = floor(wy * 2)
  const grain = hash2(cellX * 1.3, cellY * 1.1)

  // Meadow: moonlit blue in waves of wind
  const land = noise(wx, wy, 32) * 0.6 + noise(wx, wy, 8) * 0.4
  const wind = sin(wx * 0.24 + wy * 0.13 - time * 1.1) * 0.5 + sin(wx * 0.11 - wy * 0.2 - time * 0.7) * 0.5
  const lush = smoothstep(0.25, 0.75, land)
  // Grain is calmer while he walks, or the whole meadow would flicker past
  const calm = 1 - 0.9 * does.w
  const lit = 1.07 + 0.42 * (grain - 0.5) * calm + 0.24 * wind
  let r = mix(0.13, 0.17, lush) * lit
  let g = mix(0.3, 0.43, lush) * lit
  let b = mix(0.37, 0.34, lush) * lit
  let lean = 1.5708 + 0.32 + 0.3 * wind + (grain - 0.5) * 0.7 * calm
  for (const hand of pointers) {
    const hx = x - hand.at.x
    const hy = y - hand.at.y
    const far = sqrt(hx * hx + hy * hy)
    lean = lean - (hx / (far + 20)) * 1.1 * exp(-(far * far) / 6000) * (1 - smoothstep(0, 0.9, hand.gone))
  }
  const near = sqrt(ox * ox + oy * oy)
  lean = lean - (ox / (near + 1)) * 0.8 * exp(-near * near * 0.12) * does.w
  let kind = mark(BLADE, lean)
  // Flowers, blue in drifts, with a few white
  const drift = noise(wx + 300, wy, 16)
  if (grain > 0.93 && drift > 0.54) {
    r = grain > 0.988 ? mix(0.9, 0.4, does.w) : mix(0.36, 0.26, does.w)
    g = grain > 0.988 ? mix(0.92, 0.6, does.w) : mix(0.6, 0.5, does.w)
    b = 1
    kind = mark(SPARK, 0)
  }

  // A worn path, wandering
  const trail = abs(noise(wx, wy, 64) - 0.5 + (noise(wx, wy, 16) - 0.5) * 0.12)
  const worn = 1 - smoothstep(0.016, 0.03, trail)
  if (worn > 0.02 && grain * 0.7 < worn) {
    const dust = 0.36 + 0.1 * noise(wx, wy, 4) + 0.05 * grain * calm
    r = dust * 0.94
    g = dust * 0.88
    b = dust * 0.98
    kind = grain > 0.8 ? mark(SCALE, 0) : mark(WATER, 0)
  }

  // A stream in the low ground, with the moon in it
  const bed = abs(noise(wx + 512, wy + 200, 128) - 0.5 + (noise(wx, wy, 32) - 0.5) * 0.14)
  const wet = bed < 0.022
  if (wet) {
    const flow = noise(wx * 1 + time * 0.9, wy, 4) * 0.6 + noise(wx - time * 0.7, wy + 40, 2) * 0.4
    const shine = smoothstep(0.55, 0.78, flow)
    r = mix(0.14, 0.72, shine)
    g = mix(0.27, 0.86, shine)
    b = mix(0.45, 1, shine)
    kind = mark(WATER, 0)
  } else if (bed < 0.028) {
    r = 0.42 + 0.2 * grain
    g = r
    b = r * 1.15
    kind = mark(SCALE, grain * 3)
  }

  // What stands here: how far below him its foot is, once something is drawn
  let foot = 99
  let glow = 0

  // Rocks, bushes and trees, one to a square of 8 steps
  const tx = floor(wx / 8)
  const ty = floor(wy / 8)
  const dice = hash2(tx + 11, ty * 1.7 + 5)
  const wood = noise(wx - mod(wx, 8) + 700, wy - mod(wy, 8), 64)
  const px = wx - tx * 8 - 3 - 2 * hash2(ty + 2, tx)
  const py = wy - ty * 8 - 0.3 - 1 * hash2(tx + 6, ty + 1)
  // Judged at the foot, so that a thing is drawn whole or not at all
  const rootX = wx - px
  const rootY = wy - py
  const open = abs(noise(rootX, rootY, 64) - 0.5 + (noise(rootX, rootY, 16) - 0.5) * 0.12) > 0.045
    && abs(noise(rootX + 512, rootY + 200, 128) - 0.5 + (noise(rootX, rootY, 32) - 0.5) * 0.14) > 0.036
  const block = floor(wx / 32)
  const row = floor(wy / 32)
  const lot = hash2(block * 3 + 17, row * 5 + 29)
  const hx = wx - block * 32 - 11 - 10 * hash2(row + 4, block + 1)
  const hy = wy - row * 32 - 6 - 11 * hash2(block + 8, row + 6)
  const built = lot > 0.42
  const yard = built && abs(hx - px) < 11.5 && hy - py > -7 && hy - py < 11
  if (open && !yard && dice < 0.16 + 0.74 * smoothstep(0.42, 0.62, wood)) {
    const what = hash2(tx * 7 + 1, ty + 3)
    const shadow = sqrt((px - 0.7) * (px - 0.7) + (py + 0.1) * (py + 0.1) * 5)
    const wide = what < 0.32 ? 1.9 : 2.8
    if (shadow < wide) {
      r = r * 0.5
      g = g * 0.5
      b = b * 0.6
    }
    if (what < 0.16) {
      // A boulder
      const d = sqrt(px * px * 0.7 + (py - 0.9) * (py - 0.9)) + (noise(wx, wy, 1) - 0.5) * 0.3
      if (d < 1.5) {
        const up = clamp(0.45 + (py - 0.9) * 0.3 - px * 0.16 + (noise(wx, wy, 1) - 0.5) * 0.35, 0.1, 1)
        r = mix(0.16, 0.72, up)
        g = mix(0.18, 0.78, up)
        b = mix(0.27, 0.92, up)
        kind = mark(PAD, 0)
        foot = oy - py
      }
    } else if (what < 0.32) {
      // A bush
      const d = sqrt(px * px * 0.6 + (py - 0.8) * (py - 0.8)) + 0.18 * sin(atan(py - 0.8, px) * 6 + dice * 60)
      if (d < 1.35) {
        const up = clamp(0.4 + (py - 0.8) * 0.36 - px * 0.16 + (grain - 0.5) * 0.5 * calm, 0, 1)
        r = mix(0.1, 0.5, up)
        g = mix(0.25, 0.78, up)
        b = mix(0.2, 0.42, up)
        kind = mark(SCALE, grain * 6)
        foot = oy - py
      }
    } else {
      // A tree; one in three is a cherry in bloom
      const bloom = what > 0.78
      const sway = sin(time * 0.8 + tx * 2) * 0.12 * smoothstep(1, 5, py)
      const cx = px + sway
      if (abs(cx) < 0.36 && py > 0 && py < 2.6) {
        r = cx < 0 ? 0.46 : 0.24
        g = cx < 0 ? 0.36 : 0.18
        b = cx < 0 ? 0.38 : 0.2
        kind = mark(LINE, 1.5708)
        foot = oy - py
      }
      const bump = 0.32 * sin(atan(py - 3.9, cx) * 5 + dice * 50) + 0.4 * (noise(wx, wy, 1) - 0.5)
      const d = sqrt(cx * cx * 0.8 + (py - 3.9) * (py - 3.9)) + bump
      if (d < 2.6) {
        const up = clamp(0.42 + (py - 3.9) * 0.2 - cx * 0.13 + (grain - 0.5) * 0.45 * calm, 0, 1)
        r = bloom ? mix(0.42, 1, up) : mix(0.06, 0.4, up)
        g = bloom ? mix(0.2, 0.74, up) : mix(0.2, 0.72, up)
        b = bloom ? mix(0.36, 0.86, up) : mix(0.23, 0.5, up)
        kind = mark(SCALE, grain * 6)
        foot = oy - py
      }
    }
  }

  // Houses, gates and stone lanterns, one to a square of 32 steps
  if (built) {
    const warm = 0.86 + 0.08 * sin(time * 1.7 + lot * 90) + 0.05 * sin(time * 2.9 + lot * 40)
    if (lot < 0.62) {
      // A red gate
      const post = abs(abs(hx) - 3.4) < 0.42 && hy > 0 && hy < 7
      const beam = abs(hy - 7.6 - hx * hx * 0.016) < 0.5 && abs(hx) < 5.4
      const tie = abs(hy - 5.6) < 0.32 && abs(hx) < 4.2
      if (post || beam || tie) {
        const up = beam ? (hy - 7.6 - hx * hx * 0.016 > 0.12 ? 0.5 : 1) : post ? (mod(hx, 6.8) < 3.4 ? 0.95 : 0.7) : 0.75
        r = 0.92 * up
        g = 0.27 * up
        b = 0.22 * up
        kind = post ? mark(LINE, 1.5708) : mark(SCALE, 0)
        foot = oy - hy
      }
      const lamp = sqrt((abs(hx) - 5.6) * (abs(hx) - 5.6) + (hy - 1.6) * (hy - 1.6))
      if (abs(abs(hx) - 5.6) < 0.7 && hy > 0 && hy < 2.9) {
        const flame = lamp < 0.6
        r = flame ? 1 : 0.46
        g = flame ? 0.76 : 0.48
        b = flame ? 0.36 : 0.56
        kind = flame ? mark(SPARK, 0) : mark(PAD, 0)
        foot = oy - hy
      }
      glow = exp(-lamp * lamp * 0.06) * 0.55 * warm
    } else {
      // A cottage: thatch over paper windows
      const wall = abs(hx) < 6.2 && hy > 0 && hy < 4.2
      const eave = 8.2 - (hy - 3.6) * 0.62 + 0.25 * hash2(cellX, 7)
      const roof = hy > 3.6 - 0.02 * hx * hx * 0.5 && hy < 10 && abs(hx) < eave
      const spill = sqrt(hx * hx * 0.45 + (hy + 1) * (hy + 1))
      glow = exp(-spill * spill * 0.035) * 0.85 * warm
      if (wall) {
        const pane = abs(abs(hx) - 3.4) < 1.7 && hy > 1.1 && hy < 3.3
        const door = abs(hx) < 1.05 && hy < 3.3
        const bar = mod(hx + 0.25, 1.1) < 0.42 || abs(hy - 2.2) < 0.2
        const light = pane ? (bar ? 0.62 : 1) : door ? 0.86 : 0
        r = light > 0 ? light * warm * 1.05 : 0.27 + 0.08 * grain
        g = light > 0 ? light * warm * (door ? 0.6 : 0.74) : 0.18 + 0.05 * grain
        b = light > 0 ? light * warm * (door ? 0.28 : 0.4) : 0.17 + 0.05 * grain
        kind = light > 0 ? mark(PAD, 0) : mark(LINE, 1.5708)
        foot = oy - hy
        glow = 0
      }
      if (roof) {
        const straw = hash2(cellX * 2.1, floor(hy * 0.9) + 3)
        const ridgeTop = hy > 9.1
        const moon = clamp(0.32 + (hy - 3.6) * 0.07 - hx * 0.03 + (straw - 0.5) * 0.3, 0.08, 1)
        r = mix(0.2, 0.82, moon) * (ridgeTop ? 0.7 : 1)
        g = mix(0.18, 0.78, moon) * (ridgeTop ? 0.7 : 1)
        b = mix(0.27, 0.84, moon) * (ridgeTop ? 0.75 : 1)
        const under = 1 - smoothstep(3.6, 4.6, hy)
        r = r + under * 0.3 * warm
        g = g + under * 0.14 * warm
        kind = ridgeTop ? mark(LINE, 0) : mark(LEAF, 1.5708 + hx * 0.07)
        foot = oy - hy
        glow = 0
      }
      // Smoke from the hearth
      const rise = hy - 10
      if (rise > 0 && rise < 11 && !roof) {
        const puff = abs(hx - 3 - sin(rise * 0.6 - time * 0.9) * 0.12 * rise - rise * 0.2) / (0.5 + rise * 0.16)
        const mist = max(0, 1 - puff) * (1 - rise / 11) * 0.5
        r = mix(r, 0.62, mist)
        g = mix(g, 0.66, mist)
        b = mix(b, 0.78, mist)
      }
    }
  }
  r = r + glow * (0.35 + r * 1.3)
  g = g + glow * (0.17 + g * 0.55)
  b = b * (1 - glow * 0.35)

  // Mist lying in the hollows
  const fog = smoothstep(0.55, 0.85, noise(wx + time * 0.5, wy + time * 0.12, 32)) * 0.34
  r = mix(r, 0.36, fog)
  g = mix(g, 0.42, fog)
  b = mix(b, 0.6, fog)

  // The ronin: straw hat, red cloak, a sword at his side. A little light stays
  // with him.
  const halo = exp(-near * near * 0.03) * 0.34
  r = r * (1 + halo)
  g = g * (1 + halo)
  b = b * (1 + halo * 0.8)
  const walk = does.z * 2.4
  const bob = abs(sin(walk)) * 0.16 * does.w
  const face = cos(him.z)
  const away = sin(him.z)
  const e = does.x > 0 ? 1 - does.x / SLASH : 9
  const shade = sqrt((ox - 0.5) * (ox - 0.5) * 0.7 + (oy + 0.05) * (oy + 0.05) * 5)
  if (shade < 1.3) {
    r = r * 0.45
    g = g * 0.45
    b = b * 0.55
  }
  const hidden = foot < -0.1
  if (!hidden && abs(ox) < 4.5 && oy > -0.6 && oy < 7) {
    const my = oy - bob
    const stride = sin(walk) * 0.42 * does.w
    if (my < 1.7 && min(seg(ox, my, -0.3, 1.6, -0.35 + stride * (abs(face) + 0.3), 0.1 + max(0, stride) * 0.5), seg(ox, my, 0.3, 1.6, 0.35 - stride * (abs(face) + 0.3), 0.1 + max(0, -stride) * 0.5)) < 0.27) {
      r = 0.4
      g = 0.36
      b = 0.44
      kind = mark(LINE, 1.5708)
    }
    // Cloak, thrown back as he goes
    const v = (4.3 - my) / 3.5
    if (v > 0 && v < 1.06) {
      const back = -face * v * v * (0.25 + 1.15 * does.w) + 0.14 * sin(v * 4 - time * 4) * v * (0.4 + does.w)
      const w = 0.55 + 0.85 * v
      const across = (ox - back) / w
      if (abs(across) < 1 && v < 1 - 0.13 * hash2(floor(across * 5), 2)) {
        const fold = 0.5 + 0.5 * sin(across * 8 + v * 3)
        const moon = clamp(0.6 - across * 0.35, 0.2, 1)
        r = (0.62 + 0.3 * fold) * (0.6 + 0.5 * moon)
        g = (0.13 + 0.09 * fold) * (0.6 + 0.5 * moon)
        b = (0.17 + 0.09 * fold) * (0.6 + 0.5 * moon)
        kind = mark(SCALE, 1.5708 + face * v * 0.4 * (0.3 + does.w))
      }
    }
    // The sheath across his back
    if (e > 2 && seg(ox, my, -1.3 * (face >= 0 ? 1 : -1), 1.5, 0.9 * (face >= 0 ? 1 : -1), 3.1) < 0.2) {
      r = 0.74
      g = 0.76
      b = 0.86
      kind = mark(LINE, face >= 0 ? 0.63 : 2.51)
    }
    // Hat, and the shade beneath it
    const hatY = my - 4.35
    if (hatY > -0.7 && hatY <= 0.05 && abs(ox - face * 0.12) < 0.55) {
      r = away > 0.4 ? 0.2 : 0.62
      g = away > 0.4 ? 0.15 : 0.44
      b = away > 0.4 ? 0.18 : 0.38
      kind = mark(SCALE, 0)
    }
    if (hatY > -0.1 && hatY < 1.35 && abs(ox - face * 0.1) < (1.35 - hatY) * 1.3) {
      const straw = clamp(0.72 - (ox - face * 0.1) * 0.2 + hatY * 0.18, 0.4, 1.1)
      r = straw
      g = straw * 0.82
      b = straw * 0.52
      kind = mark(LEAF, ox < 0 ? 0.75 : 2.4)
    }
  }
  // The cut: a crescent of light around him
  if (e < 1) {
    const dy = oy - 2.4
    const reach = sqrt(ox * ox + dy * dy * 1.7)
    const turn = mod(atan(dy, ox) - him.z + 2 - 3.6 * smoothstep(0, 0.45, e) + 6.28318, 6.28318)
    const lag = 6.28318 - turn
    const long = 2.6 * smoothstep(0, 0.35, e) * (1 - smoothstep(0.5, 1, e)) + 0.01
    if (lag < long && reach > 2.4 && reach < 5.2) {
      const light = (1 - lag / long) * smoothstep(2.4, 4.9, reach) * (1 - smoothstep(0.55, 1, e))
      r = mix(r, 0.86, light)
      g = mix(g, 0.95, light)
      b = mix(b, 1, light)
      if (light > 0.15) {
        kind = mark(SCALE, atan(dy, ox) + 1.5708)
      }
    }
  }

  // Fireflies
  for (let i = 0; i < 14; i++) {
    const s = hash2(i + 1, 6)
    const s2 = hash2(i + 7, 2)
    const fx = mod(s * 128 - him.x + sin(time * 0.3 + s * 40) * 3, 128) - 64
    const fy = mod(s2 * 80 - him.y + cos(time * 0.24 + s2 * 50) * 3, 80) - 40
    const d = (ox - fx) * (ox - fx) + (oy - fy) * (oy - fy)
    const pulse = 0.5 + 0.5 * sin(time * 0.9 + s * 60)
    if (d < 9) {
      const light = exp(-d * 0.7) * 0.4 * pulse
      r = r + light * 0.9
      g = g + light
      b = b + light * 0.25
      if (d < 0.14 && pulse > 0.25) {
        r = 0.98
        g = 1
        b = 0.5
        kind = mark(SPARK, 0)
      }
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
