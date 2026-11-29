// Tumbleworks — physics sandbox entry for make.fun (Node 22, stdlib only).
//
// This program hands the game in: it copies this repository's game/ and
// screenshots/ into the output directory and writes /output/dossier.json
// with buildDossier from the vendored make.fun library. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier written:', join(out, 'dossier.json'));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('dossier refused:');
  console.error(reportRefusals(out, err));
  process.exitCode = 1;
}

// Walk the output tree and list every cap the dossier would refuse on, so a
// local run prints all of them instead of stopping at the first.
function reportRefusals(dir, firstErr) {
  const lines = [`${firstErr.limit ?? 'dossier'}: ${firstErr.message}`];
  const shots = join(dir, 'screenshots');
  if (existsSync(shots)) {
    for (const name of readdirSync(shots)) {
      const p = join(shots, name);
      if (!statSync(p).isFile()) continue;
      const bytes = statSync(p).size;
      if (bytes > caps.screenshots.max_bytes) lines.push(`${name}: ${bytes} bytes, over the 256 KiB screenshot cap`);
      const head = readFileSync(p).subarray(0, 8);
      const isPng = head[0] === 0x89 && head[1] === 0x50;
      const isJpg = head[0] === 0xff && head[1] === 0xd8;
      if (!isPng && !isJpg) lines.push(`${name}: not a PNG or JPEG`);
    }
  }
  return lines.join('\n');
}
