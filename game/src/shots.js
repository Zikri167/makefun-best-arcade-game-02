// shots.js — deterministic screenshot staging.
//
// The game accepts ?shot=title|wave|upgrade|boss|gameover&seed=N. In
// shot mode the battlefield is built from the seeded RNG, simulated
// forward so the action looks genuinely played (bullets in flight, an
// explosion mid-bloom, geoms streaming), then frozen at the peak
// moment. The v4 scenes are composed for legibility first: the wave
// cover keeps the ship centred under a clean HUD with a graze popup
// fresh beside it, the boss frame holds the Core at 62% hull with
// its geometry un-flashed and the laser chewing its flank, the
// upgrade frame freezes the three-card draft mid-hover, and the
// game-over frame recaps a rich finished run. A readiness flag
// (body[data-ready] + window.__shotReady) tells the headless
// screenshot runner exactly when to capture.

import { ARENA_W, ARENA_H, TAU, angleTo, clamp, dist } from './vec.js';
import { spawnEnemy, spawnSnake, killEnemy, nearestEnemy } from './enemies.js';
import { spawnGeoms, multiplierOf } from './geoms.js';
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

// Stage one graze: an enemy orb on a line that shaves past the ship
// on the side away from its gunfire, close enough to pay the graze
// bonus but clear of the hit circle. The caller runs ~15 steps
// afterwards so the GRAZE popup is still fresh beside the ship when
// the frame freezes.
export function stageGrazePass(G) {
  const p = G.player;
  G.ebullets.push({
    x: p.x - 64,
    y: p.y + 26,
    vx: 330,
    vy: -20,
    radius: 6,
    color: '#ff9f1c',
    seed: G.rng.range(0, TAU),
    life: 6,
  });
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
  G.flash = 0;
  G.hitFlash = 0;
  document.body.dataset.ready = '1';
  window.__shotReady = true;
}

// Spawn an enemy already materialised, ready for the camera.
function placeEnemy(G, type, x, y) {
  const e = spawnEnemy(G, type, x, y);
  e.spawnIn = 0;
  e.flash = 0;
  return e;
}

// Drop one resting geom at an exact spot (composed loot, not confetti).
function placeGeom(G, x, y) {
  G.geoms.push({
    x, y, vx: 0, vy: 0,
    seed: G.rng.range(0, TAU),
    life: 14,
    magnet: 0,
  });
}

// Place one enemy orb mid-flight.
function placeOrb(G, x, y, vx, vy, color = '#ff9f1c', radius = 6) {
  G.ebullets.push({
    x, y, vx, vy, radius, color,
    seed: G.rng.range(0, TAU),
    life: 6,
  });
}

// Hold a lancer in its aim telegraph, sight-line painted on the ship.
function pinLancerAim(G, lancer, stateTime = 0.52) {
  lancer.state = 'aim';
  lancer.stateTime = stateTime;
  lancer.aimAngle = angleTo(lancer.x, lancer.y, G.player.x, G.player.y);
  lancer.aimX = lancer.x + Math.cos(lancer.aimAngle) * 720;
  lancer.aimY = lancer.y + Math.sin(lancer.aimAngle) * 720;
  lancer.angle = lancer.aimAngle;
  lancer.vx = 0;
  lancer.vy = 0;
}

// Lock the headline scoring numbers for the capture.
function lockChain(G, chain) {
  G.chain = chain;
  G.chainTimer = 4;
  G.chainDecay = 0;
  G.multiplier = multiplierOf(G);
  if (G.multiplier > G.maxMultiplier) G.maxMultiplier = G.multiplier;
}

// Keep only the floating labels the composition calls for.
function pruneFloaters(G, keep) {
  G.particles.floaters = G.particles.floaters.filter(keep);
}

// Hand the arena to the staging: no director spawns, no banners, no
// mid-wave event chip competing with the headline HUD.
function clearStagingField(G) {
  G.director.active = false;
  G.director.queue = [];
  G.director.budgetLeft = 0;
  G.event = null;
  G.well = null;
  G.bannerTimer = 0;
  G.nextWaveTimer = -1;
}

