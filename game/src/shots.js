// shots.js — deterministic screenshot staging.
//
// The game accepts ?shot=title|wave|upgrade|boss|gameover&seed=N. In
// shot mode the battlefield is built from the seeded RNG, simulated
// forward with an autopilot pilot so the action looks genuinely played
// (bullets in flight, explosions mid-bloom, geoms streaming), then
// frozen at the peak moment. The v3 scenes deliberately stage the new
// systems: the wave shot shows a cracked shatterer, a lancer painting
// its sight-line, chain lightning and a GEOM RUSH; the upgrade shot
// freezes the three-card draft mid-hover. A readiness flag
// (body[data-ready] + window.__shotReady) tells the headless
// screenshot runner exactly when to capture.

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
  const types = ['chaser', 'weaver', 'shooter', 'orbiter', 'splitter', 'dasher', 'mini', 'carrier', 'shatterer', 'lancer'];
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
  G.wave = 9;
  G.director.active = false; // staging controls the population directly
  G.score = 284750;
  G.best = 391200;
  G.chain = 368;             // → multiplier ×47
  G.chainTimer = 4;
  G.multiplier = 47;
  G.maxMultiplier = 52;
  G.weapon = 'spread';
  G.bombs = 4;
  G.player.lives = 3;
  G.kills = 412;
  G.geomsCollected = 1310;
  G.survivalTime = 238;
  G.bannerTimer = 0;
  G.player.invuln = 999;   // the staged pilot must survive filming
  G.player.shield = true;  // shield ring reads beautifully in stills
  // A mid-run build: the HUD tiles and the wider spread tell the story.
  G.upgrades.stacks.extraShot = 1;
  G.upgrades.stacks.pierce = 1;
  G.upgrades.stacks.lightning = 2;
  G.upgrades.stacks.magnet = 1;
  G.upgrades.stacks.rapidFire = 1;
  G.upgrades.picks = 4;
  // GEOM RUSH in progress: rain + the event chip in the HUD.
  G.event = { kind: 'rush', timer: 8.4, spawnTimer: 0 };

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
  // The new archetypes, placed for the camera: a cracked shatterer
  // upper-left, lancers on both flanks, fresh shards mid-burst.
  const shatterer = spawnEnemy(G, 'shatterer', 300, 210);
  shatterer.spawnIn = 0;
  shatterer.hp = Math.round(shatterer.maxHp * 0.4);
  const lancerL = spawnEnemy(G, 'lancer', 120, 430);
  lancerL.spawnIn = 0;
  const lancerR = spawnEnemy(G, 'lancer', ARENA_W - 120, 360);
  lancerR.spawnIn = 0;
  for (let i = 0; i < 3; i++) {
    const shard = spawnEnemy(G, 'shard', 880 + i * 46, 250 + i * 30);
    shard.spawnIn = 0;
    shard.burstTime = 0.2;
    shard.burstVx = -180;
    shard.burstVy = 90 + i * 40;
  }
  spawnPowerup(G, 'missiles', 640, 300);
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
  G.event = { kind: 'rush', timer: 8.4, spawnTimer: 0 };
  // Final staging: a lancer caught mid-telegraph (sight-line painted
  // on the ship), a fresh shatterer cracking open, and an ARC
  // CONDUCTOR bolt still in the air.
  let lancer = G.enemies.find((e) => e.type === 'lancer' && !e.dead);
  if (!lancer) {
    lancer = spawnEnemy(G, 'lancer', 150, 420);
    lancer.spawnIn = 0;
  }
  lancer.state = 'aim';
  lancer.stateTime = 0.52;
  lancer.aimAngle = angleTo(lancer.x, lancer.y, G.player.x, G.player.y);
  lancer.aimX = lancer.x + Math.cos(lancer.aimAngle) * 720;
  lancer.aimY = lancer.y + Math.sin(lancer.aimAngle) * 720;
  lancer.angle = lancer.aimAngle;
  let shattererLate = G.enemies.find((e) => e.type === 'shatterer' && !e.dead);
  if (!shattererLate) {
    shattererLate = spawnEnemy(G, 'shatterer', 330, 200);
    shattererLate.spawnIn = 0;
  }
  shattererLate.hp = Math.round(shattererLate.maxHp * 0.35);
  // Kill clustered hostiles until the lightning visibly arcs.
  let boltGuard = 0;
  while (G.particles.bolts.length === 0 && boltGuard++ < 7) {
    const cluster = G.enemies.filter((e) => !e.dead && e.spawnIn <= 0 && e.type !== 'lancer' && e.type !== 'shatterer');
    if (cluster.length === 0) break;
    killEnemy(G, cluster[Math.floor(cluster.length / 2)], true);
    runSteps(G, 1, (g) => autopilotControl(g));
    // Re-pin the lancer telegraph (the step above may have fired it).
    lancer.state = 'aim';
    lancer.stateTime = 0.52;
    lancer.aimAngle = angleTo(lancer.x, lancer.y, G.player.x, G.player.y);
    lancer.aimX = lancer.x + Math.cos(lancer.aimAngle) * 720;
    lancer.aimY = lancer.y + Math.sin(lancer.aimAngle) * 720;
    lancer.angle = lancer.aimAngle;
  }
  G.chainTimer = 4;
  G.chain = 368;
  G.multiplier = 47;
  // Re-centre the ship for the portrait and keep the spread pellets
  // (with SPLIT CANNON's extra lanes) in the air. Powerups are
  // cleared so a stray pickup cannot swap the staged weapon, and a
  // final clustered kill refreshes the lightning bolt for the freeze.
  G.weapon = 'spread';
  G.powerups.length = 0;
  G.player.x = 600;
  G.player.y = 540;
  G.player.vx = 0;
  G.player.vy = 0;
  runSteps(G, 5, (g) => autopilotControl(g));
  G.weapon = 'spread';
  let boltGuard2 = 0;
  while (G.particles.bolts.length === 0 && boltGuard2++ < 7) {
    const cluster = G.enemies.filter((e) => !e.dead && e.spawnIn <= 0 && e.type !== 'lancer' && e.type !== 'shatterer');
    if (cluster.length === 0) break;
    killEnemy(G, cluster[Math.floor(cluster.length / 2)], true);
    runSteps(G, 1, (g) => autopilotControl(g));
  }
  runSteps(G, 2, (g) => autopilotControl(g));
  G.weapon = 'spread';
  lancer.state = 'aim';
  lancer.stateTime = 0.52;
  lancer.aimAngle = angleTo(lancer.x, lancer.y, G.player.x, G.player.y);
  lancer.aimX = lancer.x + Math.cos(lancer.aimAngle) * 720;
  lancer.aimY = lancer.y + Math.sin(lancer.aimAngle) * 720;
  lancer.angle = lancer.aimAngle;
  G.chainTimer = 4;
  G.chain = 368;
  G.multiplier = 47;
  G.player.invuln = 0;
  G.player.alive = true;
  freeze(G);
}

