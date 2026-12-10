import { createPrivateKey } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createKeyPair,
  hashOf,
  type PassportView,
  signPassport,
  verifySignedPassport,
} from '../packages/veritas/src';
import {
  DEFAULT_LIST_PATH,
  generateIssuer,
  REPO_ROOT,
  readKeyList,
  upsertEntry,
  writeKeyList,
} from '../scripts/issuer-key';

const NOW = new Date('2026-12-10T09:00:00.000Z');

const work = mkdtempSync(join(tmpdir(), 'nexus-keys-'));
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** A passport body in the shape @nexus/intent writes, with its hash. */
function passport(): PassportView {
  const body = {
    version: 'intent-passport/2',
    issuedAt: '2026-12-09T09:00:00.000Z',
    expiresAt: '2027-12-09T09:00:00.000Z',
    intent: { horizonYears: 3, maxDrawdownTolerance: 0.15 },
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity' as const, 'cash' as const],
      excludedSymbols: ['TABL'],
      rebalanceBandPct: 0.05,
    },
    authorization: {
      scope: 'rebalance_within_limits' as const,
      expiresAt: '2027-12-09T08:00:00.000Z',
      allowAutomation: true,
      maxOrderValueEgp: 100_000,
    },
  };
  return { ...body, hash: hashOf(body) } as PassportView;
}

describe('the committed allowlist', () => {
  it('holds a loadable Ed25519 issuer key with a valid window', () => {
    const list = readKeyList(DEFAULT_LIST_PATH);

    expect(list.length).toBeGreaterThan(0);
    const issuer = list.find((entry) => entry.role === 'issuer');
    expect(issuer).toBeDefined();
    expect(issuer?.algorithm).toBe('ed25519');
    expect(issuer?.publicKey.length).toBeGreaterThan(0);
    expect(Date.parse(issuer?.validTo ?? '')).toBeGreaterThan(Date.parse(issuer?.validFrom ?? ''));
  });

  it('holds public keys only', () => {
    const raw = readFileSync(DEFAULT_LIST_PATH, 'utf8');
    expect(raw).not.toMatch(/private/i);
    expect(raw).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
  });
});

describe('a key made by the script', () => {
  it('signs a passport that verifies against the list it wrote', () => {
    const listPath = join(work, 'generated', 'public.json');
    const generated = generateIssuer({
      keyId: 'issuer-2026-12',
      privateKeyPath: join(work, 'generated', 'issuer.pem'),
      listPath,
      validFrom: NOW.toISOString(),
      now: NOW,
    });

    const keys = readKeyList(listPath);
    expect(keys.map((entry) => entry.keyId)).toEqual(['issuer-2026-12']);
    expect(keys[0]?.publicKey).toBe(generated.entry.publicKey);

    const signed = signPassport(passport(), {
      privateKey: generated.privateKey,
      keyId: generated.entry.keyId,
    });
    expect(verifySignedPassport(signed, keys, NOW)).toEqual({ valid: true, reason: 'OK' });
  });

  it('writes a private key file that signs what the list accepts', () => {
    const listPath = join(work, 'pem', 'public.json');
    const generated = generateIssuer({
      keyId: 'issuer-check',
      privateKeyPath: join(work, 'pem', 'issuer.pem'),
      listPath,
      validFrom: NOW.toISOString(),
      now: NOW,
    });

    // The file is PKCS8 PEM, as docs/SIGNING.md says a signer keeps it.
    const pem = readFileSync(generated.privateKeyPath, 'utf8');
    expect(pem).toContain('BEGIN PRIVATE KEY');

    const base64 = createPrivateKey(pem)
      .export({ type: 'pkcs8', format: 'der' })
      .toString('base64');
    const signed = signPassport(passport(), {
      privateKey: base64,
      keyId: generated.entry.keyId,
    });

    expect(verifySignedPassport(signed, readKeyList(listPath), NOW)).toEqual({
      valid: true,
      reason: 'OK',
    });
  });

  it('adds the new key to the committed list without losing the old entry', () => {
    const listPath = join(work, 'copy', 'public.json');
    mkdirSync(join(work, 'copy'), { recursive: true });
    writeFileSync(listPath, readFileSync(DEFAULT_LIST_PATH, 'utf8'), 'utf8');

    const generated = generateIssuer({
      keyId: 'issuer-2027-01',
      privateKeyPath: join(work, 'copy', 'issuer-2027-01.pem'),
      listPath,
      validFrom: NOW.toISOString(),
      now: NOW,
    });

    const ids = readKeyList(listPath).map((entry) => entry.keyId);
    expect(ids).toContain('issuer-2027-01');
    expect(ids).toContain('issuer-2026-12');
    expect(generated.list).toHaveLength(ids.length);

    const signed = signPassport(passport(), {
      privateKey: generated.privateKey,
      keyId: 'issuer-2027-01',
    });
    expect(verifySignedPassport(signed, readKeyList(listPath), NOW)).toEqual({
      valid: true,
      reason: 'OK',
    });
  });

  it('keeps private key material out of the list', () => {
    const listPath = join(work, 'clean', 'public.json');
    const generated = generateIssuer({
      keyId: 'issuer-clean',
      privateKeyPath: join(work, 'clean', 'issuer.pem'),
      listPath,
      validFrom: NOW.toISOString(),
      now: NOW,
    });

    const raw = readFileSync(listPath, 'utf8');
    expect(raw).not.toMatch(/private/i);
    expect(raw).not.toContain(generated.privateKey);
    expect(raw).not.toContain('BEGIN PRIVATE KEY');
    expect(raw.endsWith('\n')).toBe(true);
  });
});

