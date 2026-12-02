// hud.js — score economy helpers, the in-game HUD and all menu screens.
//
// The HUD keeps the score huge and central, the multiplier and
// chain timer beneath it, lives as ship icons top-left, wave +
// hostiles top-right, bombs and weapon along the bottom, and a
// full-width boss bar during boss fights. Every icon cluster
// carries a plain-text label (LIVES, SHIELD UP/DOWN, BUILD with a
// short code under each glyph tile, BOMBS with its key, WEAPON,
// DASH READY with its key) on dark backing panels, so the whole
// HUD reads at a glance mid-fight instead of asking the pilot to
// memorise glyphs. Title, draft, pause and game-over screens are
// drawn here too, in layered neon type.

import { TAU, ARENA_W, ARENA_H, clamp, formatScore, formatTime } from './vec.js';
import { chainFraction } from './geoms.js';
import { WEAPON_INFO } from './weapons.js';
import { BOSS_NAME, bossHpFraction } from './boss.js';
import { dashReadyFraction } from './player.js';
import {
  upgradeById, draftCardRects, ownedUpgrades, stacksOf,
  shieldRegenFraction, bombCapacity,
} from './upgrades.js';
import {
  grazeHeatFraction, grazeHeatColor, grazeHeatWord, grazeChainFactor,
  GRAZE_HEAT_DRAIN_AT, GRAZE_HEAT_DISPLAY_MAX,
} from './graze.js';

