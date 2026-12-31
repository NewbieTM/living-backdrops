import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { STILL } from './still'
import { KING } from './still-king'
import { KNIGHT } from './still-knight'
import { POND } from './still-pond'
import { RONIN } from './still-ronin'
import { SAMURAI } from './still-samurai'
import { SWORD } from './still-sword'
import { TOWER } from './still-tower'

const NAME = 'living-backdrops'
const RUN = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

const watch = (on: On, held: Record<string, unknown> = {}) => {
  mock.store(on, held)
  const clock = mock.clock(on)
  const shown: unknown[] = []
  on('session.id', () => ({ value: 'a-chat' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => {
    shown.push(`/${e.name}`)
    return { value: { name: e.name } as never }
  })
  on('theme.set', (_, e) => {
    shown.push(JSON.parse(JSON.stringify(e)).backdrop?.scene)
    return { value: { isDrawn: true as const, requestId: 'backdrop' } }
  })
  return Object.assign(shown, { clock })
}

test('the still frames fit what the desktop app draws', () => {
  for (const still of [STILL, POND, RONIN, SWORD, KING, SAMURAI, TOWER, KNIGHT]) {
    expect(still.length < 110000).toBe(true)
  }
})

for (const scene of ['pond', 'sakura', 'king', 'samurai', 'tower', 'knight', 'sword', 'ronin']) {
  test(`the engine accepts ${scene}`, async $ => {
    const ui = await $.ui.mount({
      plugin: NAME, component: 'Backdrop', surface: 'desktop', props: { scene, plugin: NAME, glass: false },
    })
    expect((await ui.find({ type: 'Shader' })) !== undefined).toBe(true)
    await ui.unmount()
  })
}

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('a chat starts with its background first, then every command', async ($, on) => {
  const shown = watch(on)
  await $.session.start(START)
  expect([...shown]).toEqual(['pond', '/scene', '/scene-pond', '/scene-sakura', '/scene-king', '/scene-samurai', '/scene-tower', '/scene-knight', '/scene-sword', '/scene-ronin', '/scene-all'])
})

test('the commands change the background, and the same one is not loaded twice', async ($, on) => {
  const shown = watch(on)
  const said = await $.command.run({ command: 'scene-sword', args: '', ...RUN })
  await $.command.run({ command: 'scene-sword', args: '', ...RUN })
  await $.command.run({ command: 'scene', args: '', ...RUN })
  await $.command.run({ command: 'scene-all', args: '', ...RUN })
  expect([...shown]).toEqual(['sword', 'ronin'])
  expect(said.text).toBe('Backdrop: Swordsman (click to swing)')
})

test('the pad walks the ronin', async ($, on) => {
  watch(on)
  await $.command.run({ command: 'scene-ronin', args: '', ...RUN })
  const ui = await $.ui.mount({
    plugin: NAME, component: 'AbovePrompt', surface: 'desktop',
    props: {
      hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 10 }, view: {},
    },
  })
  await ui.key({ key: 'в', in: 'walk' })
  const back = await $.ui.mount({
    plugin: NAME, component: 'Backdrop', surface: 'desktop', props: { scene: 'ronin', plugin: NAME, glass: false },
  })
  const shader = await back.find({ type: 'Shader' })
  expect(JSON.stringify(shader).includes('"x":309')).toBe(true)
  await back.unmount()
  await ui.unmount()
})

test('/scene-all reaches a chat that had its own background', async ($, on) => {
  const shown = watch(on, { 'scene:a-chat': 'pond', 'scene:another': 'ronin' })
  await $.command.run({ command: 'scene-sword', args: '', ...RUN })
  await $.command.run({ command: 'scene-all', args: '', ...RUN })
  await $.session.start(START)
  await shown.clock.advance(5000)
  expect(shown.filter(one => !String(one).startsWith('/'))).toEqual(['sword'])
})
