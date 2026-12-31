import type { EngineInterface, Register } from 'claude-code'

import { LOOKS } from './looks'
import { STILL } from './still'
import { KING } from './still-king'
import { KNIGHT } from './still-knight'
import { POND } from './still-pond'
import { RONIN } from './still-ronin'
import { SAMURAI } from './still-samurai'
import { SWORD } from './still-sword'
import { TOWER } from './still-tower'

// To add a background: a line here, its colors in hooks/looks.ts, and its
// shader in the Backdrop hook below.
const SCENES = [
  { id: 'pond', title: 'Koi pond' },
  { id: 'sakura', title: 'Sakura and the moon' },
  { id: 'king', title: 'The drowned king' },
  { id: 'samurai', title: 'Samurai at sunset' },
  { id: 'tower', title: 'The tower with eyes' },
  { id: 'knight', title: 'The knight and the heart (three shots)' },
  { id: 'sword', title: 'Swordsman (click to swing)' },
  { id: 'ronin', title: 'The ronin\'s world (WASD)' },
] as const

type Scene = (typeof SCENES)[number]

const NAME = 'living-backdrops'
const HOME = { x: 303, y: 429, cut: 0 }

// What this chat shows now, and where its ronin is headed.
let shown: Scene | undefined
let walk = HOME

const byId = (id: unknown): Scene | undefined => SCENES.find(scene => scene.id === id)

// How often an open chat looks whether the shared background was changed in
// another one, and how many picks were made here (a look begun before a pick is
// out of date).
const LOOK_MS = 2000
let picks = 0

// A chat shows its own background if the person gave it one, else the one all
// chats share.
const chosen = async ($: EngineInterface): Promise<Scene> => {
  const [own, shared] = await Promise.all([
    $.session.id().then(id => $.store.get(`scene:${id}`)),
    $.store.get('shared'),
  ])
  return byId(own) ?? byId(shared) ?? SCENES[0]
}

const current = async ($: EngineInterface): Promise<Scene> => shown ?? chosen($)

const show = async ($: EngineInterface, scene: Scene) => {
  if (shown === scene) {
    return
  }
  shown = scene
  await $.theme.set({
    colors: LOOKS[scene.id],
    overrideColorScheme: 'dark',
    backdrop: { scene: scene.id, glass: false },
  })
  $.ui.invalidate('ui.render')
}

const pick = async ($: EngineInterface, scene: Scene) => {
  picks += 1
  await $.store.set(`scene:${await $.session.id()}`, scene.id)
  await show($, scene)
}

// Every chat, those with a background of their own included; one picked in a
// chat after this stays that chat's own.
const share = async ($: EngineInterface, scene: Scene) => {
  picks += 1
  await $.store.set('shared', scene.id)
  const keys = await $.store.keys()
  await Promise.all(keys.filter(key => key.startsWith('scene:')).map(key => $.store.delete(key)))
  await show($, scene)
}

const follow = async ($: EngineInterface) => {
  const before = picks
  const scene = await chosen($)
  if (before === picks) {
    await show($, scene)
  }
}

const isSpot = (data: unknown): data is typeof HOME =>
  typeof data === 'object' && data !== null
  && ['x', 'y', 'cut'].every(key => Number.isFinite((data as Record<string, unknown>)[key]))

const addCommands = async ($: EngineInterface) => {
  // One command each, so that typing /scene lists every choice
  await $.command.register({ name: 'scene', description: 'Backdrop: the next one', immediate: true })
  for (const scene of SCENES) {
    await $.command.register({ name: `scene-${scene.id}`, description: `Backdrop: ${scene.title}`, immediate: true })
  }
  await $.command.register({
    name: 'scene-all',
    description: 'Backdrop: put this one in every chat',
    immediate: true,
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // The background comes first: everything else can wait for it
    await show($, await current($))
    const spot = await $.store.get(`walk:${await $.session.id()}`)
    if (isSpot(spot)) {
      walk = spot
      $.ui.invalidate('ui.render')
    }
    await addCommands($)
    $.clock.every(LOOK_MS, () => follow($))
    return next(e)
  })

  // Answered here, with no word to the model
  on('command.run', { command: 'scene' }, async $ => {
    const scene = SCENES[(SCENES.indexOf(await current($)) + 1) % SCENES.length] ?? SCENES[0]
    await pick($, scene)
    return { text: `Backdrop: ${scene.title}`, isTextDisplayOnly: true }
  })
  for (const scene of SCENES) {
    on('command.run', { command: `scene-${scene.id}` }, async $ => {
      await pick($, scene)
      return { text: `Backdrop: ${scene.title}`, isTextDisplayOnly: true }
    })
  }
  on('command.run', { command: 'scene-all' }, async $ => {
    const scene = await current($)
    await share($, scene)
    return {
      text: `Backdrop in every chat: ${scene.title}`,
      isTextDisplayOnly: true,
    }
  })

  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    if (e.props.link !== undefined || e.props.selection !== undefined) {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)
    const now = await current($)
    return (
      <Box flexDirection="column">
        {SCENES.filter(scene => scene !== now).map(scene => (
          <Button key={scene.id} onPress={() => pick($, scene)}>
            {`Backdrop: ${scene.title}`}
          </Button>
        ))}
      </Box>
    )
  })

  // The ronin's pad, in his world alone
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface !== 'desktop' || shown?.id !== 'ronin' || e.props.hasSurvey) {
      return next(e)
    }
    const { Client } = $.ui.resolve(e)
    return <Client key="walk" module="./walk.tsx" props={walk} height={1} width="100%" />
  })
  on('ui.message', { element: 'walk' }, async ($, e, next) => {
    if (isSpot(e.data)) {
      walk = { x: e.data.x, y: e.data.y, cut: e.data.cut }
      $.ui.invalidate('ui.render')
      await $.store.set(`walk:${await $.session.id()}`, walk)
    }
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== NAME) {
      return next(e)
    }
    const { Shader, Svg } = $.ui.resolve(e)
    switch (e.props.scene) {
      case 'sword':
        return (
          <Shader module="./sword.ts">
            <Svg source={SWORD} alt="A swordsman in a red cloak on a mountain ledge before a great moon" />
          </Shader>
        )
      case 'ronin':
        return (
          <Shader module="./ronin.ts" values={walk}>
            <Svg source={RONIN} alt="A ronin in a straw hat in a night meadow with lit cottages" />
          </Shader>
        )
      case 'samurai':
        return (
          <Shader module="./samurai.ts">
            <Svg source={SAMURAI} alt="A swordsman in silver grass before a great red sun, his cloak in the wind" />
          </Shader>
        )
      case 'tower':
        return (
          <Shader module="./tower.ts">
            <Svg source={TOWER} alt="An engraving of a tower with eyes for windows and fire for a crown" />
          </Shader>
        )
      case 'knight':
        return (
          <Shader module="./knight.ts">
            <Svg source={KNIGHT} alt="A knight in old plate sits in the snow, a glowing red heart in his hand" />
          </Shader>
        )
      case 'king':
        return (
          <Shader module="./king.ts">
            <Svg source={KING} alt="A drowned king's skull in black water, grown over with glowing mushrooms" />
          </Shader>
        )
      case 'pond':
        return (
          <Shader module="./pond.ts">
            <Svg source={POND} alt="A pond with koi, lily pads and lotuses" />
          </Shader>
        )
      default:
        return (
          <Shader module="./sakura.ts">
            <Svg source={STILL} alt="A sakura branch in front of the moon, drawn in ASCII characters" />
          </Shader>
        )
    }
  })
}
