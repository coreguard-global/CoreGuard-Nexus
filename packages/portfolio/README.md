# @nexus/portfolio — EGX portfolio engine

Builds a target portfolio from what the investor agreed to, and hands it out as a decision in the
shape VERITAS reads. The engine does not check itself. Another package does that.

## What it reads

- The investor's intent: horizon, drawdown tolerance, and the passport constraints.
- The portfolio value in EGP.
- The measured drawdown of the EGX 30 at its worst, with its source. The engine does not invent this
  number. The caller passes it and names it.

## What it does

1. The equity share is `tolerance / drawdown` — the part of the portfolio that can take the measured
   loss. It is capped at 1.
2. Equity is split equally across a fixed EGX universe, after the excluded symbols are removed.
3. The single-asset cap and the sector cap are applied. Weight above a cap goes to cash.
4. The rest is cash. Only cash is used as the non-equity leg, because no cash-like EGX instrument is
   in the universe.
5. The estimated drawdown is the equity share times the measured drawdown.
6. Turnover is half the sum of the moves, so a buy is not counted twice with its matching sell. A
   build from cash is the whole portfolio. The order value is turnover times the portfolio value.
7. If the largest move is inside the rebalance band, the engine returns `hold` and takes no turnover.

## What it does not do

- It does not read market prices, and it does not call a live feed.
- It does not optimise. It splits equally and applies caps.
- It holds no verification rules. `src/boundary.test.ts` fails if the word `verdict` or a verifier
  call appears in the source, or if another `@nexus` package appears in the runtime code.

## The contract with VERITAS

The engine returns the fields VERITAS reads: `decisionId`, `decidedAt`, `action`, `automated`,
`orderValueEgp`, `holdings`, `estimatedMaxDrawdown`, `rationale` and `evidence`. The dependency runs
one way only: `@nexus/veritas` is a test dependency of this package, and the engine imports it
nowhere. `src/integration.test.ts` proves that an engine decision passes all four verdicts, that a
receipt from it verifies, and that a weight changed by hand fails.

## Universe

`src/universe.ts` holds ten EGX 30 members. The sector labels are our own grouping, not an EGX
classification.

## Use

```ts
import { allocate } from '@nexus/portfolio';

const decision = allocate({
  intent,
  portfolioValueEgp: 100_000,
  equityDrawdown: { atFullEquity: 0.1348, source: 'data/egx30-synthetic.csv' },
});
```
