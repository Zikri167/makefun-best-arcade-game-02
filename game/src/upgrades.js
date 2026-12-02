// upgrades.js — the between-wave draft: pick 1 of 3, build your ship.
//
// Every second cleared wave (and every shattered Core) pauses the
// arena and offers three upgrade cards from a twelve-entry pool.
// Picks stack, so a run bends toward a build: a piercing bullet
// hose, a geom-vacuum score engine, a dash-dancing survivor, or a
// lightning conductor. Options come from the seeded RNG, and every
// effect is applied through accessor helpers the other systems
// consult, so HUD numbers are the numbers the simulation uses.

import { ARENA_W, ARENA_H, clamp } from './vec.js';

// Pool entries: id, display name, two-line card description, card colour,
// a one-letter glyph drawn inside the card medallion, a short code
// printed under the HUD build tile so the build reads at a glance
// mid-fight, and a stack cap.
// `instant` entries (bomb, hull) apply their payoff the moment they are
// picked; the rest are read continuously through the accessors below.
export const UPGRADE_POOL = [
  {
    id: 'extraShot', name: 'SPLIT CANNON', glyph: '+', short: 'SPLT', color: '#37e6ff', maxStacks: 3,
    desc: ['+1 projectile on every', 'volley, all weapons.'],
  },
  {
    id: 'pierce', name: 'PIERCING ROUNDS', glyph: '»', short: 'PRCE', color: '#5dffc8', maxStacks: 3,
    desc: ['Bullets punch through', '+1 extra enemy.'],
  },
  {
    id: 'damage', name: 'OVERCHARGE', glyph: '▲', short: 'DMG', color: '#ff9f1c', maxStacks: 2,
    desc: ['+1 bullet damage.', 'Bosses melt faster.'],
  },
  {
    id: 'rapidFire', name: 'TRIGGER SERVO', glyph: '≡', short: 'RATE', color: '#ffe14d', maxStacks: 4,
    desc: ['+18% fire rate.', 'Stacks multiplicatively.'],
  },
  {
    id: 'magnet', name: 'GEOM MAGNET', glyph: '◎', short: 'MGNT', color: '#5dff7a', maxStacks: 3,
    desc: ['Geom vacuum radius', '+70% and stronger pull.'],
  },
  {
    id: 'chainAmp', name: 'CHAIN AMPLIFIER', glyph: '×', short: 'CHN', color: '#a3e635', maxStacks: 3,
    desc: ['Geoms feed the chain', 'harder; timer +1.2s.'],
  },
  {
    id: 'dashMod', name: 'PHASE THRUSTERS', glyph: '≫', short: 'DASH', color: '#7df3ff', maxStacks: 3,
    desc: ['Dash recharges 25%', 'faster, flies farther.'],
  },
  {
    id: 'shieldRegen', name: 'AEGIS REGENERATOR', glyph: '⬡', short: 'AEGS', color: '#57ffb0', maxStacks: 3,
    desc: ['Shield rebuilds itself', 'every 18s (faster stacked).'],
  },
  {
    id: 'lightning', name: 'ARC CONDUCTOR', glyph: 'ϟ', short: 'ARC', color: '#c4b5fd', maxStacks: 3,
    desc: ['Kills arc lightning to', 'nearby hostiles.'],
  },
  {
    id: 'thrusters', name: 'ION DRIVES', glyph: '➤', short: 'ION', color: '#ffb347', maxStacks: 3,
    desc: ['+12% ship speed and', 'sharper acceleration.'],
  },
  {
    id: 'bombPlus', name: 'ORDNANCE BAY', glyph: '✸', short: 'BOMB', color: '#ff6b6b', maxStacks: 3, instant: true,
    desc: ['+1 bomb now, bomb', 'capacity +1 (max 8).'],
  },
  {
    id: 'hull', name: 'SPARE HULL', glyph: '♥', short: 'HULL', color: '#ff7ab0', maxStacks: 2, instant: true,
    desc: ['+1 life immediately.', 'Insurance for deep runs.'],
  },
];

export function upgradeById(id) {
  return UPGRADE_POOL.find((u) => u.id === id) || UPGRADE_POOL[0];
}

