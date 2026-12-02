// weapons.js — the player's arsenal: twin cannon, spread, rapid,
// laser and homing missiles, plus all projectile simulation.
//
// Weapon power-ups last until a hit drops the ship back to the
// twin cannon. The laser is a piercing beam resolved by segment
// distance; missiles steer and detonate with splash. Enemy orbs
// are simulated here too, keeping projectile logic in one place.

import { TAU, ARENA_W, ARENA_H, angleTo, dist, turnToward, distToSegment } from './vec.js';
import { drawPlayerBullet, drawEnemyBullet, drawMissile, drawLaserBeam } from './render.js';
import { damageEnemy, nearestEnemy } from './enemies.js';
import { extraProjectiles, pierceCount, bulletDamage, fireRateMul } from './upgrades.js';

export const WEAPON_INFO = {
  twin:     { name: 'TWIN CANNON', rate: 7.5,  color: '#37e6ff' },
  spread:   { name: 'SPREAD ×5',   rate: 5.2,  color: '#ff4fd8' },
  rapid:    { name: 'RAPID FIRE',  rate: 16,   color: '#ffe14d' },
  laser:    { name: 'PIERCE LASER', rate: 30,  color: '#5dffc8' },
  missiles: { name: 'HOMING MISSILES', rate: 3.4, color: '#ffb347' },
};

const BULLET_SPEED = 760;
const BULLET_LIFE = 1.1;

function spawnBullet(G, x, y, angle, color) {
  G.bullets.push({
    x, y,
    vx: Math.cos(angle) * BULLET_SPEED,
    vy: Math.sin(angle) * BULLET_SPEED,
    radius: 4,
    damage: bulletDamage(G),
    pierceLeft: pierceCount(G),
    hitIds: null, // lazily allocated Set once a piercing bullet connects
    color,
    life: BULLET_LIFE,
  });
}

function muzzle(G, x, y, angle, color) {
  G.particles.burst(x, y, color, 2, angle, 0.5, 130);
  // Ejected casing sparks flick sideways from the gun.
  const side = angle + (G.rng.chance(0.5) ? 1 : -1) * (Math.PI / 2);
  G.particles.burst(x, y, '#ffd97a', 1, side, 0.4, 90);
}

// Fire one volley of the current weapon from the ship's nose.
function fireVolley(G) {
  const p = G.player;
  const a = p.angle;
  const nx = p.x + Math.cos(a) * 16;
  const ny = p.y + Math.sin(a) * 16;
  const info = WEAPON_INFO[G.weapon];
  const extra = extraProjectiles(G);
  G.audio.shoot(G.weapon);
  switch (G.weapon) {
    case 'twin': {
      // SPLIT CANNON stacks add outer parallel barrels.
      const lanes = 1 + extra;
      for (let lane = 0; lane < lanes; lane++) {
        const off = 7 + lane * 8;
        const px = Math.cos(a + Math.PI / 2) * off;
        const py = Math.sin(a + Math.PI / 2) * off;
        spawnBullet(G, nx + px, ny + py, a, info.color);
        spawnBullet(G, nx - px, ny - py, a, info.color);
      }
      muzzle(G, nx, ny, a, info.color);
      break;
    }
    case 'spread': {
      const half = 2 + extra;
      for (let i = -half; i <= half; i++) {
        spawnBullet(G, nx, ny, a + i * 0.13, info.color);
      }
      muzzle(G, nx, ny, a, info.color);
      break;
    }
    case 'rapid': {
      const count = 1 + extra;
      for (let i = 0; i < count; i++) {
        const jitter = G.rng.range(-0.035, 0.035) + (i - (count - 1) / 2) * 0.045;
        spawnBullet(G, nx, ny, a + jitter, info.color);
      }
      muzzle(G, nx, ny, a, info.color);
      break;
    }
    case 'missiles': {
      const sides = [-1, 1];
      for (let i = 0; i < extra; i++) sides.push(i % 2 === 0 ? -0.45 : 0.45);
      for (const side of sides) {
        const ma = a + side * 0.5;
        G.missiles.push({
          x: p.x + Math.cos(a + side * Math.PI / 2) * 10,
          y: p.y + Math.sin(a + side * Math.PI / 2) * 10,
          vx: Math.cos(ma) * 260,
          vy: Math.sin(ma) * 260,
          angle: ma,
          speed: 260,
          life: 2.6,
          target: null,
          retarget: 0,
        });
      }
      muzzle(G, nx, ny, a, info.color);
      break;
    }
    case 'laser':
      // Laser damage is applied continuously in updateLaser; the volley
      // tick only drives sound + impact sparks.
      break;
  }
  // Recoil nudges the ship back a touch for weight.
  p.vx -= Math.cos(a) * 7;
  p.vy -= Math.sin(a) * 7;
}

