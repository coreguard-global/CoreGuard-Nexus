import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = dirname(fileURLToPath(import.meta.url));

function sourceFiles(): string[] {
  return readdirSync(SRC)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => join(SRC, name));
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const found: string[] = [];
  const pattern = /from\s+'([^']+)'/g;
  for (const match of text.matchAll(pattern)) {
    const specifier = match[1];
    if (specifier) found.push(specifier);
  }
  return found;
}

describe('package boundary', () => {
  it('imports nothing from another @nexus package', () => {
    for (const file of sourceFiles()) {
      for (const specifier of importsOf(file)) {
        expect(specifier.startsWith('@nexus/')).toBe(false);
      }
    }
  });

  it('uses only zod from outside the package', () => {
    const allowed = new Set(['zod']);
    for (const file of sourceFiles()) {
      for (const specifier of importsOf(file)) {
        if (specifier.startsWith('.')) continue;
        expect(allowed.has(specifier)).toBe(true);
      }
    }
  });

  it('chooses no weights and judges no decision', () => {
    for (const file of sourceFiles()) {
      const text = readFileSync(file, 'utf8');
      expect(text).not.toMatch(/allocate\(|optimiz|expectedReturn|sharpe/i);
      expect(text).not.toMatch(/verdict|evaluateDecision|verifyReceipt|issueReceipt/i);
    }
  });

  it('has no dependency on the engine or the verifier', () => {
    const manifest = JSON.parse(readFileSync(join(SRC, '..', 'package.json'), 'utf8')) as Record<
      string,
      Record<string, string> | undefined
    >;
    expect(Object.keys(manifest.dependencies ?? {})).toEqual(['zod']);
  });
});
