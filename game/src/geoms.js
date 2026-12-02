// geoms.js — the multiplier economy: green shards dropped by kills.
//
// Destroyed enemies scatter geoms that drift, then magnetise toward the
// player. Each collected geom extends the chain and refreshes its timer;
// the multiplier is derived from the chain length (roughly +1 per eight
// geoms, climbing past ×100 on long chains). Let the timer lapse and the
// chain bleeds away, so aggressive geom routing is the core scoring skill.

import { TAU, dist, clamp } from './vec.js';
import { drawGeom } from './render.js';

export const CHAIN_TIME = 4.0;      // seconds before the chain starts bleeding
export const GEOMS_PER_MULT = 8;    // geoms needed per +1 multiplier
export const MAX_MULTIPLIER = 250;

export function spawnGeoms(G, x, y, count) {
  for (let i = 0; i < count; i++) {
    const a = G.rng.angle();
    const s = G.rng.range(30, 190);
    G.geoms.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      seed: G.rng.range(0, TAU),
      life: 14,
      magnet: 0,
    });
  }
  // Cap the field so late-game geom storms stay performant.
  if (G.geoms.length > 420) G.geoms.splice(0, G.geoms.length - 420);
}

export function multiplierOf(G) {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(G.chain / GEOMS_PER_MULT));
}

// Fraction of the chain timer remaining, for the HUD bar.
export function chainFraction(G) {
  return clamp(G.chainTimer / CHAIN_TIME, 0, 1);
}

export function updateGeoms(G, dt) {
  const p = G.player;

  // Chain decay: once the timer lapses, geoms bleed off the chain at a
  // rate that grows the longer the drought lasts.
  if (G.chain > 0) {
    G.chainTimer -= dt;
    if (G.chainTimer <= 0) {
      G.chainDecay = (G.chainDecay || 0) + dt;
      const bleed = 6 + G.chainDecay * 22;
      G.chain = Math.max(0, G.chain - bleed * dt);
      if (G.chain === 0) G.chainDecay = 0;
    }
  }
  G.multiplier = multiplierOf(G);
  if (G.multiplier > G.maxMultiplier) G.maxMultiplier = G.multiplier;

  for (let i = G.geoms.length - 1; i >= 0; i--) {
    const g = G.geoms[i];
    g.life -= dt;
    if (g.life <= 0) { G.geoms.splice(i, 1); continue; }
    const d = dist(g.x, g.y, p.x, p.y);
    const magnetRadius = 170;
    if (p.alive && d < magnetRadius) {
      // Accelerate toward the ship, faster the closer it gets — the
      // classic vacuum-stream look.
      g.magnet = Math.min(1, g.magnet + dt * 3);
      const pull = 260 + 1400 * g.magnet * (1 - d / magnetRadius);
      const a = Math.atan2(p.y - g.y, p.x - g.x);
      // A tangential swirl makes geom streams spiral into the ship
      // instead of flying in straight lines.
      const swirl = 0.55 * g.magnet;
      g.vx += (Math.cos(a) + Math.cos(a + Math.PI / 2) * swirl) * pull * dt * 3.2;
      g.vy += (Math.sin(a) + Math.sin(a + Math.PI / 2) * swirl) * pull * dt * 3.2;
    } else {
      g.magnet = Math.max(0, g.magnet - dt * 2);
      g.vx *= Math.exp(-1.6 * dt);
      g.vy *= Math.exp(-1.6 * dt);
    }
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    if (p.alive && d < 24) {
      collectGeom(G, g);
      G.geoms.splice(i, 1);
    }
  }
}

function collectGeom(G, g) {
  G.chain += 1;
  G.chainTimer = CHAIN_TIME;
  G.chainDecay = 0;
  G.geomsCollected++;
  const before = G.multiplier;
  G.multiplier = multiplierOf(G);
  G.audio.geom(Math.floor(G.chain));
  // Small score trickle, scaled by the multiplier.
  G.score += 5 * G.multiplier;
  G.particles.burst(g.x, g.y, '#5dff7a', 3, -Math.PI / 2, 1.2, 80);
  if (G.multiplier > before && G.multiplier % 10 === 0) {
    G.particles.floater(G.player.x, G.player.y - 34, '×' + G.multiplier, '#5dff7a', 22);
  }
}

export function drawGeoms(G, ctx) {
  for (const g of G.geoms) {
    // Blink during the last second of life.
    if (g.life < 1 && Math.floor(G.time * 10) % 2 === 0) continue;
    drawGeom(ctx, g, G.time);
  }
}