// The piercing laser: march the aim ray to the arena wall, damage
// everything near the segment, remember the beam for drawing.
function updateLaser(G, dt, firing) {
  G.laserBeam = null;
  if (G.weapon !== 'laser' || !firing || !G.player.alive) return;
  const p = G.player;
  const a = p.angle;
  const x1 = p.x + Math.cos(a) * 16;
  const y1 = p.y + Math.sin(a) * 16;
  // March the ray to the arena wall.
  let t = 0;
  const step = 24;
  let x2 = x1;
  let y2 = y1;
  while (t < 1600) {
    t += step;
    x2 = x1 + Math.cos(a) * t;
    y2 = y1 + Math.sin(a) * t;
    if (x2 < 6 || x2 > ARENA_W - 6 || y2 < 6 || y2 > ARENA_H - 6) break;
  }
  G.laserBeam = { x1, y1, x2, y2, width: 5 + extraProjectiles(G) * 2 };
  const dps = 26 * bulletDamage(G) * (1 + extraProjectiles(G) * 0.25);
  const dmg = dps * dt;
  // Damage enemies whose centre is within beam width of the segment.
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    const hit = distToSegment(e.x, e.y, x1, y1, x2, y2);
    if (hit.d < e.radius + 7) {
      damageEnemy(G, e, dmg, a);
      if (G.rng.chance(0.5)) G.particles.burst(hit.cx, hit.cy, '#5dffc8', 2, a + Math.PI, 0.9, 160);
    }
  }
  if (G.boss && !G.boss.dead) {
    const b = G.boss;
    const hit = distToSegment(b.x, b.y, x1, y1, x2, y2);
    if (hit.d < b.radius + 7) G.damageBoss(dmg * 0.8, hit.cx, hit.cy);
  }
  G.particles.burst(x2, y2, '#5dffc8', 1, a + Math.PI, 1.1, 140);
}