export function stageTitleShot(G) {
  G.state = 'title';
  G.time = 10; // keeps the PRESS ENTER prompt visible in the capture
  G.best = 391200;
  // A living demo battle behind the title type.
  const types = ['chaser', 'weaver', 'shooter', 'orbiter', 'splitter', 'dasher', 'mini', 'carrier', 'shatterer', 'lancer'];
  for (let i = 0; i < 22; i++) {
    const e = spawnEnemy(G, G.rng.pick(types), G.rng.range(60, ARENA_W - 60), G.rng.range(60, ARENA_H - 60));
    e.spawnIn = 0;
  }
  spawnSnake(G, 240, 140, 6);
  spawnEnemy(G, 'mine', 210, 620).spawnIn = 0;
  for (const e of G.enemies) e.spawnIn = 0;
  const idle = () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false });
  runSteps(G, 150, idle);
  const victims = G.enemies.filter((e) => !e.dead);
  for (let i = 0; i < 3 && i < victims.length; i++) {
    const v = victims[Math.floor((i / 3) * victims.length)];
    G.particles.explode(v.x, v.y, v.color, 1.3);
    spawnGeoms(G, v.x, v.y, 4);
    runSteps(G, 6, idle);
  }
  runSteps(G, 8, idle);
  G.time = 10;
  freeze(G);
}

