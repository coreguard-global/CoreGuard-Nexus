import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The repository root, wherever the build starts from. `next build` may run in
 * `apps/web`, at the repo root, or in a bundler step with another working
 * directory, so the code searches upward for a file only the root has.
 */

const MARKERS = [join('data', 'egx30-synthetic-daily.csv'), join('keys', 'public.json')];

function isRoot(dir: string): boolean {
  return MARKERS.every((marker) => existsSync(join(dir, marker)));
}

function moduleDir(): string | null {
  try {
    return dirname(fileURLToPath(import.meta.url));
  } catch {
    return null;
  }
}

export function repoRoot(): string {
  const roots = [process.cwd(), moduleDir() ?? process.cwd()];

  for (const start of roots) {
    let dir = start;
    for (let step = 0; step < 6; step += 1) {
      if (isRoot(dir)) return dir;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }

  throw new Error(`No repository root above ${process.cwd()}: data/ and keys/ were not found.`);
}
