import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  dailyVolatility,
  generateSeries,
  OFFICIAL_LAST_CLOSE,
  OFFICIAL_LAST_DATE,
  parseAnchors,
  SESSIONS,
  toCsv,
} from '../scripts/egx30';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ANCHOR_CSV = readFileSync(join(ROOT, 'data', 'egx30-anchors.csv'), 'utf8');
const anchors = parseAnchors(ANCHOR_CSV);

describe('anchor file', () => {
  it('has the expected header', () => {
    expect(ANCHOR_CSV.split('\n')[0]).toBe('date,close_egp,source,retrieved_utc');
  });

  it('has 36 rows', () => {
    expect(anchors).toHaveLength(36);
  });

  it('keeps dates strictly ascending with no duplicates', () => {
    for (let index = 1; index < anchors.length; index += 1) {
      const previous = anchors[index - 1]?.date ?? '';
      const current = anchors[index]?.date ?? '';
      expect(current > previous).toBe(true);
    }
  });

  it('gives every row a date, a positive close, an EGX source and a retrieval date', () => {
    for (const row of anchors) {
      expect(row.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isFinite(row.close)).toBe(true);
      expect(row.close).toBeGreaterThan(0);
      expect(row.source).toMatch(/^https:\/\/www\.egx\.com\.eg/);
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('ends on the official close', () => {
    const last = anchors[anchors.length - 1];
    expect(last?.date).toBe(OFFICIAL_LAST_DATE);
    expect(last?.close).toBe(OFFICIAL_LAST_CLOSE);
  });
});

describe('synthetic generator', () => {
  it('gives the same bytes for the same seed', () => {
    const first = toCsv(generateSeries(anchors).rows);
    const second = toCsv(generateSeries(anchors).rows);
    expect(second).toBe(first);
  });

  it('gives a different path for a different seed', () => {
    const base = toCsv(generateSeries(anchors).rows);
    const other = toCsv(generateSeries(anchors, { seed: 1 }).rows);
    expect(other).not.toBe(base);
  });

  it('pins the last close to the official 51,230.14', () => {
    const { rows } = generateSeries(anchors);
    const last = rows[rows.length - 1];
    expect(last?.date).toBe(OFFICIAL_LAST_DATE);
    expect(last?.close).toBe(OFFICIAL_LAST_CLOSE);
  });

  it('starts from the derived year-start level', () => {
    const { rows } = generateSeries(anchors);
    expect(rows[0]?.close).toBe(41940.35);
  });

  it('produces 250 sessions on Sunday to Thursday only', () => {
    const { rows } = generateSeries(anchors);
    expect(rows).toHaveLength(SESSIONS);
    for (const row of rows) {
      const dayOfWeek = new Date(`${row.date}T00:00:00Z`).getUTCDay();
      expect(dayOfWeek).toBeGreaterThanOrEqual(0);
      expect(dayOfWeek).toBeLessThanOrEqual(4);
    }
  });

  it('labels every row as synthetic', () => {
    const { rows } = generateSeries(anchors);
    expect(rows.every((row) => row.label === 'synthetic')).toBe(true);
  });

  it('measures the volatility from the anchors', () => {
    const sigma = dailyVolatility(anchors);
    expect(sigma).toBeCloseTo(0.013881, 6);
  });

  it('reports the same summary twice', () => {
    expect(generateSeries(anchors).summary).toEqual(generateSeries(anchors).summary);
  });
});

describe('anchor parsing strictness', () => {
  it('rejects a row with a non-numeric close instead of skipping it', () => {
    const csv = 'date,close_egp,source,retrieved_utc\n2026-01-01,oops,egx,2026-01-02';
    expect(() => parseAnchors(csv)).toThrow(/bad close/);
  });

  it('rejects a row with a bad date', () => {
    const csv = 'date,close_egp,source,retrieved_utc\n01/01/2026,100,egx,2026-01-02';
    expect(() => parseAnchors(csv)).toThrow(/bad date/);
  });

  it('still skips blank lines', () => {
    const csv = 'date,close_egp,source,retrieved_utc\n\n2026-01-01,100,egx,2026-01-02\n';
    expect(parseAnchors(csv)).toHaveLength(1);
  });

  it('returns zero volatility for fewer than two returns', () => {
    expect(dailyVolatility([{ date: '2026-01-01', close: 100 }])).toBe(0);
    expect(
      dailyVolatility([
        { date: '2026-01-01', close: 100 },
        { date: '2026-01-02', close: 101 },
      ]),
    ).toBe(0);
  });
});
