import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSeries, parseAnchors, toCsv } from './egx30.ts';

/**
 * Write the synthetic EGX 30-like daily series.
 *
 * The path is made up. The level and the volatility are real: the last close is
 * pinned to the official EGX 30 close on 2026-12-08, and the daily volatility is
 * measured from the real anchor table in data/egx30-anchors.csv.
 *
 * Same seed, same bytes. Run: npm run data:egx
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ANCHORS_PATH = join(ROOT, 'data', 'egx30-anchors.csv');
const OUT_PATH = join(ROOT, 'data', 'egx30-synthetic-daily.csv');

function main(): void {
  const anchors = parseAnchors(readFileSync(ANCHORS_PATH, 'utf8'));
  const { rows, summary } = generateSeries(anchors);

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, toCsv(rows), 'utf8');

  console.log(
    JSON.stringify(
      {
        file: 'data/egx30-synthetic-daily.csv',
        label: 'synthetic',
        ...summary,
        startLevelDerivedFrom: 'real close / (1 + 0.2215)',
        pinnedToRealClose: anchors[anchors.length - 1]?.close,
      },
      null,
      2,
    ),
  );
}

main();
