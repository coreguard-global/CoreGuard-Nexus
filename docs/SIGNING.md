# Signing receipts and passports

A design note. It says what a signature covers, where the key lives, what a verifier does with it,
and what a signature does not solve.

**Built:** signing and checking are in `packages/veritas/src/signature.ts`, with the reasons named
below. **Not built yet:** the `keys/public.json` file, the key generation script, receipt chaining,
and revocation.

## The gap today

Every hashed object in this repository checks itself. A passport carries the SHA-256 of its own body.
A receipt carries the SHA-256 of its own body, plus the decision hash, the passport hash and the
policy hash. Any edit after the fact shows up as `HASH_MISMATCH`.

A hash shows an edit. It does not show who wrote the object. Anyone can build a new receipt body,
compute its hash, and hand it over. Anyone can build a passport and hash it. The check passes,
because the check only asks "is this number the hash of this body".

A hash shows an edit. It does not show who wrote the object. Anyone can build a new receipt body,
compute its hash, and hand it over. Anyone can build a passport and hash it. The check passes,
because the check only asks "is this number the hash of this body".

A signature closes that. It answers "who wrote this, and did it change after".

## The gap today

A signature closes that. It answers "who wrote this, and did it change after".

## The gap today

## What the key covers

- **Passport.** Sign the canonical passport body: `version`, `issuedAt`, `expiresAt`, `intent`,
  `constraints`, `authorization`.
- **Receipt.** Sign the canonical passport body: `version`, `issuedAt`, `expiresAt`, `intent`,
  `constraints`, `authorization`.
- **Receipt.** Sign the canonical receipt body: `version`, `issuedAt`, `decisionId`,
  `decisionHash`, `passportHash`, `policyHash`, `overall`, `verdicts`. Not the `hash` field, and not
  the signature itself.

## The key

## The envelope

## What a verifier does

## What it does not solve

## Decisions to make before code
"n