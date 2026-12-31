# Living backdrops

Eight moving backgrounds for the Code tab of the Claude desktop app. No video files and no GIFs: every scene is a small program that the graphics card draws live, stroke by stroke.

![All eight scenes](media/scenes.jpg)

| Command | Scene |
| --- | --- |
| `/scene-pond` | Koi pond. The water bends around your cursor, a click sends out a ring |
| `/scene-sakura` | A sakura branch and the moon, in ASCII characters |
| `/scene-king` | A drowned king; little souls travel an endless round through his skull |
| `/scene-samurai` | A samurai in silver grass at sunset |
| `/scene-tower` | An engraved tower with eyes for windows; a traveller walks to its door |
| `/scene-knight` | A knight and a glowing heart, told in three shots |
| `/scene-sword` | A swordsman before a great moon. Click, and he swings |
| `/scene-ronin` | An endless night world. Click the pad above the message box, walk with WASD, cut with space |

`/scene` shows the next one. `/scene-all` puts the current one in every chat. A right click in the chat lists them too. The commands cost no tokens: the mod answers them itself.

![A chat with the samurai behind it](media/window.jpg)

## Install

In the desktop app: click **+** next to the message box, then **Plugins**, **Add marketplace**, type `NewbieTM/living-backdrops`, and add the plugin.

At the prompt of Claude Code in a terminal:

```
/plugin install living-backdrops --marketplace NewbieTM/living-backdrops
```

From a shell:

```
claude plugin install living-backdrops --marketplace NewbieTM/living-backdrops
```

A chat that was already open needs `/reload-plugins` once. The terminal itself has no backdrop, so the scenes show in the desktop app.

## What it costs

Measured on one MacBook with an M4 Pro, on battery: a scene takes about 0.4 to 0.5 W, and the heaviest one draws a frame in under 1 ms at 30 frames a second. When the window is hidden the app stops drawing it. The knight needs a fast graphics card; on a slow one the app shows a still picture in his place.

## Make your own

[DRAWING.md](DRAWING.md) is what we learned while making these: how a scene is built, what makes it look drawn, and prompts you can give to Claude.

To look at a scene without the app, as a picture or a film (needs Chrome and ffmpeg):

```
node tools/preview/render.mjs pond.png pond '{"from":8}'
node tools/preview/render.mjs sword.mp4 sword '{"from":5,"secs":6}'
```

## Thanks

The scenes were written with Claude Code. Several were inspired by animated pixel and ASCII art on Instagram, above all by [XVNI](https://www.instagram.com/reel/DhI4y6YKx0E/) (the knight) and [Well of Fables](https://www.instagram.com/reel/DfkWVdptOJR/) (the tower). Everything here is drawn anew in code; no frames of theirs are used. Go and see their work.

This is an independent project, not made or endorsed by Anthropic. MIT license.
