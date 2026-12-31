import type { ClientModule } from 'claude-code'

// The pad above the message box: a click gives it the keys, W A S D or the
// arrows walk, the space bar cuts. It keeps count of where the ronin should be
// and tells the backdrop only where he is headed, about once a second.

type Spot = { x: number; y: number; cut: number }
type Run = Spot & {
  toX: number
  toY: number
  dx: number
  dy: number
  now: number
  last: number
  repeats: number
  isHeld: boolean
}

const PACE = 4 // steps a second, as in ronin.ts
const TICK = 50
const KEYS: Record<string, readonly [number, number]> = {
  w: [0, 1], ц: [0, 1], up: [0, 1],
  s: [0, -1], ы: [0, -1], down: [0, -1],
  a: [-1, 0], ф: [-1, 0], left: [-1, 0],
  d: [1, 0], в: [1, 0], right: [1, 0],
}
const PADS = ['◀', '▲', '▼', '▶', '⚔'] as const
const PAD_KEYS = ['a', 'w', 's', 'd'] as const
const PAD_WIDTH = 4

const wrap = (n: number) => ((Math.round(n) % 1024) + 1024) % 1024

const Walk: ClientModule<Spot, Run> = (props, surface) => {
  const { Box, Text } = surface.elements

  if (surface.state === undefined) {
    const run: Run = { ...props, toX: props.x, toY: props.y, dx: 0, dy: 0, now: 0, last: 0, repeats: 0, isHeld: false }
    const tell = () => surface.post({ x: wrap(run.toX), y: wrap(run.toY), cut: run.cut })
    const head = (steps: number) => {
      run.toX = run.x + run.dx * steps
      run.toY = run.y + run.dy * steps
      tell()
    }
    const start = (key: string) => {
      const way = KEYS[key]
      if (way === undefined) {
        return
      }
      const isSame = way[0] === run.dx && way[1] === run.dy
      run.repeats = isSame ? run.repeats + 1 : 0
      run.last = run.now
      if (!isSame) {
        run.dx = way[0]
        run.dy = way[1]
        head(6)
      }
    }
    const slash = () => {
      run.cut = (run.cut + 1) % 8
      tell()
    }

    surface.onKey(event => {
      const key = event.key.toLowerCase()
      if (key === 'space' || key === ' ') {
        slash()
      } else {
        start(key)
      }
    })
    surface.onPointer(event => {
      if (event.type === 'down') {
        const pad = Math.floor(event.x / PAD_WIDTH)
        const key = PAD_KEYS[pad]
        if (key !== undefined) {
          run.isHeld = true
          start(key)
        } else if (pad === 4) {
          slash()
        }
      } else if (event.type === 'up') {
        run.isHeld = false
      }
    })
    surface.every(TICK, () => {
      run.now += TICK
      const ox = run.toX - run.x
      const oy = run.toY - run.y
      const far = Math.hypot(ox, oy)
      const pace = Math.min(far, (PACE * TICK) / 1000)
      if (far > 0) {
        run.x += (ox / far) * pace
        run.y += (oy / far) * pace
      }
      if (run.dx === 0 && run.dy === 0) {
        return
      }
      // No surface says when a key comes up, so a pause in its repeats does
      if (!run.isHeld && run.now - run.last > (run.repeats > 1 ? 220 : 520)) {
        head(1)
        run.dx = 0
        run.dy = 0
        run.repeats = 0
      } else if (far < 2.5) {
        head(6)
      }
    })
    surface.setState(run)
  }

  return (
    <Box flexDirection="row">
      {PADS.map(pad => (
        <Box width={PAD_WIDTH}>
          <Text bold>{` ${pad}`}</Text>
        </Box>
      ))}
      <Text dimColor>Click here: WASD to walk, space to cut, Esc to type again</Text>
    </Box>
  )
}

export default Walk
