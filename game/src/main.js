// main.js — boot, game-state machine, fixed-step loop and collisions.
//
// NEON VORTEX III — VORTEX PROTOCOL is a twin-stick arena shooter
// with a build-drafting core: survive escalating waves of neon
// hostiles, vacuum up geoms to raise the score multiplier, and
// every second wave draft one of three stacking upgrades (twelve
// in the pool). Shatterers burst into needle shards, lancers paint
// railgun sight-lines, mid-wave events rain geoms or knot the
// arena into a gravity well, enemy fire that shaves past the ship
// pays a graze bonus, and the Vortex Core waits every fifth wave.
// This module owns the central game state object (G) that every
// system reads and writes, resolves input into control intents,
// runs the simulation at a fixed 60 Hz, and draws the layered
// frame: grid, decorative particles, pickups, enemies, boss,
// projectiles, ship, lightning + score text, HUD, draft cards
// and screen overlays — hazards always above the fireworks.

import { Rng, seedFromString } from './rng.js';
import { ARENA_W, ARENA_H, clamp, dist, angleTo } from './vec.js';
import { updateGrazeDetection, grazeHitDistance } from './graze.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { WarpGrid } from './grid.js';
import { ParticleSystem } from './particles.js';
import { createPlayer, updatePlayer, hitPlayer, drawPlayer, playerInvulnerable } from './player.js';
import { updateEnemies, drawEnemies, killEnemy, nearestEnemy, spawnEnemy } from './enemies.js';
import { createBoss, updateBoss, drawBoss, damageBoss as bossDamage } from './boss.js';
import { updateWeapons, drawWeapons, leadAngle } from './weapons.js';
import { updatePowerups, drawPowerups } from './powerups.js';
import { updateGeoms, drawGeoms, spawnGeoms } from './geoms.js';
import { WaveDirector, isBossWave } from './waves.js';
import { drawHUD, drawOverlays, drawTitleScreen, drawPauseScreen, drawGameOverScreen, drawDraftScreen } from './hud.js';
import { createUpgradeState, draftDueAfterWave, openDraft, updateDraft, updateShieldRegen } from './upgrades.js';
import { parseShotParams, stageShot } from './shots.js';
import { drawVortexEye } from './render.js';
import { vortexStrength, vortexTangent, VORTEX_X, VORTEX_Y, VORTEX_RADIUS } from './vortex.js';

const STEP = 1 / 60;
const BEST_KEY = 'neon-vortex-iii-best';

// --- canvas ---------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const dpr = Math.min(2, window.devicePixelRatio || 1);
canvas.width = ARENA_W * dpr;
canvas.height = ARENA_H * dpr;
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

// --- central state ----------------------------------------------------------
const shotParams = parseShotParams();
const seed = shotParams ? seedFromString(shotParams.seedText) : (Date.now() % 2147483647);

const G = {
  rng: new Rng(seed),
  input: new Input(canvas),
  audio: new AudioEngine(),
  grid: null,
  particles: null,
  player: createPlayer(),
  enemies: [],
  bullets: [],
  ebullets: [],
  missiles: [],
  geoms: [],
  powerups: [],
  boss: null,
  director: new WaveDirector(),
  upgrades: createUpgradeState(),
  draft: null,           // open draft cards while state === 'draft'
  pendingDraft: false,   // a draft is owed when the inter-wave timer ends
  event: null,           // active mid-wave event {kind, timer, spawnTimer}
  well: null,            // VORTEX SURGE gravity well {x, y, timer}
  milestoneShown: 0,     // highest multiplier milestone bannered this chain
  state: 'title',        // title | playing | warning | draft | paused | gameover
  time: 0,
  wave: 1,
  score: 0,
  best: 0,
  newBest: false,
  chain: 0,
  chainTimer: 0,
  chainDecay: 0,
  grazeHeat: 0,          // graze diminishing-returns heat (graze.js)
  grazeOverheatWarned: false, // drain-zone warning latch (graze.js)
  vortexRiding: false,   // ship inside the Vortex Eye band (vortex.js)
  tailHunt: false,       // director: stragglers converge faster
  multiplier: 1,
  maxMultiplier: 1,
  kills: 0,
  geomsCollected: 0,
  grazes: 0,
  survivalTime: 0,
  weapon: 'twin',
  bombs: 2,
  laserBeam: null,
  gravityX: 0,
  gravityY: 0,
  shake: 0,
  hitStop: 0,
  hitFlash: 0,
  flash: 0,
  bannerText: '',
  bannerColor: '#37e6ff',
  bannerTimer: 0,
  warningTimer: 0,
  nextWaveTimer: -1,
  demoTimer: 0,
  frozen: false,
  bossInvuln: false,
  lastAimAngle: -Math.PI / 2,
};
G.grid = new WarpGrid(G.rng);
G.particles = new ParticleSystem(G.rng);
G.best = loadBest();

