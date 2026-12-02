// enemies.js — thirteen enemy archetypes: stats, behaviour and death.
//
// Each type has a distinct silhouette, colour and movement brain:
// chaser (beelines; strafe-weave variants from wave 5), weaver
// (sine approach with speed surges), shooter (telegraphed bursts,
// alternating aimed volleys and fans), splitter (bursts into
// minis; enrages when cracked), dasher (telegraphs then lunges;
// double-lunges late), orbiter (circles inward, pulses orb rings),
// carrier (launches minis, later shooter escorts), snake
// (follow-the-leader chain whose head spits orbs), mine (gravity
// drag; cooks off early when baited), mini (fast spawn of
// splitters/carriers), shatterer (huge crystal that cracks, sheds
// shards while dying, then bursts into five needles), shard (the
// shatterer's sliver, kinks mid-flight) and lancer (paints a red
// sight-line for 0.65s, then fires a railgun bolt — two late).
// Every ranged attack telegraphs first, so denser waves stay fair.
// Deaths feed the score economy: geoms, power-ups, explosions,
// grid impulses and ARC CONDUCTOR lightning all originate here.

import { TAU, angleTo, angleDiff, clamp, clampToArena, dist, turnToward } from './vec.js';
import {
  drawChaser, drawWeaver, drawShooter, drawSplitter, drawDasher,
  drawOrbiter, drawCarrier, drawSnakeSegment, drawMine, drawMini,
  drawShatterer, drawShard, drawLancer,
} from './render.js';
import { spawnGeoms } from './geoms.js';
import { maybeDropPowerup } from './powerups.js';
import { addScore } from './hud.js';
import { stacksOf, lightningChance, lightningDamage, lightningJumps } from './upgrades.js';

export const ENEMY_DEFS = {
  chaser:    { hp: 2,  radius: 14, speed: 118, score: 50,  geoms: 2, color: '#ff2e88' },
  weaver:    { hp: 2,  radius: 13, speed: 132, score: 70,  geoms: 2, color: '#22d3ee' },
  shooter:   { hp: 4,  radius: 16, speed: 88,  score: 120, geoms: 3, color: '#ff9f1c' },
  splitter:  { hp: 5,  radius: 20, speed: 76,  score: 100, geoms: 3, color: '#4ade80' },
  dasher:    { hp: 3,  radius: 13, speed: 105, score: 110, geoms: 3, color: '#facc15' },
  orbiter:   { hp: 3,  radius: 14, speed: 120, score: 90,  geoms: 2, color: '#a78bfa' },
  carrier:   { hp: 26, radius: 34, speed: 34,  score: 400, geoms: 10, color: '#ef4444' },
  snake:     { hp: 3,  radius: 13, speed: 126, score: 80,  geoms: 2, color: '#2dd4bf' },
  mine:      { hp: 3,  radius: 15, speed: 0,   score: 150, geoms: 4, color: '#c084fc' },
  mini:      { hp: 1,  radius: 9,  speed: 172, score: 30,  geoms: 1, color: '#ff7ab0' },
  shatterer: { hp: 16, radius: 31, speed: 60,  score: 280, geoms: 7, color: '#a3e635' },
  shard:     { hp: 1,  radius: 8,  speed: 258, score: 40,  geoms: 1, color: '#d9f99d' },
  lancer:    { hp: 5,  radius: 15, speed: 98,  score: 190, geoms: 4, color: '#bae6fd' },
};

let nextEnemyId = 1;

