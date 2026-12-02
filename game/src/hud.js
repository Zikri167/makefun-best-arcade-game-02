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
import {
  upgradeById, draftCardRects, ownedUpgrades, stacksOf,
  shieldRegenFraction, bombCapacity,
} from './upgrades.js';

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

  // Dark backing behind the headline score block so dense action
  // behind it never eats the numbers.
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.42)';
  ctx.beginPath();
  ctx.roundRect(ARENA_W / 2 - 165, 6, 330, 104, 12);
  ctx.fill();
  ctx.restore();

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
  } else if (stacksOf(G, 'shieldRegen') > 0) {
    // AEGIS REGENERATOR recharge pip.
    const fracS = shieldRegenFraction(G);
    neonText(ctx, 'AEGIS ' + Math.round(fracS * 100) + '%', 30, 58, 12, '#3f9e74', 'left');
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(30, 66, 76, 4);
    ctx.fillStyle = '#57ffb0';
    ctx.fillRect(30, 66, 76 * fracS, 4);
    ctx.restore();
  }

  // Draft build, under the lives: one glyph tile per owned upgrade,
  // stack count as pips. This is the run's identity at a glance.
  const owned = ownedUpgrades(G);
  if (owned.length > 0) {
    neonText(ctx, 'BUILD', 30, 92, 11, '#7fa8c9', 'left');
    owned.forEach((entry, i) => {
      const x = 30 + (i % 6) * 34;
      const y = 112 + Math.floor(i / 6) * 34;
      ctx.save();
      ctx.fillStyle = 'rgba(4,10,24,0.72)';
      ctx.strokeStyle = entry.def.color;
      ctx.lineWidth = 1.4;
      ctx.shadowColor = entry.def.color;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.roundRect(x, y, 28, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = entry.def.color;
      ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entry.def.glyph, x + 14, y + 14);
      // Stack pips along the tile's bottom edge.
      ctx.fillStyle = '#ffffff';
      for (let s = 0; s < entry.stacks; s++) {
        ctx.fillRect(x + 5 + s * 6, y + 24, 4, 2.4);
      }
      ctx.restore();
    });
  }

  // Wave + hostiles remaining top-right.
  neonText(ctx, 'WAVE ' + G.wave, ARENA_W - 26, 30, 24, '#bfe9ff', 'right');
  const left = G.director.remaining(G) + (G.boss && !G.boss.dead ? 1 : 0);
  neonText(ctx, left + ' HOSTILES', ARENA_W - 26, 58, 14, '#7fa8c9', 'right');

  // Bombs bottom-left (capacity grows with ORDNANCE BAY drafts).
  neonText(ctx, 'BOMBS', 26, ARENA_H - 48, 13, '#ff9d9d', 'left');
  for (let i = 0; i < bombCapacity(G); i++) {
    drawBombIcon(ctx, 36 + i * 26, ARENA_H - 26, i < G.bombs);
  }

  // Active weapon + dash readiness bottom-right.
  const wInfo = WEAPON_INFO[G.weapon];
  neonText(ctx, wInfo.name, ARENA_W - 26, ARENA_H - 48, 15, wInfo.color, 'right');
  const dashFrac = dashReadyFraction(G);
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

  // Active mid-wave event chip + countdown bar (top centre, under
  // the chain readout) so the scoring window is always legible.
  if (G.event) {
    const label = G.event.kind === 'rush' ? 'GEOM RUSH — CHAIN ×2' : 'VORTEX SURGE';
    const color = G.event.kind === 'rush' ? '#5dff7a' : '#c084fc';
    const total = G.event.kind === 'rush' ? 12 : 10;
    const fracE = clamp(G.event.timer / total, 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,20,0.55)';
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 150, 118, 300, 34, 9);
    ctx.fill();
    ctx.restore();
    neonText(ctx, label, ARENA_W / 2, 130, 15, color);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(ARENA_W / 2 - 110, 142, 220, 5);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.fillRect(ARENA_W / 2 - 110, 142, 220 * fracE, 5);
    ctx.restore();
  }

  // VORTEX SURGE gravity well: a swirling accretion disc.
  if (G.well) {
    const w = G.well;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let ring = 0; ring < 3; ring++) {
      const r = 34 + ring * 30 + Math.sin(G.time * 3 + ring) * 5;
      ctx.globalAlpha = 0.5 - ring * 0.12;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -G.time * (60 + ring * 30);
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.9;
    const g = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, 30);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.4, 'rgba(192,132,252,0.7)');
    g.addColorStop(1, 'rgba(192,132,252,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 30, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawThreatIndicators(G, ctx);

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

// Edge-of-screen threat arrows. The arena is one screen, but a lancer
// painting its sight-line from a far corner or a shatterer grinding in
// from the opposite edge is easy to miss mid-swarm: high-threat
// hostiles farther than 480 px get a coloured arrow clamped to the
// screen border, pulsing while a lancer is about to fire.
function drawThreatIndicators(G, ctx) {
  if (G.state !== 'playing' && G.state !== 'warning') return;
  const p = G.player;
  if (!p.alive) return;
  const threats = [];
  for (const e of G.enemies) {
    if (e.dead || e.spawnIn > 0) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    const aiming = e.type === 'lancer' && e.state === 'aim';
    if (aiming || ((e.type === 'lancer' || e.type === 'shatterer' || e.type === 'carrier') && d > 480)) {
      threats.push({ x: e.x, y: e.y, color: e.color, urgent: aiming, label: aiming ? '!' : '' });
    }
  }
  if (G.boss && !G.boss.dead && G.boss.spawnIn <= 0) {
    // Only flag the Core when it hugs an edge far from the ship —
    // a centred boss needs no arrow painted over its own hull.
    const d = Math.hypot(G.boss.x - p.x, G.boss.y - p.y);
    const nearEdge = G.boss.x < 190 || G.boss.x > ARENA_W - 190 || G.boss.y < 150 || G.boss.y > ARENA_H - 150;
    if (d > 520 && nearEdge) threats.push({ x: G.boss.x, y: G.boss.y, color: '#ff4fd8', urgent: false, label: 'CORE' });
  }
  ctx.save();
  for (const t of threats) {
    const angle = Math.atan2(t.y - p.y, t.x - p.x);
    // Clamp the marker onto an inset border rectangle.
    const mx = clamp(t.x, 34, ARENA_W - 34);
    const my = clamp(t.y, 34, ARENA_H - 34);
    const pulse = t.urgent ? 1 + 0.25 * Math.sin(G.time * 22) : 1;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(angle);
    ctx.scale(pulse, pulse);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = t.urgent ? '#ff3860' : t.color;
    ctx.shadowColor = t.urgent ? '#ff3860' : t.color;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (t.label) {
      neonText(ctx, t.label, mx, my - 20, t.urgent ? 16 : 11, t.urgent ? '#ff3860' : t.color);
    }
  }
  ctx.restore();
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

  // Readability panel: a dark glass slab behind the whole title block
  // so demo-battle entities can never crawl over the text. Cyan edge
  // glow + corner ticks keep it inside the neon language.
  const panelX = ARENA_W / 2 - 400;
  const panelY = 118;
  const panelW = 800;
  const panelH = 548;
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.82)';
  ctx.strokeStyle = 'rgba(55,230,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.shadowColor = 'rgba(55,230,255,0.45)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 18);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#37e6ff';
  ctx.lineWidth = 3;
  const tick = 22;
  for (const [cx, cy, sx, sy] of [
    [panelX, panelY, 1, 1], [panelX + panelW, panelY, -1, 1],
    [panelX, panelY + panelH, 1, -1], [panelX + panelW, panelY + panelH, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * tick, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * tick);
    ctx.stroke();
  }
  ctx.restore();

  neonText(ctx, 'NEON VORTEX III', ARENA_W / 2, 192, 84, '#37e6ff');
  neonText(ctx, '— VORTEX PROTOCOL —', ARENA_W / 2, 250, 32, '#ff4fd8');
  neonText(ctx, 'Twin-stick arena survival. Draft a build. Chain the geoms.', ARENA_W / 2, 292, 17, '#9fc6e8', 'center', 'normal');

  const lines = [
    ['MOVE', 'WASD / Arrows'],
    ['AIM + FIRE', 'Mouse + Click  (or IJKL + Space)'],
    ['DASH', 'Shift / Right-click'],
    ['BOMB', 'B or E'],
    ['DRAFT PICK', '1 / 2 / 3 or click a card'],
    ['PAUSE · MUTE', 'P · M'],
  ];
  let y = 344;
  for (const [k, v] of lines) {
    neonText(ctx, k, ARENA_W / 2 - 24, y, 16, '#ffe14d', 'right');
    neonText(ctx, v, ARENA_W / 2 + 24, y, 16, '#d9f2ff', 'left', 'normal');
    y += 30;
  }

  neonText(ctx, 'Every 2 waves: draft 1 of 3 upgrades — 12 to stack into a build', ARENA_W / 2, 538, 15, '#5dff7a', 'center', 'normal');
  neonText(ctx, 'Beware the SHATTERER and the railgun LANCER from wave 4', ARENA_W / 2, 564, 15, '#ffb3c1', 'center', 'normal');

  if (Math.floor(G.time * 1.8) % 2 === 0) {
    neonText(ctx, 'PRESS ENTER', ARENA_W / 2, 612, 32, '#5dff7a');
  }
  neonText(ctx, 'BEST  ' + formatScore(G.best), ARENA_W / 2, 706, 20, '#7fa8c9');
  neonText(ctx, 'Survive the waves · Shatter the Vortex Core · ×250 awaits', ARENA_W / 2, 742, 14, '#4d6f8f', 'center', 'normal');
  ctx.restore();
}

