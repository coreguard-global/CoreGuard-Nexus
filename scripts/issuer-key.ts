import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Make an issuer key pair and write only the public half into the allowlist.
 *
 * The private key goes to a path outside the repository, with mode 0600. The
 * script refuses a private path inside the repository, so a key cannot land in
 * a commit by accident. The printed output never holds private key material.
 *
 * Run: npm run key:issuer -- --id issuer-2026-12 --private ~/nexus-issuer.pem
 */

export type KeyRole = 'issuer' | 'verifier';

/** One entry in `keys/public.json`. Keys are base64 DER (SPKI). */
export type PublicKeyEntry = {
  keyId: string;
  role: KeyRole;
  algorithm: 'ed25519';
  publicKey: string;
  validFrom: string;
  validTo: string;
};

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_LIST_PATH = join(REPO_ROOT, 'keys', 'public.json');

export type GenerateOptions = {
  keyId: string;
  /** Where the private key file goes. Must be outside the repository. */
  privateKeyPath: string;
  role?: KeyRole;
  validFrom?: string;
  validTo?: string;
  listPath?: string;
  /** Replace an existing private key file at the same path. */
  force?: boolean;
  now?: Date;
};

export type GeneratedKey = {
  entry: PublicKeyEntry;
  list: PublicKeyEntry[];
  listPath: string;
  privateKeyPath: string;
  /** Base64 PKCS8 DER. Kept in memory; written to the private file as PEM. */
  privateKey: string;
};

const KEY_ID = /^[a-z0-9][a-z0-9-]*$/;

function parseDate(value: string, field: string): string {
  if (Number.isNaN(Date.parse(value))) {
    throw new Error(`${field} is not a date-time: ${value}`);
  }
  return new Date(value).toISOString();
}

function assertOutsideRepo(path: string): string {
  const target = resolve(path);
  const root = resolve(REPO_ROOT);
  if (target === root || target.startsWith(root + sep)) {
    throw new Error(
      `the private key must live outside the repository, not at ${target}. ` +
        'Use a path outside the working tree, for example ~/nexus-issuer.pem.',
    );
  }
  return target;
}

/** A fresh Ed25519 pair: public as base64 DER SPKI, private as base64 DER PKCS8. */
export function generateKeyPair(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

/** The PEM form a signer keeps on disk. */
export function toPem(privateKey: string): string {
  return createPrivateKey({ key: Buffer.from(privateKey, 'base64'), format: 'der', type: 'pkcs8' })
    .export({ format: 'pem', type: 'pkcs8' })
    .toString();
}

function checkEntry(value: unknown, index: number): PublicKeyEntry {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`key list entry ${index} is not an object`);
  }
  const entry = value as Record<string, unknown>;
  for (const field of ['keyId', 'role', 'algorithm', 'publicKey', 'validFrom', 'validTo']) {
    if (typeof entry[field] !== 'string' || entry[field] === '') {
      throw new Error(`key list entry ${index} has no ${field}`);
    }
  }
  if (entry.role !== 'issuer' && entry.role !== 'verifier') {
    throw new Error(`key list entry ${index} has an unknown role: ${String(entry.role)}`);
  }
  if (entry.algorithm !== 'ed25519') {
    throw new Error(`key list entry ${index} is not ed25519: ${String(entry.algorithm)}`);
  }
  try {
    createPublicKey({
      key: Buffer.from(String(entry.publicKey), 'base64'),
      format: 'der',
      type: 'spki',
    });
  } catch {
    throw new Error(`key list entry ${index} does not hold a public key`);
  }
  return {
    keyId: String(entry.keyId),
    role: entry.role,
    algorithm: 'ed25519',
    publicKey: String(entry.publicKey),
    validFrom: parseDate(String(entry.validFrom), `entry ${index} validFrom`),
    validTo: parseDate(String(entry.validTo), `entry ${index} validTo`),
  };
}

/** Read and check an allowlist. A missing file is an empty list. */
export function readKeyList(path: string = DEFAULT_LIST_PATH): PublicKeyEntry[] {
  if (!existsSync(path)) return [];
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`${path} must hold a JSON array of keys`);
  }
  return parsed.map(checkEntry);
}

