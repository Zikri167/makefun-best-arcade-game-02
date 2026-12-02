// shots.js — deterministic screenshot staging.
//
// The game accepts ?shot=title|wave|boss|gameover&seed=N. In shot mode
// the battlefield is built from the seeded RNG, simulated forward with an
// autopilot pilot so the action looks genuinely played (bullets in
// flight, explosions mid-bloom, geoms streaming), then frozen at the
// peak moment. A readiness flag (body[data-ready] + window.__shotReady)
// tells the headless screenshot runner exactly when to capture.

import { ARENA_W, ARENA_H, angleTo, clamp, dist } from './vec.js';
import { spawnEnemy, spawnSnake, killEnemy, nearestEnemy, enemyCount } from './enemies.js';
import { stageFormation } from './waves.js';
import { spawnGeoms } from './geoms.js';
import { spawnPowerup } from './powerups.js';
import { leadAngle } from './weapons.js';

const STEP = 1 / 60;

// An autopilot that flies like a decent human: leads its targets, keeps
// a fighting distance, strafes, dodges orbs and vacuums geoms. It speaks
// the same control interface as the real input layer.
export function autopilotControl(G, opts = {}) {
  const p = G.player;
  const target = nearestEnemy(G, p.x, p.y) || (G.boss && !G.boss.dead ? G.boss : null);
  let aimAngle = p.angle;
  if (target) aimAngle = leadAngle(p.x, p.y, target);

  // Steering: desired velocity blends spacing, strafing and dodging.
  let dx = 0;
  let dy = 0;
  if (target) {
    const d = dist(p.x, p.y, target.x, target.y);
    const away = angleTo(target.x, target.y, p.x, p.y);
    const want = opts.holdDistance || 240;
    const radial = clamp((want - d) / 120, -1, 1);
    dx += Math.cos(away) * radial;
    dy += Math.sin(away) * radial;
    // Strafe perpendicular, flipping direction every couple of seconds.
    const strafeDir = Math.floor(G.time / 2.3) % 2 === 0 ? 1 : -1;
    dx += Math.cos(away + Math.PI / 2) * 0.75 * strafeDir;
    dy += Math.sin(away + Math.PI / 2) * 0.75 * strafeDir;
  }
  // Dodge incoming orbs.
  for (const b of G.ebullets) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < 110) {
      const a = angleTo(b.x, b.y, p.x, p.y);
      dx += Math.cos(a) * 1.4;
      dy += Math.sin(a) * 1.4;
    }
  }
  // Drift toward geom clusters when safe-ish.
  if (G.geoms.length > 4) {
    let gx = 0;
    let gy = 0;
    let n = 0;
    for (const g of G.geoms) {
      if (dist(p.x, p.y, g.x, g.y) < 260) { gx += g.x; gy += g.y; n++; }
    }
    if (n > 0) {
      const a = angleTo(p.x, p.y, gx / n, gy / n);
      dx += Math.cos(a) * 0.4;
      dy += Math.sin(a) * 0.4;
    }
  }
  // Stay off the walls.
  if (p.x < 140) dx += 0.8;
  if (p.x > ARENA_W - 140) dx -= 0.8;
  if (p.y < 140) dy += 0.8;
  if (p.y > ARENA_H - 140) dy -= 0.8;

  const len = Math.hypot(dx, dy) || 1;
  const dash = target && dist(p.x, p.y, target.x, target.y) < 90 && p.dashCooldown <= 0;
  return {
    moveX: dx / len,
    moveY: dy / len,
    aimAngle,
    firing: true,
    dash,
    bomb: false,
  };
}

function runSteps(G, steps, controlFn) {
  for (let i = 0; i < steps; i++) {
    G.simulate(STEP, controlFn(G));
  }
}

// Freeze the world and signal the screenshot runner.
function freeze(G) {
  G.frozen = true;
  G.shake = 0;
  G.hitStop = 0;
  document.body.dataset.ready = '1';
  window.__shotReady = true;
}

