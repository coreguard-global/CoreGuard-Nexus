# @nexus/explain — why the weights were chosen, in plain Arabic

One decision in, one explanation out. The package reads the decision, the investor's limits and the
measured market fall, and writes Arabic sentences that say why the weights are what they are.

It does not choose weights and it does not judge a decision. It holds no portfolio logic and no
verification rules.

## Use

```ts
import { explainDecision } from '@nexus/explain';

const explanation = explainDecision({
  decision,
  intent: {
    horizonYears: 3,
    maxDrawdownTolerance: 0.15,
    constraints: passport.constraints,
  },
  equityDrawdown: { atFullEquity: 0.1348, source: 'data/egx30-synthetic-daily.csv' },
  portfolioValueEgp: 250_000,
});

explanation.headline; // one sentence for a screen
explanation.sections; // five sections, in a fixed order
explanation.reasons; // reason codes with the sentence that carries each one
explanation.numbers; // every number the text uses
```

## What it says

The explanation has five sections, always in this order:

| Section    | Question it answers                                     |
| ---------- | ------------------------------------------------------- |
| `equity`   | Why this share in shares, and why this much cash?       |
| `weights`  | Why are the shares split this way?                      |
| `limits`   | Did a cap, an exclusion or the horizon change the plan? |
| `drawdown` | How much can this portfolio lose, against the limit?    |
| `trade`    | Does anything trade today, and how much?                |

Example, for a 60% tolerance below a 20% market fall:

```
وزّعنا محفظتك 20٪ في أسهم EGX 30 و80٪ نقدًا، لأن حد خسارتك 6٪ وأسوأ هبوط في السوق 20٪.
```

The prose is Modern Standard Arabic with Arabic counts (`سهمين`, `3 سنوات`) and Arabic sector names
(`البنوك`). Symbol names stay as they are on the exchange, because that is what the investor sees in
the app.

## Honesty rules

- Every number in the text comes from the input, and is also in `numbers`, so a reader can check it.
- The market fall is named with its file. The text says where the number came from.
- If the estimated loss is above the investor's limit, the text says so. It does not soften it.
- No advice, no promise of a return, and no word about approval.
- The package never says a decision is "correct". It says what the numbers are and why.

## Shapes and failure

`explainDecision` parses its input with the exported schema. A wrong shape throws, and nothing is
written. A malformed number would otherwise turn into a sentence with `NaN` in it.

## Boundary

The package imports `zod` only. It reads the decision and the intent through plain shapes, so it
does not import `@nexus/portfolio` or `@nexus/veritas`. `src/boundary.test.ts` fails the build if
either package appears, or if allocation or verdict words appear in the source.