export function spawnEnemy(G, type, x, y, opts = {}) {
  const def = ENEMY_DEFS[type];
  const rng = G.rng;
  // Early waves run at learning speed; the ramp only bites from wave 3.
  const earlyScale = G.wave <= 1 ? 0.8 : G.wave === 2 ? 0.9 : 1;
  const waveScale = earlyScale * (1 + Math.min(0.9, Math.max(0, G.wave - 2) * 0.05));
  const e = {
    id: nextEnemyId++,
    type,
    x, y,
    vx: 0, vy: 0,
    angle: rng.angle(),
    spin: rng.angle(),
    phase: rng.range(0, TAU),
    radius: def.radius,
    hp: Math.round(def.hp * (opts.hpScale || 1)),
    maxHp: Math.round(def.hp * (opts.hpScale || 1)),
    speed: def.speed * waveScale * rng.range(0.88, 1.12),
    score: def.score,
    geoms: def.geoms,
    color: def.color,
    spawnIn: 0.45,          // materialise timer (no collision, scaled in)
    flash: 0,               // hit-flash timer
    fireTimer: rng.range(1.2, 2.6),
    burstLeft: 0,
    burstTimer: 0,
    chargeT: 0,             // shooter/orbiter telegraph countdown
    volleyAlt: false,       // shooter alternates aimed volley / fan
    weaveAmp: 0,            // chaser strafe-weave amplitude (wave 5+)
    pulseTimer: rng.range(2.2, 3.4), // orbiter ring-pulse clock
    dashesLeft: 0,          // dasher chained lunges remaining
    chained: false,         // dasher is on its chained telegraph
    shedTimer: 0,           // shatterer live shard-shedding clock
    kinkTimer: 0,           // shard mid-flight direction kink
    kinked: false,
    secondShot: 0,          // lancer twin-bolt delay (wave 10+)
    launchCount: 0,         // carrier launches (escort cadence)
    hot: false,             // mine baited: cooking off early
    state: 'chase',
    stateTime: 0,
    dashAngle: 0,
    dashVx: 0, dashVy: 0,
    orbitDir: rng.sign(),
    orbitRadius: rng.range(150, 230),
    spawnTimer: rng.range(1.6, 2.6),
    arm: 0,                 // mine arming progress 0..1
    aimX: x, aimY: y,       // lancer sight-line target
    aimAngle: 0,            // lancer locked firing angle
    burstVx: 0, burstVy: 0, // shard launch velocity, decays into chase
    burstTime: 0,
    chainId: opts.chainId || 0,
    chainIndex: opts.chainIndex || 0,
    dead: false,
  };
  // From wave 5 a third of chasers strafe-weave: same hull, but
  // the approach line bends, so a fixed firing lane stops working.
  if (type === 'chaser' && G.wave >= 5 && rng.chance(0.34)) {
    e.weaveAmp = rng.range(0.4, 0.6);
  }
  G.enemies.push(e);
  return e;
}

// Spawn a whole snake: a head plus trailing segments that follow the
// segment ahead of them (classic follow-the-leader chain).
export function spawnSnake(G, x, y, length = 7) {
  const chainId = nextEnemyId++;
  const head = spawnEnemy(G, 'snake', x, y, { chainId, chainIndex: 0 });
  head.isHead = true;
  for (let i = 1; i < length; i++) {
    const seg = spawnEnemy(G, 'snake', x - i * 20, y, { chainId, chainIndex: i });
    seg.isHead = false;
  }
  return head;
}

function steerToward(e, tx, ty, speed, dt, turnRate = 6) {
  const want = angleTo(e.x, e.y, tx, ty);
  e.angle = turnToward(e.angle, want, turnRate * dt);
  e.vx = Math.cos(e.angle) * speed;
  e.vy = Math.sin(e.angle) * speed;
}

// --- per-type brains ------------------------------------------------------

function updateChaser(G, e, dt) {
  if (e.weaveAmp > 0) {
    // Strafe-weave variant: chase a point offset sideways from
    // the ship, the offset swinging with the weave phase, so the
    // hull crosses the player's firing lane instead of riding it.
    e.phase += dt * 2.6;
    const side = Math.sin(e.phase) * e.weaveAmp;
    const toPlayer = angleTo(e.x, e.y, G.player.x, G.player.y);
    const tx = G.player.x + Math.cos(toPlayer + Math.PI / 2) * side * 120;
    const ty = G.player.y + Math.sin(toPlayer + Math.PI / 2) * side * 120;
    steerToward(e, tx, ty, e.speed * 1.04, dt, 3.2);
    return;
  }
  steerToward(e, G.player.x, G.player.y, e.speed, dt, 3.4);
}

function updateWeaver(G, e, dt) {
  e.phase += dt * 3.1;
  const toPlayer = angleTo(e.x, e.y, G.player.x, G.player.y);
  const sway = Math.sin(e.phase) * 0.85;
  e.angle = toPlayer + sway;
  // Speed surges at the sway extremes: the weaver lunges across
  // its own arc, so leading it by a fixed amount stops working.
  const surge = 1 + 0.28 * Math.abs(Math.sin(e.phase));
  e.vx = Math.cos(e.angle) * e.speed * surge;
  e.vy = Math.sin(e.angle) * e.speed * surge;
}

