// vec.js — small 2D math helpers shared by every system.
//
// The game works in a fixed 1280×800 logical arena; positions are plain
// {x, y} objects and velocities are pixels-per-second. These helpers keep
// the hot loops readable without allocating vectors everywhere.

export const TAU = Math.PI * 2;
export const ARENA_W = 1280;
export const ARENA_H = 800;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Frame-rate independent exponential approach: move `a` toward `b` with
// the given responsiveness (higher = snappier) over dt seconds.
export function approach(a, b, responsiveness, dt) {
  return lerp(a, b, 1 - Math.exp(-responsiveness * dt));
}

export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax, ay, bx, by) {
  return Math.sqrt(dist2(ax, ay, bx, by));
}

export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

// Shortest signed difference between two angles, in (-π, π].
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// Rotate angle `a` toward `b` by at most maxStep radians.
export function turnToward(a, b, maxStep) {
  const d = angleDiff(a, b);
  if (Math.abs(d) <= maxStep) return b;
  return a + Math.sign(d) * maxStep;
}

export function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

export function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

export function easeInQuad(t) {
  return t * t;
}

// Smooth 0→1→0 pulse, handy for telegraphs and warning flashes.
export function pulse(t) {
  return Math.sin(clamp(t, 0, 1) * Math.PI);
}

// Distance from point (px, py) to the segment (x1, y1)-(x2, y2), plus
// the clamped projection parameter. Used by the piercing laser.
export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const u = len2 === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  const cx = x1 + u * dx;
  const cy = y1 + u * dy;
  return { d: dist(px, py, cx, cy), u, cx, cy };
}

// Keep a point inside the arena with a margin, returning whether it hit.
export function clampToArena(p, margin) {
  let hit = false;
  if (p.x < margin) { p.x = margin; hit = true; }
  if (p.x > ARENA_W - margin) { p.x = ARENA_W - margin; hit = true; }
  if (p.y < margin) { p.y = margin; hit = true; }
  if (p.y > ARENA_H - margin) { p.y = ARENA_H - margin; hit = true; }
  return hit;
}

// Format an integer score with thousands separators for the HUD.
export function formatScore(n) {
  return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Format seconds as M:SS for the game-over statistics.
export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}
