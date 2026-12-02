// boss.js — VORTEX CORE MK-III, the multi-phase boss fought every 5 waves.
//
// The Core is a huge rotating reactor that patrols the upper arena:
//   Phase 1 (100–66% HP): radial orb bursts + chaser spawns.
//   Phase 2 (66–33% HP):  twin spiral bullet arms + aimed spreads.
//   Phase 3 (33–0% HP):   faster spirals, expanding orb rings that leave
//                          a single gap, and dasher escorts.
// Phase changes trigger a screen-shaking detonation and clear enemy orbs
// so the player gets a breath. Death is a chained explosion sequence
// ending in a geom fountain.

import { TAU, ARENA_W, angleTo, clamp } from './vec.js';
import { neonPoly, neonRing, regularPoints, starPoints } from './render.js';
import { spawnEnemy } from './enemies.js';
import { spawnGeoms } from './geoms.js';
import { addScore } from './hud.js';

export const BOSS_NAME = 'VORTEX CORE MK-III';

export function createBoss(G, wave) {
  // Tuned so the wave-5 Core falls to a two-draft build in a fair
  // fight; later Cores still scale into real endurance tests.
  const hp = 330 + wave * 44;
  return {
    x: ARENA_W / 2,
    y: 190,
    vx: 0, vy: 0,
    radius: 62,
    hp,
    maxHp: hp,
    phase: 1,
    spin: 0,
    spawnIn: 1.2,
    flash: 0,
    dead: false,
    // Pattern timers.
    radialTimer: 1.6,
    spiralAngle: 0,
    spiralTimer: 0,
    aimedTimer: 2.2,
    ringTimer: 3.2,
    spawnTimer: 3.0,
    movePhase: G.rng.range(0, TAU),
    deathTimer: -1,   // >= 0 while the death sequence plays
  };
}

export function bossPhaseOf(boss) {
  const f = boss.hp / boss.maxHp;
  if (f > 0.66) return 1;
  if (f > 0.33) return 2;
  return 3;
}

function fireOrb(G, x, y, angle, speed, color) {
  G.ebullets.push({
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: 6.5,
    color,
    seed: G.rng.range(0, TAU),
    life: 7,
  });
}

function radialBurst(G, boss, count, speed, color) {
  const offset = G.rng.angle();
  for (let i = 0; i < count; i++) {
    fireOrb(G, boss.x, boss.y, offset + (i / count) * TAU, speed, color);
  }
  G.audio.enemyShoot();
  G.particles.shockwave(boss.x, boss.y, color, 110, 0.35, 2.5);
}

function aimedSpread(G, boss, count, spreadAngle, speed) {
  const base = angleTo(boss.x, boss.y, G.player.x, G.player.y);
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i / (count - 1) - 0.5);
    fireOrb(G, boss.x, boss.y, base + t * spreadAngle, speed, '#ff4fd8');
  }
  G.audio.enemyShoot();
}

// Expanding ring with one survivable gap aimed away from the player.
function gapRing(G, boss) {
  const count = 34;
  const gapAt = angleTo(boss.x, boss.y, G.player.x, G.player.y) + G.rng.range(-0.5, 0.5);
  const offset = G.rng.angle();
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * TAU;
    let d = Math.abs(((a - gapAt) % TAU + TAU * 1.5) % TAU - Math.PI);
    if (d > Math.PI - 0.42) continue; // leave the gap
    fireOrb(G, boss.x, boss.y, a, 128, '#a78bfa');
  }
  G.audio.enemyShoot();
  G.particles.shockwave(boss.x, boss.y, '#a78bfa', 160, 0.4, 3);
}

function phaseTransition(G, boss, newPhase) {
  boss.phase = newPhase;
  G.audio.explosion(2.4);
  G.particles.explode(boss.x, boss.y, '#ff4fd8', 2.4);
  G.particles.explode(boss.x, boss.y, '#a78bfa', 1.8);
  G.particles.shockwave(boss.x, boss.y, '#ffffff', 320, 0.6, 5);
  G.grid.applyImpulse(boss.x, boss.y, 420, 420);
  G.shake = Math.max(G.shake, 18);
  G.hitStop = Math.max(G.hitStop, 0.06);
  G.flash = Math.max(G.flash, 0.5);
  // Clear enemy orbs so the new phase starts fair.
  G.ebullets.length = 0;
  G.particles.floater(boss.x, boss.y - 90, 'PHASE ' + newPhase, '#ff4fd8', 26);
  boss.radialTimer = 1.2;
  boss.aimedTimer = 1.6;
  boss.ringTimer = 2.4;
}

