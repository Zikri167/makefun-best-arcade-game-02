// main.ts — deterministic build harness for NEON VORTEX III — VORTEX PROTOCOL.
//
// Validates the platform caps (index.html size, game/ entry and byte
// totals, screenshot count and sizes), copies game/ and screenshots/
// into the output directory (MAKEFUN_OUTPUT_DIR, default /output), and
// writes dossier.json produced by the vendored dossier builder. The
// build path is fully deterministic: no clock reads, no unseeded
// randomness, no subprocesses and no network — two runs over the same
// tree produce byte-identical dossiers.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const INDEX_HTML_MAX_BYTES = 1024 * 1024;
const SCREENSHOT_MIN = 3;
const SCREENSHOT_MAX_BYTES = 262144;

const repoRoot = dirname(fileURLToPath(import.meta.url));
const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

function fail(message: string): never {
  throw new DossierError(message);
}

// Recursively list every entry (files and directories) under a root,
// returned as sorted POSIX-style relative paths for stable ordering.
function listEntries(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    const names = readdirSync(dir).sort();
    for (const name of names) {
      const rel = prefix ? prefix + '/' + name : name;
      const full = join(dir, name);
      out.push(rel);
      if (statSync(full).isDirectory()) walk(full, rel);
    }
  };
  walk(root, '');
  return out;
}

function validateCaps(): void {
  const indexPath = join(gameDir, 'index.html');
  if (!existsSync(indexPath)) fail('game/index.html is missing');
  const indexBytes = statSync(indexPath).size;
  if (indexBytes > INDEX_HTML_MAX_BYTES) {
    fail('game/index.html is ' + indexBytes + ' bytes, over the 1 MiB cap');
  }

  const entries = listEntries(gameDir);
  if (entries.length > (CAPS.game_max_files ?? 993)) {
    fail('game/ holds ' + entries.length + ' entries, over the cap');
  }
  let totalBytes = 0;
  for (const rel of entries) {
    const full = join(gameDir, rel);
    if (statSync(full).isFile()) totalBytes += statSync(full).size;
    if (Buffer.byteLength(rel, 'utf8') > (CAPS.game_path_max_bytes ?? 1000)) {
      fail('game path too long: ' + rel);
    }
  }
  if (totalBytes > (CAPS.game_max_bytes ?? 50331648)) {
    fail('game/ totals ' + totalBytes + ' bytes, over the 48 MiB cap');
  }

  if (!existsSync(shotsDir)) fail('screenshots/ is missing');
  const shots = readdirSync(shotsDir).filter((n) => statSync(join(shotsDir, n)).isFile()).sort();
  if (shots.length < SCREENSHOT_MIN || shots.length > (CAPS.screenshots?.max ?? 4)) {
    fail('screenshots/ must hold 3–4 files, found ' + shots.length);
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > SCREENSHOT_MAX_BYTES) {
      fail('screenshot ' + name + ' is ' + size + ' bytes, over the 256 KiB cap');
    }
    if (size === 0) fail('screenshot ' + name + ' is empty');
  }
}

// Copy a directory tree byte-for-byte, creating directories as needed.
// Traversal order is sorted so the copy is reproducible run to run.
function copyTree(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  const names = readdirSync(src).sort();
  for (const name of names) {
    const from = join(src, name);
    const to = join(dst, name);
    if (statSync(from).isDirectory()) copyTree(from, to);
    else copyFileSync(from, to);
  }
}

function main(): void {
  validateCaps();

  // Build the dossier from the repository tree first; the builder itself
  // re-validates every cap and throws DossierError on any violation.
  const dossier = buildDossier(repoRoot, CAPS);
  if (dossier.length === 0) fail('dossier builder returned no bytes');

  mkdirSync(outputDir, { recursive: true });
  copyTree(gameDir, join(outputDir, 'game'));
  copyTree(shotsDir, join(outputDir, 'screenshots'));
  writeFileSync(join(outputDir, 'dossier.json'), dossier);

  // Sanity: the written dossier must round-trip as JSON.
  const written = readFileSync(join(outputDir, 'dossier.json'));
  JSON.parse(written.toString('utf8'));

  // Deterministic build summary (counts only — never timestamps).
  const gameEntries = listEntries(gameDir).length;
  const shotCount = readdirSync(shotsDir).filter((n) => statSync(join(shotsDir, n)).isFile()).length;
  console.log('dossier written: ' + dossier.length + ' bytes, ' + gameEntries + ' game entries, ' + shotCount + ' screenshots');
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error('build failed: ' + err.message);
  } else {
    console.error('build failed: ' + (err instanceof Error ? err.message : String(err)));
  }
  process.exit(1);
}
