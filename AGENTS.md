# Green on Top

Browser game about running the signals of a crossing. Plain HTML, CSS and JS, no build step.

- Run: open `index.html`.
- Test: `npm test`. After layout changes also `node tests/layout-check.js`; it needs Playwright, see the top of that file.
- `src/sim.js`: all traffic rules, no DOM. `src/game.js`: drawing and input. More in `docs/TECH.md`.
- Crossing and signal buttons must be visible together on every screen size.

## Rules
- Work on a branch and open a pull request. Never push straight to `main`.
- No new dependencies. Every change to the logic gets a test.
- Simple English in texts for users. Claim only what you ran; write down what you did not check.
- Never commit keys, e-mail addresses or paths of your own computer.