function stageTitle(G) {
  G.state = 'title';
  G.time = 10; // keeps the PRESS ENTER prompt visible in the capture
  G.best = 184520;
  // A living demo battle behind the title type.
  const types = ['chaser', 'weaver', 'shooter', 'orbiter', 'splitter', 'dasher', 'mini', 'carrier'];
  for (let i = 0; i < 26; i++) {
    const e = spawnEnemy(G, G.rng.pick(types), G.rng.range(60, ARENA_W - 60), G.rng.range(60, ARENA_H - 60));
    e.spawnIn = 0;
  }
  spawnSnake(G, 240, 140, 7);
  spawnSnake(G, ARENA_W - 240, ARENA_H - 140, 6);
  spawnEnemy(G, 'mine', 210, 620).spawnIn = 0;
  spawnEnemy(G, 'mine', ARENA_W - 210, 180).spawnIn = 0;
  for (const e of G.enemies) e.spawnIn = 0;
  runSteps(G, 170, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  // Staggered explosions for colour behind the title.
  const victims = G.enemies.filter((e) => !e.dead);
  for (let i = 0; i < 4 && i < victims.length; i++) {
    const v = victims[Math.floor((i / 4) * victims.length)];
    G.particles.explode(v.x, v.y, v.color, 1.35);
    G.particles.shockwave(v.x, v.y, v.color, 90, 0.4, 3);
    spawnGeoms(G, v.x, v.y, 5);
    runSteps(G, 6, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  }
  runSteps(G, 8, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  G.time = 10;
  freeze(G);
}

function stageWave(G) {
  G.startRun();
  G.wave = 7;
  G.director.active = false; // staging controls the population directly
  G.score = 284750;
  G.best = 391200;
  G.chain = 368;             // → multiplier ×47
  G.chainTimer = 4;
  G.multiplier = 47;
  G.maxMultiplier = 52;
  G.weapon = 'spread';
  G.bombs = 3;
  G.player.lives = 3;
  G.kills = 412;
  G.geomsCollected = 1310;
  G.survivalTime = 238;
  G.bannerTimer = 0;
  G.player.invuln = 999;   // the staged pilot must survive filming
  G.player.shield = true;  // shield ring reads beautifully in stills

  // Build a dense mixed battlefield from every formation at once.
  stageFormation(G, 'ring', 14);
  stageFormation(G, 'wall', 10);
  stageFormation(G, 'spiral', 12);
  stageFormation(G, 'pincers', 10);
  stageFormation(G, 'rain', 8);
  spawnSnake(G, 300, 120, 8);
  spawnEnemy(G, 'carrier', 1020, 170).spawnIn = 0;
  spawnEnemy(G, 'mine', 360, 560).spawnIn = 0;
  spawnEnemy(G, 'mine', 940, 600).spawnIn = 0;
  spawnPowerup(G, 'laser', 640, 300);
  spawnPowerup(G, 'shield', 430, 640);

  runSteps(G, 150, (g) => autopilotControl(g));

  // Top the arena back up so the frozen frame is packed, then set off
  // staggered explosions so several blooms overlap in the capture.
  let guard = 0;
  while (enemyCount(G) < 36 && guard++ < 8) {
    stageFormation(G, G.rng.pick(['ring', 'spiral', 'wall', 'pincers']), 8);
  }
  G.chain = 368;
  G.chainTimer = 4;
  G.multiplier = 47;
  G.score = Math.max(G.score, 284750);

  const alive = G.enemies.filter((e) => !e.dead && e.spawnIn <= 0);
  const boomAt = [alive[2], alive[9], alive[17], alive[25]].filter(Boolean);
  boomAt.forEach((victim, i) => {
    runSteps(G, 5, (g) => autopilotControl(g));
    if (!victim.dead) killEnemy(G, victim, true);
    if (i === 1) G.player.dashCooldown = 0;
  });
  // Final moments: dash through the swarm for a trail, keep firing.
  runSteps(G, 6, (g) => {
    const c = autopilotControl(g);
    c.dash = true;
    return c;
  });
  runSteps(G, 4, (g) => autopilotControl(g));
  // Two extra blooms at different ages so the frozen frame crackles.
  const late = G.enemies.filter((e) => !e.dead && e.spawnIn <= 0);
  if (late.length > 6) {
    G.particles.explode(late[3].x, late[3].y, late[3].color, 1.5);
    runSteps(G, 7, (g) => autopilotControl(g));
    const late2 = G.enemies.filter((e) => !e.dead && e.spawnIn <= 0);
    if (late2.length > 10) G.particles.explode(late2[8].x, late2[8].y, '#ffffff', 1.1);
    runSteps(G, 3, (g) => autopilotControl(g));
  }
  // Lock the headline numbers for the capture and show a solid ship.
  G.chainTimer = 4;
  G.chain = 368;
  G.multiplier = 47;
  G.score = Math.max(G.score, 284750);
  G.player.invuln = 0;
  G.player.alive = true;
  freeze(G);
}

function stageBoss(G) {
  G.startRun();
  G.wave = 10;
  G.score = 486120;
  G.best = 512340;
  G.chain = 232;             // → multiplier ×30
  G.chainTimer = 4;
  G.multiplier = 30;
  G.maxMultiplier = 44;
  G.weapon = 'laser';
  G.bombs = 2;
  G.player.lives = 3;
  G.kills = 689;
  G.geomsCollected = 1980;
  G.survivalTime = 352;
  G.bannerTimer = 0;
  G.player.invuln = 999;   // survive the bullet curtain while filming
  G.director.active = false;
  G.beginBossFight();
  G.bossInvuln = true;       // hold HP at the staged value while filming
  G.bossPinned = true;       // centre the bullet curtain for the capture
  G.boss.spawnIn = 0;
  G.boss.hp = Math.round(G.boss.maxHp * 0.58); // phase 2, bar ~58%
  G.boss.phase = 2;
  G.boss.x = ARENA_W / 2;
  G.boss.y = 258;
  G.player.x = ARENA_W / 2;
  G.player.y = 610;
  // Escorts around the arena.
  stageFormation(G, 'corners', 8);
  spawnEnemy(G, 'shooter', 180, 420).spawnIn = 0;
  spawnEnemy(G, 'shooter', ARENA_W - 180, 420).spawnIn = 0;

  // Let the spiral curtain build until the screen is full of orbs. The
  // pilot keeps its laser trained on the Core throughout.
  const bossControl = (g) => {
    const c = autopilotControl(g, { holdDistance: 320 });
    if (g.boss) c.aimAngle = angleTo(g.player.x, g.player.y, g.boss.x, g.boss.y);
    c.firing = true;
    return c;
  };
  runSteps(G, 300, bossControl);
  let guard = 0;
  while (G.ebullets.length < 110 && guard++ < 20) {
    runSteps(G, 12, bossControl);
  }
  // One minion explosion plus a shockwave for the frozen frame.
  const victim = G.enemies.find((e) => !e.dead && e.spawnIn <= 0);
  if (victim) killEnemy(G, victim, true);
  runSteps(G, 5, bossControl);
  G.boss.hp = Math.round(G.boss.maxHp * 0.58);
  G.chainTimer = 4;
  G.chain = 232;
  G.multiplier = 30;
  G.player.invuln = 0;
  G.player.alive = true;
  freeze(G);
}

function stageGameOver(G) {
  G.startRun();
  G.wave = 12;
  G.score = 512340;
  G.best = 512340;
  G.newBest = true;
  G.kills = 847;
  G.maxMultiplier = 96;
  G.geomsCollected = 2134;
  G.survivalTime = 431;
  G.multiplier = 1;
  G.chain = 0;
  G.director.active = false;
  // Smouldering battlefield behind the results panel.
  stageFormation(G, 'ring', 12);
  stageFormation(G, 'spiral', 10);
  stageFormation(G, 'wall', 8);
  spawnEnemy(G, 'carrier', 1050, 180).spawnIn = 0;
  spawnEnemy(G, 'carrier', 200, 620).spawnIn = 0;
  spawnSnake(G, 220, 160, 7);
  G.player.alive = false;
  G.player.lives = 0;
  runSteps(G, 40, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  const alive = G.enemies.filter((e) => !e.dead);
  for (const v of alive.slice(0, 3)) {
    G.particles.explode(v.x, v.y, v.color, 1.3);
    spawnGeoms(G, v.x, v.y, 5);
  }
  runSteps(G, 10, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  G.state = 'gameover';
  G.time = 10; // keeps PRESS R visible
  freeze(G);
}

export function parseShotParams() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  const seedText = params.get('seed') || '7';
  return { shot, seedText };
}

export function stageShot(G, kind) {
  switch (kind) {
    case 'title': stageTitle(G); break;
    case 'wave': stageWave(G); break;
    case 'boss': stageBoss(G); break;
    case 'gameover': stageGameOver(G); break;
    default: stageTitle(G); break;
  }
}
