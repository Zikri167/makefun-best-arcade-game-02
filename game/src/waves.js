// waves.js — the wave director: escalation curves and spawn formations.
//
// Enemies arrive in readable formations rather than random trickles:
// rings that close around the player, walls sweeping in from one side,
// spirals, twin pincers from left and right, and rain from the top.
// Each wave unlocks nastier types and packs more bodies into the arena,
// peaking around 30–60 concurrent enemies in the mid-game. Every fifth
// wave is a boss wave, announced by a flashing WARNING banner.
//
// Pressure never sleeps: a floor on live hostiles pulls fresh
// formations in the moment the arena thins out, two ambush rings
// per wave close around the ship mid-fight, and once the budget is
// spent the surviving stragglers hunt faster instead of wandering —
// so high waves keep their teeth from first spawn to last kill
// without a quiet gap longer than a breath.

import { TAU, ARENA_W, ARENA_H, clamp } from './vec.js';
import { spawnEnemy, spawnSnake, enemyCount } from './enemies.js';

export function isBossWave(wave) {
  return wave % 5 === 0;
}

// Which enemy types may appear at a given wave, with weights.
// Waves 1–2 are a gentle on-ramp (chasers, then a few weavers); the
// shatterer and lancer join from wave 4 so the first draft (after
// wave 2) is already in hand when the new threats arrive.
function compositionFor(wave) {
  const table = [
    ['chaser', 30],
    ['weaver', wave >= 2 ? (wave === 2 ? 7 : 16) : 0],
    ['splitter', wave >= 3 ? 10 : 0],
    ['shooter', wave >= 3 ? 9 : 0],
    ['dasher', wave >= 4 ? 9 : 0],
    ['lancer', wave >= 4 ? 7 : 0],
    ['shatterer', wave >= 4 ? 6 : 0],
    ['orbiter', wave >= 6 ? 8 : 0],
    ['mine', wave >= 6 ? 5 : 0],
    ['carrier', wave >= 7 ? 4 : 0],
  ];
  return table.filter(([, w]) => w > 0);
}

function pickType(G) {
  return G.rng.weighted(compositionFor(G.wave));
}

// Total bodies budgeted for a wave (formations spend from this pool).
// The first two waves are deliberately light so a new pilot learns
// movement, aim and geom routing before the arena fills up.
export function waveBudget(wave) {
  if (wave === 1) return 9;
  if (wave === 2) return 15;
  return Math.round(10 + wave * 4.6 + Math.pow(wave, 1.38));
}

// Concurrent-enemy ceiling so the arena stays playable, not a slideshow.
export function concurrencyCap(wave) {
  if (wave === 1) return 6;
  if (wave === 2) return 9;
  return Math.min(64, 16 + wave * 4);
}

// Pressure floor: while budget remains, the director refuses to let
// live hostiles sag below this count — a thinning arena pulls the
// next formation in immediately instead of waiting out the cadence
// timer, which is what used to open quiet gaps between waves of
// spawns at high wave numbers.
export function pressureFloor(wave) {
  if (wave <= 2) return 3;
  return Math.min(18, 5 + Math.floor(wave * 0.9));
}

// Ambush ring size: fast bodies closing from every side at once.
export function ambushSize(wave) {
  return Math.min(12, 5 + Math.floor(wave * 0.6));
}

// Mid-wave events, scheduled once per qualifying wave:
//   GEOM RUSH    (waves 4, 9, 14, …) — geom rain, double chain gain,
//                frozen chain decay: a pure scoring window.
//   VORTEX SURGE (waves 7, 12, 17, …) — a gravity well knots hostiles
//                and geoms into a swirling target for 10 seconds.
export function eventForWave(wave) {
  if (wave % 5 === 4) return 'rush';
  if (wave >= 7 && wave % 5 === 2) return 'surge';
  return null;
}

// --- formations -----------------------------------------------------------
// Each formation enqueues spawn orders {delay, type, x, y} into the
// director queue; delays stagger materialisation so shapes read clearly.