// The cover frame: a dense mid-wave fight a stranger can read at
// a glance — big score over the chain and graze-heat meters,
// labelled lives/shield/build top-left, wave and hostiles
// top-right, and the ship riding the Vortex Eye's gold current
// south-east of the eye, its heat ring burning red in the drain
// zone with the overheat warning still fresh beside it. Two
// explosions bloom at different ages, a shooter fan and an
// orbiter ring hang mid-flight, geoms curve along the current
// into the ship, every marquee enemy is on stage, two attack
// telegraphs are held open (the shooter's charge ring, the
// orbiter's pulse ticks) and a fresh ambush ring materialises
// at the south-east — spectacular, but every silhouette still
// owns its outline.
export function stageWaveCoverShot(G) {
  G.startRun();
  G.wave = 9;
  clearStagingField(G);
  G.best = 512340;
  G.kills = 418;
  G.geomsCollected = 1310;
  G.grazes = 96;
  G.survivalTime = 238;
  G.weapon = 'spread';
  G.bombs = 3;
  G.player.lives = 3;
  G.player.invuln = 999;   // the staged pilot must survive filming
  G.player.shield = true;  // shield ring reads beautifully in stills
  // On the Vortex Eye's centreline (radius 168 from 640,400):
  // the current chip, the brightened segments and the curved
  // geom stream all tell the same story in the still.
  G.player.x = 790;
  G.player.y = 505;
  G.player.vx = 0;
  G.player.vy = 0;
  // A mid-run build on the HUD tiles: wider spread, piercing,
  // faster trigger, chain lightning, geom magnet.
  G.upgrades.stacks.extraShot = 1;
  G.upgrades.stacks.pierce = 1;
  G.upgrades.stacks.rapidFire = 1;
  G.upgrades.stacks.lightning = 1;
  G.upgrades.stacks.magnet = 1;
  G.upgrades.picks = 5;
  lockChain(G, 512); // ×65 — graze and kill popups price off this
  G.maxMultiplier = 71;

  // --- composed hostiles, spaced so every silhouette reads ---------
  const shatterer = placeEnemy(G, 'shatterer', 320, 205);
  shatterer.hp = Math.round(shatterer.maxHp * 0.35); // cracked open
  const shardA = placeEnemy(G, 'shard', 408, 268);
  shardA.burstTime = 0.25; shardA.burstVx = 150; shardA.burstVy = 120;
  const shardB = placeEnemy(G, 'shard', 252, 302);
  shardB.burstTime = 0.25; shardB.burstVx = 190; shardB.burstVy = 60;
  const lancer = placeEnemy(G, 'lancer', 150, 430);
  pinLancerAim(G, lancer, 0.3);
  const carrier = placeEnemy(G, 'carrier', 1005, 225); // pellet target
  const shooter = placeEnemy(G, 'shooter', 1010, 400);
  shooter.fireTimer = 0.02; // burst of orbs during filming
  const dasher = placeEnemy(G, 'dasher', 470, 590);
  dasher.state = 'telegraph';
  dasher.stateTime = 0.18;
  dasher.dashAngle = angleTo(dasher.x, dasher.y, G.player.x, G.player.y);
  dasher.angle = dasher.dashAngle;
  placeEnemy(G, 'chaser', 520, 215);
  const victim = placeEnemy(G, 'chaser', 865, 385); // the younger explosion
  placeEnemy(G, 'chaser', 1150, 330);
  placeEnemy(G, 'chaser', 380, 470);
  placeEnemy(G, 'chaser', 1060, 120);
  const victim2 = placeEnemy(G, 'weaver', 455, 560); // the older explosion
  placeEnemy(G, 'weaver', 1085, 545);
  placeEnemy(G, 'weaver', 440, 345);
  placeEnemy(G, 'weaver', 700, 180);
  placeEnemy(G, 'weaver', 1180, 220);
  const splitter = placeEnemy(G, 'splitter', 240, 615);
  splitter.hp = 2; // cracked: the enrage seam glows in the still
  const orbiter = placeEnemy(G, 'orbiter', 640, 690);
  placeEnemy(G, 'mini', 560, 300);
  placeEnemy(G, 'mini', 725, 205);
  placeEnemy(G, 'mini', 300, 700);
  placeEnemy(G, 'mini', 880, 300);
  placeEnemy(G, 'mini', 480, 120);
  placeEnemy(G, 'mini', 1160, 440);
  placeEnemy(G, 'mini', 290, 520);
  placeEnemy(G, 'chaser', 185, 300);
  placeEnemy(G, 'chaser', 1140, 620);
  const mine = placeEnemy(G, 'mine', 1010, 650);
  mine.arm = 0.8;
  spawnSnake(G, 365, 108, 5);
  // Ambush arc: a fresh ring of fast hunters closing from the
  // south-east, materialising as the frame freezes — the mid-wave
  // pressure event, caught mid-arrival with its telegraph rings.
  const ambushKinds = ['mini', 'chaser', 'dasher', 'mini', 'chaser'];
  const ambushAt = [[930, 700], [1030, 660], [1105, 585], [850, 725], [1160, 500]];
  const ambushers = ambushAt.map(([x, y], i) => {
    const e = placeEnemy(G, ambushKinds[i], x, y);
    e.spawnIn = 0.28; // rings still contracting at the freeze
    return e;
  });
  for (const e of G.enemies) if (!ambushers.includes(e)) e.spawnIn = 0;

  // --- composed loot: loose trails, a vacuum stream, and a geom
  // arc curving along the Vortex Eye's current into the ship ---
  for (const [x, y] of [[250, 250], [288, 276], [332, 288], [382, 322]]) placeGeom(G, x, y);
  for (const [x, y] of [[500, 522], [532, 502], [556, 482]]) placeGeom(G, x, y);
  for (const [x, y] of [[640, 288], [656, 314]]) placeGeom(G, x, y);
  for (const [x, y] of [[1052, 432], [1082, 462], [960, 540], [1005, 565]]) placeGeom(G, x, y);
  // The current arc: geoms riding the band north of the ship,
  // spaced along radius 168 so the curve reads in the still.
  for (const [x, y] of [[798, 343], [808, 400], [798, 457], [760, 500], [736, 538], [697, 558]]) placeGeom(G, x, y);
  for (const [x, y] of [[180, 540], [215, 565], [1120, 640], [1150, 610], [590, 150], [620, 175]]) placeGeom(G, x, y);
  spawnPowerup(G, 'missiles', 430, 612);

  // Two stray orbs already in flight, far from the ship.
  placeOrb(G, 420, 362, 150, 60);
  placeOrb(G, 982, 562, -140, -42);

  // --- filming: fixed aim on the carrier, spread pellets streaming --
  const aimAngle = angleTo(G.player.x, G.player.y, carrier.x, carrier.y);
  const control = () => ({ moveX: 0, moveY: 0, aimAngle, firing: true, dash: false, bomb: false });
  runSteps(G, 9, control);
  // Pre-heat the graze system so the staged near-miss lands hot:
  // the popup prices at a sagged yield, the overheat warning
  // fires as the drain threshold is crossed, and the ship's heat
  // ring freezes in the red — the whole heat story in one frame.
  G.grazeHeat = 2.85;
  G.grazeOverheatWarned = false;
  stageGrazePass(G); // orb shaves the nose; popup lands ~15 steps on
  runSteps(G, 11, control);
  if (!victim2.dead) killEnemy(G, victim2, true); // older bloom, south-west
  runSteps(G, 3, control);
  if (!victim.dead) killEnemy(G, victim, true); // younger bloom, north-east
  runSteps(G, 4, control);

  // --- portrait lock -------------------------------------------------
  G.player.x = 790;
  G.player.y = 505;
  G.player.vx = 55;
  G.player.vy = -38;
  G.player.angle = aimAngle;
  G.player.invuln = 0;
  G.player.alive = true;
  G.player.shield = true;
  G.vortexRiding = true; // frozen mid-current: chip + bright ring
  G.grazeHeat = 2.8;     // drain zone: red meter, pulsing ship ring
  pinLancerAim(G, lancer, 0.52);
  if (shatterer && !shatterer.dead) shatterer.hp = Math.round(shatterer.maxHp * 0.35);
  // Hold two telegraphs open for the still: the shooter's charge
  // ring mid-contraction and the orbiter's pulse ticks lit.
  if (shooter && !shooter.dead) shooter.chargeT = 0.16;
  if (orbiter && !orbiter.dead) orbiter.chargeT = 0.15;
  for (const e of ambushers) if (!e.dead) e.spawnIn = 0.28;
  // A shooter fan and an orbiter ring, hung mid-flight for the
  // still: incoming fire with readable gaps, clear of the ship.
  for (const [x, y, vx, vy] of [
    [968, 420, -195, 88], [938, 440, -205, 70], [913, 422, -215, 95],
    [958, 464, -185, 105], [896, 460, -200, 78],
  ]) placeOrb(G, x, y, vx, vy);
  for (const [x, y, vx, vy] of [
    [672, 658, 96, -96], [608, 658, -96, -96], [672, 722, 96, 96], [608, 722, -96, 96],
  ]) placeOrb(G, x, y, vx, vy, '#a78bfa');
  // Three labels survive: the hot graze payoff, its overheat
  // warning, and the freshest kill score.
  pruneFloaters(G, (f) => f.text.startsWith('GRAZE') || f.text.startsWith('OVERHEAT') || f.text.startsWith('+'));
  if (G.particles.floaters.length > 3) {
    const graze = G.particles.floaters.find((f) => f.text.startsWith('GRAZE +'));
    const overheat = G.particles.floaters.find((f) => f.text.startsWith('OVERHEAT'));
    const kill = G.particles.floaters.filter((f) => f.text.startsWith('+')).pop();
    G.particles.floaters = [overheat, graze, kill].filter(Boolean);
  }
  G.score = 412860;
  lockChain(G, 512);
  G.maxMultiplier = 71;
  G.weapon = 'spread';
  G.bannerTimer = 0;
  freeze(G);
}

