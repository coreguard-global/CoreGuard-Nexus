# @nexus/intent — Investor Intent Passport

The record of what an investor agreed to. It holds goals, horizon, real risk capacity, liquidity,
constraints and authorization. It is hashed with SHA-256 over a canonical form, so any edit after
issue is detectable.

This package holds no portfolio logic. It does not choose assets, weights or trades. It only records
what the investor allowed.

## Fields

| Group          | Fields                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Identity       | `subjectId`, `currency` (EGP)                                                                           |
| Goals          | `goals[]`: `id`, `label`, `targetAmountEgp`, `targetDate`, `priority`                                   |
| Horizon        | `horizonYears`                                                                                          |
| Risk           | `riskTolerance` (1–5, what the investor says), `maxDrawdownTolerance` (what they can survive)           |
| Capacity basis | `incomeStability`, `emergencyFundMonths`                                                                |
| Liquidity      | `reserveAmountEgp`, `reserveMonths`                                                                     |
| Experience     | `none`, `basic`, `experienced`                                                                          |
| Constraints    | `maxSingleAssetWeight`, `maxSectorWeight`, `allowedAssetClasses`, `excludedSymbols`, `rebalanceBandPct` |
| Authorization  | `scope`, `grantedAt`, `expiresAt`, `allowAutomation`, `maxOrderValueEgp`                                |
| Envelope       | `version`, `issuedAt`, `expiresAt`, `hash`                                                              |

## Use

```ts
import { createPassport, validateIntent, verifyPassport } from '@nexus/intent';

const checked = validateIntent(input); // no throw, good for a form
if (!checked.ok) return checked.issues;

const passport = createPassport(checked.value, { ttlDays: 365 });
const result = verifyPassport(passport); // { valid, reason }
```

## Version

The current version is `intent-passport/2`. It moved from `/1` to `/2` when `capacityBasis` became
required, so the version names the shape and an old passport is refused with `VERSION_UNSUPPORTED`.
Bump it again when a field is added, removed or changes meaning.

## Verification reasons

`OK`, `HASH_MISMATCH`, `EXPIRED`, `AUTHORIZATION_EXPIRED`, `VERSION_UNSUPPORTED`, `INVALID_SHAPE`.

## Limits of the hash

The hash is not a signature. It proves integrity only when the verifier holds the original hash from
a trusted place. A forger who edits a passport can recompute the hash, so `verifyPassport`
returning `OK` means "this body matches this hash", not "the issuer wrote it".

An issuer signature lives in VERITAS, not in this package, so this package stays a record and
nothing more. Sign the passport with `signPassport`, and check it with `verifySignedPassport`. The
signature covers the body, so a body with a fresh hash still fails. Until you do that, read a
passport hash as a fingerprint, not as proof of origin.

## Boundary

The package imports `zod` and `node:crypto` only. `src/boundary.test.ts` fails the build if another
`@nexus` package appears in the imports or in the manifest.
