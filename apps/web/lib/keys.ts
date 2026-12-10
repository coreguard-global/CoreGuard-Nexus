import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './repo';

/**
 * The trusted public key list, read from `keys/public.json` at render time.
 * The screens show the key ids and windows that a verifier would use. They do
 * not hold a key of their own.
 */

export type KeyEntry = {
  keyId: string;
  role: 'issuer' | 'verifier';
  algorithm: string;
  publicKey: string;
  validFrom: string;
  validTo: string;
};

/** The key list, found from wherever the build starts. Resolved on call. */
function keysPath(): string {
  return join(repoRoot(), 'keys', 'public.json');
}

export function readKeyList(): KeyEntry[] {
  return JSON.parse(readFileSync(keysPath(), 'utf8')) as KeyEntry[];
}