// The draft frame: three cards over a lived-in battlefield, the
// centre card lifted on hover, stacks already running on two of
// the three options so the build story is visible at a glance.
export function stageUpgradeShot(G) {
  G.startRun();
  G.wave = 6;
  clearStagingField(G);
  G.best = 391200;
  G.kills = 236;
  G.geomsCollected = 684;
  G.grazes = 57;
  G.survivalTime = 172;
  G.weapon = 'twin';
  G.bombs = 3;
  G.player.lives = 3;
  G.player.invuln = 999;
  G.player.shield = true;
  // Four drafts banked; two of tonight's options stack further.
  G.upgrades.stacks.lightning = 2;
  G.upgrades.stacks.extraShot = 1;
  G.upgrades.stacks.magnet = 1;
  G.upgrades.picks = 4;
  lockChain(G, 140); // ×18
  G.maxMultiplier = 24;

  placeEnemy(G, 'chaser', 300, 220);
  placeEnemy(G, 'chaser', 980, 300);
  placeEnemy(G, 'chaser', 640, 640);
  placeEnemy(G, 'weaver', 460, 300);
  placeEnemy(G, 'weaver', 860, 560);
  placeEnemy(G, 'shooter', 1080, 470);
  placeEnemy(G, 'splitter', 220, 470);
  const shatterer = placeEnemy(G, 'shatterer', 1020, 195);
  shatterer.hp = Math.round(shatterer.maxHp * 0.55);
  placeEnemy(G, 'lancer', 175, 610);
  placeEnemy(G, 'orbiter', 820, 210);
  placeEnemy(G, 'mini', 520, 580);
  placeEnemy(G, 'mini', 760, 620);
  for (const [x, y] of [[350, 330], [390, 355], [905, 385], [940, 410], [600, 250], [690, 700], [250, 660], [1120, 620]]) placeGeom(G, x, y);

  runSteps(G, 55, (g) => autopilotControl(g));

  // Top the backdrop back up in the strips the cards leave visible
  // (top, bottom and both edges), so the frozen arena still feels
  // inhabited around the draft.
  const edgeVictim = placeEnemy(G, 'chaser', 92, 330);
  placeEnemy(G, 'weaver', 1192, 305);
  const edgeShatterer = placeEnemy(G, 'shatterer', 1046, 148);
  edgeShatterer.hp = Math.round(edgeShatterer.maxHp * 0.5);
  placeEnemy(G, 'splitter', 238, 692);
  placeEnemy(G, 'mini', 905, 698);
  placeEnemy(G, 'orbiter', 428, 138);
  for (const [x, y] of [[120, 470], [1160, 520], [560, 705], [760, 120]]) placeGeom(G, x, y);

  // Open the draft and let the entrance settle; centre card hovered.
  // One edge explosion blooms behind the dimmed arena at the end.
  G.draft = { options: ['lightning', 'extraShot', 'shieldRegen'], hover: 1, age: 0, picked: -1, pickTimer: 0 };
  G.state = 'draft';
  runSteps(G, 34, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  if (!edgeVictim.dead) killEnemy(G, edgeVictim, true);
  runSteps(G, 6, () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false }));
  G.draft.age = 1.2;
  G.draft.hover = 1;
  pruneFloaters(G, () => false);
  G.score = 148320;
  lockChain(G, 140);
  G.bannerTimer = 0;
  freeze(G);
}

