# Testing dungeonslop

| command | what |
|---|---|
| `make test-fast` | `go vet` + `go test ./...`: Go unit tests, the sim cases, the client's node tests (`web/**/*.test.mjs`, run from Go), cmd/sim's own tests |
| `make sim` | the headless scenarios: real server + headless Chrome, real mouse and keys, in lockstep (`S=dig-drag` for one) |
| `make test` | both (what CI runs) |

CI (`.github/workflows/ci.yml`) runs `test` and `sim` on every push; the gate is the job
named `ci`. The `sim` job uploads `out/snapshots` as the `sim-snapshots` artifact.

## The layers

1. **Unit tests** next to the code (`*_test.go`, `web/**/*.test.mjs`). Keep client logic
   in pure modules (state.js, tools.js, ...) so it can be tested in node.
2. **Sim cases** (`internal/sim/testdata/cases/*.json`, format atop `cases_test.go`):
   the game rules, command by command, tick by tick. No browser. Precise rules go here.
3. **Scenarios** (`sim/scenarios/*.json`, `go run ./cmd/sim`): the whole game as a
   player meets it. An in-process server in test mode, a headless Chrome page on
   `?test=1`, input as real (trusted) CDP mouse and key events, assertions on state.
   Format at the top of `cmd/sim/main.go`. Every scenario must assert something
   (`expect` / `until`); a `snapshot` (PNG + state JSON) is for eyes, not for checks.
   No assertion reads pixels, so the renderer can change freely under them.

## The UI action registry

`web/game/actions.js` lists every way a player acts: each tool used on the map
(`use:<tool>`), its toolbar button (`toolbar:<tool>`) and key (`key:<k>`), the speed
buttons (`speed:<n>`) and Space, B and the positional number keys of the build menu, the help button (`button:help`), the build menu's tabs (`tab:<id>`), the camera keys, mouse pan and zoom, mute (button and
`M`), the volume slider, the treasure room panel (`hand:room`, `button:autorestock`, `button:room-close`), the resurrect button and the relic card. The HUD tags each
control with `data-action="<id>"`; the test API records what **real** (trusted) input
reaches, so a `call` covers nothing. A full `go run ./cmd/sim` (no names) fails unless
every action was performed by a passing scenario, or is exempt with a reason in
`sim/registry-exempt.json` (`{"<id>": "<why>"}`; a stale exemption fails too). Any step
fails while the page shows a button or input without a `data-action`. A new control:
tag it, add its id to actions.js, and add a scenario that uses it and asserts the
effect. Locked rooms are reached with `{"call": "grant", "args": [n]}`: artifact n, as
if dug up (`--test` sessions only, like the clock).

## Lockstep: who drives the clock

Test mode changes only who drives the clock, never a rule or the pacing:

- **Server**: `dungeonslop --test` (app `Options.TestClock`) gives each socket a session
  without a ticker; the page sends `{"t":"tick","n":N}` and the server runs N clock
  ticks (the same `Tick()` as production: speed, snapshots and all), then acks with
  `{"t":"ticked","tick":T}`. Outside `--test` the message is ignored. Commands sent
  before a tick land in it (one socket, in order).
- **Page**: `web/game/testapi.js` (`window.__ds`, only on `?test=1`): `ready()`,
  `state()`, `step(n)` (one tick at a time: tick, ack, then 100 ms of frames),
  `frames(ms)`, `send(cmd)`, `setTool(id)`, `screen(x, y)` / `heroScreen(id)` (tiles to
  viewport px, for real mouse input), `draw()`.
- **Page clock**: cmd/sim injects `cmd/sim/vclock.js` before the page's scripts:
  `performance.now`, `Date.now`, timers and `requestAnimationFrame` run on a virtual
  clock that moves only when `__ds` advances it. So interpolation, fades and the HUD's
  timers read the same at the same step on any machine. vclock.js is never served.
- **Drawing**: cmd/sim pages set `window.__dsNoDraw`, so frames skip the GPU draw
  (software GL in headless Chrome costs whole cores a frame); a `snapshot` draws one
  frame (`__ds.draw`). Everything else a frame does (picking, the camera) still runs.
  Boot draws one frame, since the view's first draw sets up the camera.

Two runs of `go run ./cmd/sim -no-shots -out A` and `-out B` write identical state JSON.

## By hand

    go run . --test --dev web --addr 127.0.0.1:8080
    # open http://127.0.0.1:8080/?test=1 ; in the console: await __ds.step(50); __ds.state()

Headless, without cmd/sim: `HOME=<scratch> google-chrome --headless=new --no-sandbox
--user-data-dir=<scratch>/chr --screenshot=out.png URL` (in agent sandboxes Chrome
needs `--no-sandbox`; cmd/sim passes it). `CHROME=/path` picks the browser.

## Output

`out/snapshots/<scenario>/<NN>-<name>.png/.json` (the JSON is `__ds.state()`: the
snapshot, decoded tiles, the UI's tool and the camera), `fail.png/.json` for a failed
step, and a contact sheet at `out/snapshots/index.html`. Page exceptions fail the
scenario; console warnings are logged. `-no-shots` writes only the JSON.

## Rules

- A bug fix lands with a test that fails without the fix; a feature with tests, plus a
  scenario assertion if a player can see it.
- Nothing reads the wall clock except the production ticker (`main.go`), the client's
  frame loop and hang guards / timing reports in cmd/sim; mark a deliberate use with a
  `wall:` reason on its line (`TestWallClockOnlyHere`). Scenario waits are on state in
  game time (`until`), never on wall time.
- A `click`, `clickTile` or `clickHero` fails if something else would get the click
  there, e.g. a HUD panel over the view (a player could not click it either).
  `clickHero` clicks where the view's `pick` finds the hero, and tile steps where it
  finds the tile, as a player would; a tile the view hides (behind a wall) fails.
