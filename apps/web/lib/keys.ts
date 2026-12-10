import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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

/** The repo root, from the app folder (`apps/web`) where Next runs. */
const KEYS_PATH = join(process.cwd(), '..', '..', 'keys', 'public.json');

export function readKeyList(): KeyEntry[] {
  return JSON.parse(readFileSync(KEYS_PATH, 'utf8')) as KeyEntry[];
}
