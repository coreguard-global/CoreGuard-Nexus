# @nexus/veritas — independent decision verification

The check between a robo-advisor's decision and its execution. VERITAS reads a decision, the
investor's passport and the verifier's policy. It returns four verdicts and an evidence receipt.

This package holds no portfolio logic. It does not choose assets, weights or trades, and it does not
read market data. It only compares the numbers in a decision to the limits it was given.

## The four verdicts

| Verdict         | Question                                                                  |
| --------------- | ------------------------------------------------------------------------- |
| `INTENT`        | Does the decision stay inside the passport constraints?                   |
| `AUTHORIZATION` | Is the action inside the granted scope, value cap and automation consent? |
| `SUITABILITY`   | Is the stated drawdown inside the investor's tolerance and horizon?       |
| `EVIDENCE`      | Are the required inputs present, and does the policy match its pin?       |

Each verdict is `PASS`, `REVIEW` or `FAIL`. `FAIL` wins over `REVIEW`, and `REVIEW` wins over
`PASS`. A `REVIEW` asks a human to look; a `FAIL` blocks.

When the passport and the policy set the same limit, the stricter one applies. The single-asset and
sector caps apply to securities only. Cash is the residual of the portfolio, so it is not capped as
one asset or one sector.

## Policy pin

A policy is hashed with SHA-256 over a canonical form. `pinPolicy` records the id, the version and
the hash. `verifyPolicyPin` catches any rule changed after the pin, a different policy id, or a
different version. A receipt carries the policy hash, so a later policy edit is visible.

## Evidence receipt

`issueReceipt` runs the verdicts and writes a receipt. The receipt pins three hashes: the decision,
the passport and the policy.

`verifyReceipt` recomputes the receipt hash and then checks that:

- the four verdicts are the four verdicts, in order;
- each verdict status follows from that verdict's own findings, so a receipt cannot claim `PASS`
  over a `FAIL`;
- the overall status agrees with the verdicts.

An edited receipt is caught, and so is a rewritten one with a fresh hash.

## Use

```ts
import { evaluateDecision, issueReceipt, pinPolicy, verifyReceipt } from '@nexus/veritas';

const pin = pinPolicy(policy);
const receipt = issueReceipt({ decision, passport, policy, pin });
verifyReceipt(receipt); // { valid: true, reason: 'OK' }
```

## Signatures

A hash shows an edit. It does not show who wrote the object. `src/signature.ts` adds Ed25519
signatures over the same canonical bytes that are hashed:

```ts
import {
  createKeyPair,
  signPassport,
  verifySignedPassport,
  verifySignedReceipt,
} from '@nexus/veritas';

const pair = createKeyPair();
const signed = signPassport(passport, { privateKey: pair.privateKey, keyId: 'issuer-2026-12' });
verifySignedPassport(signed, keys); // OK, HASH_MISMATCH, SIGNATURE_INVALID, ...
verifySignedReceipt(signedReceipt, keys); // signature first, then the receipt
```

A passport is checked with role `issuer`, and a receipt with role `verifier`. The check runs in
order: shape, key id, key role, key window, signature. Each failure has its own reason:
`INVALID_SHAPE`, `KEY_UNKNOWN`, `KEY_WRONG_ROLE`, `KEY_EXPIRED`, `SIGNATURE_INVALID`.

`verifySignedPassport` adds one reason, `HASH_MISMATCH`, for a signature that is good over a body
that does not match the hash that travels with it.

A passport hash alone shows an edit. It does not show who wrote the passport, because a forger can
rebuild the body and recompute the hash. `signPassport` signs the body with the issuer key, and the
hash travels beside the signature. `verifySignedPassport` checks the signature first, then the hash
of the exact body that was signed. So a forger who rehashes an edited body gets `SIGNATURE_INVALID`,
and a valid signature with a copied hash gets `HASH_MISMATCH`. The `hash` field is not signed; it is
recomputed and compared.

The private key never enters this package. A verifier holds public keys only, in a list shaped like
`keys/public.json`. `npm run key:issuer -- --id issuer-2026-12 --private ~/issuer.pem` makes a pair
and writes only the public half into that list. Read `docs/SIGNING.md` for what a signature does and
does not prove.

## Shapes

`evaluateDecision` parses the decision, the passport and the policy with the exported schemas before
it checks any limit. A wrong shape throws, and nothing is returned. A malformed number would
otherwise compare false against every limit and come back as a `PASS`.

## Boundary

The package imports `zod` and `node:crypto` only. It reads a passport through a plain shape
(`PassportView`), not through `@nexus/intent`, so it can check a passport it did not issue.
`src/boundary.test.ts` fails the build if another `@nexus` package appears, or if portfolio words
appear in the source.
