import {
  abs, atan, buffer, clamp, composer, cos, exp, floor, fract, max, min, mix, mod, picture, pow,
  shader, sign, sin, size, smoothstep, sqrt, step, table, time, vec2, vec4, type Buffer,
} from 'claude-code/shader'

// A knight in the snow, told in three shots: he sits under a dead tree with a
// red heart in his hand; his gauntlet slides off the heart; his eyes over the
// iron. What stands still is modelled in three dimensions and lit once, when
// the window opens; each frame then only adds what lives: the beat of the
// heart, the light it throws, breath, eyes, snow. All of it repeats without a
// seam every LOOP seconds.

const LOOP = 42 // seconds
const FIRST = 17 // when the heart comes
const SECOND = 29 // when the eyes come
const TURN = 0.55 // how long a change of shots takes
const TAU = 6.28319
const LIGHT = 1 // of the whole picture
const BEHIND_TEXT = 0.46 // how much of it stays behind the chat column

// One stroke, in points: larger in a window the grid could not fill otherwise
const GRID_W = 640
const GRID_H = 400
const cell = () => max(2.8, max(size.x / GRID_W, size.y / GRID_H))

// What a cell shows, kept beside its light
const NONE = 0
const IRON = 1
const SKIN = 2
const CLOTH = 3
const HAIR = 4
const GLASS = 5
const SNOW = 6
const SKY = 7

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

// Three sizes of noise in one, from 0 to 1
const rough = (x: number, y: number) =>
  noise(x, y) * 0.55 + noise(x * 2.3 + 7, y * 2.3) * 0.29 + noise(x * 5.1, y * 5.1 + 3) * 0.16

const smin = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

const len3 = (x: number, y: number, z: number) => sqrt(x * x + y * y + z * z)