function formationRing(G, queue, count) {
  const p = G.player;
  const radius = G.rng.range(240, 330);
  const offset = G.rng.angle();
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * TAU;
    queue.push({
      delay: i * 0.06,
      type: pickType(G),
      x: clamp(p.x + Math.cos(a) * radius, 30, ARENA_W - 30),
      y: clamp(p.y + Math.sin(a) * radius, 30, ARENA_H - 30),
    });
  }
}

function formationWall(G, queue, count) {
  const side = G.rng.int(0, 3); // 0 top, 1 right, 2 bottom, 3 left
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    let x;
    let y;
    if (side === 0) { x = 80 + t * (ARENA_W - 160); y = 46; }
    else if (side === 2) { x = 80 + t * (ARENA_W - 160); y = ARENA_H - 46; }
    else if (side === 1) { x = ARENA_W - 46; y = 80 + t * (ARENA_H - 160); }
    else { x = 46; y = 80 + t * (ARENA_H - 160); }
    queue.push({ delay: i * 0.05, type: pickType(G), x, y });
  }
}

function formationSpiral(G, queue, count) {
  const cx = ARENA_W / 2 + G.rng.range(-160, 160);
  const cy = ARENA_H / 2 + G.rng.range(-110, 110);
  const start = G.rng.angle();
  for (let i = 0; i < count; i++) {
    const a = start + i * 0.55;
    const r = 40 + i * 13;
    queue.push({
      delay: i * 0.09,
      type: pickType(G),
      x: clamp(cx + Math.cos(a) * r, 30, ARENA_W - 30),
      y: clamp(cy + Math.sin(a) * r, 30, ARENA_H - 30),
    });
  }
}

function formationPincers(G, queue, count) {
  const perSide = Math.ceil(count / 2);
  for (let i = 0; i < perSide; i++) {
    const y = 90 + (i / Math.max(1, perSide - 1)) * (ARENA_H - 180);
    queue.push({ delay: i * 0.07, type: pickType(G), x: 44, y });
    queue.push({ delay: i * 0.07 + 0.03, type: pickType(G), x: ARENA_W - 44, y: ARENA_H - y });
  }
}

function formationRain(G, queue, count) {
  for (let i = 0; i < count; i++) {
    queue.push({
      delay: i * 0.14,
      type: pickType(G),
      x: G.rng.range(50, ARENA_W - 50),
      y: G.rng.range(36, 90),
    });
  }
}

function formationCorners(G, queue, count) {
  const corners = [[60, 60], [ARENA_W - 60, 60], [60, ARENA_H - 60], [ARENA_W - 60, ARENA_H - 60]];
  for (let i = 0; i < count; i++) {
    const c = corners[i % 4];
    queue.push({
      delay: Math.floor(i / 4) * 0.16,
      type: pickType(G),
      x: c[0] + G.rng.range(-26, 26),
      y: c[1] + G.rng.range(-26, 26),
    });
  }
}

const FORMATIONS = [formationRing, formationWall, formationSpiral, formationPincers, formationRain, formationCorners];

// --- director -------------------------------------------------------------

export class WaveDirector {
  constructor() {
    this.queue = [];
    this.budgetLeft = 0;
    this.budgetTotal = 0;
    this.formationTimer = 0;
    this.pressureTimer = 0;  // cadence for the pressure-floor check
    this.ambushesLeft = 0;   // mid-wave ambush rings still owed
    this.active = false;
    this.eventTimer = -1;   // counts down to the mid-wave event
    this.eventKind = null;
  }

