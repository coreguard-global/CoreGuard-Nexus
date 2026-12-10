import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './repo';

/**
 * The market facts the demo screens show. The fall is measured from the
 * synthetic EGX 30-like series in `data/`, at render time. The screens do not
 * hold a copy of the number: change the file and the screens change with it.
 */

export type MarketFall = {
  atFullEquity: number;
  source: string;
  sessions: number;
  firstDate: string;
  lastDate: string;
  peakDate: string;
  troughDate: string;
};

/** The series file, found from wherever the build starts. Resolved on call. */
function seriesPath(): string {
  return join(repoRoot(), 'data', 'egx30-synthetic-daily.csv');
}

/** Peak-to-trough fall of the close series, as a positive share. */
export function readMarketFall(): MarketFall {
  const rows = readFileSync(seriesPath(), 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [date = '', close = '0'] = line.split(',');
      return { date, close: Number(close) };
    })
    .filter((row) => Number.isFinite(row.close) && row.close > 0);

  let peak = rows[0];
  let trough = rows[0];
  let worst = 0;
  for (const row of rows) {
    if (!peak || !trough) break;
    if (row.close > peak.close) peak = row;
    const fall = 1 - row.close / peak.close;
    if (fall > worst) {
      worst = fall;
      trough = row;
    }
  }

  const first = rows[0];
  const last = rows[rows.length - 1];
  return {
    atFullEquity: Math.round(worst * 10_000) / 10_000,
    source: 'data/egx30-synthetic-daily.csv',
    sessions: rows.length,
    firstDate: first?.date ?? '',
    lastDate: last?.date ?? '',
    peakDate: peak?.date ?? '',
    troughDate: trough?.date ?? '',
  };
}