function updateShooter(G, e, dt) {
  const p = G.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const want = 250;
  e.angle = angleTo(e.x, e.y, p.x, p.y);
  e.spin += dt * 0.8;
  // Hold range: approach when far, back off when close, strafe slowly.
  const radial = clamp((d - want) / 90, -1, 1);
  const strafe = Math.sin(e.phase + G.time * 0.7) * 0.55;
  const a = e.angle;
  e.vx = (Math.cos(a) * radial + Math.cos(a + Math.PI / 2) * strafe) * e.speed;
  e.vy = (Math.sin(a) * radial + Math.sin(a + Math.PI / 2) * strafe) * e.speed;
  // Burst fire with a telegraph: the turret charges for 0.32 s
  // (contracting ring, drawn by the painter) before each volley,
  // alternating a three-orb aimed burst with a five-orb fan that
  // punishes a pilot who only dodges the centre line.
  e.fireTimer -= dt;
  if (e.fireTimer <= 0 && e.burstLeft === 0 && e.chargeT <= 0 && d < 560) {
    e.chargeT = 0.32;
    e.fireTimer = G.rng.range(2.1, 3.1);
  }
  if (e.chargeT > 0) {
    e.chargeT -= dt;
    if (e.chargeT <= 0) {
      e.volleyAlt = !e.volleyAlt;
      e.burstLeft = e.volleyAlt ? 5 : 3;
      e.burstTimer = 0;
    }
  }
  if (e.burstLeft > 0) {
    e.burstTimer -= dt;
    if (e.burstTimer <= 0) {
      e.burstTimer = e.volleyAlt ? 0.07 : 0.16;
      e.burstLeft--;
      const lead = 0.25;
      const tx = p.x + p.vx * lead;
      const ty = p.y + p.vy * lead;
      const base = angleTo(e.x, e.y, tx, ty);
      // Fan volleys spread around the aim line; aimed volleys
      // track it tightly. Fan orbs fly slower — a wall to route
      // around, not a second sniper.
      const ba = e.volleyAlt
        ? base + (e.burstLeft - 2) * 0.14
        : base + G.rng.range(-0.05, 0.05);
      const orbSpeed = e.volleyAlt ? 172 : 205;
      G.ebullets.push({
        x: e.x + Math.cos(ba) * 16,
        y: e.y + Math.sin(ba) * 16,
        vx: Math.cos(ba) * orbSpeed,
        vy: Math.sin(ba) * orbSpeed,
        radius: 6,
        color: '#ff9f1c',
        seed: G.rng.range(0, TAU),
        life: 5,
      });
      G.audio.enemyShoot();
      G.particles.burst(e.x, e.y, '#ff9f1c', 3, ba, 0.4, 90);
    }
  }
}

function updateSplitter(G, e, dt) {
  e.spin += dt * 1.1;
  // Cracked splitters enrage: below half hull the seam strains
  // (the painter brightens it) and the hull grinds in 40% faster,
  // so leaving one half-dead is a decision, not a delay.
  const enraged = e.hp < e.maxHp * 0.5;
  steerToward(e, G.player.x, G.player.y, e.speed * (enraged ? 1.4 : 1), dt, enraged ? 2.8 : 2.2);
}

function updateDasher(G, e, dt) {
  e.stateTime += dt;
  if (e.state === 'chase') {
    steerToward(e, G.player.x, G.player.y, e.speed, dt, 3);
    const d = dist(e.x, e.y, G.player.x, G.player.y);
    if (d < 330 && e.stateTime > 0.7) {
      e.state = 'telegraph';
      e.stateTime = 0;
      e.dashAngle = angleTo(e.x, e.y, G.player.x, G.player.y);
      // Late-wave dashers chain a second lunge: dodging the first
      // dash no longer ends the threat, it re-aims it.
      e.dashesLeft = G.wave >= 9 && G.rng.chance(0.45) ? 1 : 0;
    }
  } else if (e.state === 'telegraph') {
    // Lock aim slowly, shiver in place, then lunge. A chained
    // telegraph is shorter — the pilot already saw the first line.
    e.dashAngle = turnToward(e.dashAngle, angleTo(e.x, e.y, G.player.x, G.player.y), 1.1 * dt);
    e.angle = e.dashAngle;
    e.vx = Math.cos(e.angle) * -18;
    e.vy = Math.sin(e.angle) * -18;
    const telegraphTime = e.dashesLeft > 0 && e.stateTime > 0 && e.chained ? 0.38 : 0.55;
    if (e.stateTime > telegraphTime) {
      e.state = 'dash';
      e.stateTime = 0;
      e.dashVx = Math.cos(e.dashAngle) * 640;
      e.dashVy = Math.sin(e.dashAngle) * 640;
      G.audio.dash();
    }
  } else if (e.state === 'dash') {
    e.vx = e.dashVx;
    e.vy = e.dashVy;
    G.particles.trailGhost(e.x, e.y, e.angle, e.radius, e.color);
    if (e.stateTime > 0.42) {
      if (e.dashesLeft > 0) {
        e.dashesLeft--;
        e.chained = true;
        e.state = 'telegraph';
        e.stateTime = 0;
        e.dashAngle = angleTo(e.x, e.y, G.player.x, G.player.y);
      } else {
        e.chained = false;
        e.state = 'chase';
        e.stateTime = 0;
      }
    }
  }
}