  startWave(G, wave) {
    this.queue = [];
    this.budgetTotal = isBossWave(wave) ? 0 : waveBudget(wave);
    this.budgetLeft = this.budgetTotal;
    this.formationTimer = wave <= 2 ? 1.2 : 0.4;
    this.pressureTimer = 0.5;
    // Two ambush rings per real wave from wave 3, fired as the
    // budget crosses its third and two-thirds marks — the fight
    // re-tightens exactly when a strong pilot starts thinning it.
    this.ambushesLeft = wave >= 3 && !isBossWave(wave) ? 2 : 0;
    this.active = true;
    this.eventKind = isBossWave(wave) ? null : eventForWave(wave);
    this.eventTimer = this.eventKind ? 11 : -1;
    // Snakes join from wave 6 as a special set-piece.
    if (wave >= 6 && !isBossWave(wave)) {
      const snakes = wave >= 11 ? 2 : 1;
      for (let i = 0; i < snakes; i++) {
        this.queue.push({
          delay: 2.5 + i * 4,
          type: 'snake',
          x: G.rng.range(120, ARENA_W - 120),
          y: 60,
          snakeLength: 6 + Math.min(5, Math.floor(wave / 3)),
        });
      }
    }
    // A carrier set-piece anchors late waves.
    if (wave >= 9 && !isBossWave(wave)) {
      this.queue.push({
        delay: 6,
        type: 'carrier',
        x: G.rng.range(180, ARENA_W - 180),
        y: 90,
      });
    }
    // Mines seed the arena from wave 6 onward.
    if (wave >= 6 && !isBossWave(wave)) {
      const mines = Math.min(4, 1 + Math.floor(wave / 4));
      for (let i = 0; i < mines; i++) {
        this.queue.push({
          delay: 1 + i * 1.3,
          type: 'mine',
          x: G.rng.range(140, ARENA_W - 140),
          y: G.rng.range(120, ARENA_H - 160),
        });
      }
    }
    // Set-pieces guarantee the new archetypes are met on schedule:
    // a shatterer anchors wave 4+, lancers take the flanks from 5+.
    if (wave >= 4 && !isBossWave(wave)) {
      this.queue.push({
        delay: 5,
        type: 'shatterer',
        x: G.rng.range(220, ARENA_W - 220),
        y: 80,
      });
    }
    if (wave >= 5 && !isBossWave(wave)) {
      const lancers = wave >= 11 ? 2 : 1;
      for (let i = 0; i < lancers; i++) {
        this.queue.push({
          delay: 4 + i * 5,
          type: 'lancer',
          x: i % 2 === 0 ? 70 : ARENA_W - 70,
          y: G.rng.range(140, ARENA_H - 140),
        });
      }
    }
  }

  remaining(G) {
    return this.queue.length + this.budgetLeft + enemyCount(G);
  }

