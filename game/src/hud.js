// hud.js — score economy helpers, the in-game HUD and all menu screens.
//
// The HUD keeps the score huge and central (it is the game's headline),
// the multiplier and its chain timer directly beneath it, lives as ship
// icons top-left, wave + remaining hostiles top-right, bomb stock and the
// active weapon along the bottom, and a full-width boss bar during boss
// fights. Title, pause and game-over screens are drawn here too, all in
// layered neon type with glow passes.

import { TAU, ARENA_W, ARENA_H, clamp, formatScore, formatTime } from './vec.js';
import { chainFraction } from './geoms.js';
import { WEAPON_INFO } from './weapons.js';
import { BOSS_NAME, bossHpFraction } from './boss.js';
import { dashReadyFraction } from './player.js';

// Award points for a kill: base value scaled by the live multiplier,
// with a floating label whose colour heats up as the multiplier grows.
export function addScore(G, base, x, y) {
  const gained = base * G.multiplier;
  G.score += gained;
  const color = G.multiplier >= 50 ? '#ff3860'
    : G.multiplier >= 25 ? '#ff9f1c'
    : G.multiplier >= 10 ? '#ffe14d'
    : G.multiplier >= 4 ? '#5dff7a'
    : '#bfe9ff';
  const size = G.multiplier >= 25 ? 19 : 15;
  G.particles.floater(x, y - 8, '+' + formatScore(gained), color, size);
  return gained;
}

function neonText(ctx, text, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.save();
  ctx.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.globalAlpha = 0.35;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawShipIcon(ctx, x, y, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-8, -7);
  ctx.lineTo(-4.5, 0);
  ctx.lineTo(-8, 7);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.restore();
}

function drawBombIcon(ctx, x, y, filled) {
  ctx.save();
  ctx.globalAlpha = filled ? 1 : 0.22;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, TAU);
  ctx.strokeStyle = '#ff6b6b';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#ff6b6b';
  ctx.shadowBlur = filled ? 9 : 0;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 3, y - 6);
  ctx.quadraticCurveTo(x + 8, y - 11, x + 11, y - 8);
  ctx.strokeStyle = '#ffd97a';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

