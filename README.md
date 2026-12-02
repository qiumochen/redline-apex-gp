# Redline Apex GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/qiumochen/redline-apex-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/qiumochen/redline-apex-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down 2.5D Grand Prix racer for the desktop browser. Three original circuits, four cars with
their own silhouettes and handling, five AI rivals that fight for every corner, and a five-light
start. Plain HTML5 Canvas, WebAudio and ES modules: no libraries, no build step, no network.

![Solara Coast, lap 2](screenshots/1-cover.jpg)

## Play

- **Circuits**: *Solara Coast* (seaside sprint, hairpin and esses), *Kurogane Night Ring* (neon
  harbour street circuit with a pier hairpin), *Aether Alpine Pass* (snowline switchbacks).
- **Cars**: *Valkyrie F-01* (open-wheel, most grip), *Kestrel GT-R* (wide-body GT, best drift boost),
  *Helios Wedge* (highest top speed, weakest brakes), *Boreal Rally* (fastest launch, ignores kerbs).
- **Brake early**: 150 / 100 / 50 m boards count down to each slow corner. Carry the right speed
  through the apex for a *CLEAN APEX* boost. Arrive too hot and the car understeers into the gravel.
- **Drift**: tap <kbd>Space</kbd> while turning to slide. Steering sets the drift angle, counter-steer
  catches it. Hold the slide to charge the meter, then straighten up to fire a boost.
- **Close racing**: rivals follow the racing line, brake with their own cars' limits, pull alongside
  to pass, and pace themselves so the pack stays close for all three laps.

| Control | Keyboard | Mouse |
| --- | --- | --- |
| Throttle / brake | <kbd>W</kbd>/<kbd>↑</kbd>, <kbd>S</kbd>/<kbd>↓</kbd> | hold left / right button |
| Steer | <kbd>A</kbd>/<kbd>D</kbd>, <kbd>←</kbd>/<kbd>→</kbd> | aim left / right of centre |
| Drift (handbrake) | <kbd>Space</kbd> | middle button |
| Restart · mute · pause | <kbd>R</kbd> · <kbd>M</kbd> · <kbd>Esc</kbd> | — |

## Run it

```sh
node serve.ts            # serves game/ at http://127.0.0.1:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in: copies game/ + screenshots/, writes dossier.json
```

Screenshots are real frames from the game: `game/index.html?shot=cover|start|drift|finish&seed=N`
replays a deterministic race from the grid and freezes the frame.

## Source layout

| File | Job |
| --- | --- |
| `game/src/game.js` | app entry, fixed-step loop, modes (menu, race, pause, results) |
| `game/src/tracks.js` | circuit data, spline centreline, racing line, speed profile, corners, grid |
| `game/src/cars.js` · `carArt.js` | car specs and rival roster · top-down car silhouettes |
| `game/src/physics.js` | grip-limited handling, drift and boost, kerbs, barriers, contact |
| `game/src/ai.js` | rival drivers: braking points, overtaking, pack pacing |
| `game/src/race.js` | start lights, laps, positions, apex judging, results |
| `game/src/renderer.js` · `scenery.js` · `camera.js` | road and barriers · trackside props · chase camera |
| `game/src/particles.js` · `audio.js` | skid marks, smoke, sparks, confetti · synthesised sound |
| `game/src/hud.js` · `ui.js` · `input.js` | HUD · menus and results · keyboard and mouse |
| `game/src/shots.js` | deterministic screenshot scenes |

MIT licensed.

---

<sub>Entered on [make.fun](https://make.fun/?ref=34twjpqp&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