// Fresh per-run upgrade state: stack counts plus the shield-regen clock.
export function createUpgradeState() {
  const stacks = {};
  for (const u of UPGRADE_POOL) stacks[u.id] = 0;
  return { stacks, picks: 0, shieldTimer: 0 };
}

export function stacksOf(G, id) {
  return (G.upgrades && G.upgrades.stacks[id]) || 0;
}

// --- effect accessors (single source of truth for every number) -----------

export function extraProjectiles(G) { return stacksOf(G, 'extraShot'); }
export function pierceCount(G) { return stacksOf(G, 'pierce'); }
export function bulletDamage(G) { return 1 + stacksOf(G, 'damage'); }
export function fireRateMul(G) { return Math.pow(1.18, stacksOf(G, 'rapidFire')); }
export function magnetRadius(G) { return 170 * (1 + 0.7 * stacksOf(G, 'magnet')); }
export function magnetPullMul(G) { return 1 + 0.45 * stacksOf(G, 'magnet'); }
export function chainGainPerGeom(G) { return 1 + 0.6 * stacksOf(G, 'chainAmp'); }
export function chainTimeBonus(G) { return 1.2 * stacksOf(G, 'chainAmp'); }
export function dashCooldownFor(G) {
  return Math.max(0.42, 1.15 * Math.pow(0.75, stacksOf(G, 'dashMod')));
}
export function dashSpeedMul(G) { return 1 + 0.14 * stacksOf(G, 'dashMod'); }
export function shieldRegenPeriod(G) {
  const s = stacksOf(G, 'shieldRegen');
  return s === 0 ? Infinity : Math.max(8, 18 - (s - 1) * 5);
}
export function lightningChance(G) { return 0.22 + 0.16 * stacksOf(G, 'lightning'); }
export function lightningDamage(G) { return 1 + stacksOf(G, 'lightning'); }
export function lightningJumps(G) { return stacksOf(G, 'lightning'); }
export function shipSpeedMul(G) { return 1 + 0.12 * stacksOf(G, 'thrusters'); }
export function bombCapacity(G) { return Math.min(8, 5 + stacksOf(G, 'bombPlus')); }

// --- draft flow ------------------------------------------------------------

// Is a draft owed after clearing this wave? Every second wave, plus a
// bonus draft for shattering the Core on odd boss waves (5, 15, 25…).
export function draftDueAfterWave(wave, wasBoss) {
  if (wave % 2 === 0) return true;
  return wasBoss && wave % 5 === 0;
}

// Draw three distinct options with stack room. Early-game
// guarantees keep the wave-5 Core fair: the first two drafts never
// offer the insurance hull and always include a damage option.
const DPS_IDS = ['damage', 'extraShot', 'rapidFire', 'pierce', 'lightning'];

export function rollDraftOptions(G) {
  const available = UPGRADE_POOL.filter((u) => stacksOf(G, u.id) < u.maxStacks);
  const early = G.upgrades.picks < 2;
  const pool = available.filter((u) => !(early && u.id === 'hull'));
  const shuffled = G.rng.shuffled(pool.length >= 3 ? pool : available);
  const options = shuffled.slice(0, Math.min(3, shuffled.length)).map((u) => u.id);
  if (early && options.length === 3 && !options.some((id) => DPS_IDS.includes(id))) {
    const dpsPool = available.filter((u) => DPS_IDS.includes(u.id) && !options.includes(u.id));
    if (dpsPool.length > 0) options[2] = G.rng.pick(dpsPool).id;
  }
  return options;
}

// Open the draft screen: freeze combat, remember where to resume.
export function openDraft(G) {
  const options = rollDraftOptions(G);
  if (options.length === 0) return false;
  G.draft = { options, hover: -1, age: 0, picked: -1, pickTimer: 0 };
  G.state = 'draft';
  G.audio.draftOpen();
  return true;
}

