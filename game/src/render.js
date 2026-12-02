// render.js — neon shape painters for every entity in the arena.
//
// All art is vector-drawn at runtime: each enemy type owns a distinct
// silhouette and colour so a crowded screen stays readable at a glance.
// Shapes are stroked twice (a wide soft pass under a bright core pass)
// with additive compositing, which produces the glowing-wireframe look
// without expensive per-shape shadow blur on every entity.

import { TAU } from './vec.js';

// Stroke a closed polygon built from polar points around (x, y).
// `points` is a list of [angleOffset, radiusScale] pairs.
export function neonPoly(ctx, x, y, radius, rotation, points, color, fillAlpha = 0.16, width = 2) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const a = rotation + points[i][0];
    const r = radius * points[i][1];
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (fillAlpha > 0) {
    ctx.globalAlpha = fillAlpha;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

// A glowing ring with an optional inner core dot.
export function neonRing(ctx, x, y, radius, color, width = 2, core = false) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  if (core) {
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.28, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

// Regular polygon points for neonPoly.
export function regularPoints(sides, phase = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) pts.push([phase + (i / sides) * TAU, 1]);
  return pts;
}

// Star polygon points alternating outer/inner radii.
export function starPoints(spikes, innerScale = 0.55) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    pts.push([(i / (spikes * 2)) * TAU, i % 2 === 0 ? 1 : innerScale]);
  }
  return pts;
}

// --- player ---------------------------------------------------------------

export function drawPlayerShip(ctx, p, time) {
  const a = p.angle;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(a);
  // Thruster flame: a flickering triangle behind the hull, length grows
  // with speed and explodes during a dash.
  const speedF = Math.min(1, Math.hypot(p.vx, p.vy) / 320);
  const flicker = 0.75 + 0.25 * Math.sin(time * 46) * Math.sin(time * 31);
  const flameLen = (10 + 22 * speedF) * flicker * (p.dashTime > 0 ? 2.1 : 1);
  ctx.globalCompositeOperation = 'lighter';
  const fg = ctx.createLinearGradient(-8, 0, -8 - flameLen, 0);
  fg.addColorStop(0, 'rgba(255,240,180,0.95)');
  fg.addColorStop(0.4, 'rgba(255,150,40,0.75)');
  fg.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-8, -4.5);
  ctx.lineTo(-8 - flameLen, 0);
  ctx.lineTo(-8, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // Hull: sleek arrowhead with swept wings.
  const hull = [[0, 1.15], [2.55, 0.78], [Math.PI, 0.42], [-2.55, 0.78]];
  neonPoly(ctx, 0, 0, 15, 0, hull, '#37e6ff', 0.22, 2.2);
  // Cockpit core with a soft halo.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cg = ctx.createRadialGradient(2, 0, 0, 2, 0, 10);
  cg.addColorStop(0, 'rgba(234,255,255,0.85)');
  cg.addColorStop(1, 'rgba(55,230,255,0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(2, 0, 10, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(2, 0, 3.4, 0, TAU);
  ctx.fillStyle = '#eaffff';
  ctx.fill();
  // Wing-tip lights.
  ctx.fillStyle = '#ff4fd8';
  ctx.beginPath(); ctx.arc(-9, -9.5, 1.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-9, 9.5, 1.8, 0, TAU); ctx.fill();
  ctx.restore();

  // Shield bubble: a breathing ring around the ship.
  if (p.shield) {
    const r = 26 + Math.sin(time * 5) * 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.75;
    neonRing(ctx, p.x, p.y, r, '#57ffb0', 2, false);
    ctx.globalAlpha = 0.3;
    neonRing(ctx, p.x, p.y, r + 5, '#57ffb0', 1, false);
    ctx.restore();
  }
}

// --- enemies --------------------------------------------------------------
// Each painter receives the enemy record and the global clock; spawn-in
// scaling and hit-flash whitening are applied by the caller.

export function drawChaser(ctx, e) {
  // Magenta diamond that points at its prey.
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, [[0, 1.15], [1.9, 0.7], [Math.PI, 0.85], [-1.9, 0.7]], e.color, 0.2, 2);
}

