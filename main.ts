// Redline Apex GP — hand-in program.
// Copies the static game (game/) and its screenshots (screenshots/) into the output
// directory and writes dossier.json with the kit's buildDossier. Node 22 standard library only.
// Every step walks directories in sorted order so two runs write identical bytes.

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Gate limits for this bounty, passed to buildDossier so it refuses what the gate would refuse. */
const DOSSIER_CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

const SCREENSHOT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.(png|jpe?g)$/i;

/** Byte order comparison, identical on every machine and locale. */
function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Recursively copies regular files and directories from `src` into `dest`, in sorted order. */
function copyTree(src: string, dest: string): number {
  mkdirSync(dest, { recursive: true });
  let copied = 0;
  for (const name of readdirSync(src).sort(byName)) {
    const from = join(src, name);
    const to = join(dest, name);
    const info = statSync(from);
    if (info.isDirectory()) copied += copyTree(from, to);
    else if (info.isFile()) {
      copyFileSync(from, to);
      copied += 1;
    }
  }
  return copied;
}

/** Copies the 3–4 screenshot images (skipping dotfiles) into `dest`. */
function copyScreenshots(src: string, dest: string): string[] {
  mkdirSync(dest, { recursive: true });
  const names = readdirSync(src)
    .filter((name) => !name.startsWith('.') && SCREENSHOT_PATTERN.test(name))
    .sort(byName);
  for (const name of names) copyFileSync(join(src, name), join(dest, name));
  return names;
}

/** Fails early, with a clear message, when the game entry page is missing or too large. */
function assertGameEntry(gameDir: string): void {
  const entry = join(gameDir, 'index.html');
  let size = -1;
  try {
    const info = statSync(entry);
    if (info.isFile()) size = info.size;
  } catch {
    size = -1;
  }
  if (size < 0) throw new Error(`missing ${entry}: the game must start at game/index.html`);
  if (size > 1024 * 1024) throw new Error(`game/index.html is ${size} bytes; the gate allows at most 1 MiB`);
}

function handIn(): void {
  const started = Date.now();
  assertGameEntry(join(REPO_ROOT, 'game'));
  mkdirSync(OUTPUT_DIR, { recursive: true });
  // Start each run from an empty game/ and screenshots/ so leftovers never change the bytes.
  rmSync(join(OUTPUT_DIR, 'game'), { recursive: true, force: true });
  rmSync(join(OUTPUT_DIR, 'screenshots'), { recursive: true, force: true });

  const gameFiles = copyTree(join(REPO_ROOT, 'game'), join(OUTPUT_DIR, 'game'));
  const shots = copyScreenshots(join(REPO_ROOT, 'screenshots'), join(OUTPUT_DIR, 'screenshots'));
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
  }

  const dossier = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier);

  const ms = Date.now() - started;
  const digest = createHash('sha256').update(dossier).digest('hex').slice(0, 16);
  process.stdout.write(
    `Redline Apex GP: ${gameFiles} game files, ${shots.length} screenshots (${shots.join(', ')}), ` +
      `dossier ${dossier.byteLength} bytes sha256:${digest}… in ${ms} ms\n`,
  );
}

handIn();
