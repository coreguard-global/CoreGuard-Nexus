import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Generate a synthetic EGX 30-like daily series.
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

const SEED = 20261209;
const SESSIONS = 250;
const END_DATE = '2026-12-08';
const STRESS_START = 150;
const STRESS_LENGTH = 30;
const STRESS_VOL_MULTIPLIER = 2.5;
const STRESS_DRIFT_PER_SESSION = -0.002;
const ANNUAL_DRIFT = 0.22;
const TRADING_DAYS_PER_YEAR = 252;

/** Published year-on-year change of the EGX 30 on 2026-12-08 (Trading Economics). */
const PUBLISHED_YEAR_CHANGE = 0.2215;

type Bar = { date: string; close: number };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function readAnchors(): Bar[] {
  const lines = readFileSync(ANCHORS_PATH, 'utf8').trim().split('\n');
  const bars: Bar[] = [];
  for (const line of lines.slice(1)) {
    const [date, close] = line.split(',');
    if (!date || !close) continue;
    bars.push({ date, close: Number(close) });
  }
  return bars.sort((a, b) => a.date.localeCompare(b.date));
}

function dailyVolatility(bars: Bar[]): number {
  const returns: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const previous = bars[i - 1];
    const current = bars[i];
    if (!previous || !current) continue;
    returns.push(Math.log(current.close / previous.close));
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance =
    returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance);
}

function tradingDays(count: number, endIso: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${endIso}T00:00:00Z`);
  while (days.length < count) {
    const dayOfWeek = cursor.getUTCDay();
    if (dayOfWeek >= 0 && dayOfWeek <= 4) {
      days.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return days.reverse();
}

function maxDrawdown(values: number[]): number {
  let peak = values[0] ?? 0;
  let worst = 0;
  for (const value of values) {
    if (value > peak) peak = value;
    const drawdown = (value - peak) / peak;
    if (drawdown < worst) worst = drawdown;
  }
  return worst;
}

function main(): void {
  const anchors = readAnchors();
  const lastAnchor = anchors[anchors.length - 1];
  if (!lastAnchor) throw new Error('anchor table is empty');

  const sigma = dailyVolatility(anchors);
  const rand = mulberry32(SEED);
  const dates = tradingDays(SESSIONS, END_DATE);

  const startLevel = Math.round((lastAnchor.close / (1 + PUBLISHED_YEAR_CHANGE)) * 100) / 100;

  const returns: number[] = [];
  for (let i = 1; i < SESSIONS; i += 1) {
    const inStress = i >= STRESS_START && i < STRESS_START + STRESS_LENGTH;
    const vol = inStress ? sigma * STRESS_VOL_MULTIPLIER : sigma;
    const drift = inStress ? STRESS_DRIFT_PER_SESSION : ANNUAL_DRIFT / TRADING_DAYS_PER_YEAR;
    returns.push(drift - (vol * vol) / 2 + vol * gaussian(rand));
  }

  // Pin both ends: the first close is the derived year-start level, the last close
  // is the official EGX 30 close. The correction is a constant drift shift, so the
  // shape and the volatility of the path stay as generated.
  const rawTotal = returns.reduce((sum, value) => sum + value, 0);
  const targetTotal = Math.log(lastAnchor.close / startLevel);
  const correction = (targetTotal - rawTotal) / returns.length;

  const closes: number[] = [startLevel];
  for (const value of returns) {
    const previous = closes[closes.length - 1] ?? startLevel;
    closes.push(Math.round(previous * Math.exp(value + correction) * 100) / 100);
  }
  closes[closes.length - 1] = lastAnchor.close;

  const rows = dates.map((date, index) => `${date},${(closes[index] ?? 0).toFixed(2)},synthetic`);
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `date,close_egp,label\n${rows.join('\n')}\n`, 'utf8');

  const summary = {
    file: 'data/egx30-synthetic-daily.csv',
    label: 'synthetic',
    seed: SEED,
    sessions: SESSIONS,
    firstDate: dates[0],
    lastDate: dates[dates.length - 1],
    firstClose: closes[0],
    lastClose: closes[closes.length - 1],
    startLevelDerivedFrom: `real close / (1 + ${PUBLISHED_YEAR_CHANGE})`,
    pinnedToRealClose: lastAnchor.close,
    anchorSessions: anchors.length,
    anchorDailyVol: Number(sigma.toFixed(6)),
    annualisedVol: Number((sigma * Math.sqrt(TRADING_DAYS_PER_YEAR)).toFixed(4)),
    maxDrawdown: Number(maxDrawdown(closes).toFixed(4)),
  };
  console.log(JSON.stringify(summary, null, 2));
}

main();