// The boss frame: the Core at 62% hull in phase 2, geometry crisp
// (flash held to a sheen), a thinned spiral curtain plus a fresh
// radial ring, the player's laser chewing the hull's flank, and
// one escort exploding clear of the centre.
export function stageBossShot(G) {
  G.startRun();
  G.wave = 10;
  clearStagingField(G);
  G.best = 512340;
  G.kills = 689;
  G.geomsCollected = 1980;
  G.grazes = 141;
  G.survivalTime = 352;
  G.weapon = 'laser';
  G.bombs = 3;
  G.player.lives = 3;
  G.player.invuln = 999;
  G.player.shield = true;
  G.upgrades.stacks.damage = 1;
  G.upgrades.stacks.pierce = 1;
  G.upgrades.stacks.extraShot = 1;
  G.upgrades.stacks.shieldRegen = 1;
  G.upgrades.stacks.lightning = 1;
  G.upgrades.picks = 5;
  lockChain(G, 232); // ×30
  G.maxMultiplier = 44;

  G.beginBossFight();
  G.bannerTimer = 0;
  G.bossInvuln = true;  // hold HP at the staged value while filming
  G.bossPinned = true;  // centre the bullet curtain for the capture
  G.boss.spawnIn = 0;
  G.boss.hp = Math.round(G.boss.maxHp * 0.62);
  G.boss.phase = 2;
  G.boss.x = ARENA_W / 2;
  G.boss.y = 252;
  G.boss.flash = 0;
  G.player.x = 500;
  G.player.y = 620;

  // Sparse escorts so the Core owns the frame.
  placeEnemy(G, 'shooter', 215, 430);
  placeEnemy(G, 'shooter', 1065, 430);
  placeEnemy(G, 'lancer', 1130, 600);
  const shatterer = placeEnemy(G, 'shatterer', 185, 185);
  shatterer.hp = Math.round(shatterer.maxHp * 0.6);
  placeEnemy(G, 'chaser', 300, 650);
  placeEnemy(G, 'chaser', 985, 165);

  // The pilot keeps the laser on the hull's flank (never dead
  // centre, so the core eye stays visible beside the beam).
  const bossControl = (g) => {
    const c = autopilotControl(g, { holdDistance: 330 });
    if (g.boss) c.aimAngle = angleTo(g.player.x, g.player.y, g.boss.x + 36, g.boss.y + 18);
    c.firing = true;
    return c;
  };
  runSteps(G, 200, bossControl);

  // The autopilot fight scatters the escorts; restore the composed
  // flanks (and guarantee a victim for the portrait explosion).
  const living = (type) => G.enemies.filter((e) => !e.dead && e.type === type);
  if (!living('shooter').some((e) => e.x < 420)) placeEnemy(G, 'shooter', 215, 430);
  if (!living('shooter').some((e) => e.x > 860)) placeEnemy(G, 'shooter', 1065, 430);
  if (living('lancer').length === 0) placeEnemy(G, 'lancer', 1130, 600);
  const victim = living('chaser').sort((a, b) => dist(a.x, a.y, 300, 650) - dist(b.x, b.y, 300, 650))[0]
    || placeEnemy(G, 'chaser', 300, 650);
  victim.x = 300;
  victim.y = 650;
  victim.vx = 0;
  victim.vy = 0;

  // Thin the spiral curtain to a readable pattern, clear any orb
  // that would overlap the portrait position, then add a fresh
  // radial ring around the Core and an aimed fan toward the ship.
  G.ebullets = G.ebullets.filter((b, i) => i % 3 === 0);
  G.ebullets = G.ebullets.filter((b) => dist(b.x, b.y, 500, 620) > 64);
  const boss = G.boss;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.2;
    placeOrb(G, boss.x + Math.cos(a) * 150, boss.y + Math.sin(a) * 150,
      Math.cos(a) * 150, Math.sin(a) * 150, '#ff2e88', 6.5);
  }
  const fanBase = angleTo(boss.x, boss.y, 500, 620);
  for (let i = -2; i <= 2; i++) {
    const a = fanBase + i * 0.16;
    placeOrb(G, boss.x + Math.cos(a) * 210, boss.y + Math.sin(a) * 210,
      Math.cos(a) * 215, Math.sin(a) * 215, '#ff4fd8', 6.5);
  }
  // A short geom trail along the bottom, clear of the ship.
  for (const [x, y] of [[360, 706], [410, 716], [690, 716], [740, 706], [330, 690], [800, 690]]) placeGeom(G, x, y);

  // Portrait: ship low-left of centre, laser on the flank. The
  // ship sits far enough left that the beam clears the score and
  // the boss name on its way to the top wall.
  G.player.x = 500;
  G.player.y = 620;
  G.player.vx = 0;
  G.player.vy = 0;
  runSteps(G, 3, bossControl);
  if (victim && !victim.dead) killEnemy(G, victim, true);
  runSteps(G, 4, bossControl);

  G.player.x = 500;
  G.player.y = 620;
  G.player.vx = 0;
  G.player.vy = 0;
  G.player.angle = angleTo(G.player.x, G.player.y, boss.x + 36, boss.y + 18);
  G.player.invuln = 0;
  G.player.alive = true;
  G.player.shield = true;
  // Mid-heat for the boss frame: the meter sits amber (HOT) and
  // the ship's ring is part-filled — the pilot has been weaving
  // through the curtain, and the still says so.
  G.grazeHeat = 1.7;
  G.vortexRiding = false;
  boss.hp = Math.round(boss.maxHp * 0.62);
  boss.phase = 2;
  boss.flash = 0.12; // flash already redang — geometry stays crisp
  boss.spin = 1.1;
  const flankLancer = G.enemies.find((e) => e.type === 'lancer' && !e.dead);
  if (flankLancer) pinLancerAim(G, flankLancer, 0.45);
  // One label only: the escort kill.
  const killLabel = G.particles.floaters.filter((f) => f.text.startsWith('+')).pop();
  G.particles.floaters = killLabel ? [killLabel] : [];
  G.score = 498750;
  lockChain(G, 232);
  G.bannerTimer = 0;
  freeze(G);
}