function loadBest() {
  try {
    return Math.max(0, parseInt(window.localStorage.getItem(BEST_KEY) || '0', 10) || 0);
  } catch {
    return 0;
  }
}

function saveBest() {
  try {
    window.localStorage.setItem(BEST_KEY, String(G.best));
  } catch {
    // Storage may be unavailable (private mode); the run still counts.
  }
}

// --- run / wave flow ---------------------------------------------------------

G.startRun = function startRun() {
  G.enemies = [];
  G.bullets = [];
  G.ebullets = [];
  G.missiles = [];
  G.geoms = [];
  G.powerups = [];
  G.boss = null;
  G.bossInvuln = false;
  G.upgrades = createUpgradeState();
  G.draft = null;
  G.pendingDraft = false;
  G.event = null;
  G.well = null;
  G.milestoneShown = 0;
  G.player = createPlayer();
  G.player.shield = true; // a learning shield for the gentle opening waves
  G.score = 0;
  G.newBest = false;
  G.chain = 0;
  G.chainTimer = 0;
  G.chainDecay = 0;
  G.grazeHeat = 0;
  G.grazeOverheatWarned = false;
  G.vortexRiding = false;
  G.tailHunt = false;
  G.multiplier = 1;
  G.maxMultiplier = 1;
  G.kills = 0;
  G.geomsCollected = 0;
  G.grazes = 0;
  G.survivalTime = 0;
  G.weapon = 'twin';
  G.bombs = 2;
  G.shake = 0;
  G.hitStop = 0;
  G.hitFlash = 0;
  G.flash = 0;
  G.nextWaveTimer = -1;
  G.state = 'playing';
  G.beginWave(1);
};

G.beginWave = function beginWave(wave) {
  G.wave = wave;
  G.nextWaveTimer = -1;
  if (isBossWave(wave)) {
    G.state = 'warning';
    G.warningTimer = 2.6;
    G.audio.bossAlarm();
  } else {
    G.state = 'playing';
    G.director.startWave(G, wave);
    G.bannerText = 'WAVE ' + wave;
    G.bannerColor = '#37e6ff';
    G.bannerTimer = 2.2;
    G.audio.waveStart();
  }
};

G.beginBossFight = function beginBossFight() {
  G.state = 'playing';
  G.boss = createBoss(G, G.wave);
  G.bannerText = 'VORTEX CORE MK-III';
  G.bannerColor = '#ff4fd8';
  G.bannerTimer = 2.2;
  G.director.active = false;
};

G.onBossDefeated = function onBossDefeated() {
  G.boss = null;
  G.nextWaveTimer = 1.8;
  G.pendingDraft = draftDueAfterWave(G.wave, true);
  G.bannerText = 'CORE SHATTERED!';
  G.bannerColor = '#ffe14d';
  G.bannerTimer = 2.2;
};

