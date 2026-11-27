# SkyCourier — Island Run

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![make.fun rank](https://make.fun/badge/best-flight-game-20261126-0057/feralberry6216-design/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard)
[![make.fun reward](https://make.fun/badge/best-flight-game-20261126-0057/feralberry6216-design/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

A 3D chase-view flight game over a procedural island archipelago. You fly a small single-prop island hopper — throttle, pitch, bank and turn — through glowing rings, between islands, and down onto a runway strip, with fuel, stall and landing discipline deciding whether the sortie ends in a score or a crash.

## Missions

- **Ring Run** — thread all 8 rings over the islands before the fuel runs out.
- **Island Landing** — take off, circle the lighthouse, and put the plane down gently on the runway: gear down, slow and level.
- **Courier Dash** — three island checkpoints, then land at the home strip against a 4-minute clock; leftover fuel and time become bonus points.

## How it plays

- **↑ / ↓** pitch, **← / →** bank and turn, **W / S** throttle, **Space** air brake, **G** landing gear, **P** pause, **M** mute, **R** restart. Dragging the mouse steers too.
- Lift needs speed: below stall speed the nose drops. Banking turns the plane. Fuel burns with throttle and refills on the runway. A hard landing, a hillside or the sea ends the flight.
- The HUD shows airspeed, altitude, heading, score, time, rings, throttle, fuel and an artificial horizon. All sound is synthesized with WebAudio — no audio files.

## Run it

Serve `game/` with any static server and open it in a desktop browser:

```sh
python3 -m http.server -d game
```

## Build

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the output directory and writes `dossier.json`:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Two runs produce byte-identical `dossier.json`.

## License

MIT — see [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/?ref=laoliu&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
