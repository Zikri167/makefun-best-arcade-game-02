// grid.js — the reactive background: warping grid, nebula and starfield.
//
// The signature look of the arena-shooter genre is a springy lattice that
// ripples away from every explosion and bends toward gravity wells. We
// model the grid as points on springs: each point is pulled back to its
// rest position, damped, and coupled to its neighbours so impulses travel
// as waves. Behind it sit two parallax star layers and a slowly drifting
// nebula painted from soft radial gradients.

import { ARENA_W, ARENA_H, clamp } from './vec.js';

const SPACING = 40;
const COLS = Math.floor(ARENA_W / SPACING) + 2;
const ROWS = Math.floor(ARENA_H / SPACING) + 2;

export class WarpGrid {
  constructor(rng) {
    this.points = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        this.points.push({
          rx: x * SPACING - SPACING / 2,
          ry: y * SPACING - SPACING / 2,
          x: x * SPACING - SPACING / 2,
          y: y * SPACING - SPACING / 2,
          vx: 0,
          vy: 0,
        });
      }
    }
    // Nebula blobs: a handful of large soft colour pools that drift very
    // slowly and wrap around the arena.
    this.nebula = [];
    const hues = [265, 200, 320, 170, 230];
    for (let i = 0; i < 7; i++) {
      this.nebula.push({
        x: rng.range(0, ARENA_W),
        y: rng.range(0, ARENA_H),
        r: rng.range(220, 460),
        hue: hues[i % hues.length],
        vx: rng.range(-4, 4),
        vy: rng.range(-3, 3),
        alpha: rng.range(0.05, 0.11),
      });
    }
    // Two star layers; the far layer is dimmer and moves less.
    this.starsFar = this._makeStars(rng, 110, 0.5, 1.1);
    this.starsNear = this._makeStars(rng, 60, 0.9, 1.9);
    this.time = 0;
  }

  _makeStars(rng, count, alpha, size) {
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rng.range(0, ARENA_W),
        y: rng.range(0, ARENA_H),
        size: rng.range(0.6, size),
        alpha: rng.range(alpha * 0.4, alpha),
        twinkle: rng.range(0, Math.PI * 2),
      });
    }
    return stars;
  }

  _point(x, y) {
    return this.points[y * COLS + x];
  }

  // Push grid points away from (x, y) — used by explosions and bombs.
  applyImpulse(x, y, power, radius) {
    const r2 = radius * radius;
    for (const p of this.points) {
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 < 1) continue;
      const d = Math.sqrt(d2);
      const falloff = 1 - d / radius;
      const force = power * falloff * falloff;
      p.vx += (dx / d) * force;
      p.vy += (dy / d) * force;
    }
  }

  // Pull grid points toward (x, y) — gravity mines and the boss core.
  applyGravity(x, y, strength, radius, dt) {
    const r2 = radius * radius;
    for (const p of this.points) {
      const dx = x - p.x;
      const dy = y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 < 400) continue;
      const d = Math.sqrt(d2);
      const force = strength * (1 - d / radius) * dt;
      p.vx += (dx / d) * force;
      p.vy += (dy / d) * force;
    }
  }

  update(dt) {
    this.time += dt;
    const stiffness = 42;   // spring pull toward rest position
    const damping = Math.exp(-3.2 * dt);
    // Neighbour coupling spreads a local dent into a travelling wave.
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const p = this._point(x, y);
        let ax = (p.rx - p.x) * stiffness;
        let ay = (p.ry - p.y) * stiffness;
        if (x > 0) { const n = this._point(x - 1, y); ax += (n.x - p.x - SPACING) * 14; ay += (n.y - p.y) * 14; }
        if (x < COLS - 1) { const n = this._point(x + 1, y); ax += (n.x - p.x - SPACING) * 14; ay += (n.y - p.y) * 14; }
        if (y > 0) { const n = this._point(x, y - 1); ax += (n.x - p.x) * 14; ay += (n.y - p.y - SPACING) * 14; }
        if (y < ROWS - 1) { const n = this._point(x, y + 1); ax += (n.x - p.x) * 14; ay += (n.y - p.y - SPACING) * 14; }
        p.vx = (p.vx + ax * dt) * damping;
        p.vy = (p.vy + ay * dt) * damping;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    for (const blob of this.nebula) {
      blob.x += blob.vx * dt;
      blob.y += blob.vy * dt;
      if (blob.x < -blob.r) blob.x = ARENA_W + blob.r;
      if (blob.x > ARENA_W + blob.r) blob.x = -blob.r;
      if (blob.y < -blob.r) blob.y = ARENA_H + blob.r;
      if (blob.y > ARENA_H + blob.r) blob.y = -blob.r;
    }
  }

  draw(ctx, camX, camY) {
    // Deep-space base.
    ctx.fillStyle = '#04050f';
    ctx.fillRect(-40, -40, ARENA_W + 80, ARENA_H + 80);

    // Nebula pools (additive, very soft).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const blob of this.nebula) {
      const g = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
      g.addColorStop(0, `hsla(${blob.hue}, 90%, 55%, ${blob.alpha})`);
      g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(blob.x, blob.y, blob.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Parallax stars, offset slightly against the camera shake so the
    // background feels layered rather than glued to the grid.
    this._drawStars(ctx, this.starsFar, camX * 0.3, camY * 0.3, '#9db8ff');
    this._drawStars(ctx, this.starsNear, camX * 0.6, camY * 0.6, '#e8f2ff');

    // The warping lattice itself.
    ctx.save();
    ctx.strokeStyle = 'rgba(64, 110, 255, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const p = this._point(x, y);
        if (x === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
    }
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const p = this._point(x, y);
        if (y === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
    // Brighter nodes where the grid is displaced the most — the ripple
    // crests glow, which sells the wave motion in still frames too.
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(120, 190, 255, 0.5)';
    for (const p of this.points) {
      const dx = p.x - p.rx;
      const dy = p.y - p.ry;
      const d2 = dx * dx + dy * dy;
      if (d2 < 30) continue;
      const s = clamp(Math.sqrt(d2) * 0.09, 0.8, 3.2);
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.restore();

    // Arena border frame with brighter corner brackets.
    ctx.save();
    ctx.strokeStyle = 'rgba(90, 200, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#39c2ff';
    ctx.shadowBlur = 12;
    ctx.strokeRect(4, 4, ARENA_W - 8, ARENA_H - 8);
    ctx.strokeStyle = 'rgba(170, 235, 255, 0.95)';
    ctx.lineWidth = 3.4;
    const L = 34;
    const corners = [[4, 4, 1, 1], [ARENA_W - 4, 4, -1, 1], [4, ARENA_H - 4, 1, -1], [ARENA_W - 4, ARENA_H - 4, -1, -1]];
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of corners) {
      ctx.moveTo(cx + sx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * L);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawStars(ctx, stars, ox, oy, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (const s of stars) {
      const tw = 0.7 + 0.3 * Math.sin(this.time * 2 + s.twinkle);
      ctx.globalAlpha = s.alpha * tw;
      let x = (s.x + ox) % ARENA_W;
      let y = (s.y + oy) % ARENA_H;
      if (x < 0) x += ARENA_W;
      if (y < 0) y += ARENA_H;
      ctx.fillRect(x, y, s.size, s.size);
    }
    ctx.restore();
  }
}