// The between-wave draft: three upgrade cards over the frozen arena.
// Cards rise in with a stagger, the hovered card lifts and brightens,
// and the picked card flashes while the others dim. Key hints (1/2/3)
// sit on each card; the current build is summarised underneath.
export function drawDraftScreen(G, ctx) {
  const draft = G.draft;
  if (!draft) return;
  ctx.save();
  ctx.fillStyle = 'rgba(2,3,14,0.72)';
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  neonText(ctx, 'WAVE ' + G.wave + ' CLEAR', ARENA_W / 2, 146, 28, '#5dff7a');
  neonText(ctx, 'CHOOSE AN UPGRADE', ARENA_W / 2, 190, 44, '#37e6ff');
  neonText(ctx, 'Press 1 · 2 · 3  or click a card', ARENA_W / 2, 226, 16, '#9fc6e8', 'center', 'normal');

  const rects = draftCardRects();
  draft.options.forEach((id, i) => {
    const def = upgradeById(id);
    const r = rects[i];
    // Entrance: each card rises + fades in, staggered by index.
    const enter = clamp((draft.age - i * 0.12) / 0.35, 0, 1);
    const ease = 1 - Math.pow(1 - enter, 3);
    const hovered = draft.hover === i && draft.picked < 0;
    const picked = draft.picked === i;
    const dimmed = draft.picked >= 0 && !picked;
    const lift = (hovered ? 12 : 0) + (picked ? 8 : 0);
    const y = r.y + (1 - ease) * 46 - lift;
    ctx.save();
    ctx.globalAlpha = ease * (dimmed ? 0.35 : 1);
    // Card body: dark glass, coloured edge, stronger glow on hover.
    ctx.fillStyle = 'rgba(4,10,26,0.92)';
    ctx.strokeStyle = def.color;
    ctx.lineWidth = hovered || picked ? 3 : 1.8;
    ctx.shadowColor = def.color;
    ctx.shadowBlur = hovered || picked ? 26 : 10;
    ctx.beginPath();
    ctx.roundRect(r.x, y, r.w, r.h, 16);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (picked) {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(r.x, y, r.w, r.h, 16);
      ctx.fill();
    }
    const cx = r.x + r.w / 2;
    // Key hint badge.
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(r.x + 30, y + 30, 15, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#04101f';
    ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), r.x + 30, y + 31);
    // Stack state, top-right.
    const owned = stacksOf(G, id);
    neonText(ctx, owned > 0 ? 'OWNED ×' + owned : 'NEW', r.x + r.w - 22, y + 30, 13, owned > 0 ? '#ffe14d' : '#5dff7a', 'right');
    // Glyph medallion.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mg = ctx.createRadialGradient(cx, y + 108, 0, cx, y + 108, 52);
    mg.addColorStop(0, def.color);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(cx, y + 108, 52, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, y + 108, 40, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = def.color;
    ctx.shadowBlur = 12;
    ctx.font = 'bold 38px "Segoe UI", Arial, sans-serif';
    ctx.fillText(def.glyph, cx, y + 110);
    ctx.shadowBlur = 0;
    // Name + description.
    neonText(ctx, def.name, cx, y + 182, 23, def.color);
    def.desc.forEach((line, li) => {
      neonText(ctx, line, cx, y + 218 + li * 24, 15, '#d9f2ff', 'center', 'normal');
    });
    // Stack pips: filled = owned after this pick would exceed, hollow = room.
    const pipsY = y + r.h - 34;
    for (let s = 0; s < def.maxStacks; s++) {
      const px = cx + (s - (def.maxStacks - 1) / 2) * 20;
      ctx.beginPath();
      ctx.arc(px, pipsY, 5, 0, TAU);
      if (s < owned) { ctx.fillStyle = def.color; ctx.fill(); }
      else if (s === owned) { ctx.fillStyle = '#ffffff'; ctx.fill(); }
      else { ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.4; ctx.stroke(); }
    }
    neonText(ctx, 'MAX ×' + def.maxStacks, cx, pipsY + 20, 11, '#7fa8c9');
    ctx.restore();
  });

  // Current build summary along the bottom.
  const owned = ownedUpgrades(G);
  if (owned.length > 0) {
    const summary = owned.map((e) => e.def.name + ' ×' + e.stacks).join('   ·   ');
    neonText(ctx, 'BUILD: ' + summary, ARENA_W / 2, ARENA_H - 44, 14, '#9fc6e8', 'center', 'normal');
  } else {
    neonText(ctx, 'Your first upgrade sets the build — choose well, pilot.', ARENA_W / 2, ARENA_H - 44, 14, '#9fc6e8', 'center', 'normal');
  }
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
  let y = 386;
  for (const [k, v] of stats) {
    neonText(ctx, k, ARENA_W / 2 - 26, y, 18, '#9fc6e8', 'right');
    neonText(ctx, v, ARENA_W / 2 + 26, y, 20, '#ffffff', 'left');
    y += 36;
  }

  // The run's final build, so a death still tells its story.
  const owned = ownedUpgrades(G);
  if (owned.length > 0) {
    const summary = owned.map((e) => e.def.name + ' ×' + e.stacks).join('  ·  ');
    neonText(ctx, 'FINAL BUILD', ARENA_W / 2, 582, 13, '#7fa8c9');
    neonText(ctx, summary, ARENA_W / 2, 606, 14, '#ffe14d', 'center', 'normal');
  }

  if (Math.floor(G.time * 1.8) % 2 === 0) {
    neonText(ctx, 'PRESS R TO RETRY', ARENA_W / 2, 654, 30, '#5dff7a');
  }
  neonText(ctx, 'ENTER for title', ARENA_W / 2, 694, 15, '#7fa8c9', 'center', 'normal');
  ctx.restore();
}