// The game-over frame: a finished deep run recapped in full — new
// best score, six stat rows and a five-upgrade final build — over
// a dimmed battlefield that is still smouldering at the edges.
export function stageGameOverShot(G) {
  G.startRun();
  G.wave = 14;
  clearStagingField(G);
  G.score = 847260;
  G.best = 847260;
  G.newBest = true;
  G.kills = 1284;
  G.maxMultiplier = 96;
  G.geomsCollected = 2847;
  G.grazes = 213;
  G.survivalTime = 462; // 7:42
  G.multiplier = 1;
  G.chain = 0;
  G.chainTimer = 0;
  // The run's final build: five drafted upgrades, two of them stacked.
  G.upgrades.stacks.extraShot = 2;
  G.upgrades.stacks.pierce = 1;
  G.upgrades.stacks.magnet = 1;
  G.upgrades.stacks.shieldRegen = 1;
  G.upgrades.stacks.lightning = 2;
  G.upgrades.picks = 7;

  // Smouldering battlefield kept to the edges so the recap panel
  // owns the centre column.
  placeEnemy(G, 'carrier', 1050, 190);
  const shatterer = placeEnemy(G, 'shatterer', 225, 225);
  shatterer.hp = Math.round(shatterer.maxHp * 0.5);
  placeEnemy(G, 'lancer', 1180, 600);
  placeEnemy(G, 'chaser', 160, 420);
  placeEnemy(G, 'chaser', 1150, 360);
  placeEnemy(G, 'chaser', 170, 690);
  placeEnemy(G, 'weaver', 180, 300);
  placeEnemy(G, 'weaver', 1100, 700);
  placeEnemy(G, 'shooter', 205, 625);
  placeEnemy(G, 'splitter', 1010, 710);
  placeEnemy(G, 'orbiter', 1130, 470);
  placeEnemy(G, 'mini', 110, 540);
  placeEnemy(G, 'mini', 980, 300);
  for (const [x, y] of [[270, 310], [305, 340], [990, 270], [1025, 300], [200, 640], [240, 665], [1090, 640], [1055, 615], [350, 150], [930, 140]]) placeGeom(G, x, y);

  G.player.alive = false;
  G.player.lives = 0;
  G.player.shield = false;
  G.state = 'gameover';
  const idle = () => ({ moveX: 0, moveY: 0, aimAngle: -Math.PI / 2, firing: false, dash: false, bomb: false });
  runSteps(G, 20, idle);
  // Two fading blooms at the edges, different ages.
  const left = G.enemies.find((e) => !e.dead && e.x < 400);
  if (left) {
    G.particles.explode(left.x, left.y, left.color, 1.35);
    G.particles.shockwave(left.x, left.y, left.color, 90, 0.4, 3);
    spawnGeoms(G, left.x, left.y, 3);
  }
  runSteps(G, 6, idle);
  const right = G.enemies.find((e) => !e.dead && e.x > 900);
  if (right) {
    G.particles.explode(right.x, right.y, right.color, 1.15);
    spawnGeoms(G, right.x, right.y, 3);
  }
  runSteps(G, 4, idle);
  // The dead run's hostiles drift toward the wreck; push any that
  // wandered into the recap text band back out to the edges so the
  // FINAL BUILD line and the retry prompt stay perfectly clean.
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (e.x > 190 && e.x < 1090 && e.y > 545 && e.y < 685) {
      e.x = e.x < ARENA_W / 2 ? 130 : 1150;
      e.y = Math.min(720, e.y + 60);
    }
  }
  pruneFloaters(G, () => false);
  G.score = 847260;
  G.best = 847260;
  G.newBest = true;
  G.time = 10; // PRESS R TO RETRY caught on its lit blink phase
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
    case 'title': stageTitleShot(G); break;
    case 'wave': stageWaveCoverShot(G); break;
    case 'upgrade': stageUpgradeShot(G); break;
    case 'boss': stageBossShot(G); break;
    case 'gameover': stageGameOverShot(G); break;
    default: stageTitleShot(G); break;
  }
}