// Mid-wave events, fired by the wave director on schedule.
G.startEvent = function startEvent(kind) {
  if (!kind || G.state !== 'playing') return;
  if (kind === 'rush') {
    G.event = { kind: 'rush', timer: 12, spawnTimer: 0 };
    G.bannerText = 'GEOM RUSH!';
    G.bannerColor = '#5dff7a';
    G.bannerTimer = 2.0;
  } else {
    // Place the well away from the ship: a hazard to orbit.
    let wx = G.rng.range(240, ARENA_W - 240);
    let wy = G.rng.range(180, ARENA_H - 180);
    if (dist(wx, wy, G.player.x, G.player.y) < 260) {
      wx = ARENA_W - wx;
      wy = ARENA_H - wy;
    }
    G.well = { x: wx, y: wy, timer: 10 };
    G.event = { kind: 'surge', timer: 10, spawnTimer: 0 };
    G.bannerText = 'VORTEX SURGE!';
    G.bannerColor = '#c084fc';
    G.bannerTimer = 2.0;
    G.particles.shockwave(wx, wy, '#c084fc', 220, 0.6, 5);
  }
  G.audio.eventSting(kind);
};

function updateEvent(dt) {
  if (!G.event) return;
  G.event.timer -= dt;
  if (G.event.kind === 'rush') {
    // Geom rain: bursts of shards fall from the top of the arena.
    G.event.spawnTimer -= dt;
    if (G.event.spawnTimer <= 0) {
      G.event.spawnTimer = 0.16;
      const x = G.rng.range(60, ARENA_W - 60);
      spawnGeoms(G, x, 30, 3);
      for (let i = G.geoms.length - 3; i < G.geoms.length; i++) {
        if (G.geoms[i]) { G.geoms[i].vy = G.rng.range(120, 220); G.geoms[i].vx = G.rng.range(-30, 30); }
      }
    }
  } else if (G.well) {
    // The well bends the grid and tugs the ship; hostiles and geoms
    // are dragged in their own update loops.
    G.well.timer -= dt;
    G.grid.applyGravity(G.well.x, G.well.y, 3400, 340, dt);
    const p = G.player;
    const d = dist(p.x, p.y, G.well.x, G.well.y);
    if (p.alive && d < 340 && d > 8) {
      const pull = 240 * (1 - d / 340);
      const a = angleTo(p.x, p.y, G.well.x, G.well.y);
      G.gravityX += Math.cos(a) * pull;
      G.gravityY += Math.sin(a) * pull;
    }
    if (G.rng.chance(dt * 20)) {
      const a = G.rng.angle();
      G.particles.burst(G.well.x + Math.cos(a) * 90, G.well.y + Math.sin(a) * 90, '#c084fc', 1, a + Math.PI / 2, 0.4, 130);
    }
    if (G.well.timer <= 0) {
      G.particles.shockwave(G.well.x, G.well.y, '#c084fc', 260, 0.5, 4);
      G.well = null;
    }
  }
  if (G.event.timer <= 0) {
    G.event = null;
    G.well = null;
  }
}

G.damageBoss = function damageBoss(dmg, x, y) {
  if (G.bossInvuln) {
    // Held-HP staging (screenshot filming): sparks only, and a mere
    // kiss of hit-flash so the hull geometry stays readable under a
    // sustained laser instead of blooming into a white blob.
    G.particles.burst(x, y, '#ff4fd8', 2, angleTo(G.boss.x, G.boss.y, x, y), 0.8, 150);
    if (G.boss) G.boss.flash = Math.max(G.boss.flash, 0.3);
    return;
  }
  bossDamage(G, dmg, x, y);
};

function endRun() {
  G.state = 'gameover';
  G.newBest = G.score > G.best;
  if (G.newBest) {
    G.best = G.score;
    saveBest();
  }
  G.audio.gameOver();
}

// --- bomb ---------------------------------------------------------------------

