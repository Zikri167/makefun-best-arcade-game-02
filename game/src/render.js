// render.js — neon shape painters for every entity in the arena.
//
// All art is vector-drawn at runtime: each enemy type owns a
// distinct silhouette and colour so a crowded screen stays
// readable, stroked additively for the glowing-wireframe look.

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

  // --- readability halo: cyan bloom, pulsing locator ring and an
  // aim chevron, so the ship is findable in a fraction of a second.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 46);
  halo.addColorStop(0, 'rgba(120,240,255,0.34)');
  halo.addColorStop(0.55, 'rgba(55,230,255,0.13)');
  halo.addColorStop(1, 'rgba(55,230,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 46, 0, TAU);
  ctx.fill();
  const ringR = 27 + Math.sin(time * 6) * 2.2;
  ctx.globalAlpha = 0.9;
  neonRing(ctx, p.x, p.y, ringR, '#aef7ff', 2, false);
  ctx.globalAlpha = 0.35;
  neonRing(ctx, p.x, p.y, ringR + 6, '#37e6ff', 1.2, false);
  ctx.globalAlpha = 1;
  // Aim chevron + reticle dot, 52–96 px ahead of the nose.
  const ax = p.x + Math.cos(a) * 52;
  const ay = p.y + Math.sin(a) * 52;
  ctx.strokeStyle = 'rgba(174,247,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ax + Math.cos(a) * 10, ay + Math.sin(a) * 10);
  ctx.lineTo(ax + Math.cos(a + 2.6) * 9, ay + Math.sin(a + 2.6) * 9);
  ctx.moveTo(ax + Math.cos(a) * 10, ay + Math.sin(a) * 10);
  ctx.lineTo(ax + Math.cos(a - 2.6) * 9, ay + Math.sin(a - 2.6) * 9);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(p.x + Math.cos(a) * 96, p.y + Math.sin(a) * 96, 2.2, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(a);
  // Thruster flame: flickering triangle, longer at speed and in dash.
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
  // Charge telegraph: a ring contracts onto the turret over the
  // 0.32 s wind-up and the muzzle whitens, so the volley (aimed
  // burst or fan) is announced before the first orb exists.
  if (e.chargeT > 0) {
    const t = 1 - e.chargeT / 0.32;
    ctx.save();
    ctx.globalAlpha = 0.35 + t * 0.6;
    neonRing(ctx, e.x, e.y, e.radius * (2.1 - t * 1.1), '#ffe9c4', 1.6, false);
    ctx.globalAlpha = 0.5 + t * 0.5;
    ctx.beginPath();
    ctx.arc(bx, by, 3 + t * 3, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }
}

export function drawSplitter(ctx, e) {
  // Big green square with a cross seam hinting at the split.
  neonPoly(ctx, e.x, e.y, e.radius, e.spin, regularPoints(4, Math.PI / 4), e.color, 0.16, 2.4);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.spin);
  // Below half hull the seam strains white-hot: the enrage (and
  // the speed that comes with it) is visible before it arrives.
  const enraged = e.hp < e.maxHp * 0.5;
  ctx.strokeStyle = enraged ? '#ffffff' : e.color;
  ctx.lineWidth = enraged ? 2.2 : 1.4;
  ctx.beginPath();
  ctx.moveTo(-e.radius * 0.6, 0); ctx.lineTo(e.radius * 0.6, 0);
  ctx.moveTo(0, -e.radius * 0.6); ctx.lineTo(0, e.radius * 0.6);
  ctx.stroke();
  ctx.restore();
}

export function drawDasher(ctx, e) {
  // Yellow dart; while telegraphing it flashes and shows an aim line.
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
  // Pulse telegraph: four diagonal ticks brighten as the ring
  // charges, marking exactly where the orbs will leave.
  if (e.chargeT > 0) {
    const t = 1 - e.chargeT / 0.3;
    ctx.save();
    ctx.globalAlpha = 0.3 + t * 0.7;
    ctx.strokeStyle = '#e9d5ff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = e.spin + (i / 4) * TAU + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(a) * e.radius * 1.05, e.y + Math.sin(a) * e.radius * 1.05);
      ctx.lineTo(e.x + Math.cos(a) * e.radius * (1.05 + t * 0.55), e.y + Math.sin(a) * e.radius * (1.05 + t * 0.55));
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawCarrier(ctx, e) {
  // Heavy red hexagon mothership; its hangar core pulses brighter
  // just before it releases a minion.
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
    // Jaw charge: the head's ring swells white before it spits.
    if (e.chargeT > 0) {
      const t = 1 - e.chargeT / 0.3;
      ctx.save();
      ctx.globalAlpha = 0.4 + t * 0.6;
      neonRing(ctx, e.x, e.y, e.radius * (0.5 + t * 0.5), '#ccfbf1', 1.8, false);
      ctx.restore();
    }
  } else {
    neonRing(ctx, e.x, e.y, e.radius * 0.8, e.color, 2, false);
    neonRing(ctx, e.x, e.y, e.radius * 0.36, e.color, 1.2, true);
  }
}

export function drawMine(ctx, e, time) {
  // Spiky gravity mine; its accretion ring spins faster as it arms.
  const spinSpeed = 1 + e.arm * 4;
  neonPoly(ctx, e.x, e.y, e.radius, e.spin * spinSpeed, starPoints(8, 0.62), e.color, 0.18, 2.2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 + 0.2 * Math.sin(time * 6);
  neonRing(ctx, e.x, e.y, e.radius * 2.1, e.color, 1, false);
  ctx.restore();
  neonRing(ctx, e.x, e.y, e.radius * 0.34, '#f3e8ff', 1.4, true);
  // Baited and cooking: the core strobes white-red at a rate that
  // climbs with the arming, a plain "leave now" signal.
  if (e.hot) {
    const strobe = Math.floor(time * (8 + e.arm * 14)) % 2 === 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = strobe ? 0.95 : 0.25;
    neonRing(ctx, e.x, e.y, e.radius * 1.35, '#ff3860', 2.4, false);
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius * 0.3, 0, TAU);
    ctx.fillStyle = strobe ? '#ffffff' : '#ff3860';
    ctx.fill();
    ctx.restore();
  }
}

export function drawMini(ctx, e) {
  // Small fast chaser spawned by splitters and carriers.
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, regularPoints(3), e.color, 0.25, 1.8);
}

export function drawShatterer(ctx, e) {
  // A hulking lime crystal cradling five shard triangles that
  // strain outward as crack lines deepen with damage.
  const crack = 1 - e.hp / e.maxHp;
  neonPoly(ctx, e.x, e.y, e.radius, e.spin * 0.5, regularPoints(6), e.color, 0.13, 3);
  for (let i = 0; i < 5; i++) {
    const a = e.spin + (i / 5) * TAU;
    const r = e.radius * (0.42 + crack * 0.22);
    const sx = e.x + Math.cos(a) * r;
    const sy = e.y + Math.sin(a) * r;
    neonPoly(ctx, sx, sy, e.radius * 0.34, a, [[0, 1.3], [2.5, 0.55], [-2.5, 0.55]], '#ecfccb', 0.2, 1.8);
  }
  if (crack > 0.25) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = e.spin * 1.7 + i * 2.1;
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(a) * e.radius * 0.85, e.y + Math.sin(a) * e.radius * 0.85);
    }
    ctx.stroke();
    ctx.restore();
  }
  neonRing(ctx, e.x, e.y, e.radius * 0.2, '#ffffff', 1.6, true);
}

