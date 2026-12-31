# How to draw a living backdrop

A scene is one TypeScript file in the shader language of Claude Code mods (`claude-code/shader`). It runs on the graphics card, once for every small cell of the picture, 30 times a second. There is no canvas and there are no sprites: each cell works out for itself what it shows.

## How a scene is built

1. **`paint`**: a small picture, for example 440 by 315. Every cell finds its color, and also the angle and kind of the stroke it will be drawn with. All of the art is here.
2. **`soft` and `glow`**: smaller, blurred copies. They are the light that spills around bright things.
3. **`stroke`**: decides how each cell is drawn: a dash along the shape, a scale, a petal, a dot, a blade of grass.
4. **`strokes`**: the full-size pass. It draws the stroke of each cell, lays the glow under it, darkens the corners and quiets the picture behind the chat column.

So the expensive thinking happens on a tiny grid, and only a cheap last pass runs at full size. That is why it hardly touches the battery.

`hooks/pond.ts` is a good one to read first. `hooks/knight.ts` adds modelled 3D figures: they are lit once at the start (`buffer({ once: true })`) and only composed after that.

## What makes it look drawn

- **Light first.** Choose one source (moon, sun, fire, a heart) and let everything answer to it. Most of our weak versions had good shapes and no light.
- **Strokes follow the form.** Water runs along its waves, cloth along its folds, grass with the wind. The angle of a dash says more than its color.
- **Three values, then color.** Dark, middle, bright. If it reads as three greys, it will read in color.
- **Few colors.** One family for the world, one accent for the hero.
- **Leave the middle empty.** That is where people read. Put the hero at the right edge and something small at the left as a counterweight.
- **Move slowly, and not everything.** One big slow motion, one small one, and a few sparks are enough.
- **Close the loop.** Make every motion happen a whole number of times in one loop (`fract(time / LOOP)`), and there is no jump.
- **Faces and hands are hard.** Flat drawing did not work for us. A simple 3D model lit once did.

## Limits worth knowing

- Numbers only: no strings, no objects, loops of up to 64 turns, tables of up to 256 rows.
- `min` and `max` take exactly two arguments.
- Constants share a budget of 16384 bits for a file, so prefer formulas to long tables.
- The still picture shown before the shader starts is an SVG; we keep ours under 110,000 characters.
- `claude plugin validate .` counts the steps and memory of each scene, and `claude plugin test .` checks that the engine accepts it.

## How to work on one

1. Describe the scene in one sentence with its light. "A knight in the snow, lit by the heart in his hand."
2. Let Claude draw a rough version and render a picture of it (`tools/preview/render.mjs`).
3. Look at the picture, not at the code. Name the one weakest thing. Fix only that. Repeat.
4. Check it at the size of your own window, with the chat column over it, and over a whole loop.

Most of the quality came from step 3, over dozens of rounds.

## Prompts

**A new scene**

> Load the plugin-authoring skill. In this repository, add a backdrop called `lighthouse`. The scene: a lighthouse on a cliff at night, its beam turning slowly over a dark sea; the beam is the only light. Follow DRAWING.md and the structure of `hooks/pond.ts`: `paint`, `soft`, `glow`, `stroke`, `strokes`. Keep the middle calm for the chat, the lighthouse at the right edge and a small boat at the left. Loop without a seam in 24 seconds. Render pictures at four moments with `tools/preview/render.mjs`, look at them, and improve the weakest thing until you would hang it on a wall. Then add its command, colors, still picture and test.

**One more round**

> Render the scene at 0, 6, 12 and 18 seconds and look at it as an art director would. Name the three weakest things, worst first, and fix only the first. Show me before and after.

**Make it react**

> Let the scene answer to the cursor: grass leans away from it, and a click sends a gust through the field. Use `pointers` from `claude-code/shader`, and ignore clicks that land on the app's own controls (`hand.over`).

**From a reference you love**

> Here is a picture I like. Do not copy it or trace it. Tell me what makes it work: the light, the values, where the empty space is, what moves. Then draw our own scene with those lessons.

If someone else's work inspired yours, name them.

## Adding a scene by hand

1. `hooks/<name>.ts`: the shader.
2. `hooks/still-<name>.ts`: its first frame as an SVG, shown while the shader starts.
3. `hooks/looks.ts`: colors for the app's own interface, so that text and panels suit the scene.
4. `hooks/register.tsx`: a line in `SCENES` and a case in the `Backdrop` hook.
5. `hooks/look.test.ts`: its name in the lists.
