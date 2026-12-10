import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EGX_UNIVERSE, UNIVERSE_VERSION } from './index';

/**
 * One fingerprint per version of the list. A change to a symbol, a name, a
 * sector or the order changes the fingerprint, so the test fails until someone
 * bumps `UNIVERSE_VERSION` and records the new line here.
 *
 * The engine reads this version into every decision's evidence, so a change
 * that skips the bump would make old decisions look like new ones.
 */
const PINS: Record<string, string> = {
  'egx-universe/1': 'c2fc268d41e3cc8487f6412b8b86e8b2cb49708efd3f2835fbe1f6889f33b3eb',
};

function fingerprint(): string {
  const lines = EGX_UNIVERSE.map(
    (entry) => `${entry.symbol}|${entry.name}|${entry.sector}|${entry.assetClass}`,
  );
  return createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}

describe('the EGX universe', () => {
  it('is pinned to the version the engine reports', () => {
    expect(Object.keys(PINS)).toContain(UNIVERSE_VERSION);
    expect(fingerprint()).toBe(PINS[UNIVERSE_VERSION]);
  });

  it('holds the ten symbols in the pinned order', () => {
    expect(EGX_UNIVERSE.map((entry) => entry.symbol)).toEqual([
      'COMI',
      'ADIB',
      'ETEL',
      'HRHO',
      'TMGH',
      'SWDY',
      'ABUK',
      'SKPC',
      'EFIH',
      'ORAS',
    ]);
  });

  it('keeps every entry unique and in equity', () => {
    const symbols = new Set(EGX_UNIVERSE.map((entry) => entry.symbol));
    expect(symbols.size).toBe(EGX_UNIVERSE.length);
    for (const entry of EGX_UNIVERSE) {
      expect(entry.assetClass).toBe('equity');
      expect(entry.sector).not.toBe('');
      expect(entry.name).not.toBe('');
    }
  });
});
