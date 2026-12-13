/**
 * EGX 30 helpers. Pure functions only: no file reads, no file writes.
 * The command-line wrapper lives in generate-egx30.ts.
 */

export type Bar = { date: string; close: number };
export type AnchorRow = Bar & { source: string; retrieved: string };
export type SeriesRow = { date: string; close: number; label: 'synthetic' };

export const OFFICIAL_LAST_DATE = '2026-12-08';
export const OFFICIAL_LAST_CLOSE = 51230.14;
/** Published year-on-year change of the EGX 30 on 2026-12-08 (Trading Economics). */
export const PUBLISHED_YEAR_CHANGE = 0.2215;
export const SEED = 20261209;
export const SESSIONS = 250;
export const STRESS_START = 150;
export const STRESS_LENGTH = 30;
export const STRESS_VOL_MULTIPLIER = 2.5;
export const STRESS_DRIFT_PER_SESSION = -0.002;
export const ANNUAL_DRIFT = 0.22;
export const TRADING_DAYS_PER_YEAR = 252;

export type GenerateOptions = {
  seed?: number;
  sessions?: number;
  endDate?: string;
  publishedYearChange?: number;
};

export type SeriesSummary = {
  seed: number;
  sessions: number;
  firstDate: string;
  lastDate: string;
  firstClose: number;
  lastClose: number;
  anchorSessions: number;
  anchorDailyVol: number;
  annualisedVol: number;
  maxDrawdown: number;
};

export function parseAnchors(csv: string): AnchorRow[] {
  const lines = csv.trim().split('\n');
  const rows: AnchorRow[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (line.trim() === '') continue;
    const cells = line.split(',');
    const [date, close, source, retrieved] = cells;
    // A malformed row is a data error, not a row to skip silently: the
    // anchors calibrate everything downstream, so a bad line stops the run.
    if (cells.length !== 4 || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error(`anchor line ${index + 1}: bad date or column count`);
    }
    const value = Number(close);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`anchor line ${index + 1}: bad close ${close ?? ''}`);
    }
    rows.push({ date, close: value, source: source ?? '', retrieved: retrieved ?? '' });
  }
  return rows.sort((left, right) => left.date.localeCompare(right.date));
}

export function dailyVolatility(bars: Bar[]): number {
  const returns: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const previous = bars[index - 1];
    const current = bars[index];
    if (!previous || !current) continue;
    returns.push(Math.log(current.close / previous.close));
  }
  if (returns.length < 2) return 0;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance =
    returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance);
}

/** Sunday to Thursday, the EGX week. Holidays are not modelled. */
export function tradingDays(count: number, endIso: string): string[] {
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

export function maxDrawdown(values: number[]): number {
  let peak = values[0] ?? 0;
  let worst = 0;
  for (const value of values) {
    if (value > peak) peak = value;
    const drawdown = (value - peak) / peak;
    if (drawdown < worst) worst = drawdown;
  }
  return worst;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Build the synthetic series. Both ends are pinned: the last close is the
 * official close, the first close is the official close divided by the
 * published year-on-year change. The correction is a constant drift shift, so
 * the shape and the volatility of the path stay as generated.
 */
export function generateSeries(
  anchors: Bar[],
  options: GenerateOptions = {},
): { rows: SeriesRow[]; summary: SeriesSummary } {
  const seed = options.seed ?? SEED;
  const sessions = options.sessions ?? SESSIONS;
  const endDate = options.endDate ?? OFFICIAL_LAST_DATE;
  const publishedYearChange = options.publishedYearChange ?? PUBLISHED_YEAR_CHANGE;

  const lastAnchor = anchors[anchors.length - 1];
  if (!lastAnchor) throw new Error('anchor table is empty');

  const sigma = dailyVolatility(anchors);
  const rand = mulberry32(seed);
  const dates = tradingDays(sessions, endDate);
  const startLevel = Math.round((lastAnchor.close / (1 + publishedYearChange)) * 100) / 100;

  const returns: number[] = [];
  for (let index = 1; index < sessions; index += 1) {
    const inStress = index >= STRESS_START && index < STRESS_START + STRESS_LENGTH;
    const vol = inStress ? sigma * STRESS_VOL_MULTIPLIER : sigma;
    const drift = inStress ? STRESS_DRIFT_PER_SESSION : ANNUAL_DRIFT / TRADING_DAYS_PER_YEAR;
    returns.push(drift - (vol * vol) / 2 + vol * gaussian(rand));
  }

  const rawTotal = returns.reduce((sum, value) => sum + value, 0);
  const targetTotal = Math.log(lastAnchor.close / startLevel);
  const correction = (targetTotal - rawTotal) / returns.length;

  const closes: number[] = [startLevel];
  for (const value of returns) {
    const previous = closes[closes.length - 1] ?? startLevel;
    closes.push(Math.round(previous * Math.exp(value + correction) * 100) / 100);
  }
  closes[closes.length - 1] = lastAnchor.close;

  const rows: SeriesRow[] = dates.map((date, index) => ({
    date,
    close: closes[index] ?? 0,
    label: 'synthetic',
  }));

  return {
    rows,
    summary: {
      seed,
      sessions,
      firstDate: dates[0] ?? '',
      lastDate: dates[dates.length - 1] ?? '',
      firstClose: closes[0] ?? 0,
      lastClose: closes[closes.length - 1] ?? 0,
      anchorSessions: anchors.length,
      anchorDailyVol: Number(sigma.toFixed(6)),
      annualisedVol: Number((sigma * Math.sqrt(TRADING_DAYS_PER_YEAR)).toFixed(4)),
      maxDrawdown: Number(maxDrawdown(closes).toFixed(4)),
    },
  };
}

export function toCsv(rows: SeriesRow[]): string {
  const body = rows.map((row) => `${row.date},${row.close.toFixed(2)},${row.label}`);
  return `date,close_egp,label\n${body.join('\n')}\n`;
}