function stageUpgrade(G) {
  G.startRun();
  G.wave = 4;
  G.director.active = false;
  G.score = 96420;
  G.best = 391200;
  G.chain = 96;
  G.chainTimer = 4;
  G.multiplier = 13;
  G.maxMultiplier = 21;
  G.weapon = 'twin';
  G.bombs = 3;
  G.player.lives = 3;
  G.kills = 148;
  G.geomsCollected = 402;
  G.survivalTime = 96;
  G.player.invuln = 999;
  G.player.shield = true;
  // Two drafts already banked, so the BUILD summary has content.
  G.upgrades.stacks.magnet = 1;
  G.upgrades.stacks.dashMod = 1;
  G.upgrades.picks = 2;

  // A lived-in battlefield behind the cards.
  stageFormation(G, 'ring', 10);
  stageFormation(G, 'spiral', 9);
  stageFormation(G, 'wall', 7);
  spawnEnemy(G, 'shatterer', 1050, 190).spawnIn = 0;
  spawnEnemy(G, 'lancer', 160, 620).spawnIn = 0;
  runSteps(G, 110, (g) => autopilotControl(g));
  const victim = G.enemies.find((e) => !e.dead && e.spawnIn <= 0);
  if (victim) killEnemy(G, victim, true);
  runSteps(G, 6, (g) => autopilotControl(g));

  // Open the draft with a photogenic spread of options and let the
  // entrance animation settle; the default mouse position hovers the
  // middle card, lifting it for the capture.
  G.draft = { options: ['extraShot', 'lightning', 'shieldRegen'], hover: 1, age: 0, picked: -1, pickTimer: 0 };
  G.state = 'draft';
  runSteps(G, 40, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  G.draft.age = 1.2;
  G.draft.hover = 1;
  G.bannerTimer = 0;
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
  G.bombs = 3;
  G.player.lives = 3;
  G.kills = 689;
  G.geomsCollected = 1980;
  G.survivalTime = 352;
  G.bannerTimer = 0;
  G.player.invuln = 999;   // survive the bullet curtain while filming
  G.player.shield = true;
  // A boss-ready build on the HUD: overcharged piercing laser.
  G.upgrades.stacks.damage = 1;
  G.upgrades.stacks.pierce = 1;
  G.upgrades.stacks.extraShot = 1;
  G.upgrades.stacks.shieldRegen = 1;
  G.upgrades.stacks.lightning = 1;
  G.upgrades.picks = 5;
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
  // Escorts around the arena, including the new archetypes.
  stageFormation(G, 'corners', 8);
  spawnEnemy(G, 'shooter', 180, 420).spawnIn = 0;
  spawnEnemy(G, 'shooter', ARENA_W - 180, 420).spawnIn = 0;
  const bossLancer = spawnEnemy(G, 'lancer', ARENA_W - 150, 560);
  bossLancer.spawnIn = 0;
  const bossShatterer = spawnEnemy(G, 'shatterer', 170, 180);
  bossShatterer.spawnIn = 0;
  bossShatterer.hp = Math.round(bossShatterer.maxHp * 0.6);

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
  // One minion explosion plus a shockwave for the frozen frame, and
  // a lancer caught mid-telegraph on the flank.
  const victim = G.enemies.find((e) => !e.dead && e.spawnIn <= 0 && e.type !== 'lancer');
  if (victim) killEnemy(G, victim, true);
  runSteps(G, 5, bossControl);
  const flankLancer = G.enemies.find((e) => e.type === 'lancer' && !e.dead);
  if (flankLancer) {
    flankLancer.state = 'aim';
    flankLancer.stateTime = 0.45;
    flankLancer.aimAngle = angleTo(flankLancer.x, flankLancer.y, G.player.x, G.player.y);
    flankLancer.aimX = flankLancer.x + Math.cos(flankLancer.aimAngle) * 720;
    flankLancer.aimY = flankLancer.y + Math.sin(flankLancer.aimAngle) * 720;
    flankLancer.angle = flankLancer.aimAngle;
  }
  G.boss.hp = Math.round(G.boss.maxHp * 0.58);
  // Portrait framing: ship centred low, Core un-flashed so its
  // phase colours read, laser still trained on the hull.
  G.player.x = ARENA_W / 2;
  G.player.y = 620;
  G.player.vx = 0;
  G.player.vy = 0;
  runSteps(G, 4, bossControl);
  G.boss.flash = 0;
  G.boss.hp = Math.round(G.boss.maxHp * 0.58);
  const flank2 = G.enemies.find((e) => e.type === 'lancer' && !e.dead);
  if (flank2) {
    flank2.state = 'aim';
    flank2.stateTime = 0.45;
    flank2.aimAngle = angleTo(flank2.x, flank2.y, G.player.x, G.player.y);
    flank2.aimX = flank2.x + Math.cos(flank2.aimAngle) * 720;
    flank2.aimY = flank2.y + Math.sin(flank2.aimAngle) * 720;
    flank2.angle = flank2.aimAngle;
  }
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
  G.upgrades.stacks.extraShot = 2;
  G.upgrades.stacks.lightning = 2;
  G.upgrades.stacks.magnet = 1;
  G.upgrades.picks = 5;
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
    case 'upgrade': stageUpgrade(G); break;
    case 'boss': stageBoss(G); break;
    case 'gameover': stageGameOver(G); break;
    default: stageTitle(G); break;
  }
}