/** Write the allowlist. Entries are sorted by key id, so the file is stable. */
export function writeKeyList(path: string, entries: readonly PublicKeyEntry[]): PublicKeyEntry[] {
  const list = [...entries].sort((left, right) => left.keyId.localeCompare(right.keyId));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(list, null, 2)}\n`, 'utf8');
  return list;
}

/** Replace the entry with the same key id, or add a new one. */
export function upsertEntry(
  entries: readonly PublicKeyEntry[],
  entry: PublicKeyEntry,
): PublicKeyEntry[] {
  const rest = entries.filter((current) => current.keyId !== entry.keyId);
  return [...rest, entry];
}

/**
 * Make a pair, write the private key outside the repository, and add the public
 * half to the allowlist. The list keeps every other key, so old signatures keep
 * checking after a rotation.
 */
export function generateIssuer(options: GenerateOptions): GeneratedKey {
  const keyId = options.keyId.trim();
  if (!KEY_ID.test(keyId)) {
    throw new Error(`key id must be lowercase letters, digits and dashes: ${options.keyId}`);
  }

  const privateKeyPath = assertOutsideRepo(options.privateKeyPath);
  if (existsSync(privateKeyPath) && !options.force) {
    throw new Error(`${privateKeyPath} already exists. Pass --force to replace it.`);
  }

  const now = options.now ?? new Date();
  const validFrom = parseDate(options.validFrom ?? now.toISOString(), 'validFrom');
  const validTo = parseDate(
    options.validTo ?? new Date(now.getTime() + 2 * 365.25 * 86_400_000).toISOString(),
    'validTo',
  );
  if (Date.parse(validTo) <= Date.parse(validFrom)) {
    throw new Error('validTo must be after validFrom');
  }

  const pair = generateKeyPair();
  const entry: PublicKeyEntry = {
    keyId,
    role: options.role ?? 'issuer',
    algorithm: 'ed25519',
    publicKey: pair.publicKey,
    validFrom,
    validTo,
  };

  const listPath = options.listPath ?? DEFAULT_LIST_PATH;
  const list = writeKeyList(listPath, upsertEntry(readKeyList(listPath), entry));

  mkdirSync(dirname(privateKeyPath), { recursive: true });
  writeFileSync(privateKeyPath, toPem(pair.privateKey), { encoding: 'utf8', mode: 0o600 });

  return {
    entry,
    list,
    listPath,
    privateKeyPath,
    privateKey: pair.privateKey,
  };
}

const HELP = `Make an issuer key pair and write only the public half into a key list.

  npm run key:issuer -- --id <keyId> --private <path outside the repo> [options]

Options:
  --id <keyId>        Key id, lowercase letters, digits and dashes (issuer-2026-12)
  --private <path>    Where the private key goes. Must be outside the repository.
  --role <role>       issuer (default) or verifier
  --valid-from <date> ISO date-time. Default: now
  --valid-to <date>   ISO date-time. Default: two years from now
  --list <path>       Key list. Default: keys/public.json
  --force             Replace an existing private key file
  --help              Show this text

The private key is written with mode 0600 and is never printed.`;

function readOptions(argv: readonly string[]): Record<string, string | boolean> {
  const options: Record<string, string | boolean> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg?.startsWith('--')) throw new Error(`unexpected argument: ${String(arg)}`);
    const name = arg.slice(2);
    if (name === 'help' || name === 'force') {
      options[name] = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`--${name} needs a value`);
    }
    options[name] = value;
    index += 1;
  }
  return options;
}

function main(): void {
  const argv = process.argv.slice(2);
  let options: Record<string, string | boolean>;
  try {
    options = readOptions(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(HELP);
    process.exitCode = 1;
    return;
  }

  if (options.help === true || argv.length === 0) {
    console.log(HELP);
    return;
  }

  const keyId = options.id;
  const privateKeyPath = options.private;
  if (typeof keyId !== 'string' || typeof privateKeyPath !== 'string') {
    console.error('--id and --private are required.');
    console.error(HELP);
    process.exitCode = 1;
    return;
  }

  try {
    const generated = generateIssuer({
      keyId,
      privateKeyPath,
      role: options.role === 'verifier' ? 'verifier' : 'issuer',
      validFrom: typeof options['valid-from'] === 'string' ? options['valid-from'] : undefined,
      validTo: typeof options['valid-to'] === 'string' ? options['valid-to'] : undefined,
      listPath: typeof options.list === 'string' ? options.list : undefined,
      force: options.force === true,
    });

    console.log(`key id      ${generated.entry.keyId}`);
    console.log(`role        ${generated.entry.role}`);
    console.log(`public key  ${generated.entry.publicKey}`);
    console.log(`valid       ${generated.entry.validFrom} to ${generated.entry.validTo}`);
    console.log(`key list    ${generated.listPath} (${generated.list.length} keys)`);
    console.log(`private key ${generated.privateKeyPath} (mode 0600, not in the repository)`);
    console.log('The private key is not printed. Keep it in a secrets store.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main();
}