export function drawHUD(G, ctx) {
  const p = G.player;

  // Score, dead centre at the top.
  neonText(ctx, formatScore(G.score), ARENA_W / 2, 34, 40, '#ffffff');
  // Multiplier under the score, with the chain timer bar beneath it.
  const multColor = G.multiplier >= 50 ? '#ff3860' : G.multiplier >= 20 ? '#ff9f1c' : G.multiplier >= 8 ? '#ffe14d' : '#5dff7a';
  neonText(ctx, '×' + G.multiplier, ARENA_W / 2, 72, 26, multColor);
  const barW = 170;
  const frac = chainFraction(G);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(ARENA_W / 2 - barW / 2, 88, barW, 5);
  ctx.fillStyle = multColor;
  ctx.shadowColor = multColor;
  ctx.shadowBlur = 7;
  ctx.fillRect(ARENA_W / 2 - barW / 2, 88, barW * frac, 5);
  ctx.restore();
  if (G.chain >= 8 && !G.boss) {
    neonText(ctx, 'CHAIN ' + Math.floor(G.chain), ARENA_W / 2, 104, 12, '#8fe8a8');
  }

  // Lives top-left.
  for (let i = 0; i < Math.max(0, p.lives); i++) {
    drawShipIcon(ctx, 30 + i * 30, 32, 1, '#37e6ff');
  }
  if (p.shield) {
    neonText(ctx, 'SHIELD', 30, 58, 13, '#57ffb0', 'left');
  }

  // Wave + hostiles remaining top-right.
  neonText(ctx, 'WAVE ' + G.wave, ARENA_W - 26, 30, 24, '#bfe9ff', 'right');
  const left = G.director.remaining(G) + (G.boss && !G.boss.dead ? 1 : 0);
  neonText(ctx, left + ' HOSTILES', ARENA_W - 26, 58, 14, '#7fa8c9', 'right');

  // Bombs bottom-left.
  neonText(ctx, 'BOMBS', 26, ARENA_H - 48, 13, '#ff9d9d', 'left');
  for (let i = 0; i < 5; i++) {
    drawBombIcon(ctx, 36 + i * 26, ARENA_H - 26, i < G.bombs);
  }

  // Active weapon + dash readiness bottom-right.
  const wInfo = WEAPON_INFO[G.weapon];
  neonText(ctx, wInfo.name, ARENA_W - 26, ARENA_H - 48, 15, wInfo.color, 'right');
  const dashFrac = dashReadyFraction(p);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(ARENA_W - 146, ARENA_H - 34, 120, 5);
  ctx.fillStyle = dashFrac >= 1 ? '#37e6ff' : '#2a6f8f';
  ctx.shadowColor = '#37e6ff';
  ctx.shadowBlur = dashFrac >= 1 ? 8 : 0;
  ctx.fillRect(ARENA_W - 146, ARENA_H - 34, 120 * dashFrac, 5);
  ctx.restore();
  neonText(ctx, dashFrac >= 1 ? 'DASH READY' : 'DASH…', ARENA_W - 26, ARENA_H - 20, 11, '#7fa8c9', 'right');

  // Best score, small, bottom-centre.
  neonText(ctx, 'BEST ' + formatScore(Math.max(G.best, G.score)), ARENA_W / 2, ARENA_H - 18, 13, '#5f7f9e');

  // Boss health bar.
  if (G.boss && !G.boss.dead) {
    const frac2 = bossHpFraction(G.boss);
    const w = 640;
    const x = ARENA_W / 2 - w / 2;
    const y = 126;
    neonText(ctx, BOSS_NAME, ARENA_W / 2, y - 12, 17, '#ff4fd8');
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 3, y - 3, w + 6, 16);
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x - 3, y - 3, w + 6, 16);
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#ff2e88');
    grad.addColorStop(1, '#ff9f1c');
    ctx.fillStyle = grad;
    ctx.shadowColor = '#ff4fd8';
    ctx.shadowBlur = 10;
    ctx.fillRect(x, y, w * frac2, 10);
    // Phase ticks at 66% and 33%.
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(x + w * 0.66, y - 2, 2, 14);
    ctx.fillRect(x + w * 0.33, y - 2, 2, 14);
    ctx.restore();
  }

  // Wave banner.
  if (G.bannerTimer > 0) {
    const t = G.bannerTimer;
    const alpha = clamp(Math.min(t * 3, (2.2 - t) * 2), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    const scale = 1 + (1 - clamp(t / 2.2, 0, 1)) * 0.12;
    ctx.translate(ARENA_W / 2, ARENA_H / 2 - 130);
    ctx.scale(scale, scale);
    neonText(ctx, G.bannerText, 0, 0, 64, G.bannerColor || '#37e6ff');
    ctx.restore();
  }

  // Boss WARNING banner (flashing red frame + text).
  if (G.state === 'warning') {
    const blink = Math.floor(G.time * 3.2) % 2 === 0;
    ctx.save();
    if (blink) {
      ctx.strokeStyle = 'rgba(255,40,70,0.8)';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, ARENA_W - 20, ARENA_H - 20);
    }
    neonText(ctx, '⚠ WARNING ⚠', ARENA_W / 2, ARENA_H / 2 - 60, 58, blink ? '#ff3860' : '#ffb3c1');
    neonText(ctx, BOSS_NAME + ' APPROACHES', ARENA_W / 2, ARENA_H / 2 - 8, 24, '#ff9db0');
    ctx.restore();
  }
}