function detonateBomb() {
  if (G.bombs <= 0 || !G.player.alive) return;
  G.bombs--;
  const p = G.player;
  G.audio.bomb();
  G.flash = 1;
  G.shake = 24;
  G.hitStop = Math.max(G.hitStop, 0.07);
  G.particles.shockwave(p.x, p.y, '#ffffff', 900, 0.7, 8);
  G.particles.shockwave(p.x, p.y, '#ff6b6b', 620, 0.55, 5);
  G.grid.applyImpulse(p.x, p.y, 620, 700);
  G.ebullets.length = 0;
  // Kill everything, including children spawned mid-blast.
  let guard = 0;
  while (guard++ < 6) {
    const alive = G.enemies.filter((e) => !e.dead);
    if (alive.length === 0) break;
    for (const e of alive) killEnemy(G, e, true);
  }
  if (G.boss && !G.boss.dead) G.damageBoss(40, G.boss.x, G.boss.y);
  G.particles.floater(p.x, p.y - 44, 'BOMB!', '#ff6b6b', 26);
}

// --- collisions -----------------------------------------------------------------

function resolveCollisions() {
  const p = G.player;
  if (!p.alive) return;

  // Enemy bodies vs the ship: the enemy dies on impact either way.
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    const rr = (e.radius + p.radius) * 0.88;
    if (dist(e.x, e.y, p.x, p.y) < rr) {
      const result = hitPlayer(G);
      killEnemy(G, e, false);
      if (result === 'gameover') { endRun(); return; }
      if (!p.alive) return;
    }
  }

  // Enemy orbs vs the ship. The hit circle comes from graze.js so
  // the graze annulus always starts exactly where a hit would land.
  for (let i = G.ebullets.length - 1; i >= 0; i--) {
    const b = G.ebullets[i];
    if (dist(b.x, b.y, p.x, p.y) < grazeHitDistance(b, p)) {
      G.ebullets.splice(i, 1);
      const result = hitPlayer(G);
      if (result === 'gameover') { endRun(); return; }
      if (!p.alive) return;
    }
  }

  // Boss hull vs the ship: damage plus a shove away.
  if (G.boss && !G.boss.dead && G.boss.spawnIn <= 0) {
    const boss = G.boss;
    if (dist(boss.x, boss.y, p.x, p.y) < boss.radius + p.radius) {
      const a = angleTo(boss.x, boss.y, p.x, p.y);
      p.vx += Math.cos(a) * 420;
      p.vy += Math.sin(a) * 420;
      const result = hitPlayer(G);
      if (result === 'gameover') endRun();
    }
  }
}

// --- simulation -------------------------------------------------------------------

// Title-screen demo battle: enemies hunt an orbiting phantom
// point and periodically burst behind the title.
function simulateTitle(dt) {
  G.player.x = ARENA_W / 2 + Math.cos(G.time * 0.45) * 260;
  G.player.y = ARENA_H / 2 + Math.sin(G.time * 0.62) * 170;
  G.player.alive = true;
  G.gravityX = 0;
  G.gravityY = 0;
  updateEnemies(G, dt);
  applyVortexCurrent(dt);
  G.demoTimer -= dt;
  if (G.demoTimer <= 0) {
    G.demoTimer = G.rng.range(0.5, 1.1);
    const alive = G.enemies.filter((e) => !e.dead);
    if (alive.length > 4) {
      const victim = G.rng.pick(alive);
      killEnemy(G, victim, false);
    }
    if (alive.length < 18) {
      const types = ['chaser', 'weaver', 'shooter', 'orbiter', 'dasher', 'splitter', 'mini', 'shatterer', 'lancer'];
      const spawned = spawnEnemy(G, G.rng.pick(types), G.rng.range(40, ARENA_W - 40), 40);
      spawned.spawnIn = 0;
    }
  }
  updateGeoms(G, dt);
  G.particles.update(dt);
  G.grid.update(dt);
}

