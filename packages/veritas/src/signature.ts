import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as signBytes,
  verify as verifyBytes,
} from 'node:crypto';
import { canonicalize, hashOf } from './canonical';
import { type ReceiptReason, verifyReceipt } from './receipt';
import { type PassportBody, type PassportView, passportBodySchema } from './schema';

/**
 * Ed25519 signatures over the canonical bytes of an object. A hash shows an
 * edit; a signature shows who made the claim. This module signs and checks a
 * passport or a receipt against a public key from a trusted list.
 *
 * A passport carries its own hash, and a forger can recompute that hash after
 * an edit. The issuer signature is what closes that: it covers the body, so a
 * rehashed body no longer matches the signature, and it names the issuer key.
 *
 * Signing needs a private key, so it is meant for the party that issues the
 * object. Checking needs public keys only.
 */

export type KeyRole = 'issuer' | 'verifier';

/** One entry in the trusted public key list. Keys are base64 DER (SPKI). */
export type PublicKeyEntry = {
  keyId: string;
  role: KeyRole;
  algorithm: 'ed25519';
  publicKey: string;
  validFrom: string;
  validTo: string;
};

/** An object plus the key id and signature that travel with it. */
export type Signed<T> = {
  payload: T;
  keyId: string;
  algorithm: 'ed25519';
  sig: string;
};

export type SignatureReason =
  | 'OK'
  | 'INVALID_SHAPE'
  | 'SIGNATURE_INVALID'
  | 'KEY_UNKNOWN'
  | 'KEY_EXPIRED'
  | 'KEY_WRONG_ROLE';

export type SignatureResult = { valid: boolean; reason: SignatureReason };

/** A receipt result, or a signature result if the signature fails first. */
export type SignedReceiptResult = {
  valid: boolean;
  reason: SignatureReason | ReceiptReason;
};

/**
 * A passport body, its hash and the issuer signature. The signature covers the
 * body only, so the hash stays a separate claim that the check recomputes.
 */
export type SignedPassport = Signed<PassportBody> & { hash: string };

/**
 * A passport result. `HASH_MISMATCH` means the issuer signed a body, and the
 * hash that travels with it is not the hash of that body.
 */
export type SignedPassportResult = {
  valid: boolean;
  reason: SignatureReason | 'HASH_MISMATCH';
};

/** A fresh Ed25519 pair. Base64 DER, so both halves fit in JSON. */
export function createKeyPair(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

/** Sign the canonical form of `payload`. The key id travels beside it. */
export function sign<T>(payload: T, options: { privateKey: string; keyId: string }): Signed<T> {
  const privateKey = createPrivateKey({
    key: Buffer.from(options.privateKey, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  const bytes = Buffer.from(canonicalize(payload), 'utf8');
  return {
    payload,
    keyId: options.keyId,
    algorithm: 'ed25519',
    sig: signBytes(null, bytes, privateKey).toString('base64'),
  };
}

/**
 * Check a signed object against a list of trusted keys.
 *
 * The order matters: shape, key id, key role, key window, then the signature.
 * Each failure has its own reason, so a screen can say which part failed.
 * A passport is checked with role `issuer`; a receipt with role `verifier`.
 */
export function verifySignature(
  signed: unknown,
  keys: readonly PublicKeyEntry[],
  options: { role: KeyRole; now?: Date },
): SignatureResult {
  const now = options.now ?? new Date();

  if (typeof signed !== 'object' || signed === null || Array.isArray(signed)) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  const envelope = signed as Partial<Signed<unknown>>;
  if (
    envelope.algorithm !== 'ed25519' ||
    typeof envelope.keyId !== 'string' ||
    typeof envelope.sig !== 'string' ||
    !('payload' in envelope)
  ) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  const sig = Buffer.from(envelope.sig, 'base64');
  if (sig.length !== 64) {
    return { valid: false, reason: 'SIGNATURE_INVALID' };
  }

  const entry = keys.find((key) => key.keyId === envelope.keyId);
  if (!entry) {
    return { valid: false, reason: 'KEY_UNKNOWN' };
  }
  if (entry.role !== options.role) {
    return { valid: false, reason: 'KEY_WRONG_ROLE' };
  }
  if (Date.parse(entry.validFrom) > now.getTime() || Date.parse(entry.validTo) < now.getTime()) {
    return { valid: false, reason: 'KEY_EXPIRED' };
  }

  try {
    const publicKey = createPublicKey({
      key: Buffer.from(entry.publicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const bytes = Buffer.from(canonicalize(envelope.payload), 'utf8');
    if (!verifyBytes(null, bytes, publicKey, sig)) {
      return { valid: false, reason: 'SIGNATURE_INVALID' };
    }
  } catch {
    // A key that cannot be loaded is a failed check, not a crash.
    return { valid: false, reason: 'SIGNATURE_INVALID' };
  }

  return { valid: true, reason: 'OK' };
}

/**
 * Sign a passport with the issuer key. The signature covers the body, not the
 * hash. The hash travels beside it so the check can recompute it.
 *
 * This is the step that turns a passport hash from a fingerprint into proof of
 * origin: a forger can rebuild a body and its hash, but not the signature.
 */
export function signPassport(
  passport: PassportView,
  options: { privateKey: string; keyId: string },
): SignedPassport {
  const { hash, ...body } = passport;
  return { ...sign(body, options), hash };
}

/**
 * Check a signed passport: the issuer signature, the shape, then the hash.
 *
 * The signature goes first, so a stranger's edits are never read as data. The
 * hash is recomputed over the exact payload that was signed, so a body with a
 * fresh hash and an old signature fails at the signature, and a body with a
 * correct signature and a copied hash fails at the hash.
 */
export function verifySignedPassport(
  signed: unknown,
  keys: readonly PublicKeyEntry[],
  now: Date = new Date(),
): SignedPassportResult {
  const signature = verifySignature(signed, keys, { role: 'issuer', now });
  if (!signature.valid) {
    return { valid: false, reason: signature.reason };
  }

  const envelope = signed as SignedPassport;
  if (typeof envelope.hash !== 'string' || !/^[0-9a-f]{64}$/.test(envelope.hash)) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  const body = envelope.payload;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }
  if (!passportBodySchema.safeParse(body).success) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  if (hashOf(body) !== envelope.hash) {
    return { valid: false, reason: 'HASH_MISMATCH' };
  }

  return { valid: true, reason: 'OK' };
}

/**
 * Check a signed receipt: the signature first, then the receipt itself.
 *
 * A verifier never acts on numbers from a stranger, so a bad signature stops
 * the check before any verdict is read.
 */
export function verifySignedReceipt(
  signed: unknown,
  keys: readonly PublicKeyEntry[],
  now: Date = new Date(),
): SignedReceiptResult {
  const signature = verifySignature(signed, keys, { role: 'verifier', now });
  if (!signature.valid) {
    return { valid: false, reason: signature.reason };
  }

  const { payload } = signed as Signed<unknown>;
  return verifyReceipt(payload);
}