function updateOrbiter(G, e, dt) {
  e.spin += dt * 2;
  const p = G.player;
  const a = angleTo(p.x, p.y, e.x, e.y);
  const d = dist(e.x, e.y, p.x, p.y);
  e.orbitRadius = Math.max(70, e.orbitRadius - dt * 7); // spiral inward
  const tangent = a + (Math.PI / 2) * e.orbitDir;
  const radial = clamp((d - e.orbitRadius) / 60, -1, 1);
  e.vx = (Math.cos(tangent) * 0.85 + Math.cos(a) * radial * 0.6) * e.speed;
  e.vy = (Math.sin(tangent) * 0.85 + Math.sin(a) * radial * 0.6) * e.speed;
  e.angle = Math.atan2(e.vy, e.vx);
  // Ring pulse: every few seconds the orbiter sheds four slow
  // orbs on the diagonals, telegraphed by a contracting ring
  // (chargeT) so the gaps are readable before the ring exists.
  e.pulseTimer -= dt;
  if (e.pulseTimer <= 0.3 && e.chargeT <= 0) e.chargeT = 0.3;
  if (e.chargeT > 0) {
    e.chargeT -= dt;
    if (e.chargeT <= 0 && e.pulseTimer <= 0) {
      e.pulseTimer = G.rng.range(2.6, 3.6);
      for (let i = 0; i < 4; i++) {
        const oa = e.spin + (i / 4) * TAU + Math.PI / 4;
        G.ebullets.push({
          x: e.x + Math.cos(oa) * 18,
          y: e.y + Math.sin(oa) * 18,
          vx: Math.cos(oa) * 138,
          vy: Math.sin(oa) * 138,
          radius: 6,
          color: '#a78bfa',
          seed: G.rng.range(0, TAU),
          life: 4,
        });
      }
      G.audio.enemyShoot();
      G.particles.shockwave(e.x, e.y, '#a78bfa', 52, 0.3, 2);
    }
  }
}

function updateCarrier(G, e, dt) {
  e.spin += dt * 0.45;
  steerToward(e, G.player.x, G.player.y, e.speed, dt, 1.2);
  e.spawnTimer -= dt;
  if (e.spawnTimer <= 0) {
    e.spawnTimer = G.rng.range(2.2, 3.2);
    e.launchCount++;
    const a = G.rng.angle();
    // Every third launch from wave 11 is a shooter escort instead
    // of a mini: the mothership starts screening itself with guns.
    const escort = G.wave >= 11 && e.launchCount % 3 === 0;
    const child = spawnEnemy(G, escort ? 'shooter' : 'mini', e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 30);
    child.vx = Math.cos(a) * 140;
    child.vy = Math.sin(a) * 140;
    child.spawnIn = 0.2;
    G.particles.burst(e.x, e.y, e.color, 6, a, 0.6, 120);
  }
}

function updateSnake(G, e, dt) {
  if (e.isHead) {
    // The head hunts with a slithering sway.
    e.phase += dt * 4.2;
    const toPlayer = angleTo(e.x, e.y, G.player.x, G.player.y);
    e.angle = turnToward(e.angle, toPlayer + Math.sin(e.phase) * 0.4, 2.6 * dt);
    e.vx = Math.cos(e.angle) * e.speed;
    e.vy = Math.sin(e.angle) * e.speed;
    // The head spits a slow orb every few seconds, telegraphed by
    // a brightening jaw ring (chargeT) — a snake is a gun now,
    // not just a wall that chases.
    e.fireTimer -= dt;
    if (e.fireTimer <= 0.3 && e.chargeT <= 0) e.chargeT = 0.3;
    if (e.chargeT > 0) {
      e.chargeT -= dt;
      if (e.chargeT <= 0 && e.fireTimer <= 0) {
        e.fireTimer = G.rng.range(2.6, 3.6);
        const ba = angleTo(e.x, e.y, G.player.x, G.player.y);
        G.ebullets.push({
          x: e.x + Math.cos(ba) * 16,
          y: e.y + Math.sin(ba) * 16,
          vx: Math.cos(ba) * 185,
          vy: Math.sin(ba) * 185,
          radius: 6,
          color: '#2dd4bf',
          seed: G.rng.range(0, TAU),
          life: 4,
        });
        G.audio.enemyShoot();
      }
    }
  } else {
    // Follow the segment ahead at a fixed link distance.
    const ahead = G.enemies.find((o) => o.chainId === e.chainId && o.chainIndex === e.chainIndex - 1 && !o.dead);
    if (!ahead) {
      // Leader gone: this segment becomes a free chaser.
      steerToward(e, G.player.x, G.player.y, e.speed * 1.05, dt, 3);
      return;
    }
    const d = dist(e.x, e.y, ahead.x, ahead.y);
    const link = 19;
    if (d > link) {
      const a = angleTo(e.x, e.y, ahead.x, ahead.y);
      const speed = e.speed * clamp(d / link, 1, 2.2);
      e.vx = Math.cos(a) * speed;
      e.vy = Math.sin(a) * speed;
      e.angle = a;
    } else {
      e.vx *= 0.8;
      e.vy *= 0.8;
    }
  }
}