// The Vortex Eye's current, applied as a positional drift after
// every brain has moved: hostiles in the band swirl sideways so
// approach lines bend around the ring, and loose geoms curve
// along it into readable arcs instead of resting where they fell.
// Positional (not velocity) drift is deliberate — enemy brains
// rewrite velocity every step, so a velocity push would vanish;
// a small positional swirl survives and stays deterministic.
// Mines are anchored and exempt; the boss holds its own station.
function applyVortexCurrent(dt) {
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0 || e.type === 'mine') continue;
    const s = vortexStrength(e.x, e.y);
    if (s <= 0) continue;
    const t = vortexTangent(e.x, e.y);
    const drift = 52 * s * dt;
    e.x += t.x * drift;
    e.y += t.y * drift;
  }
  for (const g of G.geoms) {
    const s = vortexStrength(g.x, g.y);
    if (s <= 0) continue;
    const t = vortexTangent(g.x, g.y);
    const drift = 74 * s * dt;
    g.x += t.x * drift;
    g.y += t.y * drift;
    // A whisper of tangential velocity too, so the vacuum stream
    // leaves the band already curved when the magnet takes over.
    g.vx += t.x * 90 * s * dt;
    g.vy += t.y * 90 * s * dt;
  }
  // The current sheds the occasional gold spark along its band,
  // so the flow direction is visible in motion, not only in the
  // chevrons. Seeded through the particle RNG: deterministic.
  if (G.rng.chance(dt * 7)) {
    const a = G.rng.angle();
    const r = VORTEX_RADIUS + G.rng.range(-46, 46);
    const sx = VORTEX_X + Math.cos(a) * r;
    const sy = VORTEX_Y + Math.sin(a) * r;
    const t = vortexTangent(sx, sy);
    G.particles.burst(sx, sy, '#ffd97a', 1, Math.atan2(t.y, t.x), 0.25, 120);
  }
}

function simulatePlaying(dt, control) {
  G.survivalTime += dt;
  G.gravityX = 0;
  G.gravityY = 0;

  if (control.bomb) detonateBomb();

  updateEvent(dt);
  updateShieldRegen(G, dt);
  updatePlayer(G, dt, control);
  updateWeapons(G, dt, control.firing);
  updateEnemies(G, dt);
  if (G.boss) updateBoss(G, dt);
  G.director.update(G, dt);
  resolveCollisions();
  // Near-miss payouts run after hits are resolved: a projectile
  // that struck the ship is already gone and cannot also graze.
  updateGrazeDetection(G, dt);
  updateGeoms(G, dt);
  applyVortexCurrent(dt);
  updatePowerups(G, dt);
  G.particles.update(dt);
  G.grid.update(dt);

  // Wave flow: clear → (draft every second wave) → next wave.
  if (G.state === 'playing') {
    if (G.nextWaveTimer > 0) {
      G.nextWaveTimer -= dt;
      if (G.nextWaveTimer <= 0) {
        if (G.pendingDraft) {
          G.pendingDraft = false;
          if (!openDraft(G)) G.beginWave(G.wave + 1);
        } else {
          G.beginWave(G.wave + 1);
        }
      }
    } else if (!isBossWave(G.wave) && G.director.isCleared(G)) {
      G.nextWaveTimer = 1.1;
      G.pendingDraft = draftDueAfterWave(G.wave, false);
      G.bannerText = 'WAVE CLEAR!';
      G.bannerColor = '#5dff7a';
      G.bannerTimer = 1.6;
      // Clear bonus scaled by the surviving multiplier rewards clean play.
      const bonus = 250 * G.wave * G.multiplier;
      G.score += bonus;
      G.particles.floater(ARENA_W / 2, ARENA_H / 2 - 60, 'BONUS +' + bonus.toLocaleString('en-US'), '#5dff7a', 24);
      G.audio.powerup();
    }
  }
}

