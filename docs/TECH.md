# Technical notes

## Choice

Plain HTML5 canvas, CSS and JavaScript. No framework, no bundler, no
dependencies: the game is one small page for GitHub Pages and must also work
from `file://`, so scripts are classic scripts, not ES modules.
`src/sim.js` is a UMD-style file: `window.GreenSim` in the browser,
`module.exports` under Node for `node --test`.

## Architecture

- **Simulation** (`src/sim.js`): `createRound(config, seed)`, `step(round)`,
  `request(round, groupId)`, plus helpers `loopState`, `worstPatience`,
  `dailyConfig(date)`. Fixed step `DT = 1/30 s`. No `Date`, no `Math.random`;
  randomness is mulberry32 with its state stored in the round.
- **Game loop** (`src/game.js`): `requestAnimationFrame`, accumulator with
  fixed sim steps, frame delta capped at 0.1 s. Pauses on tab hide.
- **Input**: HTML buttons (mouse, touch, keyboard focus) and global keys
  `1`-`9`, `P`/`Space`/`Esc`, `R`, `M`.
- **Rendering**: one 720x720 world canvas, scaled by CSS and drawn at up to
  2x device pixels.
- **Layout**: the square stage is sized by `fitStage()` in `game.js` to the
  height left after the HUD and the buttons, refit on resize and whenever the
  HUD or the button area changes size. Phones up to 420 px wide get two button
  columns; landscape screens up to 560 px high put the buttons beside the
  crossing. `tests/layout-check.js` (Playwright, not a dependency) checks that
  nothing scrolls during play at 320x568, 412x839, 863x360 and 1280x800.
- **Signal input**: a press on a red group calls it, a second press keeps the
  call. A press on a green group turns it amber, except in its first
  `GREEN_HOLD` (1 s) of green, so a double tap never cancels a green.
- **Audio**: WebAudio oscillators only (horns, chimes). No audio files.
  Started on the first user action.
- **Saving**: `localStorage` key `green-on-top.v1`: unlocked crossings, best
  score per crossing, best daily score per date. Failing storage is ignored.

## Invariants (tested)

1. No two conflicting groups are non-red at the same time.
2. Cars in a lane never overlap.
3. Vehicles or walkers of conflicting groups are never in the crossing zone
   together.
4. Same seed and inputs give a deep-equal round.

## Performance budget

- Target: 60 FPS on a mid-range laptop and phone; sim step well under 1 ms.
- Measured: one full 90 s Rush Hour round (2701 steps) with the test bot
  took about 12 ms under Node 26 on the dev machine, so about 4 microseconds per
  step. The whole test suite takes about 0.4 s. Browser frame time was not
  profiled; 60 FPS in the browser is unverified.
- Load: 4 small text files, no images except the README screenshot.

## Assets

No external art. Everything is drawn with canvas primitives and inline SVG.
If assets are added later: SVG or PNG under `assets/`, under 200 KB total.