function updateMine(G, e, dt) {
  e.spin += dt * (0.8 + e.arm * 2.5);
  e.arm = Math.min(1, e.arm + dt * 0.25);
  e.vx *= Math.exp(-2 * dt);
  e.vy *= Math.exp(-2 * dt);
  // Gravity well: drags the player (via G.gravity accumulators) and
  // visibly bends the background grid.
  const p = G.player;
  const d = dist(e.x, e.y, p.x, p.y);
  const radius = 210;
  // Baited mines cook off: a ship loitering inside 130 px arms
  // the mine three times faster (the painter flashes it hot), and
  // a fully armed mine detonates on its own inside 92 px. Baiting
  // one is a skill move — the blast still pays score and geoms.
  e.hot = p.alive && d < 130 && e.arm > 0.35;
  if (e.hot) e.arm = Math.min(1, e.arm + dt * 0.75);
  if (p.alive && e.arm >= 1 && d < 92) {
    killEnemy(G, e, true);
    return;
  }
  if (d < radius && p.alive) {
    const pull = 620 * (1 - d / radius) * e.arm;
    const a = angleTo(p.x, p.y, e.x, e.y);
    G.gravityX += Math.cos(a) * pull;
    G.gravityY += Math.sin(a) * pull;
    G.grid.applyGravity(e.x, e.y, 2600 * e.arm, radius, dt);
    // Suck nearby particles in for a visible swirl.
    for (const pt of G.particles.particles) {
      const pd = dist(pt.x, pt.y, e.x, e.y);
      if (pd < radius && pd > 6) {
        const pa = angleTo(pt.x, pt.y, e.x, e.y);
        pt.vx += Math.cos(pa) * 300 * dt;
        pt.vy += Math.sin(pa) * 300 * dt;
      }
    }
  }
}

function updateShatterer(G, e, dt) {
  // A slow, grinding advance; sheds sparks once half cracked.
  e.spin += dt * (0.7 + (1 - e.hp / e.maxHp) * 1.6);
  steerToward(e, G.player.x, G.player.y, e.speed, dt, 1.6);
  if (e.hp < e.maxHp * 0.5 && G.rng.chance(dt * 6)) {
    G.particles.burst(e.x, e.y, '#ecfccb', 2, G.rng.angle(), 1.2, 120);
  }
  // Below a third hull the crystal starts coming apart alive: a
  // shard sloughs off every 1.3 s, so finishing the kill quickly
  // matters more than the death burst alone used to demand.
  if (e.hp < e.maxHp * 0.34) {
    e.shedTimer -= dt;
    if (e.shedTimer <= 0) {
      e.shedTimer = 1.3;
      const a = G.rng.angle();
      const shard = spawnEnemy(G, 'shard', e.x + Math.cos(a) * 22, e.y + Math.sin(a) * 22);
      const launch = G.rng.range(240, 320);
      shard.burstVx = Math.cos(a) * launch;
      shard.burstVy = Math.sin(a) * launch;
      shard.burstTime = 0.3;
      shard.vx = shard.burstVx;
      shard.vy = shard.burstVy;
      shard.spawnIn = 0.08;
      G.particles.burst(e.x, e.y, '#d9f99d', 5, a, 0.5, 160);
    }
  }
}

function updateShard(G, e, dt) {
  // Fresh shards ride their launch vector, then zigzag-chase.
  e.phase += dt * 7;
  if (e.burstTime > 0) {
    e.burstTime -= dt;
    e.vx = e.burstVx;
    e.vy = e.burstVy;
    e.angle = Math.atan2(e.vy, e.vx);
    if (e.burstTime <= 0) e.kinkTimer = G.rng.range(0.35, 0.6);
    return;
  }
  // One mid-flight kink: half a second into the chase the shard
  // snaps its heading sideways once, breaking a lazy lead.
  if (!e.kinked) {
    e.kinkTimer -= dt;
    if (e.kinkTimer <= 0) {
      e.kinked = true;
      e.phase += G.rng.range(1.2, 2.0) * (G.rng.chance(0.5) ? 1 : -1);
      G.particles.burst(e.x, e.y, '#d9f99d', 3, e.angle, 0.8, 110);
    }
  }
  const toPlayer = angleTo(e.x, e.y, G.player.x, G.player.y);
  e.angle = toPlayer + Math.sin(e.phase) * 0.55;
  e.vx = Math.cos(e.angle) * e.speed;
  e.vy = Math.sin(e.angle) * e.speed;
  if (G.rng.chance(dt * 18)) G.particles.trailGhost(e.x, e.y, e.angle, 8, '#a3e635');
}

