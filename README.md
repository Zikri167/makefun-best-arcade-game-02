# NEON VORTEX II — Overdrive

![make.fun competition badge](https://make.fun/badge/best-arcade-game-20261201-2000.svg)
![rank badge](https://make.fun/badge/best-arcade-game-20261201-2000/Zikri167/makefun-best-arcade-game-02/rank.svg)
![reward badge](https://make.fun/badge/best-arcade-game-20261201-2000/Zikri167/makefun-best-arcade-game-02/reward.svg)

Bounty page: https://make.fun/competitions/best-arcade-game-20261201-2000

A neon twin-stick arena shooter on a single 1280×800 screen, rebuilt for
overdrive: a reactive warping grid, dense formation waves of up to ~58
hostiles, nine enemy species, a geom-fed multiplier chain that climbs to
×250, and a three-phase VORTEX CORE MK-II boss that fills the screen with
spiral bullet curtains. Chain the geoms. Ride the multiplier. Shatter the
Core.

## How to play

- **Move:** WASD or arrow keys
- **Aim + fire:** mouse + hold left button (IJKL + Space works as a fallback)
- **Dash:** Shift or right-click — a short invulnerable burst on a cooldown
- **Bomb:** B or E — clears the screen in a shockwave (stock 2, max 5)
- **Start:** Enter · **Pause:** P · **Retry:** R after game over · **Mute:** M

You have 3 lives. Destroyed enemies drop green geoms that spiral into your
ship; collecting them feeds the chain that drives your score multiplier.
Taking a hit costs a life (a shield absorbs one hit) and drops your weapon.

## Enemies

- **Chaser** — flies straight at you.
- **Weaver** — approaches in a wide sine weave.
- **Shooter** — keeps its distance and fires three-orb bursts.
- **Splitter** — breaks into three fast minis when destroyed.
- **Dasher** — telegraphs with a dashed line, then lunges.
- **Orbiter** — spirals inward around you.
- **Carrier** — a slow mothership that sheds minis as it drifts.
- **Snake** — a follow-the-leader chain destroyed segment by segment.
- **Gravity Mine** — bends your path, the particles and the grid itself,
  then detonates into a ring of orbs.
- **VORTEX CORE MK-II** (boss, every 5 waves) — radial bursts and spawns,
  then three-arm spirals with aimed spreads, then four-arm spirals, gap
  rings and dasher escorts. Its death rains 46 geoms.

Waves arrive in formations — rings, walls, spirals, pincers, rain — and
escalate in count, speed and mixture.

## Powerups

Spinning letter capsules dropped by kills: **S** spread ×5, **R** rapid
fire, **L** piercing laser, **M** homing missiles, **O** shield,
**B** bomb +1, and a rare extra life. Weapon powerups last until you take
a hit.

## Run it locally

Serve the game folder with the bundled static server, then open the printed
localhost address in a desktop browser:

    node serve.ts

Build the submission dossier (copies the game and screenshots and writes the
judge summary; two runs are byte-identical):

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

Everything is plain HTML, CSS and JavaScript modules under `game/` — 17
modules, no libraries, no network requests, and all sound is synthesized
with WebAudio. Screenshots are rendered from the game's own deterministic
shot mode (`?shot=title|wave|boss|gameover&seed=N`).
