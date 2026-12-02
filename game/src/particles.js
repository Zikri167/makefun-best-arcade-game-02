// particles.js — explosions, sparks, shockwaves and floating score text.
//
// Juice lives here: when an enemy dies it bursts into shape shards (short
// glowing line segments flung outward), a spray of sparks, and an
// expanding shockwave ring, while a floating "+N" score label drifts up
// tinted by the current multiplier. Everything is drawn additively so
// overlapping effects bloom into white-hot cores — the full-screen
// fireworks look the genre is famous for. A hard cap keeps the frame rate
// safe even during bomb detonations.

import { TAU, clamp } from './vec.js';

const MAX_PARTICLES = 2600;

export class ParticleSystem {
  constructor(rng) {
    this.rng = rng;
    this.particles = [];   // sparks & shards
    this.shockwaves = [];  // expanding rings
    this.floaters = [];    // floating score / announcement text
    this.trails = [];      // fading motion-trail ghosts
    this.bolts = [];       // chain-lightning arcs (jagged polylines)
  }

  // A jagged lightning arc between two points. Segment midpoints are
  // displaced perpendicular to the line with seeded jitter, so the
  // same seed always draws the same bolt.
  bolt(x1, y1, x2, y2, color = '#c4b5fd') {
    const rng = this.rng;
    const segments = 7;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const points = [{ x: x1, y: y1 }];
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const off = rng.range(-1, 1) * 16 * Math.sin(t * Math.PI);
      points.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off });
    }
    points.push({ x: x2, y: y2 });
    this.bolts.push({ points, color, life: 0.16, maxLife: 0.16 });
    if (this.bolts.length > 24) this.bolts.shift();
  }

  _push(p) {
    if (this.particles.length >= MAX_PARTICLES) {
      // Recycle the oldest particle instead of growing without bound.
      this.particles[this.rng.int(0, this.particles.length - 1)] = p;
      return;
    }
    this.particles.push(p);
  }

  // A full enemy-death explosion: radial sparks plus elongated shards
  // tinted with the victim's colour.
  explode(x, y, color, scale = 1) {
    const rng = this.rng;
    const sparks = Math.round(26 * scale);
    for (let i = 0; i < sparks; i++) {
      const a = rng.angle();
      const speed = rng.range(40, 340) * (0.7 + scale * 0.35);
      this._push({
        kind: 'spark',
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: rng.range(0.3, 0.85),
        maxLife: 0.85,
        size: rng.range(1.2, 2.8),
        color,
        drag: rng.range(1.6, 3.2),
      });
    }
    const shards = Math.round(10 * scale);
    for (let i = 0; i < shards; i++) {
      const a = rng.angle();
      const speed = rng.range(90, 300) * (0.7 + scale * 0.3);
      this._push({
        kind: 'shard',
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: rng.range(0.4, 1.0),
        maxLife: 1.0,
        size: rng.range(6, 16) * scale,
        angle: a,
        spin: rng.range(-9, 9),
        color,
        drag: 1.8,
      });
    }
    // A brief white core flash sells the detonation instant.
    this._push({
      kind: 'core', x, y, vx: 0, vy: 0,
      life: 0.12, maxLife: 0.12,
      size: 26 * scale, color: '#ffffff', drag: 0,
    });
    this.shockwave(x, y, color, 46 * scale + 20, 0.32);
  }

  // Small directional burst: bullet impacts, muzzle sparks, casing eject.
  burst(x, y, color, count, baseAngle, spread, speed) {
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + rng.range(-spread, spread);
      const s = speed * rng.range(0.4, 1.15);
      this._push({
        kind: 'spark', x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rng.range(0.12, 0.4),
        maxLife: 0.4,
        size: rng.range(1, 2.2),
        color,
        drag: 3.4,
      });
    }
  }

  // Engine exhaust / dash afterburner flame particles.
  exhaust(x, y, angle, color) {
    const rng = this.rng;
    const back = angle + Math.PI + rng.range(-0.35, 0.35);
    const s = rng.range(60, 170);
    this._push({
      kind: 'spark', x, y,
      vx: Math.cos(back) * s,
      vy: Math.sin(back) * s,
      life: rng.range(0.15, 0.4),
      maxLife: 0.4,
      size: rng.range(1.4, 3),
      color,
      drag: 2.4,
    });
  }

  shockwave(x, y, color, maxRadius, duration = 0.4, width = 3) {
    this.shockwaves.push({
      x, y, color, maxRadius,
      life: duration, maxLife: duration, width,
    });
  }

  // Floating score text. Colour shifts with the multiplier tier so big
  // chains visibly burn hotter.
  floater(x, y, text, color = '#ffffff', size = 15) {
    if (this.floaters.length > 42) this.floaters.shift();
    this.floaters.push({
      x: x + this.rng.range(-8, 8),
      y,
      vy: -46,
      life: 0.85,
      maxLife: 0.85,
      text,
      color,
      size,
    });
  }

  // A fading ghost of a moving entity (player dash, fast enemies).
  trailGhost(x, y, angle, radius, color) {
    this.trails.push({ x, y, angle, radius, color, life: 0.28, maxLife: 0.28 });
    if (this.trails.length > 220) this.trails.shift();
  }

  update(dt) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      const dragF = Math.exp(-p.drag * dt);
      p.vx *= dragF;
      p.vy *= dragF;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'shard') p.angle += p.spin * dt;
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) this.shockwaves.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= Math.exp(-2.2 * dt);
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i];
      t.life -= dt;
      if (t.life <= 0) this.trails.splice(i, 1);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Motion-trail ghosts under everything else.
    for (const t of this.trails) {
      const a = (t.life / t.maxLife) * 0.4;
      ctx.globalAlpha = a;
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(t.x + Math.cos(t.angle) * t.radius, t.y + Math.sin(t.angle) * t.radius);
      ctx.lineTo(t.x + Math.cos(t.angle + 2.5) * t.radius * 0.8, t.y + Math.sin(t.angle + 2.5) * t.radius * 0.8);
      ctx.lineTo(t.x + Math.cos(t.angle - 2.5) * t.radius * 0.8, t.y + Math.sin(t.angle - 2.5) * t.radius * 0.8);
      ctx.closePath();
      ctx.stroke();
    }

    // Shockwave rings: radius eases out, alpha fades.
    for (const s of this.shockwaves) {
      const t = 1 - s.life / s.maxLife;
      const r = s.maxRadius * (1 - (1 - t) * (1 - t));
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1, r), 0, TAU);
      ctx.stroke();
    }

    // Sparks are short velocity-aligned streaks; shards are spinning
    // line fragments; cores are radial white flashes.
    ctx.lineCap = 'round';
    for (const p of this.particles) {
      const fade = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'core') {
        ctx.globalAlpha = fade * 0.9;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'shard') {
        ctx.globalAlpha = fade;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        const dx = Math.cos(p.angle) * p.size * 0.5;
        const dy = Math.sin(p.angle) * p.size * 0.5;
        ctx.beginPath();
        ctx.moveTo(p.x - dx, p.y - dy);
        ctx.lineTo(p.x + dx, p.y + dy);
        ctx.stroke();
      } else {
        ctx.globalAlpha = fade;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      }
    }
    // Lightning arcs: bright core over a soft violet halo.
    for (const b of this.bolts) {
      const fade = clamp(b.life / b.maxLife, 0, 1);
      for (const pass of [[5, 0.28], [2, 0.95]]) {
        ctx.globalAlpha = fade * pass[1];
        ctx.strokeStyle = pass[0] === 2 ? '#ffffff' : b.color;
        ctx.lineWidth = pass[0];
        ctx.beginPath();
        ctx.moveTo(b.points[0].x, b.points[0].y);
        for (let i = 1; i < b.points.length; i++) ctx.lineTo(b.points[i].x, b.points[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Floating score text (drawn non-additively for legibility).
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const fade = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, fade * 1.6);
      ctx.font = `bold ${f.size}px "Segoe UI", Arial, sans-serif`;
      ctx.fillStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 8;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}
