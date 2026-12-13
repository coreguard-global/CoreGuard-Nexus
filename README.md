# CoreGuard NEXUS

**Independent verification and portfolio intelligence for robo-advisory.**

An independent layer between an automated investment decision and its execution. NEXUS does not
replace a robo-advisor. It makes each decision understandable, testable and independently
verifiable.

Built for the FRA Sandbox robo-advisory challenge (AUC).

## Status

| Step                                                    | State                   |
| ------------------------------------------------------- | ----------------------- |
| Repository and TypeScript workspace                     | done                    |
| EGX data decision (`docs/DATA.md`)                      | done                    |
| `@nexus/intent` — Investor Intent Passport              | done                    |
| `@nexus/veritas` — independent decision verification    | done                    |
| `@nexus/portfolio` — EGX portfolio engine               | done                    |
| Worked example in `examples/verification`               | done                    |
| `@nexus/explain` — plain-Arabic reasons for the weights | done                    |
| `@nexus/scenarios` — what-if and stress tests           | done                    |
| The three screens (investor, control center, review)    | done                    |
| Real per-stock backtest (`docs/BACKTEST.md`)            | done                    |
| Documents and pitch material                            | prepared for submission |

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # lint and format
npm run typecheck
npm test
npm run build
npm run example:verdict   # the worked example: four verdicts and a receipt hash
```

Node 24 or newer. CI installs with `npm ci` from the committed `package-lock.json`.

## Layout

```
apps/web          Next.js app (Arabic-first, RTL)
packages/*        TypeScript engines, one package per engine
.github/workflows CI: install, lint, typecheck, test, build
```

## Engines

`@nexus/intent` — the Investor Intent Passport. Goals, horizon, risk tolerance, real risk capacity
(with its basis), liquidity, constraints and authorization, hashed with SHA-256 over a canonical
form. `verifyPassport` catches any edit after issue and any expired passport or authorization.
`validateIntent` returns issues without throwing, for a form.

`@nexus/veritas` — independent decision verification. Four verdicts: `INTENT` (inside the passport
constraints), `AUTHORIZATION` (inside the granted scope, value cap and automation consent),
`SUITABILITY` (inside the drawdown tolerance and horizon) and `EVIDENCE` (required inputs present,
policy matches its pin). A policy is pinned by SHA-256, and every receipt pins the decision, the
passport and the policy. The package holds no portfolio logic.

`@nexus/portfolio` — the EGX portfolio engine. Equity share is the drawdown tolerance over the
measured EGX 30 drawdown, split equally across ten EGX 30 names, then held to the single-asset and
sector caps. The rest is cash. It returns a decision in the shape VERITAS reads, and it holds no
verification rules.

`@nexus/explain` — why the weights were chosen, in plain Arabic. It reads a decision, the investor's
limits and the measured market fall, and writes five sections: equity and cash, the weights, the
limits, the loss against the tolerance, and the trade. Every number in the text comes from the
input and is also returned as data. It chooses nothing and judges nothing.

`@nexus/scenarios` — what-if stress tests on a portfolio. A test either drops the EGX 30 harder or
lowers the investor's limit, and the package reports the portfolio loss, the headroom against the
limit, and the equity share that would sit on the limit. It runs arithmetic on the current weights.
It chooses nothing and judges nothing.

## Screens

`npm run dev` opens three screens at `http://localhost:3000`, in Arabic and right to left. Each one
reads the engines at render time, with a fixed demo clock so the numbers and hashes are stable.

| Route      | Screen         | What it shows                                                               |
| ---------- | -------------- | --------------------------------------------------------------------------- |
| `/`        | Investor       | The passport, the plan, the Arabic reasons, and what a deeper fall would do |
| `/control` | Control center | The four verdicts, the engines and their versions, the policy, the receipt  |
| `/audit`   | Review unit    | The receipt as JSON, every check it passes, the key list, and one edit      |

## Data

Real: 36 official EGX 30 closes in `data/egx30-anchors.csv`, quoted from the Egyptian Exchange on
9 December 2026; and adjusted closes for nine EGX 30 names in `data/egx10-real-daily.csv`
(722 sessions, 2023-12-13 to 2026-12-10) behind `npm run backtest:egx10` — see `docs/BACKTEST.md`.
Synthetic: a seeded 250-session series from `npm run data:egx`, pinned to the real
close on both ends. Read `docs/DATA.md` before you use any number.

## Limits

- No real trading, no broker integration, no live EGX feed.
- No claim of FRA approval.
- No claim of being first in Egypt before a full competitor scan.
- Every number in this repository is recomputable from the code.

MIT licensed.