G.simulate = function simulate(dt, control) {
  G.time += dt;
  G.input.tick(dt);
  G.bannerTimer = Math.max(0, G.bannerTimer - dt);
  G.hitFlash = Math.max(0, G.hitFlash - dt * 1.8);
  G.flash = Math.max(0, G.flash - dt * 2.6);
  G.shake = Math.max(0, G.shake - dt * 46);

  switch (G.state) {
    case 'title':
      simulateTitle(dt);
      break;
    case 'warning': {
      // Player may reposition while the alarm sounds; then the Core drops.
      G.gravityX = 0;
      G.gravityY = 0;
      updatePlayer(G, dt, control);
      updateWeapons(G, dt, control.firing);
      updateEnemies(G, dt);
      resolveCollisions();
      updateGrazeDetection(G, dt);
      updateGeoms(G, dt);
      updatePowerups(G, dt);
      G.particles.update(dt);
      G.grid.update(dt);
      G.warningTimer -= dt;
      if (G.warningTimer <= 0) G.beginBossFight();
      break;
    }
    case 'playing':
      simulatePlaying(dt, control);
      break;
    case 'draft':
      // Combat is frozen; only the cards, particles and grid breathe.
      updateDraft(G, dt);
      break;
    case 'gameover':
      G.gravityX = 0;
      G.gravityY = 0;
      updateEnemies(G, dt);
      updateGeoms(G, dt);
      G.particles.update(dt);
      G.grid.update(dt);
      break;
    case 'paused':
      break;
  }

  const intensity = G.state === 'playing' || G.state === 'warning'
    ? clamp(Math.floor(G.wave / 3) + (G.boss ? 1 : 0), 0, 3)
    : 0;
  G.audio.updateMusic(dt, intensity, G.state === 'playing' || G.state === 'warning' || G.state === 'title' || G.state === 'draft');
};

// --- input resolution -------------------------------------------------------------

function resolveControl() {
  const input = G.input;
  const p = G.player;
  const move = input.moveAxis();
  let moveX = move.x;
  let moveY = move.y;

  // Touch: glide toward the touch point, auto-aim at threats.
  if (input.touch) {
    const d = dist(p.x, p.y, input.touch.x, input.touch.y);
    if (d > 24) {
      const a = angleTo(p.x, p.y, input.touch.x, input.touch.y);
      moveX = Math.cos(a);
      moveY = Math.sin(a);
    } else {
      moveX = 0;
      moveY = 0;
    }
    const target = nearestEnemy(G, p.x, p.y) || G.boss;
    if (target) G.lastAimAngle = leadAngle(p.x, p.y, target);
    return { moveX, moveY, aimAngle: G.lastAimAngle, firing: true, dash: false, bomb: false };
  }

  const aimKeys = input.aimAxis();
  if (aimKeys) {
    G.lastAimAngle = Math.atan2(aimKeys.y, aimKeys.x);
  } else if (input.mouseIsAiming()) {
    G.lastAimAngle = angleTo(p.x, p.y, input.mouse.x, input.mouse.y);
  }
  return {
    moveX,
    moveY,
    aimAngle: G.lastAimAngle,
    firing: input.firing(),
    dash: input.dashPressed(),
    bomb: input.bombPressed(),
  };
}

function handleMetaKeys() {
  const input = G.input;
  if (input.anyGesture) G.audio.ensure();
  if (input.mutePressed()) G.audio.setMuted(!G.audio.muted);
  if (G.state === 'title' && input.wasPressed('Enter')) {
    G.audio.ensure();
    G.startRun();
  } else if ((G.state === 'playing' || G.state === 'warning') && input.wasPressed('KeyP')) {
    G.state = 'paused';
  } else if (G.state === 'paused' && input.wasPressed('KeyP')) {
    // Resume into the warning state only if a boss wave has not yet
    // spawned its boss; otherwise straight back into play.
    G.state = isBossWave(G.wave) && !G.boss ? 'warning' : 'playing';
  } else if (G.state === 'gameover') {
    if (input.wasPressed('KeyR')) G.startRun();
    else if (input.wasPressed('Enter')) {
      G.state = 'title';
      seedTitleDemo();
    }
  }
}