// Red damage vignette + white flash overlays (drawn over the world).
export function drawOverlays(G, ctx) {
  if (G.hitFlash > 0) {
    const a = clamp(G.hitFlash, 0, 1) * 0.5;
    const g = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.32, ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.85);
    g.addColorStop(0, 'rgba(255,0,40,0)');
    g.addColorStop(1, `rgba(255,0,40,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  }
  // Low-lives heartbeat vignette.
  if (G.state === 'playing' && G.player.lives === 1 && G.player.alive) {
    const a = 0.1 + 0.08 * Math.sin(G.time * 5);
    const g = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.4, ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.9);
    g.addColorStop(0, 'rgba(255,0,40,0)');
    g.addColorStop(1, `rgba(255,0,40,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  }
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${clamp(G.flash, 0, 1) * 0.75})`;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  }
}

// --- screens --------------------------------------------------------------

export function drawTitleScreen(G, ctx) {
  ctx.save();
  // Dim the demo battlefield just enough for the type to pop.
  ctx.fillStyle = 'rgba(2,3,12,0.42)';
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  neonText(ctx, 'NEON VORTEX II', ARENA_W / 2, 208, 92, '#37e6ff');
  neonText(ctx, '— OVERDRIVE —', ARENA_W / 2, 272, 34, '#ff4fd8');
  neonText(ctx, 'Twin-stick arena survival. Chain the geoms. Ride the multiplier.', ARENA_W / 2, 318, 17, '#9fc6e8', 'center', 'normal');

  const lines = [
    ['MOVE', 'WASD / Arrows'],
    ['AIM + FIRE', 'Mouse + Click  (or IJKL + Space)'],
    ['DASH', 'Shift / Right-click'],
    ['BOMB', 'B or E'],
    ['PAUSE', 'P'],
    ['MUTE', 'M'],
  ];
  let y = 380;
  for (const [k, v] of lines) {
    neonText(ctx, k, ARENA_W / 2 - 24, y, 16, '#ffe14d', 'right');
    neonText(ctx, v, ARENA_W / 2 + 24, y, 16, '#d9f2ff', 'left', 'normal');
    y += 30;
  }

  if (Math.floor(G.time * 1.8) % 2 === 0) {
    neonText(ctx, 'PRESS ENTER', ARENA_W / 2, 580, 34, '#5dff7a');
  }
  neonText(ctx, 'BEST  ' + formatScore(G.best), ARENA_W / 2, 634, 20, '#7fa8c9');
  neonText(ctx, 'Survive the waves · Shatter the Vortex Core · ×250 awaits', ARENA_W / 2, 716, 14, '#4d6f8f', 'center', 'normal');
  ctx.restore();
}

export function drawPauseScreen(G, ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(2,3,12,0.55)';
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  neonText(ctx, 'PAUSED', ARENA_W / 2, ARENA_H / 2 - 30, 56, '#37e6ff');
  neonText(ctx, 'Press P to resume', ARENA_W / 2, ARENA_H / 2 + 24, 18, '#9fc6e8', 'center', 'normal');
  ctx.restore();
}

export function drawGameOverScreen(G, ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,2,10,0.58)';
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  neonText(ctx, 'GAME OVER', ARENA_W / 2, 168, 76, '#ff3860');
  neonText(ctx, formatScore(G.score), ARENA_W / 2, 258, 84, '#ffffff');
  if (G.newBest) {
    const pulseSize = 30 + Math.sin(G.time * 6) * 2;
    neonText(ctx, '★ NEW BEST! ★', ARENA_W / 2, 322, pulseSize, '#ffe14d');
  } else {
    neonText(ctx, 'BEST  ' + formatScore(G.best), ARENA_W / 2, 322, 22, '#7fa8c9');
  }

  const stats = [
    ['WAVE REACHED', String(G.wave)],
    ['TOTAL KILLS', formatScore(G.kills)],
    ['MAX MULTIPLIER', '×' + G.maxMultiplier],
    ['GEOMS COLLECTED', formatScore(G.geomsCollected)],
    ['TIME SURVIVED', formatTime(G.survivalTime)],
  ];
  let y = 396;
  for (const [k, v] of stats) {
    neonText(ctx, k, ARENA_W / 2 - 26, y, 18, '#9fc6e8', 'right');
    neonText(ctx, v, ARENA_W / 2 + 26, y, 20, '#ffffff', 'left');
    y += 38;
  }

  if (Math.floor(G.time * 1.8) % 2 === 0) {
    neonText(ctx, 'PRESS R TO RETRY', ARENA_W / 2, 640, 30, '#5dff7a');
  }
  neonText(ctx, 'ENTER for title', ARENA_W / 2, 684, 15, '#7fa8c9', 'center', 'normal');
  ctx.restore();
}