function updateLancer(G, e, dt) {
  const p = G.player;
  e.stateTime += dt;
  const d = dist(e.x, e.y, p.x, p.y);
  if (e.state === 'chase') {
    // Stalk: close to railgun range (380–470 px), then start aiming.
    e.angle = angleTo(e.x, e.y, p.x, p.y);
    const radial = clamp((d - 420) / 110, -1, 1);
    const strafe = Math.sin(e.phase + G.time * 0.9) * 0.5;
    e.vx = (Math.cos(e.angle) * radial + Math.cos(e.angle + Math.PI / 2) * strafe) * e.speed;
    e.vy = (Math.sin(e.angle) * radial + Math.sin(e.angle + Math.PI / 2) * strafe) * e.speed;
    if (d < 560 && e.stateTime > 0.8) {
      e.state = 'aim';
      e.stateTime = 0;
      G.audio.lancerCharge();
    }
  } else if (e.state === 'aim') {
    // Telegraph: track with a sight-line for 0.65s; the lagging
    // track means a hard dash still breaks the lock.
    e.vx *= Math.exp(-6 * dt);
    e.vy *= Math.exp(-6 * dt);
    const lead = 0.32;
    const tx = p.x + p.vx * lead;
    const ty = p.y + p.vy * lead;
    e.aimAngle = turnToward(e.aimAngle || angleTo(e.x, e.y, tx, ty), angleTo(e.x, e.y, tx, ty), 2.6 * dt);
    e.angle = e.aimAngle;
    const sightLen = 720;
    e.aimX = e.x + Math.cos(e.aimAngle) * sightLen;
    e.aimY = e.y + Math.sin(e.aimAngle) * sightLen;
    if (e.stateTime >= 0.65) {
      e.state = 'recover';
      e.stateTime = 0;
      const boltSpeed = 640;
      G.ebullets.push({
        x: e.x + Math.cos(e.aimAngle) * 26,
        y: e.y + Math.sin(e.aimAngle) * 26,
        vx: Math.cos(e.aimAngle) * boltSpeed,
        vy: Math.sin(e.aimAngle) * boltSpeed,
        radius: 5,
        color: '#ff3860',
        seed: G.rng.range(0, TAU),
        life: 2.0,
        bolt: true,
      });
      G.audio.lancerFire();
      G.particles.burst(e.x, e.y, '#ff3860', 6, e.aimAngle, 0.3, 200);
      // Recoil kicks the lancer backwards.
      e.vx = -Math.cos(e.aimAngle) * 160;
      e.vy = -Math.sin(e.aimAngle) * 160;
      // From wave 10 the railgun double-taps: a second bolt
      // follows 0.18 s later on a slightly widened line, so the
      // dash that dodged the first bolt must keep moving.
      e.secondShot = G.wave >= 10 ? 0.18 : 0;
    }
  } else {
    // Recover: drift sideways and reposition before the next shot.
    e.vx *= Math.exp(-2.4 * dt);
    e.vy *= Math.exp(-2.4 * dt);
    e.angle = angleTo(e.x, e.y, p.x, p.y);
    if (e.secondShot > 0) {
      e.secondShot -= dt;
      if (e.secondShot <= 0) {
        const a2 = e.aimAngle + 0.05;
        G.ebullets.push({
          x: e.x + Math.cos(a2) * 26,
          y: e.y + Math.sin(a2) * 26,
          vx: Math.cos(a2) * 640,
          vy: Math.sin(a2) * 640,
          radius: 5,
          color: '#ff3860',
          seed: G.rng.range(0, TAU),
          life: 2.0,
          bolt: true,
        });
        G.audio.lancerFire();
        G.particles.burst(e.x, e.y, '#ff3860', 5, a2, 0.3, 200);
      }
    }
    if (e.stateTime > 1.5) {
      e.state = 'chase';
      e.stateTime = 0;
    }
  }
}

const BRAINS = {
  chaser: updateChaser,
  weaver: updateWeaver,
  shooter: updateShooter,
  splitter: updateSplitter,
  dasher: updateDasher,
  orbiter: updateOrbiter,
  carrier: updateCarrier,
  snake: updateSnake,
  mine: updateMine,
  mini: updateChaser,
  shatterer: updateShatterer,
  shard: updateShard,
  lancer: updateLancer,
};

