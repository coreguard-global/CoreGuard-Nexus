# Real per-stock backtest (EGX 30 names)

`npm run backtest:egx10` — reproducible from `data/egx10-real-daily.csv`.

> ملخص بالعربية: اختبار رجعي على الأسعار الفعلية للتسعة أسهم التي في نطاق التخصيص
> (722 جلسة، 2023-12-13 ← 2026-12-10). المحفظة المتساوية تراجعت تاريخيًا −26.54٪،
> أي أنها تتجاوز حد المستثمر في النموذج (12٪)؛ الحصة المنسجمة مع الحد على هذه الفترة
> ≈45٪ بدل ≈89٪ التي تقترحها السلسلة الاصطناعية. هذا الفرق هو سبب بقاء أرقام
> المؤشر موسومة SYNTHETIC وأرقام هذه الفترة موسومة REAL.

## Data

- Source: Yahoo Finance chart API, Egypt Exchange listings (`COMI.CA`,
  `ADIB.CA`, `ETEL.CA`, `HRHO.CA`, `TMGH.CA`, `SWDY.CA`, `ABUK.CA`,
  `SKPC.CA`, `EFIH.CA`), **adjusted closes** (split- and dividend-adjusted),
  retrieved 2026-12-13 and saved as-is in `data/egx10-real-daily.csv`.
- Window: the 722 sessions every included symbol traded
  (2023-12-13 → 2026-12-10), the intersection of calendars. No future data:
  weights come from the scheme, prices only move them.
- **ORAS is excluded.** The feed returns one constant price (71.05) for the
  entire window — no trading data. Including it would fabricate a 0% risk;
  excluding it and saying so is the honest option.
- Two corporate actions are missing from the adjusted series and are
  back-adjusted by a mechanical rule (a one-day fall ≥ 25% whose level
  holds for five sessions is scaled into earlier prices):
  ADIB 2025-05-26 (×0.5053) and EFIH 2025-05-25 (×0.6882). Both are printed
  by the script's `adjust` line and asserted in `test/backtest.test.ts`.

## Method

Equal weights across the nine symbols — the same scheme `@nexus/portfolio`
proposes — in three variants:

1. **Daily rebalanced** (headline): each day's return is the mean of the
   nine daily returns.
2. **Buy-and-hold**: equal initial weights, weights drift.
3. **Monthly rebalanced with assumed cost**: back to equal weights at each
   month end, cost charged on turnover at an assumed 10 or 25 bps. The cost
   rate is an assumption, labelled as such; it is not a broker quote.

## Results (2023-12-13 → 2026-12-10, 722 sessions)

| Variant                         | Cumulative return | Max drawdown |
| ------------------------------- | ----------------- | ------------ |
| Equal weight, daily rebalanced  | +147.40%          | **−26.54%**  |
| Equal weight, buy-and-hold      | +151.47%          | −28.45%      |
| Monthly rebalanced, 10 bps cost | +150.56%          | −27.37%      |
| Monthly rebalanced, 25 bps cost | +149.67%          | −27.38%      |

- Annualised volatility (daily-rebalanced): **24.8%**; worst day −7.51%.
- Average pairwise correlation of daily returns: **0.286** (range 0.05–0.56):
  the names are far from moving as one index, which is exactly what the
  synthetic single-series model assumed away.
- Per-symbol max drawdown ranges from −25.0% (COMI) to −65.6% (SKPC).
- Yearly slices of the same curve: 2024 maxDD −26.54%, 2025 −10.14%,
  2026 −13.71%. The breach of a 12% tolerance is a 2024 (and 2026) fact,
  not a whole-period artefact of one episode.

## What this proves, and what it does not

Against the demo investor's 12% tolerance, the equal-weight scheme at ~89%
equity **would have breached the limit on real prices**. The equity share
consistent with 12% on this window is ≈45%. The synthetic series suggested
~89% because it was built to end at the official close with a smooth path;
the real per-stock history is rougher and less correlated.

This is presented as evidence for the verification layer, not as a
performance claim: past equal-weight behaviour says nothing about future
returns, costs here are assumed (not quoted), liquidity and slippage are
not modelled beyond the turnover charge, and nine names over three years
is a short, specific window. The claim NEXUS makes is narrower and
checkable: given a passport and a policy, the layer computes the verdict
and signs the receipt, and it labels every number REAL or SYNTHETIC.

## Reproduce

```bash
npm run backtest:egx10            # table + tolerance verdict
npm run backtest:egx10 -- --json  # full result as JSON
npm test -- test/backtest.test.ts # data and rule assertions
```
