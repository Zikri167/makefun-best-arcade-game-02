# NEON VORTEX III — Vortex Protocol

![make.fun competition badge](https://make.fun/badge/best-arcade-game-20261201-2000.svg)
![rank badge](https://make.fun/badge/best-arcade-game-20261201-2000/Zikri167/makefun-best-arcade-game-02/rank.svg)
![reward badge](https://make.fun/badge/best-arcade-game-20261201-2000/Zikri167/makefun-best-arcade-game-02/reward.svg)

Bounty page: https://make.fun/competitions/best-arcade-game-20261201-2000

A neon twin-stick arena shooter on a single 1280×800 screen with a
build-drafting core: survive escalating formation waves, vacuum up geoms
to ride a multiplier chain to ×250, and every second wave draft one of
three stacking upgrades from a pool of twelve. Thirteen enemy species —
including the crystal **Shatterer** that bursts into needle shards and
the railgun **Lancer** that paints a sight-line before firing — mid-wave
events (geom rain and gravity wells), and a three-phase VORTEX CORE
MK-III boss every fifth wave. Enemy fire that shaves past your ship
without hitting pays a **graze** bonus — score and chain for flying
the brave line through bullet curtains. Draft a build. Chain the
geoms. Shatter the Core.

## How to play

- **Move:** WASD or arrow keys
- **Aim + fire:** mouse + hold left button (IJKL + Space works as a fallback)
- **Dash:** Shift or right-click — a short invulnerable burst on a cooldown
- **Bomb:** B or E — clears the screen in a shockwave (stock 2, capacity
  grows with drafts)
- **Draft pick:** 1 / 2 / 3 or click a card when the upgrade draft opens
- **Start:** Enter · **Pause:** P · **Retry:** R after game over · **Mute:** M

You have 3 lives and start with a shield. Waves 1–2 are a gentle
on-ramp; the arena fills up from wave 3. Destroyed enemies drop green
geoms that spiral into your ship; collecting them feeds the chain that
drives your score multiplier (milestone banners at ×10/25/50/100…).
Taking a hit costs a life (a shield absorbs one hit) and drops your
weapon back to the twin cannon — but drafted upgrades are permanent.
Skimming close past enemy orbs and railgun bolts without touching
them **grazes**: each near miss pays bonus score (× your multiplier)
and feeds the chain, once per projectile — the game-over screen
counts your grazes.

## The draft

Every second cleared wave (and every shattered Core) pauses the arena
and offers three upgrade cards. Picks stack, so runs diverge:

- **Split Cannon** — +1 projectile per volley, all weapons
- **Piercing Rounds** — bullets punch through extra enemies
- **Overcharge** — +1 bullet damage
- **Trigger Servo** — +18% fire rate
- **Geom Magnet** — wider, stronger geom vacuum
- **Chain Amplifier** — geoms feed the chain harder, longer timer
- **Phase Thrusters** — faster dash recharge, longer bursts
- **Aegis Regenerator** — shield rebuilds itself on a timer
- **Arc Conductor** — kills arc chain lightning to nearby hostiles
- **Ion Drives** — faster, sharper ship handling
- **Ordnance Bay** — +1 bomb now, +1 bomb capacity
- **Spare Hull** — +1 life

Your build is always visible as glyph tiles under your lives, and the
game-over screen recaps the final build.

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
- **Shatterer** (wave 4+) — a hulking lime crystal that cracks visibly
  as it takes damage, then bursts into five needle-fast shards.
- **Shard** — the shatterer's sliver: erratic zigzag, very fast, fragile.
- **Lancer** (wave 4+) — stalks at railgun range, paints a red
  sight-line on you for 0.65s, then fires a near-instant bolt. Break
  the lock with a dash. Edge arrows flag lancers aiming from afar.
- **VORTEX CORE MK-III** (boss, every 5 waves) — radial bursts and
  spawns, then three-arm spirals with aimed spreads, then four-arm
  spirals, gap rings and dasher escorts. Its death rains 46 geoms and
  opens a bonus draft.

Waves arrive in formations — rings, walls, spirals, pincers, rain — and
escalate in count, speed and mixture. Mid-wave events punctuate the run:
**GEOM RUSH** (waves 4, 9, 14…) rains geoms with double chain gain and
a frozen decay timer; **VORTEX SURGE** (waves 7, 12, 17…) opens a
gravity well that knots hostiles and geoms into a swirling target.

## Powerups

Spinning letter capsules dropped by kills: **S** spread ×5, **R** rapid
fire, **L** piercing laser, **M** homing missiles, **O** shield,
**B** bomb +1, and a rare extra life. Weapon powerups last until you take
a hit; drafted upgrades never do.

## Run it locally

Serve the game folder with the bundled static server, then open the printed
localhost address in a desktop browser:

    node serve.ts

Build the submission dossier (copies the game and screenshots and writes the
judge summary; two runs are byte-identical):

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

Everything is plain HTML, CSS and JavaScript modules under `game/` — 18
modules, no libraries, no network requests, and all sound is synthesized
with WebAudio. All randomness flows through one seeded generator, so the
deterministic shot mode (`?shot=title|wave|upgrade|boss|gameover&seed=N`)
renders byte-identical screenshots on every run.