export function updateEnemies(G, dt) {
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.dead) { G.enemies.splice(i, 1); continue; }
    e.flash = Math.max(0, e.flash - dt * 6);
    if (e.spawnIn > 0) {
      e.spawnIn -= dt;
      continue; // still materialising: no movement or collision yet
    }
    BRAINS[e.type](G, e, dt);
    // Tail hunt (set by the wave director when the budget is spent
    // and only stragglers remain): survivors converge faster so
    // the wave closes in a fight. Mines stay put; a dasher mid-
    // lunge keeps its committed line.
    if (G.tailHunt && e.type !== 'mine' && !(e.type === 'dasher' && e.state === 'dash')) {
      e.vx *= 1.22;
      e.vy *= 1.22;
    }
    // VORTEX SURGE event: the gravity well drags hostiles into a
    // swirling knot — dangerous, but a fat target for bombs and arcs.
    if (G.well && e.type !== 'mine') {
      const wd = dist(e.x, e.y, G.well.x, G.well.y);
      if (wd < 340 && wd > 4) {
        const pull = 190 * (1 - wd / 340);
        const wa = angleTo(e.x, e.y, G.well.x, G.well.y);
        e.vx += (Math.cos(wa) * pull + Math.cos(wa + Math.PI / 2) * pull * 0.7) * dt * 3;
        e.vy += (Math.sin(wa) * pull + Math.sin(wa + Math.PI / 2) * pull * 0.7) * dt * 3;
      }
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    if (clampToArena(e, e.radius)) {
      // Bounce dashers off walls so their lunge ends cleanly.
      if (e.type === 'dasher' && e.state === 'dash') { e.state = 'chase'; e.stateTime = 0; }
    }
    // Gentle separation so formations do not stack up.
    for (let j = i - 1; j >= 0; j--) {
      const o = G.enemies[j];
      if (o.dead || o.spawnIn > 0) continue;
      const dx = e.x - o.x;
      const dy = e.y - o.y;
      const rr = e.radius + o.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < rr * rr) {
        const d = Math.sqrt(d2);
        const push = ((rr - d) / d) * 0.32;
        e.x += dx * push;
        e.y += dy * push;
        o.x -= dx * push;
        o.y -= dy * push;
      }
    }
  }
}

// Damage an enemy; on death award score, geoms, effects and children.
export function damageEnemy(G, e, dmg, hitAngle = 0) {
  if (e.dead || e.spawnIn > 0) return;
  e.hp -= dmg;
  e.flash = 1;
  G.particles.burst(e.x, e.y, e.color, 3, hitAngle, 0.9, 150);
  if (e.hp > 0) return;
  killEnemy(G, e, true);
}

export function killEnemy(G, e, awardScore = true) {
  if (e.dead) return;
  e.dead = true;
  onEnemyDeath(G, e);
  const scale = e.type === 'carrier' ? 2.2
    : e.type === 'shatterer' ? 1.9
    : e.type === 'splitter' ? 1.3
    : e.type === 'mine' ? 1.5
    : e.type === 'lancer' ? 1.15 : 1;
  G.particles.explode(e.x, e.y, e.color, scale);
  G.grid.applyImpulse(e.x, e.y, 90 * scale + 40, 150 * scale + 60);
  G.audio.explosion(scale);
  G.kills++;
  // Juice scales with the kill: big hulls punch the screen.
  G.shake = Math.max(G.shake, 1.6 * scale + (scale >= 1.5 ? 3 : 0));
  if (scale >= 1.5) G.hitStop = Math.max(G.hitStop, 0.028 + scale * 0.016);
  if (awardScore) {
    const gained = addScore(G, e.score, e.x, e.y);
    spawnGeoms(G, e.x, e.y, e.geoms);
    maybeDropPowerup(G, e);
    maybeChainLightning(G, e);
    return gained;
  }
  return 0;
}

// ARC CONDUCTOR: a kill may arc lightning into nearby hostiles;
// stacks raise chance, damage and jumps. Damage routes through
// damageEnemy so splits still trigger.
function maybeChainLightning(G, source) {
  if (stacksOf(G, 'lightning') <= 0) return;
  if (!G.rng.chance(lightningChance(G))) return;
  let fromX = source.x;
  let fromY = source.y;
  let jumpsLeft = 1 + lightningJumps(G);
  const hitIds = new Set([source.id]);
  while (jumpsLeft > 0) {
    let best = null;
    let bestD2 = 210 * 210;
    for (const o of G.enemies) {
      if (o.dead || o.spawnIn > 0 || hitIds.has(o.id)) continue;
      const dx = o.x - fromX;
      const dy = o.y - fromY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = o; }
    }
    if (!best && G.boss && !G.boss.dead && G.boss.spawnIn <= 0 && !hitIds.has(-1)) {
      const dx = G.boss.x - fromX;
      const dy = G.boss.y - fromY;
      if (dx * dx + dy * dy < 260 * 260) {
        G.particles.bolt(fromX, fromY, G.boss.x, G.boss.y);
        G.audio.zap();
        G.damageBoss(lightningDamage(G), G.boss.x, G.boss.y);
      }
      break;
    }
    if (!best) break;
    G.particles.bolt(fromX, fromY, best.x, best.y);
    G.audio.zap();
    hitIds.add(best.id);
    fromX = best.x;
    fromY = best.y;
    damageEnemy(G, best, lightningDamage(G), angleTo(fromX, fromY, best.x, best.y));
    jumpsLeft--;
  }
}