// A round limb from a to b, each with its own thickness in the last lane.
const limb = (x: number, y: number, z: number, a: vec4, b: vec4) => {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const ez = b.z - a.z
  const t = clamp(((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / (ex * ex + ey * ey + ez * ez), 0, 1)
  return len3(x - a.x - ex * t, y - a.y - ey * t, z - a.z - ez * t) - mix(a.w, b.w, t)
}

// An iron shell from a to b: cut square at the ends, so shells laid over each
// other show their edges.
const shell = (x: number, y: number, z: number, a: vec4, b: vec4) => {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const ez = b.z - a.z
  const long = sqrt(ex * ex + ey * ey + ez * ez)
  const t = ((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / (long * long)
  const c = clamp(t, 0, 1)
  const round = len3(x - a.x - ex * t, y - a.y - ey * t, z - a.z - ez * t)
  const thick = mix(a.w, b.w, c) * (1 + 0.06 * c)
  return max(round - thick, (abs(t - 0.5) - 0.5) * long)
}

const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => {
  const k = len3(x / a, y / b, z / c)
  return (k - 1) * min(a, min(b, c)) * (k > 1 ? 1 : 0.9)
}

const pack = (cold: number, red: number, what: number, more: number) =>
  vec4(sqrt(clamp(cold, 0, 1)), sqrt(clamp(red, 0, 1)), (what + 0.5) / 8, sqrt(clamp(more, 0, 1)))

const what = (lane: number) => floor(lane * 8)

// The light on a surface that looks along (nx, ny, nz), from (lx, ly, lz)
const shine = (nx: number, ny: number, nz: number, lx: number, ly: number, lz: number, tight: number) => {
  // Halfway between the light and the eye, which looks along z
  const hz = lz + 1
  const h = sqrt(lx * lx + ly * ly + hz * hz)
  return pow(max(0, (nx * lx + ny * ly + nz * hz) / h), tight)
}

const length2 = (x: number, y: number) => sqrt(x * x + y * y)

// One unit of each model, of the window's height
const BODY = 0.108
const HAND = 0.158
const GLOVE = 0.17
const FACE = 0.262
const FIST = 0.2

// Where his eyes are, in the units of the body and of the face
const EYE1X = -0.01
const EYE1Y = 2.306
const EYE2X = 0.213
const EYE2Y = 2.33
const EYE3X = 0.06
const EYE3Y = -0.106
const EYE4X = -0.5
const EYE4Y = -0.17

// --- The open hand -----------------------------------------------------------

// Its fingers, thumb first: four joints each, with the thickness there.
const JOINTS = table([
  [-0.9, -0.62, 0.15, 0.36], [-1.05, 0.12, 0.3, 0.262], [-0.95, 0.72, 0.4, 0.238], [-0.72, 1.3, 0.48, 0.14],
  [0.08, 0.72, 0.1, 0.245], [0.3, 1.3, 0.25, 0.218], [0.49, 1.78, 0.33, 0.2], [0.68, 2.22, 0.3, 0.13],
  [0.53, 0.68, 0.08, 0.245], [0.83, 1.24, 0.22, 0.215], [1.07, 1.68, 0.3, 0.195], [1.3, 2.08, 0.28, 0.125],
  [0.92, 0.42, 0.06, 0.23], [1.25, 0.9, 0.2, 0.202], [1.52, 1.27, 0.28, 0.182], [1.79, 1.6, 0.27, 0.118],
  [1.17, 0.02, 0.04, 0.205], [1.48, 0.36, 0.16, 0.175], [1.71, 0.61, 0.23, 0.156], [1.94, 0.84, 0.24, 0.1],
])

// Distance to the hand, what is there (2 a claw, 3 flesh, 4 the cuff, 5 the
// sleeve), and how much of a finger it is.
const palm = (x: number, y: number, z: number) => {
  let d = limb(x, y, z, vec4(-0.52, -1.5, 0, 0.36), vec4(0.1, 0.72, 0.02, 0.23))
  d = smin(d, limb(x, y, z, vec4(-0.42, -1.5, 0, 0.36), vec4(0.5, 0.66, 0, 0.22)), 0.16)
  d = smin(d, limb(x, y, z, vec4(-0.35, -1.5, 0, 0.36), vec4(0.85, 0.42, 0, 0.21)), 0.16)
  d = smin(d, limb(x, y, z, vec4(-0.3, -1.45, 0.05, 0.38), vec4(1.06, 0.02, 0, 0.22)), 0.2)
  d = smin(d, limb(x, y, z, vec4(-0.6, -1.2, 0.12, 0.38), vec4(-0.9, -0.5, 0.17, 0.33)), 0.24)
  // The heel of the hand on the little finger's side, and a wrist as broad as it
  d = smin(d, limb(x, y, z, vec4(-0.02, -1.3, 0.04, 0.4), vec4(0.72, -0.42, 0.06, 0.37)), 0.26)
  d = smin(d, limb(x, y, z, vec4(-0.95, -2.2, -0.08, 0.5), vec4(-0.36, -1.15, 0, 0.5)), 0.24)
  let is = 3
  let thin = 0
  for (let i = 0; i < 5; i++) {
    let f = 9
    for (let j = 0; j < 3; j++) {
      const a = JOINTS.at(i * 4 + j)
      const b = JOINTS.at(i * 4 + j + 1)
      // A joint is thicker than what lies between two
      f = smin(f, limb(x, y, z, a, b), 0.07)
    }
    const c = JOINTS.at(i * 4 + 2)
    const e = JOINTS.at(i * 4 + 3)
    const ux = e.x - c.x
    const uy = e.y - c.y
    const claw = limb(x, y, z, vec4(e.x + ux * 0.12, e.y + uy * 0.12, e.z, e.w * 1.02), vec4(e.x + ux * 0.6, e.y + uy * 0.6, e.z + 0.05, 0.004))
    thin = max(thin, clamp(0.62 + (d - f) * 2.6, 0, 1) * step(f - 0.12, d))
    is = f < d ? 3 : is
    d = smin(d, f, 0.09)
    is = claw < d ? 2 : is
    d = min(d, claw)
  }
  const cuff = shell(x, y, z, vec4(-1.2, -2.95, -0.12, 0.93), vec4(-0.68, -1.75, 0, 0.72))
  is = cuff < d ? 4 : is
  d = min(d, cuff)
  const sleeve = limb(x, y, z, vec4(-1.12, -2.8, -0.17, 0.86), vec4(-2.1, -5, -0.3, 1.25)) - 0.05 * sin(x * 5 + y * 2.2)
  is = sleeve < d ? 5 : is
  return vec4(min(d, sleeve * 0.8), is, thin, 0)
}

// A chain laid along s, t across it: depth into the wire (below 0) and which
// side of the wire faces up, from -1 to 1.
const links = (s: number, t: number) => {
  const step = 0.125
  const a = (fract(s / (step * 2)) - 0.5) * step * 2
  const b = (fract(s / (step * 2) + 0.5) - 0.5) * step * 2
  const loop = length2(max(abs(a) - 0.052, 0), t) - 0.052
  const flat = length2(max(abs(b) - 0.062, 0), t)
  const one = abs(loop) - 0.0185
  const two = flat - 0.022
  return one < two ? vec2(one, clamp((loop / 0.0185) * sign(t), -1, 1)) : vec2(two, clamp(t / 0.022, -1, 1))
}

// A heart as a body has it, in the dome's own measure (1 is the rim): depth
// (below 0 inside) and how much of a vessel it is.
const flat = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const ex = bx - ax
  const ey = by - ay
  const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
  return length2(x - ax - ex * t, y - ay - ey * t)
}
const organ = (x: number, y: number) => {
  let d = flat(x, y, -0.14, 0.0, 0.08, -0.36) - 0.34 - 0.08 * (y + 0.1)
  d = smin(d, length2(x + 0.36, y - 0.16) - 0.2, 0.12)
  d = smin(d, length2(x - 0.24, y - 0.14) - 0.17, 0.1)
  const arch = min(flat(x, y, -0.04, 0.24, -0.02, 0.62), flat(x, y, -0.02, 0.62, 0.02, 0.78)) - 0.105
  const branch = min(flat(x, y, 0.1, 0.3, 0.34, 0.36), flat(x, y, 0.34, 0.36, 0.6, 0.16)) - 0.085
  const cava = flat(x, y, -0.34, 0.26, -0.36, 0.62) - 0.07
  const pipes = min(arch, min(branch, cava))
  return vec2(smin(d, pipes, 0.07), smoothstep(0.06, -0.06, pipes))
}

// How the jewel leans.
const LEAN = 0.32

const handPass = buffer({ size: [400, 400], once: true }, p => {
  const unit = (size.y * HAND) / cell()
  const x = (p.cell.x - 220) / unit
  const y = (p.cell.y - 190) / unit
  let z = 0.95
  let at = vec4(1, 0, 0, 0)
  for (let i = 0; i < 44; i++) {
    at = palm(x, y, z)
    z = z - at.x * 0.9
    if (at.x < 0.004 || z < -1.2) break
  }
  let cold = 0
  let red = 0
  let id = NONE
  let more = 0
  const away = sqrt(x * x + y * y)
  if (at.x < 0.03) {
    const e = 0.012
    const nx0 = palm(x + e, y, z).x - at.x
    const ny0 = palm(x, y + e, z).x - at.x
    const nz0 = palm(x, y, z + e).x - at.x
    const long = max(0.0001, len3(nx0, ny0, nz0))
    const grain = rough(x * 13 + z * 5, y * 13)
    const nx = nx0 / long + (rough(x * 24, y * 24 + 9) - 0.5) * 0.2
    const ny = ny0 / long + (rough(x * 24 + 5, y * 24) - 0.5) * 0.2
    const nz = nz0 / long
    // Dark where surfaces meet
    const shut = clamp(palm(x + nx * 0.16, y + ny * 0.16, z + nz * 0.16).x / 0.16, 0, 1)
    const open = clamp(palm(x + nx * 0.4, y + ny * 0.4, z + nz * 0.4).x / 0.4, 0, 1) * 0.6 + shut * 0.4
    // Cold light from above, the heart's from the middle of the palm
    const sky = max(0, -0.42 * nx + 0.7 * ny + 0.5 * nz)
    const rim = pow(1 - clamp(nz, 0, 1), 3)
    const lx = -x
    const ly = -y
    const lz = 0.95 - z
    const far = len3(lx, ly, lz)
    const facing = max(0, (nx * lx + ny * ly + nz * lz) / far)
    const fall = 1 / (1 + 1.1 * far * far)
    if (at.y > 2.5 && at.y < 3.5) {
      id = SKIN
      const isFinger = max(smoothstep(0.3, 0.9, at.z), smoothstep(-0.55, -0.8, x) * smoothstep(-1.35, -0.7, y))
      const pad = smoothstep(0.35, 0.95, nz)
      cold = (0.018 + 0.15 * sky * grain + 0.2 * rim * max(0, ny + 0.4)) * open
      // The light goes through the thin flesh of the fingers
      const flesh = pad * (0.62 + 0.45 * grain) * exp(-away * 0.17)
      cold = cold + (1 - isFinger) * (0.035 * max(0, nz) + 0.13 * sky) * (0.4 + 0.6 * open) * (0.55 + 0.9 * grain)
      red = (0.35 + 0.3 * (1 - isFinger)) * facing * fall * open + isFinger * flesh * 0.36 * (0.35 + 0.65 * open)
      // Creases where a finger bends, and finer ones between
      let fold = 0
      for (let i = 0; i < 5; i++) {
        for (let j = 1; j < 3; j++) {
          const a = JOINTS.at(i * 4 + j - 1)
          const c = JOINTS.at(i * 4 + j)
          const b = JOINTS.at(i * 4 + j + 1)
          const l = length2(b.x - a.x, b.y - a.y)
          const ex = (b.x - a.x) / l
          const ey = (b.y - a.y) / l
          const across = ((x - c.x) * ey - (y - c.y) * ex) / c.w
          const along = (x - c.x) * ex + (y - c.y) * ey + 0.05 * across * across + 0.02 * (noise(x * 14, y * 14) - 0.5)
          if (abs(across) < 1.05 && abs(along) < 0.3) {
            const deep = max(smoothstep(0.024, 0.006, abs(along)), 0.7 * smoothstep(0.02, 0.005, abs(along - 0.06)))
            const fine = smoothstep(0.7, 0.95, abs(fract(along * 13 + 0.5 * noise(across * 3, i * 7 + j)) - 0.5) * 2) * smoothstep(0.28, 0.08, abs(along))
            fold = max(fold, max(deep, 0.35 * fine) * smoothstep(1.05, 0.7, abs(across)))
          }
        }
      }
      // The lines of the palm, the small ones between them, cords at the wrist
      const isPalm = 1 - isFinger
      const line = min(abs(y - 0.62 + 0.55 * (x - 0.4) + 0.03 * sin(x * 7)), min(
        abs(length2(x + 1.35, y + 1.1) - 1.02 - 0.03 * noise(x * 6, y * 6)),
        abs(y + 0.62 - 0.35 * x + 0.12 * sin(x * 3 + 1)),
      ))
      const web = smoothstep(0.045, 0.008, abs(rough(x * 4.5 + 2, y * 3.4) - 0.5)) * 0.4 * (0.35 + 0.65 * isPalm)
      fold = max(fold, max(0.75 * smoothstep(0.04, 0.008, line) * isPalm, web))
      const cord = sin((x * 0.92 - y * 0.32) * 15) * smoothstep(-0.7, -1.15, y)
      cold = cold * (1 + 0.6 * cord) * (1 - 0.7 * fold)
      red = red * (1 + 0.35 * cord) * (1 - 0.62 * fold)
      // Wet light along the pads
      cold = cold + 0.12 * shine(nx, ny, nz, -0.5, 0.65, 0.55, 22) * open * (0.4 + 0.8 * grain) * (1 - fold)
    } else if (at.y < 2.5) {
      id = IRON
      cold = 0.02 + 0.1 * sky + 0.55 * shine(nx, ny, nz, -0.5, 0.6, 0.6, 30) * (0.3 + 0.9 * grain) + 0.25 * rim * max(0, ny + 0.5)
      red = facing * fall * 1.5 + 0.5 * shine(nx, ny, nz, lx / far, ly / far, lz / far, 14)
    } else {
      id = at.y < 4.5 ? IRON : CLOTH
      const along = (x * 0.4 + y * 0.92) * 1
      const lip = at.y < 4.5 ? smoothstep(-2.1, -1.92, along) : 0
      cold = at.y < 4.5
        ? (0.035 + 0.15 * sky * (0.4 + 0.8 * grain) + 0.35 * shine(nx, ny, nz, -0.6, 0.5, 0.6, 9) * grain) * (1 - 0.5 * smoothstep(0.75, 0.9, fract((x * 0.92 - y * 0.4) * 3.1)))
        : (0.022 + 0.11 * sky * (0.4 + 0.9 * grain)) * (0.55 + 0.45 * smoothstep(0.08, 0.2, abs(fract((x * 0.75 + y * 0.6) * 1.5) - 0.5)))
      cold = cold * (0.3 + 0.7 * open) + 0.12 * lip * rim
      red = facing * fall * 0.6 + lip * 0.3 * smoothstep(1.2, 0.2, abs(x + 0.6)) * max(0, nz)
    }
  }
  // The shadow the jewel lays on the palm
  const jx = x * cos(LEAN) + y * sin(LEAN)
  const jy = y * cos(LEAN) - x * sin(LEAN)
  const cast = smoothstep(1.75, 1.15, length2((jx - 0.05) / 0.5, (jy + 0.07) / 0.58))
  cold = cold * (1 - 0.85 * cast)
  red = red * (1 - 0.6 * cast)

  // The chain, link by link, over the setting and round the edge of the hand
  const hang = y - 0.8 + 0.06 * (x + 0.4) + 0.46 * max(0, x) * max(0, x)
  const slope = 0.06 + 0.92 * max(0, x)
  if (x > -0.62 && x < 1.36 && abs(hang) < 0.3) {
    const across = hang / sqrt(1 + slope * slope)
    const along = x * (1 + 0.24 * max(0, x))
    const shade = links(along, across - 0.07)
    cold = cold * (0.35 + 0.65 * smoothstep(-0.01, 0.05, shade.x))
    red = red * (0.5 + 0.5 * smoothstep(-0.01, 0.05, shade.x))
    const l = links(along, across)
    if (l.x < 0) {
      id = IRON
      const lift = sqrt(max(0, 1 - l.y * l.y))
      cold = 0.05 + 0.3 * max(0, l.y) + 0.75 * pow(lift * 0.6 + max(0, l.y) * 0.6, 9) * (0.4 + 0.9 * noise(x * 30, y * 30))
      red = (0.06 + 0.5 * max(0, -l.y) + 0.16 * lift) * exp(-away * 0.9)
    }
  }

  // The jewel: a wrought setting round a dome of glass with a heart inside
  const ring = length2(jx / 0.5, jy / 0.58)
  const turn = atan(jy, jx)
  if (ring < 1.9) {
    let lift = -1
    let ox = 0
    let oy = 0
    if (ring > 0.98 && ring < 1.17) {
      // A twisted rim
      const t = (ring - 1.075) / 0.095
      lift = sqrt(max(0, 1 - t * t))
      ox = cos(turn) * t
      oy = sin(turn) * t
      const twist = 0.55 + 0.45 * sin(turn * 30 + t * 2.4)
      lift = lift * twist
    } else if (ring >= 1.17) {
      // Wrought scrolls all round it, longer at the two points
      const n = 20
      const near = (floor((turn / TAU) * n) + 0.5) * (TAU / n)
      const point = 0.86 + 0.75 * pow(abs(sin(near + 0.08)), 14)
      const u = (turn - near) * 0.62
      const v = ((ring - 1.17) * 0.55) / point
      const side = u > 0 ? 1 : -1
      const big = length2(u, v - 0.062)
      const small = length2(u - side * 0.03, v - 0.05)
      const knob = length2(u - side * 0.097, v - 0.085)
      const tip = length2(u, v - 0.158)
      const one = abs(big - 0.074) - 0.017
      const two = abs(small - 0.026) - 0.013
      const three = min(knob - 0.026, tip - 0.021)
      const best = min(one, min(two, three))
      if (best < 0) {
        const t = one < two && one < three ? (big - 0.074) / 0.017 : two < three ? (small - 0.026) / 0.013 : (knob < tip ? knob / 0.026 : tip / 0.021)
        lift = sqrt(max(0.02, 1 - t * t))
        ox = cos(turn) * t + sin(turn) * u * 4
        oy = sin(turn) * t - cos(turn) * u * 4
      } else if (v < 0.09) {
        // The dark plate the scrolls lie on
        lift = 0
      }
    }
    if (lift >= 0) {
      id = IRON
      // Back into the hand's own directions
      const nx = ox * cos(LEAN) - oy * sin(LEAN)
      const ny = ox * sin(LEAN) + oy * cos(LEAN)
      const inner = max(0, -(nx * x + ny * y) / max(away, 0.01))
      cold = 0.03 + 0.2 * max(0, ny * 0.8 - nx * 0.5) + 0.7 * shine(nx, ny, lift, -0.5, 0.75, 0.5, 12) * (0.2 + 1.1 * noise(x * 30, y * 30)) + 0.5 * shine(nx, ny, lift, 0.8, -0.5, 0.4, 16)
      red = 0.03 + 0.5 * inner * smoothstep(1.5, 1, ring) + 0.06 * lift
      if (lift < 0.01) {
        cold = 0.015
        red = 0.035
      }
    }
    if (ring < 0.99) {
      id = GLASS
      const gx = jx / 0.5
      const gy = jy / 0.58
      const dome = sqrt(max(0, 1 - ring * ring))
      const h = organ(gx, gy)
      const slopeX = organ(gx + 0.04, gy).x - h.x
      const slopeY = organ(gx, gy + 0.04).x - h.x
      const core = exp(-((gx + 0.06) * (gx + 0.06) + (gy + 0.02) * (gy + 0.02)) * 3.4)
      const inside = smoothstep(0.02, -0.03, h.x)
      const round = clamp(0.6 - 6 * slopeX * 0.5 + 9 * slopeY * 0.5, 0, 1.4)
      const vein = smoothstep(0.075, 0, abs(rough(gx * 3.2 + 4, gy * 3 + gx) - 0.5)) * smoothstep(-0.04, -0.16, h.x)
      const deep = smoothstep(0, -0.17, h.x)
      // The furrow between its chambers, with vessels branching off it
      const run = gx + 0.1 + 0.42 * gy + 0.05 * sin(gy * 9)
      const twigs = min(abs(run), min(abs(run - 0.3 * max(0, 0.05 - gy)), abs(run + 0.45 * max(0, 0 - 0.08 - gy))))
      const groove = smoothstep(0.045, 0.012, twigs) * smoothstep(-0.03, -0.1, h.x) * smoothstep(0.25, 0.1, gy)
      const flesh = (0.07 + 0.36 * round * round + 0.06 * deep + 0.55 * core) * (0.62 + 0.66 * rough(gx * 8, gy * 8)) * (1 - 0.3 * vein) * (1 - 0.6 * groove) + 0.1 * h.y * round + 0.5 * pow(max(0, round - 0.75), 2)
      const smoke = 0.03 + 0.14 * rough(gx * 2.6 + 9, gy * 2.6) + 0.1 * core + 0.18 * smoothstep(0.82, 0.98, ring) * smoothstep(0.3, -0.9, gy - gx * 0.3)
      red = mix(smoke * (0.5 + 0.6 * dome), flesh, inside)
      // What the glass gives back of the sky
      const pane = smoothstep(0.17, 0.1, length2((gx - 0.36) * 1, (gy - 0.52) * 1.25))
      const arc = smoothstep(0.05, 0, abs(ring - 0.9)) * smoothstep(0.35, 0.95, sin(turn - 0.45))
      const low = smoothstep(0.045, 0, abs(ring - 0.93)) * smoothstep(0.5, 1, -sin(turn + 0.5))
      cold = 0.75 * pane * (0.5 + 0.5 * noise(gx * 9, gy * 9)) + 0.16 * arc + 0.18 * low + 0.05 * pow(1 - dome, 2)
      more = inside * 0.6 + core * 0.4
    }
  }
  return pack(cold, red, id, more)
})

// --- The gauntlet --------------------------------------------------------------

// Seen from the back of the hand, fingers up. Two ways it is held: laid over
// the heart, and closed round it. Thumb last; knuckle, two joints and the tip.
const GRIP = table([
  [-0.62, 0.42, 0.2, 0.266], [-0.74, 0.86, 0.3, 0.254], [-0.8, 1.2, 0.18, 0.226], [-0.82, 1.6, -0.06, 0.022],
  [-0.2, 0.56, 0.24, 0.277], [-0.25, 1.06, 0.36, 0.266], [-0.27, 1.46, 0.24, 0.237], [-0.27, 1.92, -0.02, 0.022],
  [0.24, 0.52, 0.24, 0.277], [0.27, 1, 0.36, 0.262], [0.3, 1.38, 0.24, 0.235], [0.32, 1.82, -0.02, 0.022],
  [0.65, 0.36, 0.18, 0.254], [0.76, 0.76, 0.28, 0.24], [0.84, 1.08, 0.16, 0.215], [0.9, 1.46, -0.08, 0.022],
  [0.74, -0.5, 0, 0.305], [1.08, -0.08, 0, 0.282], [1.2, 0.32, -0.1, 0.237], [1.18, 0.78, -0.25, 0.022],

  [-0.66, 0.3, 0.12, 0.254], [-0.8, 0.66, 0.34, 0.243], [-0.82, 0.98, 0.3, 0.215], [-0.72, 1.34, 0.1, 0.022],
  [-0.26, 0.52, 0.2, 0.282], [-0.36, 1.02, 0.44, 0.271], [-0.36, 1.44, 0.4, 0.24], [-0.26, 1.88, 0.18, 0.022],
  [0.2, 0.56, 0.2, 0.288], [0.16, 1.12, 0.46, 0.277], [0.18, 1.58, 0.42, 0.243], [0.28, 2.05, 0.2, 0.022],
  [0.6, 0.36, 0.1, 0.26], [0.62, 0.84, 0.3, 0.249], [0.66, 1.2, 0.24, 0.22], [0.76, 1.6, 0.05, 0.022],
  [1, -0.75, 0.05, 0.384], [1.62, -0.2, 0.2, 0.362], [1.68, 0.42, 0.26, 0.305], [1.3, 1.15, 0.2, 0.022],
])

// Distance, what part it is (1 a finger, 2 the back, 3 the cuff), and how far
// along its shell a point is.
const iron = (x: number, y: number, z: number, held: number) => {
  let d = 9
  let part = 1
  let along = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      const a = GRIP.at(held * 20 + i * 4 + j)
      const b = GRIP.at(held * 20 + i * 4 + j + 1)
      const f = j < 1.5
        // Each shell slips a little way under the one before it
        ? shell(x, y, z, vec4(mix(a.x, b.x, -0.16), mix(a.y, b.y, -0.16), mix(a.z, b.z, -0.16), a.w * 0.99), vec4(mix(a.x, b.x, 1.1), mix(a.y, b.y, 1.1), mix(a.z, b.z, 1.1), b.w * 1.1))
        : limb(x, y, z, vec4(a.x, a.y, a.z, a.w * 0.99), b)
      if (f < d) {
        d = f
        const ex = b.x - a.x
        const ey = b.y - a.y
        const ez = b.z - a.z
        along = ((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / (ex * ex + ey * ey + ez * ez)
      }
    }
  }
  // The back of the hand: three plates, bowed, each over the next
  for (let k = 0; k < 3; k++) {
    const bow = y + 0.16 * x * x - (0.36 - k * 0.42)
    const t = bow / 0.5
    const wide = (0.94 - 0.06 * k) * (1 - 0.05 * t)
    const high = 0.41 - 0.075 * t - 0.012 * k
    const f = max((length2(x / wide, z / high) - 1) * high, abs(bow + 0.02) - 0.25)
    if (f < d) {
      d = f
      part = 2
      along = t * 0.5 + 0.5
    }
  }
  // The cuff flares towards the elbow, with a rolled lip
  const down = -0.86 - y - 0.1 * x * x
  const open = 0.74 + 0.2 * max(0, down) + 0.12 * exp(-max(0, down) * 9)
  const cuff = max((length2(x / open, z / (open * 0.62)) - 1) * open * 0.62, abs(down - 1.55) - 1.68)
  if (cuff < d) {
    d = cuff
    part = 3
    along = down
  }
  return vec4(d, part, along, 0)
}

// Old steel under one cold light, seen along z: its light, before any red.
const steelLight = (ax: number, ay: number, az: number, open: number, worn: number, wide: number) => {
  const l = max(0.001, len3(ax, ay, az))
  const nx = ax / l
  const ny = ay / l
  const nz = az / l
  const key = max(0, -0.36 * nx + 0.42 * ny + 0.83 * nz)
  const soft = shine(nx, ny, nz, -0.5, 0.55, 0.8, 7)
  const hot = shine(nx, ny, nz, -0.5, 0.55, 0.8, 42)
  const rim = pow(1 - clamp(nz, 0, 1), 4) * max(0, 0.45 - nx * 0.5 + ny * 0.4)
  const lit = (0.012 + 0.06 * key + wide * (0.6 * soft + 0.75 * hot) + 0.2 * rim) * open * (0.25 + 1.05 * worn)
  // Bright steel keeps its shading up to the white
  const v = (lit / (0.5 + lit)) * 1.3
  return v * (0.32 + 0.75 * v) * smoothstep(-0.05, 0.22, nz)
}

const glovePass = buffer({ size: [220, 400], once: true }, p => {
  const unit = (size.y * GLOVE) / cell()
  const x = (p.cell.x - 110) / unit
  const y = (p.cell.y - 210) / unit
  let z = 0.85
  let at = vec4(1, 0, 0, 0)
  for (let i = 0; i < 62; i++) {
    at = iron(x, y, z, 0)
    z = z - at.x * 0.9
    if (at.x < 0.0015 || z < -0.9) break
  }
  if (at.x > 0.03) return vec4(0)
  const e = 0.02
  const nx0 = iron(x + e, y, z, 0).x - at.x
  const ny0 = iron(x, y + e, z, 0).x - at.x
  const nz0 = iron(x, y, z + e, 0).x - at.x
  const long = max(0.0001, len3(nx0, ny0, nz0))
  // Dents and long scratches
  const nx = nx0 / long + (rough(x * 9, y * 9 + 4) - 0.5) * 0.4
  const ny = ny0 / long + (rough(x * 9 + 6, y * 9) - 0.5) * 0.4
    // Every plate is bowed along its length too
    + (at.y < 1.5 ? 1.05 : at.y < 2.5 ? 1.2 : 0) * (at.z - 0.36)
  const nz = nz0 / long
  const shut = clamp(iron(x + nx * 0.14, y + ny * 0.14, z + nz * 0.14, 0).x / 0.14, 0, 1)
  const worn = (rough(x * 7 + 11, y * 5) * 0.75 + noise(x * 34, y * 4) * 0.45) * (0.6 + 0.4 * smoothstep(0.28, 0.55, rough(x * 13 + 2, y * 9)))
  const lip = at.y < 2.5 ? smoothstep(0.86, 0.99, at.z) : smoothstep(0.12, 0.02, abs(at.z - 0.06))
  const cold = steelLight(nx, ny, nz, 0.15 + 0.85 * shut, worn, at.y > 2.5 ? 0.45 : at.y > 1.5 ? 0.8 : 1.1) + 0.16 * lip * worn * shut
  // How much of it looks down and left, at the heart as it slides away
  const red = max(0, -0.55 * nx + 0.35 * ny - 0.1 + 0.25 * nz) * shut
  return pack(cold, red, IRON, 0)
})

// --- The face ------------------------------------------------------------------

// One unit is about the width of half a head. Its own front looks along z;
// the head is turned and bent a little, which `turnHead` undoes.
const YAW = 0.36
const NOD = 0.2
const TILT = -0.12
const turnHead = (x: number, y: number, z: number) => {
  const x1 = x * cos(TILT) + y * sin(TILT)
  const y1 = y * cos(TILT) - x * sin(TILT)
  const x2 = x1 * cos(YAW) + z * sin(YAW)
  const z1 = z * cos(YAW) - x1 * sin(YAW)
  return vec4(x2, y1 * cos(NOD) + z1 * sin(NOD), z1 * cos(NOD) - y1 * sin(NOD), 0)
}

// Bare skin only, in the head's own directions
const visage = (x: number, y: number, z: number) => {
  const ax = sqrt(x * x + 0.0004)
  let d = egg(x, y - 0.42, z + 0.2, 0.76, 0.86, 0.9)
  d = smin(d, egg(x, y + 0.22, z - 0.12, 0.6, 0.78, 0.64), 0.2)
  // Jaw and chin
  d = smin(d, limb(ax, y, z, vec4(0.44, -0.55, 0.12, 0.17), vec4(0.05, -0.96, 0.47, 0.17)), 0.22)
  d = smin(d, len3(x, y + 0.97, z - 0.5) - 0.17, 0.16)
  // Cheekbones and the brow
  d = smin(d, len3(ax - 0.4, y + 0.2, z - 0.48) - 0.2, 0.2)
  d = smin(d, limb(ax, y, z, vec4(0.08, 0.2, 0.7, 0.09), vec4(0.42, 0.24, 0.52, 0.1)), 0.14)
  // Sockets
  const hole = egg(ax - 0.29, y - 0.02, z - 0.84, 0.21, 0.135, 0.2)
  d = 0 - smin(0 - d, hole, 0.14)
  // Eyeball with its lids
  d = smin(d, len3(ax - 0.285, y - 0.015, z - 0.52) - 0.175, 0.03)
  // Nose
  let n = limb(x, y, z, vec4(0, 0.16, 0.68, 0.055), vec4(0, -0.3, 0.9, 0.085))
  n = smin(n, len3(ax - 0.085, y + 0.335, z - 0.79) - 0.062, 0.07)
  d = smin(d, n, 0.1)
  d = 0 - smin(0 - d, egg(ax - 0.055, y + 0.395, z - 0.85, 0.035, 0.03, 0.06), 0.03)
  // Lips
  const bow = 0.02 * cos(x * 22) * smoothstep(0.16, 0, ax)
  const upper = egg(x, y + 0.6 + 0.25 * x * x - bow * 0.5, z - 0.71 + 0.8 * x * x, 0.25, 0.05, 0.085)
  const lower = egg(x, y + 0.7 - 0.1 * x * x, z - 0.71 + 0.8 * x * x, 0.2, 0.062, 0.09)
  d = smin(d, min(upper, lower), 0.05)
  // Neck
  return smin(d, limb(x, y, z, vec4(0, -0.7, -0.15, 0.4), vec4(0, -2.2, -0.35, 0.44)), 0.14)
}

// How far up the face the fringe ends, lock by lock.
const fringe = (x: number) => {
  const lock = x * 6.5 + 0.8 * sin(x * 3)
  const s = hash2(floor(lock), 4)
  const p = abs(fract(lock) - 0.5) * 2
  // Here and there a thin strand hangs over the brow
  const thin = x * 15 + 0.7 * sin(x * 5 + 1)
  const q = abs(fract(thin) - 0.5) * 2
  const stray = step(0.6, hash2(floor(thin), 9)) * smoothstep(0.5, 0.1, q) * (0.2 + 0.3 * hash2(floor(thin), 6))
  return 0.1 - stray * smoothstep(0.6, 0.45, abs(x)) + 0.2 * s + 0.2 * p * p + 0.05 * hash2(floor(x * 34), 2) - 0.2 * smoothstep(0.32, 0.62, abs(x))
}

// Distance and what it is: 1 skin, 2 hair, 3 plate at the shoulders.
const bust = (px: number, py: number, pz: number) => {
  const h = turnHead(px, py, pz)
  const x = h.x
  const y = h.y
  const z = h.z
  let d = visage(x, y, z)
  let is = 1
  // Hair: a cap over the skull and long falls at the sides, open at the face
  let cap = egg(x, y - 0.36, z + 0.2, 0.93, 1.0, 1.08)
  const ax = abs(x)
  cap = smin(cap, limb(ax, y, z, vec4(0.68, 0.3, -0.1, 0.32), vec4(0.84, -1.2, -0.05, 0.36)), 0.2)
  cap = smin(cap, limb(ax, y, z, vec4(0.84, -1.2, -0.05, 0.36), vec4(0.98, -3.2, 0.1, 0.42)), 0.2)
  const strands = 0.02 * sin(x * 44 + 6 * noise(x * 6, y * 1.4)) + 0.016 * sin((x + z) * 90)
  cap = cap + strands
  // The opening
  const edge = min(0.62 - 0.05 * noise(y * 9, x) + 0.05 * smoothstep(-0.2, -1, y) - ax, fringe(x) - y)
  const open = max(max(-edge, 0.12 - z), -1.6 - y) * 0.7
  const hair = max(cap, -open)
  if (hair * 0.7 < d) {
    d = hair * 0.7
    is = 2
  }
  // Shoulders, wrapped in dark cloth and plate
  const plate = min(
    egg(abs(px + 0.1) - 1.75, py + 2.75, pz + 0.3, 1.25, 0.85, 0.9),
    egg(px + 0.1, py + 2.9, pz + 0.3, 1.7, 1.0, 0.8),
  )
  if (plate < d) {
    d = plate
    is = 3
  }
  return vec2(d, is)
}

const facePass = buffer({ size: [400, 400], once: true }, p => {
  const unit = (size.y * FACE) / cell()
  const x = (p.cell.x - 200) / unit
  const y = (p.cell.y - 228) / unit
  let z = 1.35
  let at = vec2(1, 0)
  for (let i = 0; i < 48; i++) {
    at = bust(x, y, z)
    z = z - at.x * 0.85
    if (at.x < 0.002 || z < -1.2) break
  }
  if (at.x > 0.04) return vec4(0)
  const e = at.y < 1.5 ? 0.014 : 0.03
  const nx0 = bust(x + e, y, z).x - at.x
  const ny0 = bust(x, y + e, z).x - at.x
  const nz0 = bust(x, y, z + e).x - at.x
  const long = max(0.0001, len3(nx0, ny0, nz0))
  let nx = nx0 / long
  let ny = ny0 / long
  let nz = nz0 / long
  const h = turnHead(x, y, z)
  // The heart glows under his chin, in the closed iron
  const lx = 0.12 - x
  const ly = -1.35 - y
  const lz = 1.75 - z
  const far = len3(lx, ly, lz)
  const facing = max(0, (nx * lx + ny * ly + nz * lz) / far)
  const shut = clamp(bust(x + nx * 0.12, y + ny * 0.12, z + nz * 0.12).x / 0.12, 0, 1)
  const rim = pow(1 - clamp(nz, 0, 1), 3)
  let cold = 0
  let red = 0
  let id = SKIN
  let more = 0
  if (at.y < 1.5) {
    const pores = rough(h.x * 26, h.y * 26)
    const freckle = 0.6 * smoothstep(0.74, 0.84, noise(h.x * 34 + 3, h.y * 34)) * smoothstep(0.32, 0.08, abs(h.y + 0.2))
    // Fine lines: under the eyes, from the nose to the corners of the mouth
    const side = abs(h.x)
    const bags = smoothstep(0.022, 0.006, abs(length2(side - 0.29, (h.y - 0.05) * 1.3) - 0.21 - 0.01 * noise(h.x * 20, 3))) * smoothstep(0.02, -0.06, h.y)
    const fold = smoothstep(0.035, 0.008, abs(side - 0.17 - 0.32 * (0 - 0.36 - h.y) + 0.02 * sin(h.y * 12))) * smoothstep(0.02, -0.06, h.y + 0.34) * smoothstep(-0.7, -0.55, h.y)
    const web = 0.3 * smoothstep(0.04, 0.008, abs(rough(h.x * 6 + 9, h.y * 8) - 0.5))
    const lined = max(0.55 * bags, max(0.5 * fold, web))
    red = facing * (0.1 + 0.9 * facing) * (1.9 / (0.6 + far * far)) * (0.25 + 0.75 * shut) * (0.8 + 0.4 * pores)
    red = red * (1 - 0.35 * freckle) * (1 - 0.6 * lined)
    cold = (0.02 + 0.075 * max(0, 0.3 * nx + 0.25 * ny + 0.8 * nz)) * (0.3 + 0.7 * shut) + 0.08 * rim * max(0, nx)
    cold = cold * (1 - 0.2 * freckle) * (1 - 0.5 * lined)
    const ax = abs(h.x)
    // Mouth, lips, brows, the shadow round the eyes, an old scar
    const gap = smoothstep(0.02, 0.006, abs(h.y + 0.648 - 0.1 * h.x * h.x)) * smoothstep(0.23, 0.17, ax)
    const lips = smoothstep(0.26, 0.2, length2(h.x, (h.y + 0.65) * 2.4)) * step(0.45, h.z)
    const lash = smoothstep(0.24, 0.12, length2(ax - 0.29, (h.y - 0.05) * 1.25))
    const hairs = smoothstep(0.055, 0.02, abs(h.y - 0.225 - 0.12 * (ax - 0.26) + 0.5 * (ax - 0.3) * (ax - 0.3))) * smoothstep(0.08, 0.15, ax) * smoothstep(0.52, 0.42, ax)
    const scar = smoothstep(0.02, 0.006, abs(h.y + 0.13 + 0.05 * sin(h.x * 7) - 0.05 * h.x)) * smoothstep(0.5, 0.36, ax)
    const dark = (1 - 0.92 * gap) * (1 - 0.75 * lash) * (1 - 0.7 * hairs) * (1 - 0.5 * scar)
    cold = cold * dark * (1 - 0.6 * lips)
    red = red * dark * (1 - 0.25 * lips)
    // Wet light: the lower lip, the tip of the nose, the rim of the lids, a tear's track
    const gloss = shine(nx, ny, nz, lx / far, ly / far, lz / far, 18) * shut
    const tear = smoothstep(0.012, 0.004, abs(h.x - 0.36 - 0.02 * sin(h.y * 14))) * smoothstep(-0.08, -0.14, h.y) * smoothstep(-0.62, -0.4, h.y)
    red = red + 0.4 * gloss * (0.2 + lips) * (1 - gap) + 0.09 * tear * facing
    cold = cold + 0.05 * tear + 0.09 * shine(nx, ny, nz, 0.55, 0.45, 0.65, 14) * dark * (0.5 + 0.7 * pores)
    more = 0
  } else if (at.y < 2.5) {
    id = HAIR
    // Light slides across the strands, not along them
    const lie = noise(h.x * 30 + h.z * 9 + 2 * noise(h.x * 5, h.y), h.y * 1.1)
    const thread = noise(h.x * 74 + h.z * 30, h.y * 1.7)
    const crown = exp(-(h.y - 0.75 + 0.35 * h.x) * (h.y - 0.75 + 0.35 * h.x) * 13)
    const frost = smoothstep(0.8, 0.95, noise(h.x * 95, h.y * 17)) * smoothstep(-0.2, -1.5, h.y)
    cold = (0.006 + 0.05 * lie * max(0, ny * 0.4 + 0.6 * nz) + 0.2 * crown * thread * lie + 0.2 * rim * lie * max(0, 0.6 + ny * 0.5)) * (0.3 + 0.7 * shut) + 0.32 * frost * thread
    red = facing * 0.5 * thread * lie * (1.4 / (0.5 + far * far)) * (0.3 + 0.7 * shut)
  } else {
    id = CLOTH
    const mail = 0.5 + 0.5 * sin(x * 46 + 1.6 * sin(y * 46)) * sin(y * 46)
    const worn = rough(x * 5, y * 5)
    cold = (0.01 + 0.09 * max(0, 0.5 * ny + 0.5 * nz - 0.2 * nx) * worn * (0.4 + 0.9 * mail) + 0.1 * rim) * (0.3 + 0.7 * shut)
    red = facing * 0.55 * worn / (0.5 + far * far)
  }
  return pack(cold, red, id, more)
})

// The same iron, closed round the heart, the wrist low and to the right.
const LEFTWARD = 0.42
const TURNED = -0.35
const fistPass = buffer({ size: [330, 330], once: true }, p => {
  const unit = (size.y * FIST) / cell()
  const px = (p.cell.x - 150) / unit
  const py = (p.cell.y - 175) / unit
  const qx = px * cos(LEFTWARD) + py * sin(LEFTWARD)
  const y = py * cos(LEFTWARD) - px * sin(LEFTWARD)
  let pz = 1.5
  let x = 0
  let z = 0
  let at = vec4(1, 0, 0, 0)
  for (let i = 0; i < 62; i++) {
    x = qx * cos(TURNED) - pz * sin(TURNED)
    z = pz * cos(TURNED) + qx * sin(TURNED)
    at = iron(x, y, z, 1)
    pz = pz - at.x * 0.9
    if (at.x < 0.0015 || pz < -1.3) break
  }
  if (at.x > 0.03) return vec4(0)
  const e = 0.02
  const nx0 = iron(x + e, y, z, 1).x - at.x
  const ny0 = iron(x, y + e, z, 1).x - at.x
  const nz0 = iron(x, y, z + e, 1).x - at.x
  const long = max(0.0001, len3(nx0, ny0, nz0))
  const lx0 = nx0 / long
  const ly0 = ny0 / long + (at.y < 1.5 ? 1.05 : at.y < 2.5 ? 1.2 : 0) * (at.z - 0.42)
  const lz0 = nz0 / long
  const shut = clamp(iron(x + lx0 * 0.14, y + ny0 / long * 0.14, z + lz0 * 0.14, 1).x / 0.14, 0, 1)
  // Back into the window's directions
  const wx = lx0 * cos(TURNED) + lz0 * sin(TURNED)
  const wz = lz0 * cos(TURNED) - lx0 * sin(TURNED)
  const nx = wx * cos(LEFTWARD) - ly0 * sin(LEFTWARD) + (rough(x * 9, y * 9 + 4) - 0.5) * 0.4
  const ny = ly0 * cos(LEFTWARD) + wx * sin(LEFTWARD) + (rough(x * 9 + 6, y * 9) - 0.5) * 0.4
  const worn = (rough(x * 7 + 11, y * 5) * 0.75 + noise(x * 34, y * 4) * 0.45) * (0.6 + 0.4 * smoothstep(0.28, 0.55, rough(x * 13 + 2, y * 9)))
  const away = smoothstep(1.9, -0.6, px + 0.35 * max(0, 0 - py))
  const cut = at.y < 1.5 ? 1 - 0.8 * smoothstep(1.05, 1.09, at.z) : 1
  const cold = cut * steelLight(nx, ny, wz, 0.15 + 0.85 * shut, worn, (at.y > 2.5 ? 0.3 : at.y > 1.5 ? 0.8 : 1.25) * mix(0.3, 1.15, away))
  const lx = 0.55 - px
  const ly = 0.75 - py
  const lz = 0.1 - pz
  const far = len3(lx, ly, lz)
  const red = max(0, (nx * lx + ny * ly + wz * lz) / far) * (0.75 / (0.35 + far * far)) * (0.3 + 0.7 * shut)
  return pack(cold, red, IRON, 0)
})

// --- The knight ------------------------------------------------------------------

// He sits, bent over what he holds. Pairs of points: from, to, with the
// thickness there; what it is made of comes from the row's place.
const FRAME = table([
  // Plate: shins, knees, thighs
  [-0.95, -0.5, 0.95, 0.31], [-0.78, -2.62, 0.75, 0.185],
  [1.12, 0.1, 1.0, 0.3], [1.06, -1.92, 0.8, 0.18],
  [-0.42, 0.12, 0.05, 0.4], [-0.93, -0.16, 0.85, 0.36],
  [0.25, 0.12, 0.05, 0.4], [1.1, 0.36, 0.9, 0.34],
  // Feet
  [-0.77, -2.74, 0.8, 0.25], [-0.46, -3.2, 1.4, 0.13],
  [1.08, -2.02, 0.88, 0.25], [1.62, -2.42, 1.4, 0.12],
  // Arms: upper, fore, the hand on the knee; upper, fore
  [-1.12, 1.6, 0.1, 0.34], [-1.42, 0.72, 0.3, 0.26],
  [-1.42, 0.66, 0.32, 0.27], [-0.98, 0.12, 0.95, 0.19],
  [-0.96, 0.14, 1.0, 0.18], [-0.62, -0.06, 1.25, 0.1],
  [0.62, 1.52, 0.1, 0.32], [0.58, 0.8, 0.3, 0.25],
  [0.58, 0.78, 0.34, 0.25], [0.72, 0.82, 0.92, 0.16],
  // The fingers on the knee
  [-0.7, 0.04, 1.22, 0.075], [-0.52, -0.3, 1.32, 0.04],
  [-0.82, 0.02, 1.22, 0.075], [-0.7, -0.34, 1.34, 0.04],
])

// His head is the one of the last shot, looked at from further off: seen
// mirrored, bowed towards the heart. From the body's units to the face's.
const headAt = (x: number, y: number) => {
  const dx = (0.13 - x) * 2.0
  const dy = (y - 2.24) * 2.0
  return vec2(dx * 0.97 + dy * 0.242, dy * 0.97 - dx * 0.242)
}

// The hand that holds the heart, palm up over his thigh: the hand of the second
// shot, turned. From the body's directions to the hand's.
const PALMX = 1.02
const PALMY = 0.96
const PALMZ = 1.2
const HELD = 4.1 // how much smaller
const turnHand = (x: number, y: number, z: number) => {
  const qx = (x - PALMX) * HELD
  const qy = (y - PALMY) * HELD
  const qz = (z - PALMZ) * HELD
  const a = qx * 0.833 + qy * 0.187 + qz * 0.52
  const r = qx * -0.321 + qy * -0.593 + qz * 0.738
  const n = qx * -0.45 + qy * 0.783 + qz * 0.43
  // The fingers curl up round it
  const curl = 0.13 * max(0, a - 0.5) * max(0, a - 0.5)
  return vec4(a * 0.46 + r * 0.89, a * 0.89 - r * 0.46, n - curl, a)
}
// Distance and what: as in palm, and 1 the jewel
const held = (x: number, y: number, z: number) => {
  const h = turnHand(x, y, z)
  const at = palm(h.x, h.y, h.z)
  const hand = max(at.x, -2.3 - h.w)
  const gem = egg(h.x - 0.05, h.y + 0.07, h.z - 0.3, 0.56, 0.64, 0.42)
  return gem < hand ? vec2(gem, 1) : vec2(hand, at.y)
}

// Distance; what: 1 leg plate, 2 foot, 3 arm, 4 breast and shoulder, 5 cloth,
// 6 skin, 7 hair; and how far along the piece.
const knight = (x: number, y: number, z: number) => {
  let d = 9
  let is = 1
  let along = 0
  for (let i = 0; i < 13; i++) {
    const a = FRAME.at(i * 2)
    const b = FRAME.at(i * 2 + 1)
    const f = limb(x, y, z, a, b)
    if (f < d) {
      d = f
      is = i < 3.5 ? 1 : i < 5.5 ? 2 : 3
      const ex = b.x - a.x
      const ey = b.y - a.y
      const ez = b.z - a.z
      along = ((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / (ex * ex + ey * ey + ez * ez)
    }
  }
  // Knee caps
  const cap = min(egg(x + 0.95, y + 0.2, z - 1.08, 0.33, 0.32, 0.27), egg(x - 1.13, y - 0.3, z - 1.12, 0.32, 0.31, 0.27))
  if (cap < d) {
    d = cap
    is = 4
    along = 0
  }
  // Breastplate, bent forward, and the plates over the shoulders
  let chest = limb(x, y, z, vec4(-0.22, 0.42, 0.1, 0.5), vec4(-0.24, 1.3, 0.22, 0.66))
  chest = smin(chest, egg(x + 0.2, y - 1.62, z - 0.1, 0.92, 0.4, 0.5), 0.2)
  const cap2 = min(egg(x + 1.1, y - 1.6, z - 0.12, 0.46, 0.5, 0.48), egg(x - 0.62, y - 1.55, z - 0.12, 0.43, 0.48, 0.46))
  chest = min(chest, cap2)
  if (chest < d) {
    d = chest
    is = 4
    along = cap2 < chest + 0.001 ? 2 : 1
  }
  // A scarf at his neck, the skirt, and the cloth he sits on
  const cloth = min(limb(x, y, z, vec4(-0.3, 1.86, 0.3, 0.25), vec4(0.22, 1.84, 0.42, 0.22)), min(
    limb(x, y, z, vec4(-0.6, -0.06, 0.2, 0.34), vec4(0.85, 0.06, 0.2, 0.34)),
    limb(x, y, z, vec4(-0.1, 0.2, 0.3, 0.42), vec4(0.1, -0.12, 0.62, 0.26)),
  )) + 0.02 * sin(x * 19 + y * 4)
  if (cloth < d) {
    d = cloth
    is = 5
    along = 0
  }
  return vec4(d, is, along, 0)
}

const HEARTX = 0.95
const HEARTY = 1.16
const bodyPass = buffer({ size: [230, 330], once: true }, p => {
  const unit = (size.y * BODY) / cell()
  const x = (p.cell.x - 108) / unit
  const y = (p.cell.y - 175) / unit
  // The head lies over the body, all but its shoulders
  const f = headAt(x, y)
  if (abs(f.x) < 1.9 && f.y > -2.2 && f.y < 1.7) {
    const big = (size.y * FACE) / cell()
    const mid = facePass.at(vec2(floor(f.x * big + 200), floor(f.y * big + 228)))
    const id = what(mid.z)
    const ragged = -1.25 - 0.8 * noise(f.x * 9, 3)
    if (mid.z > 0.09 && id !== CLOTH && (id !== HAIR || f.y > ragged) && (id !== SKIN || f.y > -1.3)) {
      let c = 0
      let r = 0
      const wide = (2.0 * big) / unit / 3
      for (let i = 0; i < 9; i++) {
        const near = facePass.sample(vec2((f.x * big + 200.5 + (mod(i, 3) - 1) * wide) / 400, (f.y * big + 228.5 + (floor(i / 3) - 1) * wide) / 400))
        c = c + near.x * near.x * 0.1111
        r = r + near.y * near.y * 0.1111
      }
      if (id === SKIN) {
        const corner = smoothstep(0.13, 0.05, length2(f.x - 0.27, (f.y + 0.7) * 1.1))
        const near = facePass.at(vec2(floor(0.36 * big + 200), floor(-0.42 * big + 228)))
        r = mix(r, near.y * near.y * 0.75, 0.8 * corner)
      }
      return pack(c * 1.3, r * 0.95, id, 0)
    }
  }
  // The open hand and what lies on it
  if (x > 0.35 && x < 1.75 && y > 0.4 && y < 1.6) {
    let hz = 2
    let on = vec2(1, 0)
    for (let i = 0; i < 40; i++) {
      on = held(x, y, hz)
      hz = hz - (on.x / HELD) * 0.85
      if (on.x < 0.02 || hz < 0.4) break
    }
    if (on.x < 0.05 && hz > 0.4) {
      const e = 0.014
      const nx0 = held(x + e, y, hz).x - on.x
      const ny0 = held(x, y + e, hz).x - on.x
      const nz0 = held(x, y, hz + e).x - on.x
      const long = max(0.0001, len3(nx0, ny0, nz0))
      const nx = nx0 / long
      const ny = ny0 / long
      const nz = nz0 / long
      const grain = rough(x * 24, y * 24)
      const rim = pow(1 - clamp(nz, 0, 1), 2)
      if (on.y < 1.5) return pack(0.5 * shine(nx, ny, nz, -0.3, 0.7, 0.6, 24), 0.55 + 0.35 * clamp(nz, 0, 1), GLASS, 0.6)
      // Lit from the jewel, and a little by the sky
      const lx = PALMX - 0.06 - x
      const ly = PALMY + 0.17 - y
      const lz = PALMZ + 0.1 - hz
      const far = len3(lx, ly, lz)
      const facing = max(0, (nx * lx + ny * ly + nz * lz) / far)
      const red = (0.95 * facing + 0.05) / (0.55 + 9 * far * far) * (0.7 + 0.5 * grain)
      const cold = (0.03 + 0.16 * max(0, ny * 0.7 - nx * 0.4) + 0.16 * rim) * (0.5 + 0.8 * grain)
      return on.y < 2.5 || on.y > 3.5
        ? pack(cold * 1.8 + 0.4 * shine(nx, ny, nz, -0.4, 0.6, 0.65, 14), red * 0.8, IRON, 0)
        : pack(cold, red, SKIN, 0)
    }
  }
  let z = 1.75
  let at = vec4(1, 0, 0, 0)
  for (let i = 0; i < 52; i++) {
    at = knight(x, y, z)
    z = z - at.x * 0.9
    if (at.x < 0.002 || z < -0.9) break
  }
  if (at.x > 0.03) return vec4(0)
  const e = 0.016
  const nx0 = knight(x + e, y, z).x - at.x
  const ny0 = knight(x, y + e, z).x - at.x
  const nz0 = knight(x, y, z + e).x - at.x
  const long = max(0.0001, len3(nx0, ny0, nz0))
  let nx = nx0 / long
  let ny = ny0 / long
  let nz = nz0 / long
  const shut = clamp(knight(x + nx * 0.14, y + ny * 0.14, z + nz * 0.14).x / 0.14, 0, 1)
  const open = 0.2 + 0.8 * shut
  const worn = rough(x * 11, y * 11)
  const lx = HEARTX - x
  const ly = HEARTY - y
  const lz = 1.45 - z
  const far = len3(lx, ly, lz)
  const facing = max(0, (nx * lx + ny * ly + nz * lz) / far)
  const fall = 0.5 / (0.3 + 2.9 * far * far)
  // The snow throws light up at his legs and leaves his head in the dark
  const low = smoothstep(1.9, -1.2, y)
  let cold = 0
  let red = facing * fall * 1.9 * open
  let id = IRON
  if (at.y < 4.5) {
    let edge = 0
    if (at.y < 1.5) {
      // A keel down each shin, and flutes fanning out below the knee
      const mid = x < 0.1 ? -0.95 + (-0.5 - y) * 0.08 : 1.12 - (0.1 - y) * 0.03
      const off = x - mid - 0.06
      nx = nx + (off > 0 ? 0.55 : -0.3)
      const down = x < 0.1 ? -0.5 - y : 0.1 - y
      const flute = fract((down + off * 0.8) * 6.5)
      if (down > 0.05 && down < 0.9 && off < 0) edge = smoothstep(0.72, 0.9, flute) * 0.8 - 0.35 * smoothstep(0.2, 0, flute)
    } else if (at.y < 2.5) {
      const lame = fract(at.z * 6)
      edge = smoothstep(0.7, 0.95, lame) * 0.75 - 0.4 * smoothstep(0.2, 0, lame)
    } else if (at.y < 3.5) {
      const lame = fract(at.z * 4.5)
      edge = smoothstep(0.75, 0.95, lame) * 0.4 - 0.35 * smoothstep(0.2, 0, lame)
    } else if (at.z > 1.5) {
      const lame = fract(y * 5.2 - 0.8 * (x + 0.24) * (x + 0.24))
      edge = smoothstep(0.75, 0.95, lame) * 0.35 - 0.3 * smoothstep(0.18, 0, lame)
    } else if (at.z > 0.5) {
      // Ribs of the breastplate spread from its middle; a belt below
      const rib = fract((y - 0.55 * abs(x + 0.22)) * 5.5)
      edge = y > 0.75 && y < 1.32 ? smoothstep(0.7, 0.92, rib) * 0.5 - 0.3 * smoothstep(0.2, 0, rib) : abs(y - 0.5) < 0.05 ? -0.5 : 0
    }
    if (at.y > 3.5 && at.z < 0.5) {
      // A ridge over the knee, and the rim of the cap
      const off = x < 0.1 ? x + 0.89 : x - 1.16
      nx = nx + (off > 0 ? 0.6 : -0.35)
      const rim = length2(off * 1.05, x < 0.1 ? y + 0.2 : y - 0.3)
      edge = 0.7 * smoothstep(0.04, 0.02, abs(rim - 0.25)) - 0.5 * smoothstep(0.03, 0.01, abs(rim - 0.3))
    }
    const l = max(0.001, len3(nx, ny, nz))
    nx = nx / l
    ny = ny / l
    nz = nz / l
    const up = max(0, 0.35 * nx - 0.3 * ny + 0.7 * nz)
    const soft = shine(nx, ny, nz, 0.45, -0.35, 0.75, 6) * (at.y > 1.5 && at.y < 2.5 ? 0.28 : 1)
    const hot = shine(nx, ny, nz, 0.4, -0.25, 0.75, 34) * (at.y < 1.5 ? 1 : at.y < 2.5 ? 0.02 : 0.5)
    const rim = pow(1 - clamp(nz, 0, 1), 3)
    const lit = 0.05 * up + 0.42 * soft + 0.55 * hot + 0.3 * rim
    cold = ((lit * 1.5 + 0.1 * low * max(0, nz)) * mix(0.42, 1.9, low * low) + 0.14 * max(0, edge) * mix(0.35, 1.8, low)) * open * (0.35 + 1.0 * worn) * (1 + min(0, edge) * 1.6)
    // Sparks where worn edges catch the snow
    cold = cold + 0.5 * smoothstep(0.86, 0.97, noise(x * 40, y * 40)) * smoothstep(0.3, 0.8, soft) * mix(0.35, 1, low)
    red = red * (0.2 + 0.85 * worn) + 0.8 * fall * shine(nx, ny, nz, lx / far, ly / far, lz / far, 16)
  } else if (at.y < 5.5) {
    id = CLOTH
    // Plates hang from the belt over his lap, each over the next; cloth below
    const hem = 0.02 + 0.1 * abs(x + 0.2) + 0.05 * abs(fract((x + 0.2) * 3.2) - 0.5)
    const isPlated = y > hem && y < 0.62 && abs(x + 0.2) < 0.62
    cold = (0.008 + 0.1 * max(0, nz) * worn + 0.1 * pow(1 - clamp(nz, 0, 1), 2) * worn) * open
    red = red * 0.45 * worn
    if (isPlated) {
      id = IRON
      const lame = fract((y - 0.1 * abs(x + 0.2)) * 7)
      const strip = abs(fract((x + 0.2) * 3.2) - 0.5)
      const round = 0.35 + 0.65 * smoothstep(0.62, 0.05, abs(x + 0.12))
      cold = (0.05 + 0.2 * smoothstep(0.25, 0.8, lame) * round + 0.1 * smoothstep(0.8, 0.95, lame)) * (0.35 + 1.0 * worn) * (0.45 + 0.55 * open) * (1 - 0.7 * smoothstep(0.2, 0, lame)) * (1 - 0.6 * smoothstep(0.44, 0.5, strip))
      red = red * 1.6
    }
  }
  return pack(cold, red, id, 0)
})

// --- His sword ---------------------------------------------------------------------

// Across it (u) and up along it (v), of the window's height: light, and what it is
const sword = (u: number, v: number) => {
  let light = 0
  let what = 0
  const sw0 = 0
  const sw1 = 1
  const swH = 0.5
  const swE = 0.0026
  const swFR = 0.0034
  const swGR = 0.058
  const swG0 = 0.259
  const swG1 = 0.334
  const swPR = 0.017
  const swCR = 0.0115
  const swXW = 0.0028
  const swTX = 0.061
  const swUX = 0.0525
  const swTY = 0.007
  const swTR = 0.0067
  const swUR = 0.0062
  let swBW = 0.0105 + (v + 0.02) * 0.0138
  if (v >= -0.02 && v <= 0.246 && abs(u) <= swBW) {
    let swTone = mix(sw1, 0.75, smoothstep(sw0, 0.23, v))
    swTone = swTone * mix(sw1, 0.45, smoothstep(0.226, 0.242, v))
    let swPatch = mix(0.86, 1.14, rough(u * 42, v * 22))
    let swL = sw0
    if (u > swBW - swE) { swL = 0.93 } else {
      if (u > swFR) { swL = mix(0.54, 0.68, smoothstep(swFR, swBW - swE, u)) } else {
        if (u > -swFR) {
          if (v > 0.012 && v < 0.208) { swL = u > sw0 ? 0.74 : 0.05 } else { swL = u > sw0 ? 0.58 : 0.075 }
        } else { swL = mix(0.10, 0.08, smoothstep(-swFR, -swBW, u)) }
      }
      if (u < -swBW + swE) { swL = 0.20 }
      swL = swL * swTone * swPatch
    }
    light = swL
    what = sw1
  }
  let swGU = abs(u)
  let swGV = v - 0.253
  let swGH = mix(0.013, 0.007, smoothstep(sw0, swGR, swGU))
  if (swGU <= swGR && abs(swGV) <= swGH) {
    let swRN = swGV / swGH
    let swRod = (0.46 - swRN * 0.36) * mix(0.58, sw1, swH * (sw1 + sin(u * 360 + swGV * 210)))
    swRod = swRod * mix(0.52, sw1, smoothstep(-swGR, swGR, u))
    if (abs(swRN) > 0.82) { swRod = 0.07 }
    light = swRod
    what = sw1
  }
  let swD1 = sqrt((swGU - swTX) * (swGU - swTX) + swGV * swGV)
  let swD2 = sqrt((swGU - swUX) * (swGU - swUX) + (swGV - swTY) * (swGV - swTY))
  let swD3 = sqrt((swGU - swUX) * (swGU - swUX) + (swGV + swTY) * (swGV + swTY))
  if (swD1 < swTR || swD2 < swUR || swD3 < swUR) {
    let swLX = swD2 < swD1 ? swGU - swUX : swGU - swTX
    let swLY = swD2 < swD1 ? swGV - swTY : swGV
    if (swD3 < swD1 && swD3 < swD2) { swLX = swGU - swUX }
    if (swD3 < swD1 && swD3 < swD2) { swLY = swGV + swTY }
    let swTL = max(0.08, min(0.88, 0.48 + (swLX / swTR) * 0.34 - (swLY / swTR) * 0.20))
    if (u < sw0) { swTL = swTL * 0.62 }
    if (min(swD1, min(swD2, swD3)) > 0.0044) { swTL = swTL * swH }
    light = swTL
    what = sw1
  }
  let swGW = mix(0.0080, 0.0066, smoothstep(swG0, swG1, v))
  if (v > swG0 && v <= swG1 && abs(u) <= swGW) {
    let swHN = u / swGW
    let swGrL = (0.44 + swHN * 0.30) * mix(0.32, 1.12, smoothstep(0.2, 0.8, swH * (sw1 + sin((v - swG0) * 630 + u * 260))))
    swGrL = swGrL * mix(0.5, sw1, smoothstep(swG0, 0.270, v)) * mix(sw1, 0.6, smoothstep(0.326, swG1, v))
    light = swGrL
    what = 2
  }
  let swPV = v - 0.35
  let swR = sqrt(u * u + swPV * swPV)
  if (swR <= swPR) {
    let swPL = sw0
    if (swR <= swCR) {
      swPL = 0.28 + (u / swPR) * 0.12 - (swPV / swPR) * 0.05
      if (abs(u) < swXW || abs(swPV) < swXW) { swPL = 0.06 }
    } else {
      swPL = 0.38 + (u / swPR) * 0.36 - (swPV / swPR) * 0.18 + 0.14 * sin(smoothstep(swCR, swPR, swR) * 3.1416)
      if (swR > 0.0158) { swPL = 0.07 }
      if (swR < 0.0123) { swPL = swPL * 0.45 }
      swPL = max(swPL, 0.06)
    }
    light = swPL
    what = sw1
  }
  return vec4(light, what, 0, 0)
}

// --- The clearing -----------------------------------------------------------------

// Boughs of the great dead tree: from, to (of the window's height, across from
// its right edge).
const BOUGHS = table([
  [0.03, 0.6, -0.08, 0.74], [-0.08, 0.74, -0.2, 0.8], [-0.2, 0.8, -0.33, 0.815], [-0.33, 0.815, -0.44, 0.885],
  [-0.44, 0.885, -0.6, 0.895], [-0.6, 0.895, -0.74, 0.865], [-0.74, 0.865, -0.86, 0.78],
  [-0.13, 0.765, -0.24, 0.9], [-0.24, 0.9, -0.29, 1.05], [-0.33, 0.815, -0.42, 0.93], [-0.42, 0.93, -0.44, 1.05],
  [-0.6, 0.895, -0.7, 0.99], [-0.7, 0.99, -0.84, 1.03], [-0.5, 0.89, -0.58, 0.8], [-0.58, 0.8, -0.59, 0.72],
  [-0.24, 0.9, -0.38, 0.955], [-0.38, 0.955, -0.55, 0.96], [-0.27, 0.81, -0.31, 0.735], [-0.7, 0.88, -0.82, 0.91],
  [-0.05, 0.71, -0.03, 0.9], [-0.03, 0.9, -0.09, 1.05], [-0.03, 0.62, -0.13, 0.6], [-0.13, 0.6, -0.18, 0.54],
])

// Boughs at (tx, y): depth into the wood (below 0), how thick it is there, and
// which way it lies.
const boughs = (tx: number, y: number, grow: number) => {
  const wx = tx + 0.016 * (noise(y * 14, tx * 14) - 0.5) + 0.03 * (noise(tx * 6, y * 5 + 4) - 0.5)
  const wy = y + 0.03 * (noise(tx * 9, y * 9 + 8) - 0.5) + 0.008 * (noise(tx * 40, y * 40) - 0.5)
  let d = 9
  let lie = 0
  let wide = 1
  for (let i = 0; i < 23; i++) {
    const l = BOUGHS.at(i)
    const thick = (i < 0.5 ? 0.032 : i < 1.5 ? 0.024 : i < 2.5 ? 0.019 : i < 3.5 ? 0.014 : i < 5.5 ? 0.009 : i > 6.5 && i < 8.5 ? 0.011 : 0.0042) * grow
    // The last piece of a bough runs out to a point
    const ends = i === 6 || i === 8 || i === 10 || i === 12 || i === 14 || i === 16 || i === 17 || i === 18 || i === 20 || i === 22
    const ex = l.z - l.x
    const ey = l.w - l.y
    const t = clamp(((wx - l.x) * ex + (wy - l.y) * ey) / (ex * ex + ey * ey), 0, 1)
    const f = length2(wx - l.x - ex * t, wy - l.y - ey * t) - thick * (ends ? 1 - 0.85 * t : 1)
    if (f < d) {
      d = f
      wide = thick
      lie = atan(l.w - l.y, l.z - l.x)
    }
  }
  return vec4(d, wide, lie, 0)
}

const manAt = () => size.x - clamp(size.y * 0.215, 170, 470)
const SEAT = 0.455 // how high he sits, of the window's height

const gladePass = buffer({ size: [640, 400], once: true }, p => {
  const px = (p.cell.x + 0.5) * cell()
  const y = ((p.cell.y + 0.5) * cell()) / size.y
  const wide = px / size.y
  const x = (px - manAt()) / size.y
  let id = SKY
  let warm = 0
  // Dusk: torn cloud, violet where the last light comes through
  const cloud = rough(wide * 1.7 + 0.6 * y, y * 4.6 + 0.3 * wide)
  const torn = smoothstep(0.38, 0.72, cloud)
  const band = exp(-(y - 0.56) * (y - 0.56) * 26)
  let cold = 0.05 + 0.05 * torn + 0.06 * band
  let red = 0.028 + 0.04 * torn + 0.05 * band * (0.6 + 0.7 * cloud)

  // Firs, three rows deep, the far ones pale with mist; they stand in groups
  for (let j = 0; j < 3; j++) {
    const step = 0.052 + 0.036 * j
    const one = floor(wide / step)
    for (let k = -2; k < 3; k++) {
      const n = one + k
      const s = hash2(n, j * 5 + 2)
      const group = smoothstep(0.3, 0.68, noise(n * step * 3.1 + j * 7.3, j * 3 + 1))
      const h = (0.055 + 0.09 * s + 0.03 * j) * (0.25 + 1.9 * group)
      const top = 0.49 - 0.008 * j + h
      const down = (top - y) / h
      const ox = wide - (n + 0.3 + 0.4 * hash2(n, j + 7)) * step
      if (down > 0 && down < 1.4) {
        const tiers = 6 + 26 * h
        const side = ox > 0 ? 1 : 2
        const tier = fract(down * tiers + 0.45 * hash2(n, side))
        const reach = h * 0.25 * pow(down, 0.85) * (0.5 + 0.5 * tier) * (0.7 + 0.55 * hash2(floor(down * tiers), n + side * 3)) + 0.0012
        const ragged = 0.007 * (noise(px * 0.23, y * 260) - 0.45)
        if (abs(ox) < reach + ragged) {
          const frost = smoothstep(0.5, 0.95, tier) * smoothstep(0.3, 1, abs(ox) / reach) * noise(px * 0.3, y * 200)
          const mist = exp(-max(0, y - 0.47) * 13)
          cold = 0.045 - 0.016 * j + 0.05 * frost + (0.05 - 0.012 * j) * mist
          red = 0.022 - 0.008 * j + 0.016 * mist
          id = HAIR
        }
      }
    }
  }

  // The field, and the bank he sits on
  const field = 0.485 + 0.01 * sin(wide * 4) + 0.016 * noise(wide * 4, 2)
  // The bank: a long back of snow under him, falling away to the left
  const bank = 0.37 + 0.07 * exp(-pow(abs(x - 0.03) / 0.33, 4)) + 0.02 * noise(wide * 9, 6) + 0.045 * (noise(wide * 3.3, 14) - 0.5) + 0.03 * smoothstep(0.1, 0.35, x) - 0.13 * smoothstep(-0.25, -0.75, x)
  if (y < field) {
    id = SNOW
    const isNear = y < bank ? 1 : 0
    // Wind has laid it in long soft folds, lit where they turn to the right
    const warp = 0.12 * noise(wide * 3, y * 5)
    const deep = isNear > 0.5 ? 3.4 : 5
    const fx = wide * deep + warp
    const fy = y * deep * 3 - wide * 1.1 + warp * 3
    const lump = noise(fx, fy) * 0.7 + noise(fx * 2.4 + 5, fy * 2.2) * 0.3
    const lean = lump - noise(fx - 0.1, fy - 0.2) * 0.7 - noise(fx * 2.4 + 4.76, fy * 2.2 - 0.44) * 0.3
    const grit = noise(px * 0.23, y * 300)
    const ox = (x - 0.05) / 0.3
    const oy = (y - 0.3) / 0.15
    const pool = exp(-(ox * ox + oy * oy) * 0.8)
    const low = exp(-((x - 0.02) * (x - 0.02) * 4 + (y - 0.13) * (y - 0.13) * 42))
    cold = 0.075 + 0.05 * smoothstep(field - 0.16, field, y) + 0.06 * lump
    cold = cold + isNear * (0.5 * pool + 0.2 * low) * (0.5 + 0.8 * lump) * (0.88 + 0.2 * grit)
    cold = cold * clamp(1 + 3.6 * lean, 0.4, 1.6)
    // A crisp lip to the bank, and blue shade behind it
    cold = cold + isNear * (0.05 + 0.2 * pool) * smoothstep(0.012, 0, bank - y)
    cold = cold * (isNear > 0.5 ? 1 : 0.6 + 0.4 * smoothstep(0, 0.045, y - bank))
    red = 0.012 * (1 - isNear)
    // A second fold, nearer, in shade
    const front = 0.115 + 0.05 * noise(wide * 2.6, 9) + 0.05 * smoothstep(0.2, -0.6, x)
    if (y < front) {
      cold = (0.05 + 0.07 * lump + 0.13 * low) * clamp(1 + 2.2 * lean, 0.5, 1.4) + 0.12 * (0.3 + low) * smoothstep(0.01, 0, front - y)
    }
    // Rocks come through where the bank is steep, snow on their heads
    for (let i = 0; i < 7; i++) {
      const s = hash2(i, 41)
      const rx = x - (i < 0.5 ? -0.15 : i < 1.5 ? 0.225 : i < 2.5 ? -0.33 : i < 3.5 ? 0.43 : i < 4.5 ? 0.3 : i < 5.5 ? -0.62 : -0.95)
      const ry = y - (i < 0.5 ? 0.225 : i < 1.5 ? 0.265 : i < 2.5 ? 0.255 : i < 3.5 ? 0.165 : i < 4.5 ? 0.17 : i < 5.5 ? 0.2 : 0.16)
      const w = 0.035 + 0.035 * s
      const ang = atan(ry * 1.8, rx)
      const bump = 0.78 + 0.35 * noise(ang * 1.7 + 9, i * 3) + 0.12 * noise(ang * 6 + 20, i)
      const k = length2(rx / w, (ry * 1.8) / w) / bump
      if (k < 1) {
        // Broken faces, each with its own light
        const face = noise(floor(rx * 90 + ry * 60 + 3 * noise(rx * 60, ry * 60)) * 1.7, floor(ry * 80 - rx * 30) * 2.3 + i)
        const cap = smoothstep(0, 0.28, ry / w + 0.35 * noise(rx * 70, i) - 0.05)
        const stone = (0.045 + 0.26 * face * (0.4 + pool)) * (0.6 + 0.6 * smoothstep(-0.4, 0.4, rx / w))
        cold = mix(stone, cold * 1.12 + 0.03, cap)
      } else if (k < 1.5 && ry < 0.005) {
        cold = cold * (0.55 + 0.9 * (k - 1))
      }
    }
    // His legs' shade on the snow
    const shade = min(flat(x, y, -0.07, 0.36, -0.035, 0.09), flat(x, y, 0.135, 0.42, 0.15, 0.19))
    cold = cold * (0.5 + 0.5 * smoothstep(0.012, 0.05, shade))
  }

  // Old stones, and one grave that somebody still tends
  for (let i = 0; i < 5; i++) {
    const gx = wide - (0.33 + 0.19 * i + 0.05 * hash2(i, 3))
    const h = 0.05 + 0.03 * hash2(i, 8)
    const w = 0.016 + 0.008 * hash2(i, 5)
    const top = 0.455 + h - 1.2 * gx * gx / w * 0.4
    if (abs(gx + 0.1 * (y - 0.46)) < w && y > 0.45 && y < top) {
      cold = y > top - 0.006 ? 0.16 : 0.022
      red = 0.004
      id = IRON
    }
  }
  const gx = (wide - 0.415) / 0.1
  const gy = (y - 0.335) / 0.1
  warm = exp(-(gx * gx * 0.42 + (gy - 0.1) * (gy - 0.1) * 1.5)) * (y < field ? 0.42 : 0.12)
  const arm = min(max(abs(gx) - 0.1, abs(gy - 1.05) - 0.95), max(abs(gx) - 0.42, abs(gy - 1.42) - 0.09))
  const ringed = abs(length2(gx, gy - 1.42) - 0.27) - 0.055
  const foot = min(max(abs(gx) - 0.42, abs(gy - 0.08) - 0.16), max(abs(gx) - 0.27, abs(gy - 0.32) - 0.1))
  const cross = min(min(arm, ringed), foot) + 0.03 * (rough(gx * 9, gy * 9) - 0.5)
  if (cross < 0) {
    id = IRON
    const worn = rough(gx * 12, gy * 12)
    const snow = smoothstep(0.045, 0.02, 0 - min(cross, 0)) * (noise(gx * 6, 3) > 0.3 ? 1 : 0) * step(0.02, min(min(arm, ringed), foot) - min(min(max(abs(gx) - 0.1, abs(gy + 0.05 - 1.05) - 0.95), max(abs(gx) - 0.42, abs(gy + 0.05 - 1.42) - 0.09)), 9) + 0.03)
    cold = 0.02 + 0.09 * worn * smoothstep(-0.14, 0, cross) + 0.2 * snow
    red = 0.004
    warm = 0.55 * worn * exp(-max(0, gy - 0.1) * 1.9) * (0.35 + 0.65 * smoothstep(-0.12, 0, cross))
  }
  for (let i = 0; i < 6; i++) {
    const cx = gx - (i < 2.5 ? -0.78 + 0.17 * i : 0.52 + 0.17 * (i - 3))
    const tall = 0.12 + 0.24 * hash2(i, 5)
    const base = -0.2 + 0.08 * hash2(i, 9)
    if (abs(cx) < 0.055 && gy > base && gy < base + tall) {
      id = SKIN
      cold = 0.05
      red = 0
      warm = 0.3 + 0.5 * smoothstep(base, base + tall, gy)
    }
  }

  // His sword, driven into the snow
  const ax = x + 0.235
  const ay = y - 0.12
  const su = ax * 0.9678 + ay * 0.2516
  const sv = ay * 0.9678 - ax * 0.2516
  // The snow has drifted up around the blade
  if (sv > 0.002 + 0.012 * noise(su * 90, 4) && sv < 0.4 && abs(su) < 0.08) {
    const hit = sword(su, sv)
    if (hit.y > 0.5) {
      id = hit.y > 1.5 ? CLOTH : IRON
      cold = clamp(hit.x, 0, 0.95)
      red = 0.004
      warm = 0
    }
  }

  // The tree he sits under
  const tx = (px - size.x) / size.y
  const trunk = abs(tx - 0.016 + 0.018 * sin(y * 8) + 0.012 * (noise(y * 22, 1) - 0.5)) - 0.043 - 0.035 * exp(-max(0, y - 0.3) * 16)
  const b = tx > -0.95 ? boughs(tx, y, 1) : vec4(9, 1, 0, 0)
  const isTrunk = trunk < b.x && y > 0.285 + 0.03 * noise(tx * 30, 3) - 0.35 * max(0, tx + 0.06)
  // Its roots, over the snow and into it
  const crook = 0.014 * (noise(tx * 26, 5) - 0.5)
  const root = min(
    min(flat(tx, y + crook, -0.05, 0.335, -0.13, 0.355) - 0.013, flat(tx, y + crook, -0.13, 0.355, -0.1, 0.31) - 0.009),
    min(flat(tx, y + crook, -0.03, 0.3, -0.085, 0.25) - 0.012, flat(tx, y + crook, -0.085, 0.25, -0.1, 0.17) - 0.007),
  )
  const isRoot = root < 0 && !isTrunk
  const wood = isTrunk ? trunk : isRoot ? root : b.x
  if (wood < 0) {
    id = HAIR
    const s = isTrunk ? tx * 60 + 2 * noise(tx * 30, y * 9) : (tx * sin(b.z) - y * cos(b.z)) * 130
    const run = isTrunk ? y * 16 : (tx * cos(b.z) + y * sin(b.z)) * 24
    const bark = noise(s, run) * 0.6 + noise(s * 2.4, run * 1.8) * 0.4
    const round = clamp(0 - wood / (isTrunk ? 0.05 : isRoot ? 0.011 : b.y), 0, 1)
    cold = 0.008 + 0.06 * bark * bark * (1 - 0.5 * round) + 0.12 * smoothstep(0.35, 0.05, round) * smoothstep(0.45, 0.75, bark)
    // Light from the snow reaches the foot of it
    cold = cold + 0.12 * bark * bark * smoothstep(0.62, 0.3, y) * smoothstep(0.2, -0.1, tx + 0.1)
    cold = cold + (isRoot ? 0.16 * smoothstep(0.7, 0.2, round) * bark : 0)
    red = 0.004
  }

  // Dry stalks close by, bent over by the frost
  for (let i = 0; i < 46; i++) {
    const s = hash2(i + 1, 23)
    const s2 = hash2(i + 5, 28)
    const s3 = hash2(i + 9, 31)
    const root = i < 26 ? size.x / size.y + 0.03 - s * 0.36 : 0.26 + (s * 0.4)
    const rise = 0.07 + 0.2 * s3
    const t = (y + 0.015) / rise
    if (t > 0 && t < 1) {
      const bend = (s2 - 0.55) * 0.34 * t * t + (s - 0.5) * 0.05 * t
      const off = abs(wide - root - bend * (0.6 + s3)) * size.y / cell()
      const twig = fract(t * 3.2 + s) * 0.03
      const off2 = abs(wide - root - bend * (0.6 + s3) - (s2 > 0.5 ? twig : 0 - twig)) * size.y / cell()
      if (off < 0.62 || (off2 < 0.5 && t > 0.45 && t < 0.93)) {
        id = SNOW
        cold = (0.08 + 0.5 * s2 * t) * (0.6 + 0.6 * exp(-x * x * 9))
        red = 0
        warm = 0
      }
    }
  }
  return pack(cold, red, id, warm)
})

// --- What moves --------------------------------------------------------------------

// Cold light as night shows it: ink blue, then steel, then white
const tone = (k: number, lane: number) =>
  lane < 0.5 ? k * 0.45 + 0.33 * k * k : lane < 1.5 ? k * 0.66 + 0.22 * k * k : k * 1.24 - 0.24 * k * k + 0.012

const eye = (x: number, y: number, wide: number, look: number, shut: number) => {
  const a = x / wide
  const lid = 1 - a * a
  const top = 0.056 * lid * (1 - shut) + 0.004
  const low = 0.05 * lid * (1 - shut)
  if (abs(a) > 1 || y > top + 0.022 || y < 0 - low - 0.006) return vec4(0)
  if (y > top || y < 0 - low || shut > 0.93) return vec4(0.02, 0.004, 0.008, 0.85)
  const ix = (x - look) / 0.064
  const iy = (y - 0.008) / 0.066
  const iris = length2(ix, iy)
  // The window of light on the wet ball, and the lid's shade over its top
  if (length2(ix + 0.42, iy - 0.42) < 0.24) return vec4(1, 0.93, 0.8, 1)
  const lidded = 0.45 + 0.55 * smoothstep(0, 0.034, top - y)
  const turn = atan(iy, ix)
  const spoke = noise(turn * 5 + 20, iris * 2)
  if (iris < 0.42) return vec4(0.03, 0.006, 0.004, 1)
  if (iris < 1) {
    // Lit from below, as embers are
    const heat = (0.45 + 0.75 * smoothstep(0.5, -0.9, iy) + 0.25 * spoke) * smoothstep(1.02, 0.82, iris)
    return vec4(min(1, 0.35 + heat) * lidded, (0.1 + 0.6 * heat * heat) * lidded, (0.03 + 0.3 * heat * heat * heat) * lidded, 1)
  }
  const veins = smoothstep(0.1, 0, abs(noise(x * 46, y * 30) - 0.5)) * abs(a)
  const ball = (0.13 + 0.26 * lid) * lidded
  return vec4(ball * (1 + 0.5 * veins), ball * 0.42 * (1 - 0.7 * veins), ball * 0.4 * (1 - 0.7 * veins), 1)
}

const paint = buffer({ size: [640, 400] }, p => {
  const now = mod(time, LOOP)
  const beat = now / LOOP
  const one = cell()
  const x = (p.cell.x + 0.5) * one
  const y = (p.cell.y + 0.5) * one
  const high = size.y

  // Which shot this cell is in: a slash crosses the window, and the strokes
  // turn as it goes by
  const late = (0.72 * ((size.x - x) / size.x) + 0.28 * hash2(p.cell.x, p.cell.y)) * TURN
  const shot = now < FIRST + late ? (now < late && time > LOOP ? 2 : 0) : now < SECOND + late ? 1 : 2
  const since = time < 2 ? 9 : min(abs(now - late), min(abs(now - FIRST - late), abs(now - SECOND - late)))

  // The heart beats twice, then rests
  const throb = fract(beat * 35)
  const pulse = 0.68 + 0.32 * (exp(-(throb - 0.12) * (throb - 0.12) * 190) + 0.7 * exp(-(throb - 0.36) * (throb - 0.36) * 190))
  const breath = sin(TAU * beat * 9)

  let s = vec4(0)
  let id = NONE
  let warm = 0
  // Light with a color of its own, laid over the rest
  let r = 0
  let g = 0
  let b = 0
  let keep = 1

  if (shot < 0.5) {
    s = gladePass.at(p.cell)
    id = what(s.z)
    const flick = 0.82 + 0.1 * sin(TAU * beat * 71) + 0.08 * sin(TAU * beat * 113 + x * 0.01)
    warm = s.w * s.w * flick
    // Flames over the candles
    const gx = (x / high - 0.415) / 0.1
    const gy = (y / high - 0.335) / 0.1
    if (abs(gx) < 1.2 && abs(gy) < 0.8) {
      for (let i = 0; i < 6; i++) {
        const cx = gx - (i < 2.5 ? -0.78 + 0.17 * i : 0.52 + 0.17 * (i - 3))
        const tip = -0.2 + 0.08 * hash2(i, 9) + 0.12 + 0.24 * hash2(i, 5)
        const fy = (gy - tip - 0.02) / 0.15
        const fx = (cx - 0.02 * sin(TAU * beat * (40 + 7 * i)) * fy) / 0.05
        if (fy > 0 && fy < 1 && abs(fx) < 1.1 * sqrt(fy) * (1 - fy) * 2.2) {
          r = 1
          g = 0.78 - 0.3 * fy
          b = 0.35 - 0.2 * fy
          keep = 0
        }
      }
    }
    // The knight breathes: his chest and head rise by less than a cell
    const unit = (high * BODY) / one
    const ox = p.cell.x - floor(manAt() / one) + 108
    const oy = p.cell.y - floor((high * SEAT) / one) + 175
    const v = (oy - 175) / unit
    const u = (ox - 108) / unit
    if (ox > 0 && ox < 230 && oy > 0 && oy < 330) {
      const lift = 0.5 * breath * smoothstep(0.3, 1.8, v)
      const there = bodyPass.at(vec2(ox, floor(oy - lift + 0.5)))
      if (there.z > 0.09) {
        s = there
        id = what(s.z)
        warm = 0
        r = 0
        g = 0
        b = 0
        keep = 1
      }
    }
    const lift = (0.5 * breath) / unit
    // His eyes, and the heart in his hand
    const shut = smoothstep(0.012, 0.004, abs(fract(beat * 5) - 0.6))
    const f = headAt(u, v - lift)
    const e1 = length2((f.x - EYE3X - 0.01) / 1.5, f.y - EYE3Y)
    const e2 = length2((f.x - EYE4X) / 1.2, f.y - EYE4Y)
    const spark = max(smoothstep(0.075, 0.025, e1), 0.85 * smoothstep(0.065, 0.02, e2)) * (1 - shut)
    r = r + spark
    g = g + 0.8 * spark * spark
    b = b + 0.55 * spark * spark
    const hx = u - PALMX + 0.05
    const hy = v - PALMY - 0.1
    const far = length2(hx, hy * 0.95)
    const ember = smoothstep(0.15, 0.02, length2(hx * 0.95, hy * 1.45))
    r = r + pulse * (0.5 * ember + 0.17 * exp(-far * 3))
    g = g + pulse * (0.2 * ember * ember + 0.014 * exp(-far * 3))
    b = b + pulse * (0.14 * ember * ember + 0.02 * exp(-far * 3))
  } else if (shot < 1.5) {
    const t = now - FIRST
    // Trodden earth, and snow in the light below him
    const lump = rough(x / 170, y / 120)
    const ax = (x - size.x + 40) / high
    const ay = y / high
    const spill = smoothstep(0.42, 0.02, length2(ax * 0.9, ay + 0.06) + 0.12 * (lump - 0.5))
    s = pack(0.03 + 0.07 * lump * lump + 0.5 * spill * (0.25 + 0.5 * lump + 0.65 * rough(x / 26, y / 13)) * (0.8 + 0.4 * hash2(p.cell.x, p.cell.y)), 0.004, spill > 0.12 ? SNOW : SKY, 0)
    id = what(s.z)
    // Behind it, far off and out of focus, the grave with its candles
    const zoom = 0.62
    const bx = (x / high) * zoom + 0.1
    const by = ay * zoom + 0.16
    const wide = smoothstep(0.98 * (size.x / high), 0.35 * (size.x / high), x / high)
    let hazeCold = 0
    let hazeRed = 0
    let hazeWarm = 0
    for (let i = 0; i < 6; i++) {
      const turn = i * 1.047 + 0.4
      const reach = i < 2.5 ? 0.007 : 0.013
const blur = gladePass.sample(vec2(((bx + cos(turn) * reach) * high) / one / GRID_W, ((by + sin(turn) * reach) * high) / one / GRID_H))
      hazeCold = hazeCold + blur.x * 0.1667
      hazeRed = hazeRed + blur.y * 0.1667
      hazeWarm = hazeWarm + blur.w * 0.1667
    }
    s = vec4(mix(s.x, hazeCold * 0.9, wide), mix(s.y, hazeRed * 0.9, wide), s.z, 0)
    warm = 0.8 * hazeWarm * hazeWarm * wide * (0.85 + 0.15 * sin(TAU * beat * 71))
    for (let i = 0; i < 6; i++) {
      // Flames, blurred into discs
      const cx = 0.415 + 0.1 * (i < 2.5 ? -0.78 + 0.17 * i : 0.52 + 0.17 * (i - 3))
      const cy = 0.335 + 0.1 * (-0.06 + 0.08 * hash2(i, 9) + 0.24 * hash2(i, 5))
      const off = length2(bx - cx, by - cy)
      const flick = 0.8 + 0.12 * sin(TAU * beat * (53 + 9 * i)) + 0.08 * sin(TAU * beat * 113 + i)
      warm = warm + wide * flick * (0.55 * smoothstep(0.0125, 0.0095, off) + 0.25 * smoothstep(0.003, 0, abs(off - 0.0105)))
    }
    const midX = size.x - clamp(high * 0.35, 270, 740)
    const midY = high * 0.47 + 2.2 * breath
    const unit = high * HAND
    const cx = floor((x - midX) / one + 220)
    const cy = floor((y - midY) / one + 190)
    const u = (x - midX) / unit
    const v = (y - midY) / unit
    const open = smoothstep(1.4, 5.4, t)
    if (cx > 0 && cx < 399 && cy > 0 && cy < 399) {
      let there = handPass.at(vec2(cx, cy))
      if (abs(there.z * 8 - GLASS - 0.5) < 0.2) {
        // The heart itself swells with each beat, under still glass
        const swell = 1 - 0.09 * (pulse - 0.68)
        const inner = handPass.at(vec2(floor(220 + (cx - 220) * swell + 0.5), floor(190 + (cy - 190) * swell + 0.5)))
        there = vec4(there.x, inner.y, there.z, inner.w)
      }
      if (there.z > 0.09) {
        s = there
        id = what(s.z)
        warm = 0
      }
    }
    const far = length2(u, v)
    const halo = pulse * (0.13 * exp(-far * 1.1) + 0.2 * exp(-far * far * 3)) * (0.35 + 0.65 * open)
    r = halo
    g = halo * 0.08
    b = halo * 0.1
    // The gauntlet draws back, down and to the right
    const gx = u - 0.18 - 3.35 * open
    const gy = v + 0.32 + 1.75 * open * open - 0.02 * breath
    const lean = 0.16 - 0.75 * open
    const k = (HAND / GLOVE) * unit * (GLOVE / HAND) / (high * GLOVE)
    const qx = (gx * cos(lean) + gy * sin(lean)) * k * ((high * GLOVE) / one) + 110
    const qy = (gy * cos(lean) - gx * sin(lean)) * k * ((high * GLOVE) / one) + 210
    if (qx > 1 && qx < 219 && qy > 1 && qy < 399) {
      const there = glovePass.at(vec2(floor(qx), floor(qy)))
      if (there.z > 0.09) {
        const soft = glovePass.sample(vec2(qx / 220, qy / 400))
        const near = 1.5 * exp(-far * 0.75) * (0.25 + 0.75 * open)
        s = vec4(soft.x, soft.y * sqrt(near), there.z, 0)
        id = IRON
        warm = 0
        r = r * 0.3
        g = 0
        b = 0
      }
    }
  } else {
    const t = now - SECOND
    const tx = (x - size.x) / high
    const lump = rough(x / 210, y / 160)
    s = pack(0.03 + 0.045 * lump, 0.016 + 0.03 * lump, SKY, 0)
    const wood = boughs(tx * 0.62 - 0.02, (y / high) * 0.62 + 0.36 + 0.002 * sin(TAU * beat * 5 + tx * 3), 0.8)
    if (wood.x < 0.002) {
      s = pack(0.004 + 0.02 * smoothstep(-0.004, 0.002, wood.x) * lump, 0.004, HAIR, 0)
    }
    id = what(s.z)
    const midX = size.x - clamp(high * 0.27, 210, 600)
    const midY = high * 0.625 + 2 * breath
    const unit = high * FACE
    const u = (x - midX) / unit
    const v = (y - midY) / unit
    // Loose ends of the hair stir
    const stir = 1.3 * sin(TAU * beat * 6 + v * 3) * smoothstep(-0.7, -1.6, v) * smoothstep(0.5, 0.9, abs(u))
    const cx = floor((x - midX) / one + 200 + stir)
    const cy = floor((y - midY) / one + 228)
    if (cx > 0 && cx < 399 && cy > 0 && cy < 399) {
      const there = facePass.at(vec2(cx, cy))
      if (there.z > 0.09) {
        s = there
        id = what(s.z)
      }
    }
    const blink = max(smoothstep(0.24, 0.05, abs(t - 1.7)), smoothstep(0.24, 0.05, abs(t - 8.4)))
    const look = 0.026 * smoothstep(4.2, 4.8, t) * (1 - smoothstep(6.8, 7.3, t)) - 0.012
    const e1 = eye((u - EYE3X) * 0.995 + (v - EYE3Y) * 0.1, v - EYE3Y - 0.1 * (u - EYE3X), 0.17, look, blink)
    const e2 = eye((u - EYE4X) * 0.995 + (v - EYE4Y) * 0.1, v - EYE4Y - 0.1 * (u - EYE4X), 0.125, look * 0.8, blink)
    const e = e1.w > e2.w ? e1 : e2
    if (id === SKIN && e.w > 0) {
      keep = 1 - e.w
      r = e.x * e.w * (0.85 + 0.15 * pulse)
      g = e.y * e.w
      b = e.z * e.w
    }
    const near = min(length2((u - EYE3X) * 0.8, v - EYE3Y), length2(u - EYE4X, v - EYE4Y) * 1.2)
    r = r + 0.1 * exp(-near * near * 40) * (1 - blink)
    g = g + 0.022 * exp(-near * near * 40) * (1 - blink)
    // The heart's light spills between thumb and fingers
    const hx = u - 0.12
    const hy = v + 1.42
    const leak = exp(-(hx * hx * 5 + hy * hy * 7)) * pulse
    r = r + 0.75 * leak
    g = g + 0.06 * leak
    b = b + 0.07 * leak
    const fx = floor((x - midX + 0.42 * unit) / one + 150)
    const fy = floor((y - midY + 1.82 * unit - 1.5 * breath) / one + 175)
    // One chain hangs behind the iron, one before it
    const c1 = links(v * 1.3 + 9, (u + 0.86 - 0.05 * sin(v * 2.5 + 1) - 0.012 * sin(TAU * beat * 7 + v * 2)) * 1.3)
    const c2 = links(v * 1.3 + 9.04, (u - 0.1 - 0.09 * sin(v * 1.9 + 3.2) - 0.012 * sin(TAU * beat * 7 + 1 + v * 2)) * 1.3)
    if (c1.x < 0 && v < -1.72) {
      s = pack(0.03 + 0.42 * pow(sqrt(max(0, 1 - c1.y * c1.y)), 3) * (0.5 + 0.6 * lump), 0, IRON, 0)
      id = IRON
    }
    if (fx > 0 && fx < 329 && fy > 0 && fy < 329) {
      const there = fistPass.at(vec2(fx, fy))
      if (there.z > 0.09) {
        s = there
        id = IRON
        keep = 1
        r = 0.12 * leak
        g = 0
        b = 0
      }
    }
    if (c2.x < 0 && v < -1.3) {
      s = pack(0.02 + 0.4 * pow(sqrt(max(0, 1 - c2.y * c2.y)), 4) * (0.25 + 1.1 * noise(v * 21, u * 40)), 0.5 * exp((v + 1.3) * 3) * max(0, 0.3 - c2.y), IRON, 0)
      id = IRON
      keep = 1
    }
  }

  const k = pow(s.x, 1.62)
  const h = s.y * s.y * (id === GLASS ? 0.3 + pulse : id === SKY ? 0.8 : pulse) * 1.15
  r = r + keep * (tone(k, 0) + h + warm)
  g = g + keep * (tone(k, 1) + h * 0.11 + 0.32 * h * h + warm * 0.55)
  b = b + keep * (tone(k, 2) + h * 0.12 + 0.25 * h * h + warm * 0.16)
  let kind = id

  // Snow falls through every shot, larger in the close ones
  for (let i = 0; i < 40; i++) {
    const s1 = hash2(i + 1, 3)
    const s2 = hash2(i + 5, 8)
    const go = fract(s2 - beat * (2 + floor(s1 * 4)))
    const fx = s1 * (size.x + 60) - 30 + 30 * sin(TAU * (beat * (2 + floor(s2 * 4)) + s1)) - 60 * (1 - go)
    const fy = go * (high + 30) - 15
    const big = shot > 0.5 && i < 12 ? 5.2 : i < 26 ? 2.6 : 1.6
    const off = length2(x - fx, y - fy)
    if (off < big) {
      const lit = (0.35 + 0.4 * s2) * smoothstep(big, big * 0.4, off)
      r = mix(r, 0.75, lit)
      g = mix(g, 0.84, lit)
      b = mix(b, 1, lit)
      kind = NONE
    }
  }

  // The edge of the slash
  if (since < 0.022) {
    r = r * 0.4 + 0.42
    g = g * 0.4 + 0.2
    b = b * 0.4 + 0.26
  }
  return vec4(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), (kind + 0.5) / 8)
})

// The same picture out of focus, and wider still for the bloom.
const soft = buffer({ size: [320, 200] }, p => {
  const cx = (p.cell.x + 0.5) / 320
  const cy = (p.cell.y + 0.5) / 200
  let r = 0
  let g = 0
  let b = 0
  let all = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const w = (3 - abs(i - 2)) * (3 - abs(j - 2))
      const s = paint.sample(vec2(cx + ((i - 2) * 1.1) / GRID_W, cy + ((j - 2) * 1.1) / GRID_H))
      r = r + s.x * w
      g = g + s.y * w
      b = b + s.z * w
      all = all + w
    }
  }
  return vec4(r / all, g / all, b / all, 1)
})
const glow = buffer({ size: [128, 80] }, p => {
  const cx = (p.cell.x + 0.5) / 128
  const cy = (p.cell.y + 0.5) / 80
  let r = 0
  let g = 0
  let b = 0
  let all = 0
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 7; j++) {
      const w = (4 - abs(i - 3)) * (4 - abs(j - 3))
      const s = soft.sample(vec2(cx + ((i - 3) * 5) / GRID_W, cy + ((j - 3) * 5) / GRID_H))
      const over = smoothstep(0.3, 0.9, s.y * 0.5 + s.x * 0.5)
      r = r + s.x * over * w
      g = g + s.y * over * w
      b = b + s.z * over * w
      all = all + w
    }
  }
  return vec4(r / all, g / all, b / all, 1)
})

