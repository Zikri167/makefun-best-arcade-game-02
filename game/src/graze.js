// graze.js — risk-reward scoring for near-miss enemy fire.
//
// Skimming past an enemy orb or railgun bolt without touching it is
// the bravest line a pilot can fly, so the game pays for it: a
// projectile that passes inside the graze radius and comes out the
// other side awards bonus score (× the live multiplier) and feeds
// the geom chain. Each projectile grazes only once, one that hits
// never pays, and a GRAZE popup plus cyan ring announce the payoff.
// The chain feed runs on diminishing returns: every graze adds heat
// that cools over about a second, and hot grazes feed the chain
// less and refresh its timer less — brave lines stay profitable,
// but geoms remain the chain's primary fuel, so parking in a
// bullet curtain cannot out-earn routing through geom streams.

import { dist, formatScore } from './vec.js';
import { chainWindow, multiplierOf } from './geoms.js';

// Centre distance inside which a passing projectile grazes. The
// ship's locator ring sits at ~27 px, so 48 px reads as a shave.
export const GRAZE_RADIUS = 48;

// Base points per graze before the multiplier: a quarter of a
// chaser kill at ×1, more than a splitter on a ×47 chain.
export const GRAZE_SCORE_BASE = 12;

// Chain units per cold graze (eight raise the multiplier by one).
export const GRAZE_CHAIN_GAIN = 1.5;

// Diminishing-returns tuning. Each graze adds one heat; heat cools
// with a ~1.2 s time constant. The chain factor is 1/(1+heat*K),
// floored so a graze always feeds something. Measured on the sim:
// a steady 1.5 grazes/s settles at factor ≈0.56 (≈1.25 chain/s),
// a hard 3/s curtain farm at ≈0.35 (≈1.55 chain/s) — both well
// under geom routing in the same density (≈2.5–5 chain/s), and
// past heat 2.5 the chain timer also drains faster, so a farm
// that pauses for even half a second starts bleeding. Geoms stay
// the chain's engine; grazes are the brave-line bonus on top.
export const GRAZE_HEAT_PER_GRAZE = 1;
export const GRAZE_HEAT_COOL_TAU = 1.2;
export const GRAZE_HEAT_K = 0.6;
export const GRAZE_FACTOR_FLOOR = 0.15;
export const GRAZE_HEAT_DRAIN_AT = 2.5;   // heat past which the timer drains
export const GRAZE_HEAT_DRAIN_RATE = 0.5; // extra timer seconds lost per second per heat

// Current diminishing factor for the next graze, 1 when cold.
export function grazeChainFactor(G) {
  const heat = G.grazeHeat || 0;
  return Math.max(GRAZE_FACTOR_FLOOR, 1 / (1 + heat * GRAZE_HEAT_K));
}

// The distance at which a projectile strikes the ship. main.js
// resolves hits with this same helper, so the graze annulus and
// the hit circle can never drift apart.
export function grazeHitDistance(bullet, player) {
  return bullet.radius + player.radius * 0.8;
}

// Pay out one graze: score, chain, popup, ring and tick. Called by
// trackBulletGraze the moment a projectile is known to have missed.
// Score always pays in full — the brave line must feel rewarded —
// while the chain feed and timer refresh scale with the heat
// factor, and the tick's pitch sags as the factor falls so the
// diminishing return is audible before it is understood.
export function awardGrazeBonus(G, bullet) {
  const p = G.player;
  bullet.grazed = true;
  G.grazes = (G.grazes || 0) + 1;
  const factor = grazeChainFactor(G);
  const gained = GRAZE_SCORE_BASE * G.multiplier;
  G.score += gained;
  G.chain += GRAZE_CHAIN_GAIN * factor;
  G.chainDecay = 0;
  // A graze buys breathing room on the chain timer, but never the
  // full refresh a geom gives — and hot grazes buy far less, so a
  // curtain farm starves between curtains while geom routing,
  // which always refreshes fully, keeps the chain fed.
  G.chainTimer = Math.max(G.chainTimer, chainWindow(G) * (0.04 + 0.24 * factor));
  G.grazeHeat = (G.grazeHeat || 0) + GRAZE_HEAT_PER_GRAZE;
  G.multiplier = multiplierOf(G);
  if (G.multiplier > G.maxMultiplier) G.maxMultiplier = G.multiplier;
  G.particles.floater(p.x, p.y - 32, 'GRAZE +' + formatScore(gained), '#7df3ff', 15);
  G.particles.shockwave(p.x, p.y, '#7df3ff', 46, 0.26, 2);
  G.particles.burst(bullet.x, bullet.y, '#7df3ff', 3, Math.atan2(bullet.vy, bullet.vx), 0.7, 120);
  G.audio.graze(factor);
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
// already gone and can never also collect a graze bonus. Heat cools
// here, before the sweep, so the fixed-step sim stays deterministic.
export function updateGrazeDetection(G, dt = 0) {
  if (dt > 0 && G.grazeHeat > 0) {
    G.grazeHeat *= Math.exp(-dt / GRAZE_HEAT_COOL_TAU);
    if (G.grazeHeat < 0.001) G.grazeHeat = 0;
    // Sustained farming heats the chain itself: past the drain
    // threshold the timer runs faster, so holding a multiplier on
    // grazes alone demands ever-denser curtains — exactly the
    // risk the bonus is meant to price. GEOM RUSH freezes decay
    // in geoms.js and is exempt here too.
    const rushing = G.event && G.event.kind === 'rush';
    if (!rushing && G.chain > 0 && G.grazeHeat > GRAZE_HEAT_DRAIN_AT) {
      G.chainTimer -= dt * (G.grazeHeat - GRAZE_HEAT_DRAIN_AT) * GRAZE_HEAT_DRAIN_RATE;
    }
  }
  if (!G.player.alive) return;
  for (const bullet of G.ebullets) trackBulletGraze(G, bullet);
}
