// graze.js — risk-reward scoring for near-miss enemy fire.
//
// Skimming past an enemy orb or railgun bolt without touching it is
// the bravest line a pilot can fly, so the game pays for it: a
// projectile that passes inside the graze radius and comes out the
// other side awards bonus score (× the live multiplier) and feeds
// the geom chain. Each projectile grazes only once, one that hits
// never pays, and a GRAZE popup plus cyan ring announce the payoff.

import { dist, formatScore } from './vec.js';
import { chainWindow, multiplierOf } from './geoms.js';

// Centre distance inside which a passing projectile grazes. The
// ship's locator ring sits at ~27 px, so 48 px reads as a shave.
export const GRAZE_RADIUS = 48;

// Base points per graze before the multiplier: a quarter of a
// chaser kill at ×1, more than a splitter on a ×47 chain.
export const GRAZE_SCORE_BASE = 12;

// Chain units per graze (eight raise the multiplier by one).
export const GRAZE_CHAIN_GAIN = 2;

// The distance at which a projectile strikes the ship. main.js
// resolves hits with this same helper, so the graze annulus and
// the hit circle can never drift apart.
export function grazeHitDistance(bullet, player) {
  return bullet.radius + player.radius * 0.8;
}

// Pay out one graze: score, chain, popup, ring and tick. Called by
// trackBulletGraze the moment a projectile is known to have missed.
export function awardGrazeBonus(G, bullet) {
  const p = G.player;
  bullet.grazed = true;
  G.grazes = (G.grazes || 0) + 1;
  const gained = GRAZE_SCORE_BASE * G.multiplier;
  G.score += gained;
  G.chain += GRAZE_CHAIN_GAIN;
  G.chainDecay = 0;
  // A graze buys breathing room on the chain timer, but never the
  // full refresh a geom gives — geoms stay the primary fuel.
  G.chainTimer = Math.max(G.chainTimer, chainWindow(G) * 0.45);
  G.multiplier = multiplierOf(G);
  if (G.multiplier > G.maxMultiplier) G.maxMultiplier = G.multiplier;
  G.particles.floater(p.x, p.y - 32, 'GRAZE +' + formatScore(gained), '#7df3ff', 15);
  G.particles.shockwave(p.x, p.y, '#7df3ff', 46, 0.26, 2);
  G.particles.burst(bullet.x, bullet.y, '#7df3ff', 3, Math.atan2(bullet.vy, bullet.vx), 0.7, 120);
  G.audio.graze();
  return gained;
}

// Watch one enemy projectile for a near miss: it must approach
// the ship, dip inside the graze radius without entering the hit
// circle, then recede — only then is the miss certain. Tracking
// fields initialise lazily on the projectile record, so every
// spawn site (shooters, mines, lancers, the Core) grazes.
export function trackBulletGraze(G, bullet) {
  const p = G.player;
  const d = dist(bullet.x, bullet.y, p.x, p.y);
  if (bullet.grazeMin === undefined) {
    bullet.grazeMin = d;
    bullet.grazePrevD = d;
    bullet.grazeApproached = false;
    bullet.grazed = false;
    return false;
  }
  if (d < bullet.grazePrevD - 0.02 && d < 170) bullet.grazeApproached = true;
  if (d < bullet.grazeMin) bullet.grazeMin = d;
  bullet.grazePrevD = d;
  if (bullet.grazed || !bullet.grazeApproached) return false;
  const closest = bullet.grazeMin;
  if (closest > GRAZE_RADIUS) return false;
  if (closest <= grazeHitDistance(bullet, p)) return false; // it hit (or will)
  if (d > closest + 3) {
    awardGrazeBonus(G, bullet);
    return true;
  }
  return false;
}

// Per-step graze sweep over every live enemy projectile. Runs after
// collision resolution, so projectiles removed by an actual hit are
// already gone and can never also collect a graze bonus.
export function updateGrazeDetection(G) {
  if (!G.player.alive) return;
  for (const bullet of G.ebullets) trackBulletGraze(G, bullet);
}