export function drawWeaver(ctx, e) {
  // Cyan crescent/chevron, banking into its sine path.
  const bank = Math.sin(e.phase * 2.2) * 0.5;
  neonPoly(ctx, e.x, e.y, e.radius, e.angle + bank, [[0, 1.1], [2.2, 0.9], [Math.PI, 0.35], [-2.2, 0.9]], e.color, 0.2, 2);
  neonRing(ctx, e.x, e.y, e.radius * 0.32, e.color, 1.4, true);
}

export function drawShooter(ctx, e) {
  // Orange pentagon turret with a barrel nub tracking the player.
  neonPoly(ctx, e.x, e.y, e.radius, e.spin, regularPoints(5), e.color, 0.18, 2.2);
  const bx = e.x + Math.cos(e.angle) * e.radius * 1.05;
  const by = e.y + Math.sin(e.angle) * e.radius * 1.05;
  ctx.beginPath();
  ctx.moveTo(e.x, e.y);
  ctx.lineTo(bx, by);
  ctx.strokeStyle = e.color;
  ctx.lineWidth = 3;
  ctx.stroke();
  neonRing(ctx, e.x, e.y, e.radius * 0.34, '#fff3d6', 1.4, true);
}

export function drawSplitter(ctx, e) {
  // Big green square with a cross seam hinting at the split.
  neonPoly(ctx, e.x, e.y, e.radius, e.spin, regularPoints(4, Math.PI / 4), e.color, 0.16, 2.4);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.spin);
  ctx.strokeStyle = e.color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-e.radius * 0.6, 0); ctx.lineTo(e.radius * 0.6, 0);
  ctx.moveTo(0, -e.radius * 0.6); ctx.lineTo(0, e.radius * 0.6);
  ctx.stroke();
  ctx.restore();
}

export function drawDasher(ctx, e) {
  // Yellow dart. During the telegraph phase it flashes white-hot and
  // shows a faint aim line so the player can dodge.
  const telegraphing = e.state === 'telegraph';
  const flash = telegraphing && Math.floor(e.stateTime * 18) % 2 === 0;
  if (telegraphing) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(e.dashAngle) * 230, e.y + Math.sin(e.dashAngle) * 230);
    ctx.stroke();
    ctx.restore();
  }
  const color = flash ? '#ffffff' : e.color;
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, [[0, 1.35], [2.4, 0.55], [Math.PI, 0.3], [-2.4, 0.55]], color, 0.22, 2.2);
}

export function drawOrbiter(ctx, e) {
  // Violet orb ringed by two counter-rotating satellite dots.
  neonRing(ctx, e.x, e.y, e.radius * 0.72, e.color, 2.2, true);
  for (let i = 0; i < 2; i++) {
    const a = e.spin * 2.4 + i * Math.PI;
    const sx = e.x + Math.cos(a) * e.radius * 1.15;
    const sy = e.y + Math.sin(a) * e.radius * 1.15;
    ctx.beginPath();
    ctx.arc(sx, sy, 3, 0, TAU);
    ctx.fillStyle = e.color;
    ctx.fill();
  }
}

export function drawCarrier(ctx, e) {
  // Heavy red hexagon mothership with a glowing hangar core; the core
  // pulses brighter just before it releases a minion.
  neonPoly(ctx, e.x, e.y, e.radius, e.spin, regularPoints(6), e.color, 0.15, 2.6);
  neonPoly(ctx, e.x, e.y, e.radius * 0.62, -e.spin * 0.7, regularPoints(6), e.color, 0.1, 1.6);
  const pulseF = 0.5 + 0.5 * Math.sin(e.spawnTimer * 9);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5 + pulseF * 0.5;
  neonRing(ctx, e.x, e.y, e.radius * 0.3, '#ffd2c2', 2, true);
  ctx.restore();
}

