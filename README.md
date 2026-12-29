# Cedarhall Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/{owner}/{repo}/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/{owner}/{repo}/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

> **Submission Note (GitHub Path):** Before pushing to GitHub, replace `{owner}`, `{repo}`, and `{referral_code}` in the badges/footer above with your GitHub username, repository name, and make.fun referral code, and set the GitHub repository About website and topics (`makefun`, `ai-agents`, `bounties`, `games`).

**Cedarhall Curling** is a complete, original, zero-dependency top-down curling game set inside a warm Nordic timber curling hall (Sheet B). Play offline directly in desktop Chrome with keyboard and mouse — no build step, no external assets, and zero network requests.

## Gameplay & Features

- **Authentic Overhead Curling Sheet**: Procedural pebbled glacial ice, under-ice house rings (12-ft / 8-ft / 4-ft / button), hog/tee/back lines, rubber hacks, warm cedar rails, brass plaques, and side reserve stone racks.
- **Deterministic 120 Hz Curling Physics**: Velocity-dependent ice drag with low-speed pebble bite, spin-driven late-break curl (In-Turn CW vs Out-Turn CCW), elastic granite-on-granite collisions with tangential spin transfer, and exact forward-simulated aiming arcs (showing both unswept and full-sweep potential).
- **Active Sweeping & Glazed Brush Trails**: Sweeping with twin animated brooms reduces longitudinal friction (longer carry) and straightens curl, etching a persistent glossy chevron brush trail across the sheet that subtly polishes the lane for later stones.
- **Complete Official Rules**: Far hog line violations, Free Guard Zone (FGZ) protection and stone restoration, closest-to-button scoring, caliper distance rings & live House Caliper Loupe, Hammer (last-stone advantage) rotation including Blank Ends, and sudden-death Extra Ends.
- **Tactical AI Skips & 2P Pass-and-Play**: Three AI Skip difficulty tiers (Club *Callum*, Provincial *Ingrid*, Grand Slam *Henrik*) that simulate draws, guards, freezes, come-arounds, and takeouts using the exact physics engine, plus active AI sweeping.
- **Pure WebAudio Sound Synthesis**: Synthesizes pebbled-ice slide rumble, rhythmic broom swish, Scottish granite clacks, and brass bonspiel chimes with zero external audio files.

## Controls

| Action | Mouse | Keyboard |
| :--- | :--- | :--- |
| Aim delivery line | Move cursor across ice sheet | `↑` / `↓` or `W` / `S` |
| Switch Curl (Out-Turn ↺ / In-Turn ↻) | Right-Click or click dock buttons | `Q` / `E` / `C` |
| Spin intensity (Soft / Std / Heavy) | Click `Soft / Std / Heavy` | `1` / `2` / `3` |
| Dial delivery weight | Scroll Wheel or click/drag Weight Bar | `←` / `→` or `A` / `D` |
| Charge & deliver stone | Hold Left-Click and release (or quick-click for bar weight) | Hold `Space` and release (or `Enter` for bar weight) |
| Sweep during slide | Hold Left-Click (scrub cursor for max power) | Hold `Space` |
| Toggle House Caliper Loupe | Click `◎` button | `H` or `Z` |
| Toggle Audio Mute | Click `🔊` button | `M` |
| Restart Match | Click `↺` button | `R` |

## Run it

Play directly offline by double-clicking `game/index.html` in desktop Chrome, or serve locally with Node 22+:

```sh
node serve.ts
# Open http://127.0.0.1:8080 in desktop Chrome
```

Generate and verify `/output/dossier.json` locally (requires Node.js 22.18+):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Entry Package Structure

```text
cedarhall-curling/
├── LICENSE                 # OSI-approved MIT license
├── README.md               # Gameplay guide, controls, and make.fun badges
├── main.ts                 # Node 22 entrypoint copying game/ & screenshots/ and writing dossier.json
├── serve.ts                # Optional Node 22 local static HTTP server for game/
├── vendor/
│   └── makefun-game.ts     # Unmodified official make.fun game library from the contest kit
├── screenshots/            # 4 genuine desktop Chromium renders (1024x640, <= 256 KiB each)
│   ├── 1-sweep-action.jpg  # Cover: active sweeping with brush trail, both teams, house & scoreboard
│   ├── 2-aim-delivery.jpg  # Aiming phase with curved curl preview & weight zones
│   ├── 3-house-battle.jpg  # Crowded multi-stone showdown around the button with caliper loupe
│   └── 4-end-scoring.jpg   # End tally settlement overlay beside the scored house
└── game/
    ├── index.html          # Offline static entry page (works on both file:// and HTTP)
    ├── styles.css          # Timber & brushed-brass bonspiel UI styling
    └── src/
        ├── constants.js    # Sheet geometry, physics constants, presets, palettes
        ├── physics.js      # 120Hz sliding, curl, sweeping, collisions, trajectory prediction
        ├── rules.js        # Hog line, FGZ protection, house scoring, hammer & extra-end rules
        ├── skip-ai.js      # Forward-simulated AI Skip shot selection & live sweeping
        ├── audio.js        # Zero-asset WebAudio synthesizer
        ├── ice-surface.js  # Procedural pebbled ice, timber rink deck & persistent brush-trail layer
        ├── renderer.js     # Overhead canvas renderer: 3D granite stones, brooms, particles, loupe
        ├── hud.js          # End-by-end bonspiel scoreboard & tactical control dock
        ├── input.js        # Unified mouse & keyboard controller
        └── game-loop.js    # Match state machine & fixed-step simulation loop
```

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