// Each cell's stroke: angle, half length, half width.
const stroke = buffer({ size: [640, 400], filter: 'nearest' }, p => {
  const here = paint.at(p.cell)
  const lum = here.x * 0.35 + here.y * 0.5 + here.z * 0.15
  const left = soft.sample(vec2((p.cell.x - 1) / GRID_W, (p.cell.y + 0.5) / GRID_H))
  const right = soft.sample(vec2((p.cell.x + 2) / GRID_W, (p.cell.y + 0.5) / GRID_H))
  const low = soft.sample(vec2((p.cell.x + 0.5) / GRID_W, (p.cell.y - 1) / GRID_H))
  const high = soft.sample(vec2((p.cell.x + 0.5) / GRID_W, (p.cell.y + 2) / GRID_H))
  const gx = right.y + right.x - left.y - left.x
  const gy = high.y + high.x - low.y - low.x
  const slope = sqrt(gx * gx + gy * gy)
  // Strokes run along the edges of things; elsewhere they lie flat
  const kind = what(here.w)
  const still = kind === HAIR ? 0.5 : 0
  const lie = slope > 0.05 + 0.1 * lum ? fract(atan(gx, 0 - gy) / 3.14159 + 1) : still
  const full = smoothstep(0.02, 0.5, lum)
  return vec4(lie, mix(0.34, 0.2, full), mix(0.3, 0.44, full), 0)
})