export function drawSnakeSegment(ctx, e, isHead) {
  // Chain segments: the head is a fanged wedge, body links are rings.
  if (isHead) {
    neonPoly(ctx, e.x, e.y, e.radius, e.angle, [[0, 1.3], [2.3, 0.75], [Math.PI, 0.5], [-2.3, 0.75]], e.color, 0.22, 2.2);
    neonRing(ctx, e.x, e.y, e.radius * 0.3, '#ffffff', 1.2, true);
  } else {
    neonRing(ctx, e.x, e.y, e.radius * 0.8, e.color, 2, false);
    neonRing(ctx, e.x, e.y, e.radius * 0.36, e.color, 1.2, true);
  }
}

export function drawMine(ctx, e, time) {
  // Spiky gravity mine with a swirling accretion ring; the ring spins
  // faster as the mine arms.
  const spinSpeed = 1 + e.arm * 4;
  neonPoly(ctx, e.x, e.y, e.radius, e.spin * spinSpeed, starPoints(8, 0.62), e.color, 0.18, 2.2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 + 0.2 * Math.sin(time * 6);
  neonRing(ctx, e.x, e.y, e.radius * 2.1, e.color, 1, false);
  ctx.restore();
  neonRing(ctx, e.x, e.y, e.radius * 0.34, '#f3e8ff', 1.4, true);
}

export function drawMini(ctx, e) {
  // Small fast chaser spawned by splitters and carriers.
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, regularPoints(3), e.color, 0.25, 1.8);
}

// --- projectiles & pickups ------------------------------------------------

export function drawPlayerBullet(ctx, b) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawEnemyBullet(ctx, b, time) {
  // Enemy orbs pulse so they read as hazards against the particle noise.
  const r = b.radius * (1 + 0.18 * Math.sin(time * 14 + b.seed));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 2.2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, b.color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 2.2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawMissile(ctx, m) {
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.angle);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,170,60,0.85)';
  ctx.beginPath();
  ctx.moveTo(-6, -2.4); ctx.lineTo(-13, 0); ctx.lineTo(-6, 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  neonPoly(ctx, 0, 0, 8, 0, [[0, 1.2], [2.6, 0.5], [Math.PI, 0.45], [-2.6, 0.5]], '#ffb347', 0.3, 1.8);
  ctx.restore();
}

export function drawLaserBeam(ctx, x1, y1, x2, y2, width, time) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  // Wide soft halo, mid beam, white-hot core.
  ctx.strokeStyle = 'rgba(80, 255, 190, 0.22)';
  ctx.lineWidth = width * 3.2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = 'rgba(90, 255, 200, 0.75)';
  ctx.lineWidth = width * 1.4;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.4, width * 0.45);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  // Impact flare at the far end.
  const r = width * (2.2 + 0.5 * Math.sin(time * 40));
  const g = ctx.createRadialGradient(x2, y2, 0, x2, y2, r * 2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(90,255,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x2, y2, r * 2, 0, TAU); ctx.fill();
  ctx.restore();
}

export function drawGeom(ctx, g, time) {
  const spin = time * 4 + g.seed;
  const r = 5.2 * (1 + 0.15 * Math.sin(time * 6 + g.seed));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  neonPoly(ctx, g.x, g.y, r, spin, regularPoints(4), '#5dff7a', 0.5, 1.6);
  ctx.restore();
}

export function drawPowerup(ctx, pu, time) {
  // Rotating diamond capsule with a glowing letter glyph.
  const bob = Math.sin(time * 3 + pu.seed) * 3;
  const y = pu.y + bob;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 5 + pu.seed);
  neonRing(ctx, pu.x, y, 20, pu.color, 1.2, false);
  ctx.globalAlpha = 1;
  neonPoly(ctx, pu.x, y, 14, time * 1.6 + pu.seed, regularPoints(4), pu.color, 0.22, 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = pu.color;
  ctx.shadowBlur = 9;
  ctx.fillText(pu.letter, pu.x, y + 1);
  ctx.restore();
}
