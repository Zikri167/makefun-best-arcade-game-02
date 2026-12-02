// powerups.js — falling upgrade capsules: weapons, shield, bombs, lives.
//
// Certain kills drop a spinning letter capsule. Weapon capsules swap the
// current gun (lost again on the next hit); SHIELD wraps the ship in a
// one-hit bubble; BOMB adds a screen-clearing charge; LIFE is a rare
// extra ship. Capsules drift slowly, glow through the particle noise,
// and expire after a while so the player must route to grab them.

import { TAU, dist } from './vec.js';
import { drawPowerup } from './render.js';
import { WEAPON_INFO } from './weapons.js';
import { bombCapacity } from './upgrades.js';

export const POWERUP_DEFS = {
  spread:   { letter: 'S', color: '#ff4fd8', label: 'SPREAD ×5' },
  rapid:    { letter: 'R', color: '#ffe14d', label: 'RAPID FIRE' },
  laser:    { letter: 'L', color: '#5dffc8', label: 'PIERCE LASER' },
  missiles: { letter: 'M', color: '#ffb347', label: 'HOMING MISSILES' },
  shield:   { letter: 'O', color: '#57ffb0', label: 'SHIELD' },
  bomb:     { letter: 'B', color: '#ff6b6b', label: 'BOMB +1' },
  life:     { letter: '1', color: '#ffffff', label: 'EXTRA LIFE' },
};

const WEAPON_KINDS = ['spread', 'rapid', 'laser', 'missiles'];

// Drop chances tuned so a power-up appears roughly every 12–18 kills,
// with carriers and shooters more generous than fodder.
export function maybeDropPowerup(G, enemy) {
  let chance = 0.035;
  if (enemy.type === 'carrier') chance = 1;
  else if (enemy.type === 'shooter' || enemy.type === 'splitter') chance = 0.09;
  else if (enemy.type === 'dasher' || enemy.type === 'orbiter') chance = 0.06;
  else if (enemy.type === 'mine') chance = 0.12;
  if (!G.rng.chance(chance)) return;
  // A carrier always rewards a twin-cannon pilot with a real weapon.
  if (enemy.type === 'carrier' && G.weapon === 'twin') {
    spawnPowerup(G, G.rng.pick(WEAPON_KINDS), enemy.x, enemy.y);
    return;
  }
  // Weight the table: weapons most often, shield/bomb sometimes, life rare.
  const kind = G.rng.weighted([
    [G.rng.pick(WEAPON_KINDS), 52],
    ['shield', 18],
    ['bomb', 16],
    [G.rng.pick(WEAPON_KINDS), 10],
    ['life', 4],
  ]);
  spawnPowerup(G, kind, enemy.x, enemy.y);
}

export function spawnPowerup(G, kind, x, y) {
  const def = POWERUP_DEFS[kind];
  G.powerups.push({
    kind,
    letter: def.letter,
    color: def.color,
    label: def.label,
    x, y,
    vx: G.rng.range(-24, 24),
    vy: G.rng.range(-24, 24),
    seed: G.rng.range(0, TAU),
    life: 12,
  });
}

export function applyPowerup(G, pu) {
  const p = G.player;
  G.particles.explode(pu.x, pu.y, pu.color, 0.55);
  G.particles.floater(p.x, p.y - 30, pu.label, pu.color, 18);
  if (WEAPON_KINDS.includes(pu.kind)) {
    G.weapon = pu.kind;
    G.audio.powerup();
    G.particles.shockwave(p.x, p.y, pu.color, 70, 0.3, 2.5);
  } else if (pu.kind === 'shield') {
    p.shield = true;
    G.audio.powerup();
    G.particles.shockwave(p.x, p.y, pu.color, 80, 0.35, 2.5);
  } else if (pu.kind === 'bomb') {
    G.bombs = Math.min(bombCapacity(G), G.bombs + 1);
    G.audio.powerup();
  } else if (pu.kind === 'life') {
    p.lives = Math.min(6, p.lives + 1);
    G.audio.extraLife();
    G.particles.shockwave(p.x, p.y, '#ffffff', 110, 0.45, 3);
  }
  G.score += 100 * G.multiplier;
}

export function updatePowerups(G, dt) {
  const p = G.player;
  for (let i = G.powerups.length - 1; i >= 0; i--) {
    const pu = G.powerups[i];
    pu.life -= dt;
    if (pu.life <= 0) { G.powerups.splice(i, 1); continue; }
    pu.x += pu.vx * dt;
    pu.y += pu.vy * dt;
    pu.vx *= Math.exp(-0.7 * dt);
    pu.vy *= Math.exp(-0.7 * dt);
    // Gentle magnet so near-misses still reward the player.
    if (p.alive) {
      const d = dist(pu.x, pu.y, p.x, p.y);
      if (d < 90) {
        const a = Math.atan2(p.y - pu.y, p.x - pu.x);
        pu.vx += Math.cos(a) * 300 * dt;
        pu.vy += Math.sin(a) * 300 * dt;
      }
      if (d < 30) {
        applyPowerup(G, pu);
        G.powerups.splice(i, 1);
      }
    }
  }
}

export function drawPowerups(G, ctx) {
  for (const pu of G.powerups) {
    if (pu.life < 2 && Math.floor(G.time * 8) % 2 === 0) continue;
    drawPowerup(ctx, pu, G.time);
  }
}

export function weaponDisplayName(G) {
  return WEAPON_INFO[G.weapon].name;
}
