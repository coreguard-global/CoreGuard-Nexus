# @nexus/scenarios — what-if stress tests on a portfolio

One portfolio in, one row per test out. The package asks what happens to the current weights when
the market falls harder, or when the investor sets a tighter limit.

It does not choose weights and it does not verify a decision. It runs arithmetic on weights that
already exist.

## What it reads

- The current holdings, with their weights.
- The portfolio value in EGP.
- The measured EGX 30 fall and the file it came from. The caller passes the number; the package
  never makes one up.
- The investor's current drawdown limit.
- A list of tests.

## The two tests

| Kind            | What changes                        | What stays                       |
| --------------- | ----------------------------------- | -------------------------------- |
| `deeper_fall`   | The EGX 30 fall, to a deeper number | The investor's current limit     |
| `tighter_limit` | The drawdown limit, to a lower one  | The measured fall at full equity |

## What one row says

For each test, the loss is the equity share times the fall. Cash takes no loss in this model,
because no other asset is modelled. The row then reports:

- `portfolioLossPct` and `portfolioLossEgp` — the loss under the test;
- `headroomPct` — limit minus loss. Negative means the portfolio is over the limit;
- `withinLimit` — whether the loss fits the limit;
- `equityShareForLimit` — the equity share that would sit exactly on the limit under this fall;
- `needsLowerEquity` — whether the current share is above that.

The report also counts `failing`: how many tests the portfolio fails at its current weights.

## Use

```ts
import { runScenarios } from '@nexus/scenarios';

const report = runScenarios({
  decision: { decisionId, holdings },
  portfolioValueEgp: 250_000,
  baseDrawdown: { atFullEquity: 0.1348, source: 'data/egx30-synthetic-daily.csv' },
  baseMaxDrawdownTolerance: 0.08,
  scenarios: [
    { id: 'fall-27', kind: 'deeper_fall', drawdownAtFullEquity: 0.27 },
    { id: 'limit-3', kind: 'tighter_limit', maxDrawdownTolerance: 0.03 },
  ],
});

report.failing; // 2
report.results[0].portfolioLossEgp; // 40500
```

## Honesty rules

- Every number is arithmetic on the input, and nothing is estimated by a model.
- `equityShareForLimit` ignores the single-asset and sector caps, so it is the most equity the limit
  allows, not a plan. The caps can only make the reachable share lower. The README of the engine
  says how the caps work.
- A deeper fall is a chosen number, not a forecast. The `source` field still names the measured
  series the base fall came from.
- The package says what a test does to the numbers. It does not say the portfolio is safe.

## Shapes and failure

`runScenarios` parses its input with the exported schema. A fall of zero or less, a weight outside
0 to 1, an empty list of tests, an unknown test kind and two tests with the same id all throw. A
bad number would otherwise come back as a calm row.

## Boundary

The package imports `zod` only. It reads holdings through a plain shape, so it does not import
`@nexus/portfolio` or `@nexus/veritas`. `src/boundary.test.ts` fails the build if either package
appears, or if allocation or verdict words appear in the source.