// Main weapon tick: firing cadence, bullet flight + collision, missiles,
// laser, and enemy orb flight.
export function updateWeapons(G, dt, firing) {
  const p = G.player;
  const info = WEAPON_INFO[G.weapon];

  if (p.alive && firing) {
    p.fireTimer -= dt;
    if (p.fireTimer <= 0) {
      p.fireTimer = Math.max(p.fireTimer + 1 / (info.rate * fireRateMul(G)), 0);
      fireVolley(G);
    }
  } else {
    p.fireTimer = Math.min(p.fireTimer, 0.02);
  }
  updateLaser(G, dt, firing);

  // Player bullets.
  for (let i = G.bullets.length - 1; i >= 0; i--) {
    const b = G.bullets[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0 || b.x < -20 || b.x > ARENA_W + 20 || b.y < -20 || b.y > ARENA_H + 20) {
      G.bullets.splice(i, 1);
      continue;
    }
    let consumed = false;
    for (const e of G.enemies) {
      if (e.dead || e.spawnIn > 0) continue;
      if (b.hitIds && b.hitIds.has(e.id)) continue;
      const rr = e.radius + b.radius;
      const dx = e.x - b.x;
      const dy = e.y - b.y;
      if (dx * dx + dy * dy < rr * rr) {
        damageEnemy(G, e, b.damage, Math.atan2(b.vy, b.vx));
        if (b.pierceLeft > 0) {
          // PIERCING ROUNDS: the bullet survives, remembers this
          // victim, and hunts the next hull behind it.
          b.pierceLeft--;
          if (!b.hitIds) b.hitIds = new Set();
          b.hitIds.add(e.id);
          G.particles.burst(b.x, b.y, '#5dffc8', 3, Math.atan2(b.vy, b.vx), 0.5, 140);
        } else {
          consumed = true;
        }
        break;
      }
    }
    if (!consumed && G.boss && !G.boss.dead && G.boss.spawnIn <= 0) {
      const boss = G.boss;
      const rr = boss.radius + b.radius;
      const dx = boss.x - b.x;
      const dy = boss.y - b.y;
      if (dx * dx + dy * dy < rr * rr) {
        G.damageBoss(b.damage, b.x, b.y);
        consumed = true;
      }
    }
    if (consumed) G.bullets.splice(i, 1);
  }

  // Homing missiles.
  for (let i = G.missiles.length - 1; i >= 0; i--) {
    const m = G.missiles[i];
    m.life -= dt;
    m.retarget -= dt;
    if (m.retarget <= 0) {
      m.retarget = 0.12;
      m.target = nearestEnemy(G, m.x, m.y, 700) || (G.boss && !G.boss.dead ? G.boss : null);
    }
    if (m.target && !m.target.dead) {
      const want = angleTo(m.x, m.y, m.target.x, m.target.y);
      m.angle = turnToward(m.angle, want, 5.2 * dt);
    }
    m.speed = Math.min(560, m.speed + 620 * dt);
    m.vx = Math.cos(m.angle) * m.speed;
    m.vy = Math.sin(m.angle) * m.speed;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    G.particles.exhaust(m.x - Math.cos(m.angle) * 8, m.y - Math.sin(m.angle) * 8, m.angle, '#ffb347');
    let boom = m.life <= 0;
    if (!boom) {
      for (const e of G.enemies) {
        if (e.dead || e.spawnIn > 0) continue;
        if (dist(m.x, m.y, e.x, e.y) < e.radius + 6) { boom = true; break; }
      }
      if (!boom && G.boss && !G.boss.dead && dist(m.x, m.y, G.boss.x, G.boss.y) < G.boss.radius + 6) boom = true;
    }
    if (boom) {
      detonateMissile(G, m);
      G.missiles.splice(i, 1);
    }
  }

  // Enemy orbs.
  for (let i = G.ebullets.length - 1; i >= 0; i--) {
    const b = G.ebullets[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0 || b.x < -30 || b.x > ARENA_W + 30 || b.y < -30 || b.y > ARENA_H + 30) {
      G.ebullets.splice(i, 1);
    }
  }
  // Hazard ceiling: boss spirals plus shooter fans plus orbiter
  // pulses can stack past the point where individual orbs stop
  // reading as dodgeable objects. The oldest orbs (farthest from
  // their firing moment, usually near a wall) retire first.
  const MAX_EBULLETS = 260;
  if (G.ebullets.length > MAX_EBULLETS) {
    G.ebullets.splice(0, G.ebullets.length - MAX_EBULLETS);
  }
}

function detonateMissile(G, m) {
  const R = 74;
  const splash = 2 + bulletDamage(G);
  G.particles.explode(m.x, m.y, '#ffb347', 1.1);
  G.grid.applyImpulse(m.x, m.y, 140, 170);
  G.audio.explosion(1.1);
  G.shake = Math.max(G.shake, 4);
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    if (dist(m.x, m.y, e.x, e.y) < R + e.radius) damageEnemy(G, e, splash, angleTo(m.x, m.y, e.x, e.y));
  }
  if (G.boss && !G.boss.dead && dist(m.x, m.y, G.boss.x, G.boss.y) < R + G.boss.radius) {
    G.damageBoss(splash, m.x, m.y);
  }
}

export function drawWeapons(G, ctx) {
  if (G.laserBeam) {
    const b = G.laserBeam;
    drawLaserBeam(ctx, b.x1, b.y1, b.x2, b.y2, b.width, G.time);
  }
  for (const b of G.bullets) drawPlayerBullet(ctx, b);
  for (const m of G.missiles) drawMissile(ctx, m);
  for (const b of G.ebullets) drawEnemyBullet(ctx, b, G.time);
}

// Angle helper re-exported for the autopilot's lead targeting.
export function leadAngle(fromX, fromY, target) {
  const d = dist(fromX, fromY, target.x, target.y);
  const t = d / BULLET_SPEED;
  return angleTo(fromX, fromY, target.x + target.vx * t * 0.8, target.y + target.vy * t * 0.8);
}

export { TAU };
