// vortex.js — the Vortex Eye: the arena's permanent landmark.
//
// A slow-turning ring of current sits at the heart of the arena,
// drawn under every hull so it reads as architecture, never as a
// hazard. Hostiles and loose geoms caught in its band swirl
// sideways along the ring, bending approach lines and curving
// geom streams into arcs a pilot can read at a glance. A ship
// riding the band recharges its dash faster — the centre of the
// arena is exposed on every side, so the current pays rent for
// the risk of holding it. The ring turns counter-clockwise at a
// stately pace; its chevrons always point the way the current
// flows, in play and in stills.

import { ARENA_W, ARENA_H } from './vec.js';

export const VORTEX_X = ARENA_W / 2;
export const VORTEX_Y = ARENA_H / 2;
export const VORTEX_RADIUS = 168;      // centreline of the current band
export const VORTEX_BAND_HALF = 62;    // band reaches ±62 px from centreline
export const VORTEX_SPIN = 0.22;       // radians per second, counter-clockwise
export const VORTEX_DASH_MUL = 1.6;    // dash recharge speed while riding

// Signed distance from the band centreline, in pixels.
export function vortexBandOffset(x, y) {
  return Math.hypot(x - VORTEX_X, y - VORTEX_Y) - VORTEX_RADIUS;
}

// True while a point rides inside the current band.
export function inVortexBand(x, y) {
  return Math.abs(vortexBandOffset(x, y)) <= VORTEX_BAND_HALF;
}

// Current strength 0..1 at a point: full on the centreline,
// feathering to nothing at the band edges so nothing snaps.
export function vortexStrength(x, y) {
  const off = Math.abs(vortexBandOffset(x, y));
  if (off >= VORTEX_BAND_HALF) return 0;
  const t = 1 - off / VORTEX_BAND_HALF;
  return t * t * (3 - 2 * t);
}

// Unit tangent of the counter-clockwise current at a point.
export function vortexTangent(x, y) {
  const dx = x - VORTEX_X;
  const dy = y - VORTEX_Y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dy / d, y: -dx / d };
}
