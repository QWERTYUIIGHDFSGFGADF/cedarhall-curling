// Cedarhall Curling — make.fun entry hand-in program (Node 22, standard library only).
// Deterministically copies static game/ files and real browser screenshots/ to /output
// (or MAKEFUN_OUTPUT_DIR locally) and writes /output/dossier.json via vendor/makefun-game.ts.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const PROJECT_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Official best-curling-game-20261228-2125 gate caps matching the server scorer.
const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144,
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryAssets(sourceRoot: string, targetRoot: string): void {
  const gameSrc = join(sourceRoot, 'game');
  const shotsSrc = join(sourceRoot, 'screenshots');
  const gameDst = join(targetRoot, 'game');
  const shotsDst = join(targetRoot, 'screenshots');

  mkdirSync(targetRoot, { recursive: true });

  // Clean destination folders first when reusing a local output folder so repeated runs stay identical.
  if (existsSync(gameDst)) rmSync(gameDst, { recursive: true, force: true });
  if (existsSync(shotsDst)) rmSync(shotsDst, { recursive: true, force: true });

  cpSync(gameSrc, gameDst, { recursive: true });
  mkdirSync(shotsDst, { recursive: true });
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsDst, { recursive: true });
  }
}

function handInCedarhallCurling(): void {
  copyEntryAssets(PROJECT_ROOT, OUTPUT_DIR);

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, GATE_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
  } catch (err) {
    if (err instanceof DossierError) {
      const capTag = err.limit ? ` [limit: ${err.limit}]` : '';
      console.error(`Cedarhall Curling hand-in refused${capTag}: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

handInCedarhallCurling();