// Splitter death spawns minis — handled here because killEnemy is also
// used by bombs, which should still trigger the split.
export function onEnemyDeath(G, e) {
  if (e.type === 'splitter') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + G.rng.range(-0.3, 0.3);
      const mini = spawnEnemy(G, 'mini', e.x + Math.cos(a) * 14, e.y + Math.sin(a) * 14);
      mini.vx = Math.cos(a) * 200;
      mini.vy = Math.sin(a) * 200;
      mini.spawnIn = 0.12;
    }
  }
  if (e.type === 'shatterer') {
    // The crystal bursts into five needle shards flung outward.
    G.particles.shockwave(e.x, e.y, '#a3e635', 130, 0.4, 4);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + G.rng.range(-0.25, 0.25);
      const shard = spawnEnemy(G, 'shard', e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18);
      const launch = G.rng.range(320, 420);
      shard.burstVx = Math.cos(a) * launch;
      shard.burstVy = Math.sin(a) * launch;
      shard.burstTime = 0.34;
      shard.vx = shard.burstVx;
      shard.vy = shard.burstVy;
      shard.spawnIn = 0.08;
    }
  }
  if (e.type === 'mine') {
    // Mines detonate: a ring of enemy orbs plus a grid shock.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + e.spin;
      G.ebullets.push({
        x: e.x, y: e.y,
        vx: Math.cos(a) * 150, vy: Math.sin(a) * 150,
        radius: 6, color: '#c084fc', seed: G.rng.range(0, TAU), life: 3.2,
      });
    }
    G.particles.shockwave(e.x, e.y, '#c084fc', 150, 0.4, 4);
    G.grid.applyImpulse(e.x, e.y, 320, 240);
  }
}

const PAINTERS = {
  chaser: drawChaser,
  weaver: drawWeaver,
  shooter: drawShooter,
  splitter: drawSplitter,
  dasher: drawDasher,
  orbiter: drawOrbiter,
  carrier: drawCarrier,
  mine: drawMine,
  mini: drawMini,
  shatterer: drawShatterer,
  shard: drawShard,
  lancer: drawLancer,
};

export function drawEnemies(G, ctx) {
  // Silhouette pass first, in normal blending: a dark disc with a
  // coloured rim under every hull. Particles and the grid draw
  // beneath the enemies now, and this backing keeps each shape
  // readable against explosion bloom at full density — the neon
  // painter then glows on top of a shape the eye already owns.
  ctx.save();
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius * 1.04, 0, TAU);
    ctx.fillStyle = 'rgba(3,8,22,0.62)';
    ctx.fill();
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const e of G.enemies) {
    if (e.dead) continue;
    // Spawn-in: scale up with a bright materialise ring.
    let scale = 1;
    if (e.spawnIn > 0) {
      const t = 1 - e.spawnIn / 0.45;
      scale = 0.3 + 0.7 * t;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius * (2 - t), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(scale, scale);
    ctx.translate(-e.x, -e.y);
    if (e.flash > 0.4) {
      // Hit flash: draw a white silhouette pulse over the shape.
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius * 0.9, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (e.type === 'snake') drawSnakeSegment(ctx, e, e.isHead);
    else if (e.type === 'mine') drawMine(ctx, e, G.time);
    else PAINTERS[e.type](ctx, e);
    // Damage pips on tanky enemies.
    if (e.maxHp >= 5 && e.hp < e.maxHp) {
      const w = e.radius * 1.6;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 9, w, 3);
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 9, w * (e.hp / e.maxHp), 3);
    }
    ctx.restore();
  }
  ctx.restore();
}

export function enemyCount(G) {
  return G.enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0);
}

// Nearest living enemy to a point (autopilot + missile targeting).
export function nearestEnemy(G, x, y, maxDist = Infinity) {
  let best = null;
  let bestD2 = maxDist * maxDist;
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = e; }
  }
  return best;
}
