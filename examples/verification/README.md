# Worked example

One command shows how a decision gets checked:

```bash
npm run example:verdict
```

It does two rounds. First it checks the files as they are and prints the four verdicts —
`INTENT`, `AUTHORIZATION`, `SUITABILITY`, `EVIDENCE` — and the receipt hash. Then it raises one
weight in the decision and checks again, so you see the check reject an input.

```
passport               intent-passport/2  9f6a1b9094602948...
policy                 nexus-baseline  veritas-policy/1
decision               decision-001  rebalance  10 lines  250000 EGP
passport check         OK
policy pin             a9f1ef590ccdec9e...  pinned 2026-12-10T10:00:00.000Z

INTENT                 PASS
AUTHORIZATION          PASS
SUITABILITY            PASS
EVIDENCE               PASS
overall                PASS
receipt                32dac508f95cb4be...  OK
```

The hashes change only if a file changes.

## The check rejects a bad input

The second round changes one thing: COMI goes from 10% to 50% of the portfolio.

```
INTENT                 FAIL  WEIGHTS_NOT_NORMALISED, SINGLE_ASSET_LIMIT, SECTOR_LIMIT
AUTHORIZATION          PASS
SUITABILITY            PASS
EVIDENCE               PASS
overall                FAIL
  WEIGHTS_NOT_NORMALISED: weights add up to 1.400000, not 1
  SINGLE_ASSET_LIMIT: COMI is 0.5, above the limit 0.25
  SECTOR_LIMIT: sector banks is 0.6, above the limit 0.4
receipt                b06921ea60e0443d...  OK  overall FAIL

receipt with PASS      old hash kept  HASH_MISMATCH
receipt with PASS      hash recomputed  OVERALL_MISMATCH
receipt vs decision    decision hash changed
```

Three things fail, so the investor's cap, the sector cap and the weight total are each checked.

The receipt is written for the bad input and it says `FAIL`. When someone writes `PASS` into that
receipt, the receipt check fails two ways:

- the edit changes the body, so the hash no longer matches: `HASH_MISMATCH`;
- if the hash is computed again, the overall result no longer agrees with the four verdicts:
  `OVERALL_MISMATCH`.

The receipt also names the decision by hash, so the changed decision does not match the receipt
that was issued for the original one.

The hash is not a signature. It shows an edit; the Ed25519 signature shows who
wrote the object and stops an edit: an edited passport fails with
`SIGNATURE_INVALID` even if its hash is recomputed.

## The signature checks

After the first receipt check, the example also signs the passport with the
issuer key and the receipt with the verifier key, then checks both against
the trusted list in `keys/public.json`:

```
passport signature     issuer-2026-12  OK
receipt signature      verifier-2026-12  OK
passport edit          re-signed? SIGNATURE_INVALID
```

The private keys are held outside the repository, one file per key id. The
example reads them from `NEXUS_SIGNING_PRIVATE_DIR` (default
`/tmp/opencode/nexus-keys`). The keys are not part of the repository; the
public halves are.

## The files

| File            | What it is                                                                    |
| --------------- | ----------------------------------------------------------------------------- |
| `intent.json`   | What the investor told us, before a passport exists.                          |
| `passport.json` | The issued passport: the same data, plus an issue date, an expiry and a hash. |
| `policy.json`   | The verifier's own limits, independent of the investor.                       |
| `decision.json` | The decision the portfolio engine proposed for this passport.                 |

`passport.json` and `decision.json` come from code, not from hand. `npm run example:verdict:build`
makes them again:

- the passport is issued by `createPassport`, so its hash is real;
- the decision is built by `@nexus/portfolio`, with the EGX 30 drawdown measured from
  `data/egx30-synthetic-daily.csv`.

`intent.json` is the start: change it, run the build, and the passport and the decision follow.

## What this does not show

The price series is synthetic. Read `docs/DATA.md`. Nothing here trades, and nothing is sent to a
broker.

`verification.test.ts` runs the same three files in CI, and checks that the edited decision fails
with the same three findings, so the example cannot rot.