// Populate the title backdrop with a fresh demo skirmish.
function seedTitleDemo() {
  G.enemies = [];
  G.geoms = [];
  G.ebullets = [];
  G.boss = null;
  G.player = createPlayer();
  G.demoTimer = 0.6;
  const types = ['chaser', 'weaver', 'shooter', 'orbiter', 'splitter', 'dasher', 'mini', 'shatterer', 'lancer', 'chaser'];
  for (let i = 0; i < 14; i++) {
    const e = spawnEnemy(G, types[i % types.length], G.rng.range(60, ARENA_W - 60), G.rng.range(60, ARENA_H - 60));
    e.spawnIn = 0;
  }
}

// --- rendering ----------------------------------------------------------------------

function render() {
  const shakeX = G.shake > 0 ? G.rng.range(-G.shake, G.shake) : 0;
  const shakeY = G.shake > 0 ? G.rng.range(-G.shake, G.shake) : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);
  G.grid.draw(ctx, shakeX, shakeY);
  // The Vortex Eye paints over the grid but under everything that
  // fights: architecture first, then the battle on top of it.
  // On menu screens the ring dims to a backdrop so recap and
  // briefing text never compete with its segments.
  if (G.state === 'title' || G.state === 'gameover') ctx.globalAlpha = 0.42;
  drawVortexEye(ctx, G.time, !!G.vortexRiding && G.state !== 'title');
  ctx.globalAlpha = 1;
  // Decorative particles draw UNDER the entities: at full density
  // explosion bloom must never wash out a hull silhouette or an
  // enemy orb. Only lightning and score text (drawOver) sit above.
  G.particles.drawUnder(ctx);
  drawGeoms(G, ctx);
  drawPowerups(G, ctx);
  drawEnemies(G, ctx);
  drawBoss(G, ctx);
  drawWeapons(G, ctx);
  if (G.state !== 'title') drawPlayer(G, ctx);
  G.particles.drawOver(ctx);
  ctx.restore();

  if (G.state === 'playing' || G.state === 'warning' || G.state === 'paused' || G.state === 'draft') {
    drawHUD(G, ctx);
  }
  drawOverlays(G, ctx);
  if (G.state === 'title') drawTitleScreen(G, ctx);
  else if (G.state === 'draft') drawDraftScreen(G, ctx);
  else if (G.state === 'paused') drawPauseScreen(G, ctx);
  else if (G.state === 'gameover') drawGameOverScreen(G, ctx);
}

// --- main loop ------------------------------------------------------------------------

let lastTimestamp = 0;
let accumulator = 0;

function frame(timestamp) {
  requestAnimationFrame(frame);
  if (G.frozen) {
    render();
    return;
  }
  if (!lastTimestamp) lastTimestamp = timestamp;
  let frameDt = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  if (frameDt > 0.25) frameDt = 0.25;

  handleMetaKeys();

  // Hit-stop: freeze the simulation briefly on big impacts.
  if (G.hitStop > 0) {
    G.hitStop -= frameDt;
    render();
    return;
  }

  accumulator += frameDt;
  let steps = 0;
  while (accumulator >= STEP && steps < 5) {
    G.simulate(STEP, resolveControl());
    accumulator -= STEP;
    steps++;
  }
  if (steps === 5) accumulator = 0;
  G.input.clearPressed();
  G.input.clickedAt = null;
  render();
}

// --- boot -----------------------------------------------------------------------------

// Exposed for automated smoke tests and curious consoles; the game
// itself never reads it back.
window.__neonVortex = G;

if (shotParams) {
  stageShot(G, shotParams.shot);
} else {
  seedTitleDemo();
}
requestAnimationFrame(frame);
