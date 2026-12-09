# EGX data

This note settles the data question before any portfolio code. It says what is real, what is
synthetic, where each number comes from, and what we will never claim.

## Decision

Two datasets.

1. **Real:** a short table of official EGX 30 closing levels. It calibrates the synthetic series and
   checks it.
2. **Synthetic:** a generated daily series that behaves like the EGX 30. It drives the backtest and
   the stress lab.

The demo uses both. Every screen and every document labels each number as `REAL` or `SYNTHETIC`.

## 1. Real data

| Item          | Value                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| File          | `data/egx30-anchors.csv`                                                                                            |
| Rows          | 36 trading sessions                                                                                                 |
| Window        | 18 August 2026 to 8 December 2026                                                                                   |
| Content       | EGX 30 index closing level, in EGP                                                                                  |
| Source        | The Egyptian Exchange, "EGX 30 Index Data Since Inception", <https://www.egx.com.eg/en/indexdata.aspx?type=1&nav=1> |
| Second source | EGX daily report for 6 December 2026, <https://www.egx.com.eg/get_pdf.aspx?Lang=ENG&ID=1022>                        |
| Retrieved     | 9 December 2026                                                                                                     |

**What it is:** the official closing level of the EGX 30 index on those dates. Each row carries its
source URL and the retrieval date.

**What it is not:** a licensed market data feed. It is a short quotation, used to calibrate and to
check. Do not redistribute it as a feed. Replace it with a licensed feed before any commercial use.

**Published facts used for calibration:**

- Q3 2026 (1 July to 30 September): open 50,487.96, high 56,937.23, low 50,389.06, close 51,894.83.
  Source: EGX quarterly report, <https://www.egx.com.eg/get_pdf.aspx?ID=55542&Lang=ENG>.
- All-time high 56,931.41, September 2026. 52-week range 40,232.47 to 56,931.41.
  Source: Trading Economics, <https://tradingeconomics.com/egypt/stock-market>, read 9 December 2026.
- Year-on-year change on 8 December 2026: +22.15%. Same source.

## 2. Synthetic data

| Item                  | Value                                                        |
| --------------------- | ------------------------------------------------------------ |
| File                  | `data/egx30-synthetic-daily.csv` (generated, not committed)  |
| Generator             | `scripts/generate-egx30.ts`                                  |
| Command               | `npm run data:egx`                                           |
| Seed                  | 20261209                                                     |
| Sessions              | 250                                                          |
| Window                | 24 December 2025 to 8 December 2026                          |
| Calendar              | Sunday to Thursday, the EGX week. Holidays are not modelled. |
| First close           | 41,940.35 EGP                                                |
| Last close            | 51,230.14 EGP, the official close on 8 December 2026         |
| Daily volatility      | 0.013881, measured from the real anchor table                |
| Annualised volatility | 22.04%                                                       |
| Maximum drawdown      | -13.48%                                                      |

**How it is built:** a seeded random walk. The daily volatility is measured from the real anchors.
The path has one stress window of 30 sessions with 2.5 times the normal volatility. Both ends are
pinned: the last close is the official close, and the first close is the official close divided by
1.2215, the published year-on-year change. The correction is a constant drift shift, so the shape
and the volatility of the path stay as generated.

**What it is:** a made-up price path that behaves like the index.

**What it is not:** real prices, real volumes, real constituents, real corporate actions, or a
forecast. It cannot show that a strategy makes money. A good result on this series proves that the
engine runs and that the checks work. Nothing more.

**Reproducible:** the same seed gives the same bytes. Run `npm run data:egx` and compare.

## 3. Rules

- Every number in the UI and in the documents carries a `REAL` or `SYNTHETIC` label.
- No claim of an EGX feed, an EGX integration, or EGX endorsement.
- No per-stock prices until a licensed source exists.
- The backtest splits train and test by date and never reads a bar from the future.
- When a partner provides a licensed feed, only the loader changes. The engines do not.

## 4. Why not a full scraped history

The EGX sells index licensing. Bulk redistribution of a third-party series in a public repository is
not ours to do. A 36-row quotation with attribution is enough to calibrate the series and to check
it. The synthetic series covers the long window that a backtest needs.
