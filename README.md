# Green on Top

A small browser arcade game. You run one busy street crossing. Switch the
lights, give cars time to clear the crossing, watch the sensor loops in the
road and the people waiting at the corners. Queues grow, horns start, and the
round is lost when anyone runs out of patience.

Plain HTML, CSS and JavaScript. No dependencies, no build step. It runs from
GitHub Pages or straight from the file.

![Rush Hour: East-West and the tram share green while North-South queues up](docs/screenshot.png)

*Real screenshot from a headless browser playing Rush Hour. East-West and the
tram have green together, North-South waits, yellow boxes are sensor loops
with a car on them.*

## How to play

- Press a signal button, or its number key `1`-`4`, to **call green** for
  that group. Any group that crosses its path turns amber, then red.
  Pressing a called group again does nothing, so a double tap is safe.
- Press a green group again to turn it amber, then red. For its first second
  of green a press is ignored, so you cannot cancel a green by accident.
- Green only comes once the crossing is empty of anyone it could hit, plus one
  second of all-red. That gap is the price of switching too often.
- Everyone who is standing still loses patience. The bar on each car roof (and
  the ring around each walker) shrinks. At 40% horns start. At zero the round
  is lost. Survive the clock to clear the crossing.
- `P`, `Space` or `Esc` pause. `R` restarts. `M` turns sound off.
- Mouse, touch and keyboard all work. The signal buttons are normal buttons.

Signals never rely on colour alone: **square at the top = stop**,
**diamond in the middle = changing**, **circle at the bottom = go**, and the
buttons also say it in words. A called group gets a dashed outline.

### The five crossings

| # | Crossing | New rule |
|---|----------|----------|
| 1 | Quiet Corner | Two roads, two signals. |
| 2 | School Lane | Walkers at the corners. WALK holds every car. |
| 3 | Tram Line | A tram on its own track. It may share green with East-West, never with North-South. Trams are impatient. |
| 4 | Fog Bank | Fog hides the far road. Only the sensor loops tell you how long each queue is. |
| 5 | Rush Hour | All of it, plus long slow trucks, and traffic grows faster. |

Clearing a crossing unlocks the next. There is also a **daily crossing**: the
date picks the rules (tram, walkers, fog, trucks, traffic) and the seed, so
everyone gets the same round that day. Best scores are kept in the browser.

Scoring: car 10, truck 15, walker 10, tram 40, +100 for clearing the crossing.

## Start it

Open `index.html` in a browser. That is all.

Or serve the folder, for example `python -m http.server`, and open
`http://localhost:8000`. For GitHub Pages, publish the repository root.

Run the tests (Node 18 or newer, nothing to install):

```
node --test tests/sim.test.js
```

Real output:

```
✔ invariants hold for every crossing under the bot and under button mashing
✔ same seed gives the same round, different seed a different one
✔ doing nothing loses the round with a reason
✔ every crossing can be won by a simple greedy player
✔ green waits until the crossing is clear and the all-red time has passed
✔ tram and East-West can be green together, tram and North-South cannot
✔ daily crossing is stable per date and differs between dates
✔ sensor loops report the queue length
✔ a double press does not cancel your own green
ℹ tests 9
ℹ pass 9
ℹ fail 0
```

A browser check makes sure the crossing and every signal button fit on the
screen at once on a small phone, a phone in landscape, a large phone and a
laptop. It needs Playwright, which this project does not install:

```
PLAYWRIGHT=<path to the playwright module> node tests/layout-check.js
```

Real output:

```
ok   iPhone SE: {"vw":320,"vh":568,"docH":568,"docW":320,"canvas":{"top":103,"bottom":385,"size":282},"lowestButton":508}
ok   Pixel 7: {"vw":412,"vh":839,"docH":839,"docW":412,"canvas":{"top":67,"bottom":467,"size":400},"lowestButton":589}
ok   Pixel 7 landscape: {"vw":863,"vh":360,"docH":360,"docW":863,"canvas":{"top":41,"bottom":341,"size":300},"lowestButton":177}
ok   desktop 1280x800: {"vw":1280,"vh":800,"docH":800,"docW":1280,"canvas":{"top":41,"bottom":643,"size":602},"lowestButton":737}
```

## How it works inside

```
index.html      page, HUD, buttons
style.css       layout and colours
src/sim.js      the whole simulation: pure, deterministic, no DOM
src/game.js     canvas drawing, input, sound, menus, saved scores
tests/          node --test suite, a small greedy bot used by it, the layout check
docs/TECH.md    technical notes and the performance budget
```

- **Fixed steps.** The simulation moves in steps of 1/30 s. The page runs as
  many steps as real time asks for and draws every frame. A round is plain
  JSON, including the random generator state (a small seeded PRNG), so the
  same seed and the same inputs always give the same round.
- **Lanes are 1D.** Each car is a position and a speed along its lane. It
  speeds up toward its top speed but never past the car ahead (minus a gap)
  and never past a red stop line. That alone keeps cars from overlapping.
- **Signals are a small state machine:** red, green, amber. A called group
  turns green only when every conflicting group is red for at least one
  second and none of their cars or walkers are still in the crossing. So two
  conflicting greens can never happen, and cars from crossing paths are never
  in the box at the same time. The tests check all three rules on every tick
  of many rounds, also with random button mashing.
- **Conflicts** come from direction: North-South crosses East-West; the tram
  runs parallel to East-West; walkers cross everything.
- **Sensor loops** are three stretches of each lane. A loop is on when a car
  body covers it. The further back a lit loop is, the longer the queue.

## Licence

MIT, see [LICENSE](LICENSE).