export function updateBoss(G, dt) {
  const boss = G.boss;
  if (!boss) return;

  if (boss.deathTimer >= 0) {
    updateBossDeath(G, boss, dt);
    return;
  }
  if (boss.spawnIn > 0) {
    boss.spawnIn -= dt;
    boss.spin += dt * 0.6;
    return;
  }

  boss.flash = Math.max(0, boss.flash - dt * 5);
  boss.spin += dt * (0.5 + boss.phase * 0.22);

  // Patrol: a slow Lissajous drift across the upper arena, quicker and
  // wider in later phases. It also leans toward the player's x. (The
  // screenshot staging pins the Core so its bullet curtain is centred.)
  if (G.bossPinned) {
    boss.vx = 0;
    boss.vy = 0;
  }
  boss.movePhase += dt * (0.32 + boss.phase * 0.07);
  if (!G.bossPinned) {
    const targetX = ARENA_W / 2 + Math.sin(boss.movePhase) * 300 + (G.player.x - ARENA_W / 2) * 0.22;
    const targetY = 205 + Math.sin(boss.movePhase * 1.7) * 62;
    boss.vx = (targetX - boss.x) * 1.4;
    boss.vy = (targetY - boss.y) * 1.4;
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;
  }
  boss.x = clamp(boss.x, 90, ARENA_W - 90);
  boss.y = clamp(boss.y, 90, 420);

  // The Core's gravity tugs the background grid toward it.
  G.grid.applyGravity(boss.x, boss.y, 1500, 300, dt);

  const phase = bossPhaseOf(boss);
  if (phase !== boss.phase) phaseTransition(G, boss, phase);

  // --- attack patterns ---------------------------------------------------
  boss.radialTimer -= dt;
  if (boss.radialTimer <= 0) {
    if (boss.phase === 1) {
      boss.radialTimer = 2.3;
      radialBurst(G, boss, 16, 142, '#ff2e88');
    } else if (boss.phase === 2) {
      boss.radialTimer = 3.1;
      // Double burst: a fast outer ring chased by a slower inner one.
      radialBurst(G, boss, 22, 168, '#ff2e88');
      radialBurst(G, boss, 14, 108, '#ff7ab0');
    } else {
      boss.radialTimer = 2.6;
      radialBurst(G, boss, 26, 172, '#ff2e88');
    }
  }

  if (boss.phase >= 2) {
    // Rotating spiral arms — the signature bullet curtain.
    boss.spiralTimer -= dt;
    const interval = boss.phase === 2 ? 0.085 : 0.062;
    if (boss.spiralTimer <= 0) {
      boss.spiralTimer = interval;
      boss.spiralAngle += boss.phase === 2 ? 0.42 : 0.55;
      const arms = boss.phase === 2 ? 3 : 4;
      for (let i = 0; i < arms; i++) {
        fireOrb(G, boss.x, boss.y, boss.spiralAngle + (i / arms) * TAU, 132, '#22d3ee');
      }
    }
    boss.aimedTimer -= dt;
    if (boss.aimedTimer <= 0) {
      boss.aimedTimer = boss.phase === 2 ? 2.4 : 1.9;
      aimedSpread(G, boss, boss.phase === 2 ? 5 : 7, 0.62, 215);
    }
  }

  if (boss.phase === 3) {
    boss.ringTimer -= dt;
    if (boss.ringTimer <= 0) {
      boss.ringTimer = 3.4;
      gapRing(G, boss);
    }
  }

  // Minion spawns: chasers in phase 1, mixed escorts later.
  boss.spawnTimer -= dt;
  if (boss.spawnTimer <= 0) {
    boss.spawnTimer = boss.phase === 1 ? 3.4 : 4.2;
    const alive = G.enemies.filter((e) => !e.dead).length;
    if (alive < 9) {
      const kind = boss.phase === 3 && G.rng.chance(0.5) ? 'dasher' : 'chaser';
      const n = boss.phase === 1 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + G.rng.range(-0.2, 0.2);
        const m = spawnEnemy(G, kind, boss.x + Math.cos(a) * 84, boss.y + Math.sin(a) * 84);
        m.vx = Math.cos(a) * 120;
        m.vy = Math.sin(a) * 120;
      }
    }
  }
}