const strokes = picture(p => {
  const one = cell()
  const cx = p.point.x / one
  const cy = p.point.y / one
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
  const d = sqrt(a * a + w * w) - s.z
  const edge = 0.05 + (0.6 * p.px) / one
  const cover = 1 - smoothstep(0 - edge, edge, d)

  // Quieter behind the words, darker towards the corners
  const vx = p.point.x / size.x
  const vy = p.point.y / size.y
  const left = composer.x * size.x
  const right = composer.z * size.x
  const inside = smoothstep(left - 90, left + 40, p.point.x) * (1 - smoothstep(right - 40, right + 90, p.point.x))
  const corner = 1 - 0.28 * smoothstep(0.35, 1, (vx - 0.4) * (vx - 0.4) * 1.6 + (vy - 0.75) * (vy - 0.75) * 1.1)
  const level = LIGHT * corner * mix(1, BEHIND_TEXT, inside)
  return vec4(
    clamp((mix(under.x * 0.5, ink.x * 1.12 + 0.006, cover) + bloom.x * 0.26) * level, 0, 1),
    clamp((mix(under.y * 0.5, ink.y * 1.12 + 0.006, cover) + bloom.y * 0.26) * level, 0, 1),
    clamp((mix(under.z * 0.5, ink.z * 1.12 + 0.01, cover) + bloom.z * 0.28) * level, 0, 1),
    1,
  )
})

export default shader({ fps: 30, passes: [gladePass, facePass, bodyPass, handPass, glovePass, fistPass, paint, soft, glow, stroke, strokes] })