// Apply a pick, play the fanfare, and schedule the next wave.
export function applyDraftPick(G, index) {
  const draft = G.draft;
  if (!draft || index < 0 || index >= draft.options.length) return false;
  if (draft.picked >= 0) return false;
  const def = upgradeById(draft.options[index]);
  draft.picked = index;
  draft.pickTimer = 0.55;
  G.upgrades.stacks[def.id] = Math.min(def.maxStacks, stacksOf(G, def.id) + 1);
  G.upgrades.picks++;
  if (def.id === 'bombPlus') G.bombs = Math.min(bombCapacity(G), G.bombs + 1);
  if (def.id === 'hull') G.player.lives = Math.min(8, G.player.lives + 1);
  if (def.id === 'shieldRegen' && !G.player.shield) G.upgrades.shieldTimer = 0;
  G.audio.draftPick();
  G.particles.shockwave(G.player.x, G.player.y, def.color, 150, 0.5, 4);
  G.particles.floater(G.player.x, G.player.y - 46, def.name, def.color, 22);
  return true;
}

// Card rectangles in arena coordinates — shared by drawing, mouse hover
// and the screenshot staging so all three always agree.
export function draftCardRects() {
  const cardW = 300;
  const cardH = 340;
  const gap = 34;
  const totalW = cardW * 3 + gap * 2;
  const x0 = (ARENA_W - totalW) / 2;
  const y0 = ARENA_H / 2 - cardH / 2 + 26;
  const rects = [];
  for (let i = 0; i < 3; i++) rects.push({ x: x0 + i * (cardW + gap), y: y0, w: cardW, h: cardH });
  return rects;
}

export function draftHoverIndex(G) {
  if (!G.draft) return -1;
  const mx = G.input.mouse.x;
  const my = G.input.mouse.y;
  const rects = draftCardRects();
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return i;
  }
  return -1;
}

// Per-frame draft upkeep: age the entrance animation, track hover,
// resolve 1/2/3 keys and clicks, then hand control back to the wave
// flow once the pick celebration finishes.
export function updateDraft(G, dt) {
  const draft = G.draft;
  if (!draft) { G.state = 'playing'; return; }
  draft.age += dt;
  draft.hover = draftHoverIndex(G);
  // Ambient life behind the cards: particles and grid keep breathing.
  G.particles.update(dt);
  G.grid.update(dt);

  if (draft.picked >= 0) {
    draft.pickTimer -= dt;
    if (draft.pickTimer <= 0) {
      G.draft = null;
      G.state = 'playing';
      G.nextWaveTimer = 0.9;
      G.bannerText = 'WAVE ' + (G.wave + 1) + ' INCOMING';
      G.bannerColor = '#37e6ff';
      G.bannerTimer = 1.4;
    }
    return;
  }

  const input = G.input;
  let choice = -1;
  if (input.wasPressed('Digit1')) choice = 0;
  else if (input.wasPressed('Digit2')) choice = 1;
  else if (input.wasPressed('Digit3')) choice = 2;
  else if (input.clickedAt) {
    const rects = draftCardRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const c = input.clickedAt;
      if (c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) choice = i;
    }
  }
  input.clickedAt = null;
  if (choice >= 0 && choice < draft.options.length) applyDraftPick(G, choice);
}

// Shield regeneration tick, driven from the main simulation.
export function updateShieldRegen(G, dt) {
  const period = shieldRegenPeriod(G);
  if (!isFinite(period)) return;
  const p = G.player;
  if (!p.alive || p.shield) { G.upgrades.shieldTimer = 0; return; }
  G.upgrades.shieldTimer += dt;
  if (G.upgrades.shieldTimer >= period) {
    G.upgrades.shieldTimer = 0;
    p.shield = true;
    G.audio.powerup();
    G.particles.shockwave(p.x, p.y, '#57ffb0', 80, 0.35, 2.5);
    G.particles.floater(p.x, p.y - 32, 'AEGIS RESTORED', '#57ffb0', 16);
  }
}

// Fraction of the shield-regen cycle elapsed, for the HUD pip.
export function shieldRegenFraction(G) {
  const period = shieldRegenPeriod(G);
  if (!isFinite(period) || G.player.shield) return 1;
  return clamp(G.upgrades.shieldTimer / period, 0, 1);
}

// Compact list of owned upgrades for HUD / game-over summaries.
export function ownedUpgrades(G) {
  return UPGRADE_POOL
    .filter((u) => stacksOf(G, u.id) > 0)
    .map((u) => ({ def: u, stacks: stacksOf(G, u.id) }));
}