export function damageBoss(G, dmg, hitX, hitY) {
  const boss = G.boss;
  if (!boss || boss.dead || boss.spawnIn > 0 || boss.deathTimer >= 0) return;
  boss.hp -= dmg;
  // Hit-flash scales with the blow: a solid bullet thumps the hull
  // white for a beat, while the laser's per-tick trickle only keeps
  // a faint shimmer — the Core's geometry must survive being shot.
  boss.flash = Math.max(boss.flash, Math.min(1, 0.3 + dmg * 0.3));
  G.particles.burst(hitX, hitY, '#ff4fd8', 3, angleTo(boss.x, boss.y, hitX, hitY), 0.8, 170);
  if (boss.hp <= 0) {
    boss.hp = 0;
    boss.deathTimer = 0;
    // The killing blow freezes time hard before the death sequence.
    G.hitStop = Math.max(G.hitStop, 0.1);
    G.shake = Math.max(G.shake, 20);
    G.audio.bossDown();
    G.ebullets.length = 0;
  }
}

// Chained explosions marching around the hull, then the final blast.
function updateBossDeath(G, boss, dt) {
  boss.deathTimer += dt;
  boss.spin += dt * 1.6;
  if (G.rng.chance(dt * 22)) {
    const p = G.rng.discPoint(boss.radius * 0.9);
    G.particles.explode(boss.x + p.x, boss.y + p.y, G.rng.pick(['#ff4fd8', '#a78bfa', '#ffffff']), G.rng.range(0.8, 1.5));
    G.audio.explosion(G.rng.range(0.8, 1.4));
    G.shake = Math.max(G.shake, 6);
  }
  if (boss.deathTimer > 1.5 && !boss.dead) {
    boss.dead = true;
    G.particles.explode(boss.x, boss.y, '#ffffff', 3.4);
    G.particles.explode(boss.x, boss.y, '#ff4fd8', 2.6);
    G.particles.shockwave(boss.x, boss.y, '#ffffff', 620, 0.9, 7);
    G.particles.shockwave(boss.x, boss.y, '#ff4fd8', 420, 0.7, 5);
    G.grid.applyImpulse(boss.x, boss.y, 700, 640);
    G.shake = 26;
    G.flash = 1;
    G.hitStop = 0.09;
    addScore(G, 5000, boss.x, boss.y);
    spawnGeoms(G, boss.x, boss.y, 46);
    G.kills++;
    G.onBossDefeated();
  }
}

export function drawBoss(G, ctx) {
  const boss = G.boss;
  if (!boss || boss.dead) return;
  const r = boss.radius;
  const phaseColor = boss.phase === 1 ? '#ff2e88' : boss.phase === 2 ? '#ff4fd8' : '#ff3860';
  // Silhouette backing in normal blending, same contract as the
  // regular enemies: a dark hull disc with a phase-coloured rim
  // so the Core's geometry survives its own bullet curtains and
  // the explosion bloom beneath it.
  ctx.save();
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, r * 1.02, 0, TAU);
  ctx.fillStyle = 'rgba(10,3,18,0.6)';
  ctx.fill();
  ctx.strokeStyle = phaseColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Outer rotating star ring.
  neonPoly(ctx, boss.x, boss.y, r * 1.22, boss.spin * 0.7, starPoints(12, 0.8), phaseColor, 0.06, 2);
  // Counter-rotating hex shell.
  neonPoly(ctx, boss.x, boss.y, r, -boss.spin, regularPoints(6), phaseColor, 0.12, 3);
  neonPoly(ctx, boss.x, boss.y, r * 0.72, boss.spin * 1.4, regularPoints(3), '#a78bfa', 0.1, 2.2);
  // Orbiting satellite orbs.
  for (let i = 0; i < 5; i++) {
    const a = boss.spin * 1.8 + (i / 5) * TAU;
    const sx = boss.x + Math.cos(a) * r * 1.38;
    const sy = boss.y + Math.sin(a) * r * 1.38;
    neonRing(ctx, sx, sy, 7, '#22d3ee', 1.8, true);
  }
  // The core eye, pulsing with the phase. The white heart is kept
  // small and the glow falls off fast, so the rotating shells stay
  // legible around it even while the eye burns bright.
  const pulseR = r * 0.26 * (1 + 0.16 * Math.sin(G.time * (3 + boss.phase)));
  const g = ctx.createRadialGradient(boss.x, boss.y, 0, boss.x, boss.y, pulseR * 1.9);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, phaseColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, pulseR * 1.9, 0, TAU);
  ctx.fill();
  if (boss.flash > 0.35) {
    // Damage flash: a translucent sheen that fades with the flash
    // value instead of a flat white disc swallowing the hull.
    ctx.globalAlpha = (boss.flash - 0.35) * 0.38;
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, r * 0.78, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Spawn-in materialise ring.
  if (boss.spawnIn > 0) {
    const t = 1 - boss.spawnIn / 1.2;
    ctx.globalAlpha = 1 - t;
    neonRing(ctx, boss.x, boss.y, r * (2.4 - t * 1.2), phaseColor, 2.5, false);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export function bossHpFraction(boss) {
  return boss ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
}