export function drawShard(ctx, e) {
  // A sliver of the shatterer: a long needle triangle trailing sparks.
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, [[0, 1.7], [2.7, 0.4], [-2.7, 0.4]], e.color, 0.3, 1.8);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(217,249,157,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(e.x - Math.cos(e.angle) * e.radius * 1.2, e.y - Math.sin(e.angle) * e.radius * 1.2);
  ctx.lineTo(e.x - Math.cos(e.angle) * e.radius * 2.6, e.y - Math.sin(e.angle) * e.radius * 2.6);
  ctx.stroke();
  ctx.restore();
}

export function drawLancer(ctx, e) {
  // A long pale dart with a rail barrel; while aiming, its red
  // sight-line brightens and the muzzle charges white-hot.
  if (e.state === 'aim') {
    const t = Math.min(1, e.stateTime / 0.65);
    ctx.save();
    ctx.globalAlpha = 0.25 + t * 0.65;
    ctx.strokeStyle = t > 0.8 ? '#ffffff' : '#ff3860';
    ctx.lineWidth = t > 0.8 ? 2.2 : 1.3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.aimX, e.aimY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.5 + t * 0.5;
    neonRing(ctx, e.aimX, e.aimY, 10 - t * 4, '#ff3860', 1.6, false);
    ctx.restore();
  }
  const charging = e.state === 'aim' && e.stateTime > 0.5;
  neonPoly(ctx, e.x, e.y, e.radius, e.angle, [[0, 1.55], [2.2, 0.62], [Math.PI, 0.42], [-2.2, 0.62]], charging ? '#ffffff' : e.color, 0.2, 2.2);
  // Rail barrel extending past the nose.
  const bx = e.x + Math.cos(e.angle) * e.radius * 1.9;
  const by = e.y + Math.sin(e.angle) * e.radius * 1.9;
  ctx.beginPath();
  ctx.moveTo(e.x + Math.cos(e.angle) * e.radius * 0.5, e.y + Math.sin(e.angle) * e.radius * 0.5);
  ctx.lineTo(bx, by);
  ctx.strokeStyle = e.color;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  neonRing(ctx, e.x, e.y, e.radius * 0.3, '#ff3860', 1.4, true);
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
  // Lancer bolts are elongated white-hot streaks, unmistakable next
  // to the round pulsing orbs everything else fires. Both kinds
  // carry a dark under-stroke first: enemy fire must stay legible
  // over explosion bloom, so the hazard edge is drawn in normal
  // blending before any additive glow touches it.
  if (b.bolt) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(16,2,12,0.85)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,56,96,0.5)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
    return;
  }
  // Enemy orbs pulse so they read as hazards: dark rim, coloured
  // body, white core — three value steps that survive any backdrop.
  const r = b.radius * (1 + 0.18 * Math.sin(time * 14 + b.seed));
  ctx.save();
  ctx.beginPath();
  ctx.arc(b.x, b.y, r + 2, 0, TAU);
  ctx.fillStyle = 'rgba(10,2,14,0.8)';
  ctx.fill();
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 2.2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, b.color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 2.2, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath();
  ctx.arc(b.x, b.y, Math.max(1.6, r * 0.42), 0, TAU);
  ctx.fillStyle = '#ffffff';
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