describe('a private key path inside the repository', () => {
  it('is refused at the repository root and in a subfolder', () => {
    for (const path of [join(REPO_ROOT, 'issuer.pem'), join(REPO_ROOT, 'keys', 'issuer.pem')]) {
      expect(() =>
        generateIssuer({
          keyId: 'issuer-2026-12',
          privateKeyPath: path,
          listPath: join(work, 'refused', 'public.json'),
          now: NOW,
        }),
      ).toThrow(/outside the repository/);
      expect(existsSync(path)).toBe(false);
    }
  });

  it('is refused again when the file already exists, unless forced', () => {
    const listPath = join(work, 'twice', 'public.json');
    const privateKeyPath = join(work, 'twice', 'issuer.pem');
    const options = {
      keyId: 'issuer-twice',
      privateKeyPath,
      listPath,
      validFrom: NOW.toISOString(),
    };

    const first = generateIssuer({ ...options, now: NOW });
    expect(() => generateIssuer({ ...options, now: NOW })).toThrow(/already exists/);

    const again = generateIssuer({ ...options, now: NOW, force: true });
    expect(again.entry.publicKey).not.toBe(first.entry.publicKey);
  });
});

describe('key list rules', () => {
  it('replaces an entry with the same key id', () => {
    const entry = {
      keyId: 'issuer-a',
      role: 'issuer' as const,
      algorithm: 'ed25519' as const,
      publicKey: 'old',
      validFrom: '2026-12-01T00:00:00.000Z',
      validTo: '2027-12-01T00:00:00.000Z',
    };
    const list = upsertEntry([entry], { ...entry, publicKey: 'new' });

    expect(list).toHaveLength(1);
    expect(list[0]?.publicKey).toBe('new');
  });

  it('sorts the list by key id, so the file is stable', () => {
    const pair = createKeyPair();
    const base = {
      role: 'issuer' as const,
      algorithm: 'ed25519' as const,
      publicKey: pair.publicKey,
    };
    const path = join(work, 'sorted.json');

    const written = writeKeyList(path, [
      {
        ...base,
        keyId: 'issuer-z',
        validFrom: NOW.toISOString(),
        validTo: '2028-01-01T00:00:00.000Z',
      },
      {
        ...base,
        keyId: 'issuer-a',
        validFrom: NOW.toISOString(),
        validTo: '2028-01-01T00:00:00.000Z',
      },
    ]);

    expect(written.map((entry) => entry.keyId)).toEqual(['issuer-a', 'issuer-z']);
    expect(readFileSync(path, 'utf8')).toBe(`${JSON.stringify(written, null, 2)}\n`);
  });

  it('refuses a bad key id, a bad window and a list that is not a list', () => {
    const options = {
      keyId: 'Issuer With Spaces',
      privateKeyPath: join(work, 'bad', 'issuer.pem'),
      listPath: join(work, 'bad', 'public.json'),
    };
    expect(() => generateIssuer(options)).toThrow(/key id/);

    expect(() =>
      generateIssuer({
        ...options,
        keyId: 'issuer-bad-window',
        validFrom: '2028-01-01T00:00:00.000Z',
        validTo: '2027-01-01T00:00:00.000Z',
      }),
    ).toThrow(/validTo must be after validFrom/);

    const notAList = join(work, 'not-a-list.json');
    writeFileSync(notAList, '{"keys": []}', 'utf8');
    expect(() => readKeyList(notAList)).toThrow(/JSON array/);
  });
});
