// rng.js — deterministic seeded random number generation.
//
// Every random decision flows through one seeded mulberry32
// generator so staged screenshot scenes are perfectly
// reproducible: the same seed always produces the same battle.

export class Rng {
  constructor(seed) {
    // mulberry32 keeps a single 32-bit state word.
    this.state = (Number(seed) >>> 0) || 0x9e3779b9;
  }

  // Advance the generator and return a float in [0, 1).
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Float in [min, max).
  range(min, max) {
    return min + this.next() * (max - min);
  }

  // Integer in [min, max] inclusive.
  int(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  // True with probability p (0..1).
  chance(p) {
    return this.next() < p;
  }

  // Uniformly pick one element from a non-empty array.
  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }

  // Weighted pick: entries are [value, weight] pairs.
  weighted(entries) {
    let total = 0;
    for (const [, w] of entries) total += w;
    let roll = this.next() * total;
    for (const [value, w] of entries) {
      roll -= w;
      if (roll <= 0) return value;
    }
    return entries[entries.length - 1][0];
  }

  // Random angle in radians, [0, 2π).
  angle() {
    return this.next() * Math.PI * 2;
  }

  // Random sign, -1 or +1.
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }

  // A point uniformly distributed inside a disc of the given radius.
  discPoint(radius) {
    const a = this.angle();
    const r = radius * Math.sqrt(this.next());
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }

  // Derive an independent child generator.
  fork() {
    return new Rng((this.next() * 4294967296) >>> 0);
  }

  // Shuffle a copy of the array (Fisher–Yates) and return it.
  shuffled(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}

// Turn a string (e.g. ?seed=) into a 32-bit seed via FNV-1a.
export function seedFromString(text) {
  let hash = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
