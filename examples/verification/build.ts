/**
 * Builds the two sample files that depend on code: the issued passport and the
 * decision the engine proposes. Run `npm run example:verdict:build` once after
 * a change to the intent or the engine, then commit the output.
 *
 * The drawdown is measured from the synthetic EGX series in `data/`, not typed
 * in by hand.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPassport, type PassportInput } from '@nexus/intent';
import { allocate, type PortfolioIntent } from '@nexus/portfolio';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const ISSUED_AT = new Date('2026-12-10T09:00:00.000Z');
const PORTFOLIO_VALUE_EGP = 250_000;

/** The deepest fall from a peak in the series, as a positive share. */
function maxDrawdown(closes: number[]): number {
  let peak = closes[0] ?? 0;
  let worst = 0;
  for (const close of closes) {
    if (close > peak) peak = close;
    if (peak > 0) worst = Math.max(worst, (peak - close) / peak);
  }
  return worst;
}

const csv = readFileSync(join(ROOT, 'data', 'egx30-synthetic-daily.csv'), 'utf8');
const closes = csv
  .split('\n')
  .slice(1)
  .map((line) => Number(line.split(',')[1]))
  .filter((value) => Number.isFinite(value));

if (closes.length === 0) {
  throw new Error('no closes in data/egx30-synthetic-daily.csv; run `npm run data:egx` first');
}

const input = JSON.parse(readFileSync(join(HERE, 'intent.json'), 'utf8')) as PassportInput;
const passport = createPassport(input, { issuedAt: ISSUED_AT, ttlDays: 365 });

const intent: PortfolioIntent = {
  currency: passport.intent.currency,
  horizonYears: passport.intent.horizonYears,
  maxDrawdownTolerance: passport.intent.maxDrawdownTolerance,
  constraints: passport.constraints,
};

const decision = allocate({
  intent,
  portfolioValueEgp: PORTFOLIO_VALUE_EGP,
  equityDrawdown: {
    atFullEquity: maxDrawdown(closes),
    source: 'data/egx30-synthetic-daily.csv',
  },
  decidedAt: '2026-12-10T09:00:00.000Z',
  decisionId: 'decision-001',
});

writeFileSync(join(HERE, 'passport.json'), `${JSON.stringify(passport, null, 2)}\n`);
writeFileSync(join(HERE, 'decision.json'), `${JSON.stringify(decision, null, 2)}\n`);

// Keep the two files in the repository style, so a rebuild is a no-op in git.
try {
  const biome = join(ROOT, 'node_modules', '.bin', 'biome');
  execFileSync(biome, ['format', '--write', 'passport.json', 'decision.json'], {
    cwd: HERE,
    stdio: 'ignore',
  });
} catch {
  console.log('biome did not run; run `npm run format` before you commit');
}

console.log('wrote examples/verification/passport.json');
console.log('wrote examples/verification/decision.json');
console.log(`measured EGX 30 drawdown ${(maxDrawdown(closes) * 100).toFixed(2)}%`);