  // One ambush: a ring of fast hunters materialises around the
  // ship with a warning sting and a floater, close enough to demand
  // an immediate answer but outside instant-contact range. The
  // bodies are extra pressure — they do not spend wave budget —
  // and their spawn-in rings telegraph every arrival point.
  fireAmbush(G) {
    const p = G.player;
    const count = ambushSize(G.wave);
    const radius = G.rng.range(295, 355);
    const offset = G.rng.angle();
    const kinds = G.wave >= 5
      ? ['chaser', 'mini', 'dasher', 'chaser', 'mini', 'weaver']
      : ['chaser', 'mini', 'chaser', 'weaver'];
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * TAU + G.rng.range(-0.08, 0.08);
      const x = clamp(p.x + Math.cos(a) * radius, 34, ARENA_W - 34);
      const y = clamp(p.y + Math.sin(a) * radius, 34, ARENA_H - 34);
      const e = spawnEnemy(G, kinds[i % kinds.length], x, y);
      e.spawnIn = 0.6; // a beat longer than usual: the ring reads first
      G.particles.shockwave(x, y, '#ff3860', 44, 0.4, 2);
    }
    G.particles.floater(p.x, p.y - 52, '⚠ AMBUSH ⚠', '#ff3860', 24);
    G.particles.shockwave(p.x, p.y, '#ff3860', radius, 0.55, 3);
    G.audio.ambush();
    G.shake = Math.max(G.shake, 3);
  }

  update(G, dt) {
    if (!this.active) return;
    // Release queued spawns whose delay has elapsed.
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const order = this.queue[i];
      order.delay -= dt;
      if (order.delay <= 0) {
        if (order.type === 'snake') spawnSnake(G, order.x, order.y, order.snakeLength || 7);
        else spawnEnemy(G, order.type, order.x, order.y);
        this.queue.splice(i, 1);
      }
    }
    // Ambush triggers: budget spent past the 1/3 and 2/3 marks,
    // while the arena still has room to read the ring.
    if (this.ambushesLeft > 0 && this.budgetTotal > 0 && G.player.alive) {
      const spentFrac = 1 - this.budgetLeft / this.budgetTotal;
      const marks = this.ambushesLeft === 2 ? 0.34 : 0.68;
      if (spentFrac >= marks && enemyCount(G) < concurrencyCap(G.wave) - 4) {
        this.ambushesLeft--;
        this.fireAmbush(G);
      }
    }
    // Pressure floor: twice a second, if the live count has sagged
    // under the floor and budget remains, pull the next formation
    // in now — no waiting out the cadence while the arena empties.
    this.pressureTimer -= dt;
    if (this.pressureTimer <= 0) {
      this.pressureTimer = 0.5;
      if (this.budgetLeft > 0 && enemyCount(G) + this.queue.length < pressureFloor(G.wave)) {
        this.formationTimer = Math.min(this.formationTimer, 0);
      }
    }
    // Spend budget on fresh formations while the arena has room.
    this.formationTimer -= dt;
    if (this.budgetLeft > 0 && this.formationTimer <= 0) {
      const alive = enemyCount(G) + this.queue.length;
      if (alive < concurrencyCap(G.wave)) {
        // Formation size respects the room left under the cap
        // (plus a small allowance so shapes stay whole): queued
        // bodies all materialise, so an uncapped formation would
        // overshoot the ceiling by its full size.
        const room = concurrencyCap(G.wave) - alive;
        const wanted = G.wave <= 2
          ? G.rng.int(3, 5)
          : G.rng.int(7, 12) + Math.floor(G.wave * 0.8);
        const size = Math.min(this.budgetLeft, wanted, Math.max(4, room + 4));
        const formation = G.rng.pick(FORMATIONS);
        formation(G, this.queue, size);
        this.budgetLeft -= size;
        this.formationTimer = G.wave <= 2 ? G.rng.range(3.2, 4.6) : G.rng.range(1.9, 3.0);
      } else {
        this.formationTimer = 0.6;
      }
    }
    // Tail hunt: budget spent, queue empty, a handful of stragglers
    // left — they converge on the ship faster so the wave ends in a
    // fight, not a scavenger hunt across an empty arena.
    G.tailHunt = this.budgetLeft <= 0 && this.queue.length === 0
      && enemyCount(G) > 0 && enemyCount(G) <= 6;
    // Fire the scheduled mid-wave event once the fight is underway.
    if (this.eventTimer > 0) {
      this.eventTimer -= dt;
      if (this.eventTimer <= 0 && G.startEvent) G.startEvent(this.eventKind);
    }
  }

  isCleared(G) {
    return this.active && this.budgetLeft <= 0 && this.queue.length === 0 && enemyCount(G) === 0 && !G.boss;
  }
}

// Direct formation spawn used by the screenshot staging to build a dense
// battlefield instantly (bypasses budget pacing).
export function stageFormation(G, kind, count) {
  const queue = [];
  const map = {
    ring: formationRing,
    wall: formationWall,
    spiral: formationSpiral,
    pincers: formationPincers,
    rain: formationRain,
    corners: formationCorners,
  };
  (map[kind] || formationRing)(G, queue, count);
  for (const order of queue) {
    const e = spawnEnemy(G, order.type, order.x, order.y);
    e.spawnIn = 0;
  }
  return queue.length;
}