// Award kill points: base × multiplier, label heating with it.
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
  ctx.arc(x, y, 8.5, 0, TAU);
  ctx.strokeStyle = '#ff6b6b';
  ctx.lineWidth = 2.4;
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

  // Dark backing behind the score block so action never eats it.
  // The block now carries three stacked readouts — score,
  // multiplier + chain timer, graze heat — in one hierarchy:
  // the score shouts, the multiplier speaks, the two bars sit
  // quiet underneath until their colours demand attention.
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.48)';
  ctx.beginPath();
  ctx.roundRect(ARENA_W / 2 - 175, 6, 350, 134, 12);
  ctx.fill();
  ctx.restore();

  // Score, dead centre at the top.
  neonText(ctx, formatScore(G.score), ARENA_W / 2, 32, 40, '#ffffff');
  // Multiplier under the score, with the chain timer bar beneath it.
  const multColor = G.multiplier >= 50 ? '#ff3860' : G.multiplier >= 20 ? '#ff9f1c' : G.multiplier >= 8 ? '#ffe14d' : '#5dff7a';
  neonText(ctx, '×' + G.multiplier, ARENA_W / 2, 66, 26, multColor);
  const barW = 180;
  const frac = chainFraction(G);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(ARENA_W / 2 - barW / 2, 80, barW, 5);
  ctx.fillStyle = multColor;
  ctx.shadowColor = multColor;
  ctx.shadowBlur = 7;
  ctx.fillRect(ARENA_W / 2 - barW / 2, 80, barW * frac, 5);
  ctx.restore();
  if (!G.boss) {
    if (G.chain >= 1) {
      neonText(ctx, 'CHAIN ' + Math.floor(G.chain), ARENA_W / 2, 94, 12, '#8fe8a8');
    } else if (G.wave <= 3) {
      // Early-run teaching: name the loop under the empty bar.
      neonText(ctx, 'COLLECT GEOMS TO BUILD YOUR CHAIN', ARENA_W / 2, 94, 11, '#5f7f9e');
    }
  }

  // Graze-heat meter, directly under the chain it throttles.
  // Label left, state word + live chain yield right, bar between:
  // the pilot sees heat climb, sees the yield sag, and sees the
  // white drain tick at 2.5 before the chain starts bleeding.
  // The same colour walks the ring around the ship (render.js),
  // so meter and ship always agree at a glance.
  const heatFrac = grazeHeatFraction(G);
  const heatColor = grazeHeatColor(G);
  const heatWord = grazeHeatWord(G);
  const heatYield = Math.round(grazeChainFactor(G) * 100);
  // The heat row runs wider than the chain bar: its two labels
  // (name left, state + yield right) need the full panel width
  // to sit side by side without ever touching.
  const heatW = 268;
  neonText(ctx, 'GRAZE HEAT', ARENA_W / 2 - heatW / 2, 110, 11, heatFrac > 0.02 ? heatColor : '#5f7f9e', 'left');
  neonText(
    ctx,
    heatFrac > 0.02 ? heatWord + ' · ' + heatYield + '%' : 'SKIM FIRE TO GRAZE',
    ARENA_W / 2 + heatW / 2, 110, 11,
    heatFrac > 0.02 ? heatColor : '#5f7f9e', 'right',
  );
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(ARENA_W / 2 - heatW / 2, 118, heatW, 7);
  if (heatFrac > 0.005) {
    ctx.fillStyle = heatColor;
    ctx.shadowColor = heatColor;
    ctx.shadowBlur = heatWord === 'DRAINING' ? 11 : 7;
    ctx.fillRect(ARENA_W / 2 - heatW / 2, 118, heatW * heatFrac, 7);
    ctx.shadowBlur = 0;
  }
  // Drain threshold tick: past this mark the chain timer bleeds.
  const tickX = ARENA_W / 2 - heatW / 2 + heatW * (GRAZE_HEAT_DRAIN_AT / GRAZE_HEAT_DISPLAY_MAX);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(tickX - 1, 116, 2, 11);
  ctx.restore();

  // Top-left cluster on a dark backing panel: LIVES, shield state
  // and the drafted BUILD, every element labelled in words. The
  // hierarchy is deliberate — lives and shield are survival data
  // and print large; the build is reference data and prints
  // smaller and dimmer beneath them, with the next draft wave
  // named so the run's rhythm is always one glance away.
  const owned = ownedUpgrades(G);
  const buildRows = owned.length > 0 ? Math.ceil(owned.length / 6) : 0;
  const tlPanelH = 92 + (owned.length > 0 ? 24 + buildRows * 42 + 16 : 22);
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.5)';
  ctx.beginPath();
  ctx.roundRect(14, 8, 262, tlPanelH, 10);
  ctx.fill();
  ctx.restore();

  neonText(ctx, 'LIVES', 28, 20, 11, '#7fa8c9', 'left');
  for (let i = 0; i < Math.max(0, p.lives); i++) {
    drawShipIcon(ctx, 44 + i * 36, 42, 1.35, '#37e6ff');
  }
  if (p.shield) {
    // Shield arc beside the words, sized to survive a
    // peripheral-vision glance mid-dodge.
    ctx.save();
    ctx.strokeStyle = '#57ffb0';
    ctx.lineWidth = 2.6;
    ctx.shadowColor = '#57ffb0';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.arc(36, 68, 7.5, -0.4, Math.PI + 0.4);
    ctx.stroke();
    ctx.restore();
    neonText(ctx, 'SHIELD UP', 52, 68, 15, '#57ffb0', 'left');
  } else if (stacksOf(G, 'shieldRegen') > 0) {
    // AEGIS REGENERATOR recharge pip.
    const fracS = shieldRegenFraction(G);
    neonText(ctx, 'SHIELD RECHARGING ' + Math.round(fracS * 100) + '%', 28, 68, 12, '#3f9e74', 'left');
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(28, 76, 120, 4);
    ctx.fillStyle = '#57ffb0';
    ctx.fillRect(28, 76, 120 * fracS, 4);
    ctx.restore();
  } else {
    neonText(ctx, 'SHIELD DOWN', 28, 68, 14, '#5f7f9e', 'left');
  }

  // Draft build under the lives: one tile per owned upgrade, glyph
  // on top, short code beneath, stack pips along the bottom edge —
  // the build reads without memorising twelve glyphs.
  if (owned.length > 0) {
    neonText(ctx, 'BUILD', 28, 96, 13, '#9fc6e8', 'left');
    owned.forEach((entry, i) => {
      const x = 26 + (i % 6) * 38;
      const y = 106 + Math.floor(i / 6) * 42;
      ctx.save();
      ctx.fillStyle = 'rgba(4,10,24,0.72)';
      ctx.strokeStyle = entry.def.color;
      ctx.lineWidth = 1.4;
      ctx.shadowColor = entry.def.color;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.roundRect(x, y, 34, 38, 6);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = entry.def.color;
      ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entry.def.glyph, x + 17, y + 12);
      ctx.font = 'bold 8px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#d9f2ff';
      ctx.fillText(entry.def.short || '', x + 17, y + 26);
      // Stack pips along the tile's bottom edge.
      ctx.fillStyle = '#ffffff';
      for (let s = 0; s < entry.stacks; s++) {
        ctx.fillRect(x + 6 + s * 6, y + 33, 4, 2.4);
      }
      ctx.restore();
    });
    // The run's rhythm in one dim line: when the next draft opens.
    const nextDraftWave = G.wave % 2 === 0 ? G.wave : G.wave + 1;
    neonText(
      ctx,
      'NEXT DRAFT AFTER WAVE ' + nextDraftWave,
      28, 106 + buildRows * 42 + 6, 10, '#5f7f9e', 'left', 'normal',
    );
  } else {
    neonText(ctx, 'BUILD — first draft after wave 2', 28, 96, 11, '#5f7f9e', 'left', 'normal');
  }

  // Wave + hostiles remaining top-right, on its own backing
  // panel so the wave number survives bright action behind it.
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.5)';
  ctx.beginPath();
  ctx.roundRect(ARENA_W - 200, 8, 186, 66, 10);
  ctx.fill();
  ctx.restore();
  neonText(ctx, 'WAVE ' + G.wave, ARENA_W - 28, 30, 26, '#bfe9ff', 'right');
  const left = G.director.remaining(G) + (G.boss && !G.boss.dead ? 1 : 0);
  neonText(ctx, left + ' HOSTILES', ARENA_W - 28, 58, 15, '#7fa8c9', 'right');

  // Bombs bottom-left (capacity grows with ORDNANCE BAY drafts),
  // labelled with the key that fires them and a ready count.
  // Survival data prints large here too: the count is the biggest
  // text in the panel, the key hint rides beside it.
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.5)';
  ctx.beginPath();
  ctx.roundRect(14, ARENA_H - 66, 252, 58, 10);
  ctx.fill();
  ctx.restore();
  neonText(ctx, 'BOMBS · B / E', 28, ARENA_H - 50, 13, '#ff9d9d', 'left');
  neonText(ctx, G.bombs + ' / ' + bombCapacity(G), 252, ARENA_H - 50, 17, '#ffd2d2', 'right');
  for (let i = 0; i < bombCapacity(G); i++) {
    drawBombIcon(ctx, 40 + i * 29, ARENA_H - 25, i < G.bombs);
  }

  // Active weapon + dash readiness bottom-right, each labelled
  // with what it is and (for dash) the key that triggers it.
  // The dash bar is thick and its state word large, because
  // "can I dash right now" is a survival question asked at speed.
  ctx.save();
  ctx.fillStyle = 'rgba(2,6,20,0.5)';
  ctx.beginPath();
  ctx.roundRect(ARENA_W - 276, ARENA_H - 66, 262, 58, 10);
  ctx.fill();
  ctx.restore();
  const wInfo = WEAPON_INFO[G.weapon];
  neonText(ctx, 'WEAPON', ARENA_W - 262, ARENA_H - 50, 11, '#7fa8c9', 'left');
  neonText(ctx, wInfo.name, ARENA_W - 28, ARENA_H - 50, 17, wInfo.color, 'right');
  const dashFrac = dashReadyFraction(G);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(ARENA_W - 262, ARENA_H - 36, 150, 7);
  ctx.fillStyle = dashFrac >= 1 ? '#37e6ff' : '#2a6f8f';
  ctx.shadowColor = '#37e6ff';
  ctx.shadowBlur = dashFrac >= 1 ? 9 : 0;
  ctx.fillRect(ARENA_W - 262, ARENA_H - 36, 150 * dashFrac, 7);
  ctx.restore();
  neonText(
    ctx,
    dashFrac >= 1 ? 'DASH READY · SHIFT' : 'DASH CHARGING…',
    ARENA_W - 28, ARENA_H - 19, 13,
    dashFrac >= 1 ? '#37e6ff' : '#7fa8c9', 'right',
  );

  // Best score, small, bottom-centre.
  neonText(ctx, 'BEST ' + formatScore(Math.max(G.best, G.score)), ARENA_W / 2, ARENA_H - 18, 13, '#5f7f9e');

  // Opening-wave control strip: the first two waves carry the
  // full control legend at the bottom centre, so a first-time
  // pilot learns by playing instead of memorising the title.
  // It retires after wave 2 — by then the hands know.
  if (G.wave <= 2 && G.state === 'playing') {
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,20,0.55)';
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 330, ARENA_H - 62, 660, 32, 9);
    ctx.fill();
    ctx.restore();
    neonText(
      ctx,
      'WASD MOVE · MOUSE AIM + FIRE · SHIFT DASH · B BOMB · SKIM FIRE TO GRAZE',
      ARENA_W / 2, ARENA_H - 46, 13, '#bfe9ff',
    );
  }

  // Boss health bar, below the taller score block.
  if (G.boss && !G.boss.dead) {
    const frac2 = bossHpFraction(G.boss);
    const w = 640;
    const x = ARENA_W / 2 - w / 2;
    const y = 162;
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

  // Active mid-wave event chip + countdown bar, top centre.
  // Live-combat states only, like the vortex chip below.
  if (G.event && (G.state === 'playing' || G.state === 'warning')) {
    const label = G.event.kind === 'rush' ? 'GEOM RUSH — CHAIN ×2' : 'VORTEX SURGE';
    const color = G.event.kind === 'rush' ? '#5dff7a' : '#c084fc';
    const total = G.event.kind === 'rush' ? 12 : 10;
    const fracE = clamp(G.event.timer / total, 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,20,0.55)';
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 150, 146, 300, 34, 9);
    ctx.fill();
    ctx.restore();
    neonText(ctx, label, ARENA_W / 2, 158, 15, color);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(ARENA_W / 2 - 110, 170, 220, 5);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.fillRect(ARENA_W / 2 - 110, 170, 220 * fracE, 5);
    ctx.restore();
  }

  // Vortex-current chip: while the ship rides the Eye's band, a
  // gold pill under the score block names the bonus being earned.
  // It stacks below the event chip when both are live, stays
  // clear of the boss bar's lane, and retires on menu states so
  // it never ghosts through the draft cards.
  if (G.vortexRiding && G.player.alive && (G.state === 'playing' || G.state === 'warning')) {
    const chipY = (G.boss && !G.boss.dead) ? 196 : G.event ? 188 : 146;
    ctx.save();
    ctx.fillStyle = 'rgba(20,14,2,0.62)';
    ctx.strokeStyle = 'rgba(255,201,77,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 190, chipY, 380, 30, 9);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    neonText(ctx, '◉ VORTEX CURRENT — DASH RECHARGE ×1.6', ARENA_W / 2, chipY + 15, 14, '#ffd97a');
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

// Edge-of-screen threat arrows: high-threat hostiles farther than
// 480 px get a coloured arrow clamped to the screen border,
// pulsing while a lancer is about to fire.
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

  // Readability panel: a dark glass slab behind the title block so
  // demo-battle entities can never crawl over the text. The panel
  // is a complete briefing — every control, the draft rhythm, the
  // ×250 target and the special-enemy warnings — so a first-time
  // pilot needs nothing explained outside this screen.
  const panelX = ARENA_W / 2 - 420;
  const panelY = 76;
  const panelW = 840;
  const panelH = 648;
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

  neonText(ctx, 'NEON VORTEX III', ARENA_W / 2, 142, 76, '#37e6ff');
  neonText(ctx, '— VORTEX PROTOCOL —', ARENA_W / 2, 194, 30, '#ff4fd8');
  neonText(ctx, 'Twin-stick arena survival. Draft a build. Chain the geoms.', ARENA_W / 2, 228, 16, '#9fc6e8', 'center', 'normal');

  // Controls: every input the game reads, keyboard-only path
  // spelled out beside the mouse path.
  neonText(ctx, '— CONTROLS —', ARENA_W / 2, 262, 14, '#7fa8c9');
  const lines = [
    ['MOVE', 'WASD or Arrow keys'],
    ['AIM', 'Mouse  ·  keyboard: IJKL'],
    ['FIRE', 'Hold Left-click  ·  keyboard: Space'],
    ['DASH', 'Shift or Right-click — brief invulnerable burst'],
    ['BOMB', 'B or E — shockwave clears the screen'],
    ['DRAFT PICK', '1 / 2 / 3 or click a card'],
    ['PAUSE · MUTE', 'P · M'],
  ];
  let y = 290;
  for (const [k, v] of lines) {
    neonText(ctx, k, ARENA_W / 2 - 24, y, 15, '#ffe14d', 'right');
    neonText(ctx, v, ARENA_W / 2 + 24, y, 15, '#d9f2ff', 'left', 'normal');
    y += 27;
  }

  // How a run is scored and built, then what to fear.
  neonText(ctx, '— HOW TO SCORE —', ARENA_W / 2, 490, 14, '#7fa8c9');
  neonText(ctx, 'Collect green GEOMS to build your CHAIN — the multiplier climbs to ×250', ARENA_W / 2, 514, 15, '#5dff7a', 'center', 'normal');
  neonText(ctx, 'Every 2 waves: draft 1 of 3 upgrades — 12 stack into your build', ARENA_W / 2, 536, 15, '#d9f2ff', 'center', 'normal');
  neonText(ctx, 'GRAZE: skim past enemy fire for bonus score — watch the HEAT meter under your chain', ARENA_W / 2, 558, 15, '#7df3ff', 'center', 'normal');
  neonText(ctx, 'Hot grazes feed the chain less, and past the white tick the chain drains — weave, don\'t park', ARENA_W / 2, 580, 14, '#ffb3c1', 'center', 'normal');
  neonText(ctx, 'VORTEX EYE: ride the gold current at centre — dash recharges ×1.6 faster there', ARENA_W / 2, 602, 14, '#ffd97a', 'center', 'normal');
  neonText(ctx, 'Wave 4+: SHATTERER bursts into shards · LANCER paints a red sight-line — dash to break it', ARENA_W / 2, 624, 13, '#ffb3c1', 'center', 'normal');
  neonText(ctx, 'Every 5th wave the VORTEX CORE MK-III arrives — shatter it for a bonus draft', ARENA_W / 2, 644, 13, '#ffb3c1', 'center', 'normal');

  if (Math.floor(G.time * 1.8) % 2 === 0) {
    neonText(ctx, 'PRESS ENTER', ARENA_W / 2, 674, 30, '#5dff7a');
  }
  neonText(ctx, 'BEST  ' + formatScore(G.best), ARENA_W / 2, 704, 18, '#7fa8c9');
  neonText(ctx, 'Survive the waves · Shatter the Vortex Core · ×250 awaits', ARENA_W / 2, 752, 14, '#4d6f8f', 'center', 'normal');
  ctx.restore();
}

// The between-wave draft: three upgrade cards over the frozen
// arena, rising in with a stagger; the hovered card lifts, key
// hints sit on each card, the current build summarised below.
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
    ['GRAZES', formatScore(G.grazes || 0)],
    ['TIME SURVIVED', formatTime(G.survivalTime)],
  ];
  let y = 380;
  for (const [k, v] of stats) {
    neonText(ctx, k, ARENA_W / 2 - 26, y, 18, '#9fc6e8', 'right');
    neonText(ctx, v, ARENA_W / 2 + 26, y, 20, '#ffffff', 'left');
    y += 34;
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
