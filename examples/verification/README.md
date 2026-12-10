# Worked example

One command shows how a decision gets checked:

```bash
npm run example:verdict
```

It prints the four verdicts — `INTENT`, `AUTHORIZATION`, `SUITABILITY`, `EVIDENCE` — and the
receipt hash. On the files in this folder the output is:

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

`verification.test.ts` runs the same three files in CI, so the example cannot rot.
