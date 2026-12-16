# Anchorline Pilot

News-driven **paper** trading for a $100,000 Alpaca paper account, 14 to 18 Dec 2026. Public news in, trades out, each with a written, checkable reason. Learning exercise, not investment advice.

**Rule: AI proposes, code disposes.** Gemini only classifies news. Code sizes orders, applies every limit, calls the broker and edits config.

## Architecture
Data lives in Neon Postgres. An external cron (see `CRON.md`) calls CRON_SECRET-protected Next.js routes on Vercel:

| Route | When (UTC) | Does |
|---|---|---|
| `/api/cycle` | every 15 min, 14:35 to 20:45, Mon-Fri (also checks Alpaca clock) | ingest, dedupe, classify (one Gemini call), score, risk-check, place orders, snapshot |
| `/api/exits` | every 5 min, 14:00 to 20:55 | read fills back, stop loss, next-session target, session-3 forced exit, 18 Dec flatten, trim over 9.8% |
| `/api/report` | 13:45 (7:15 PM IST) | evening email, sent on quiet days too |
| `/api/inbox` | every 5 min | Gmail API (OAuth), authorise sender, apply typed config change, reply |

Code: `src/lib/risk.ts` (pure rules, unit tested), `engine.ts`, `alpaca.ts`, `ingest.ts`, `classify.ts`, `inbox.ts`, `report.ts`; dashboards `/karthik`, `/family`, `/anand` (server-rendered; the service key never reaches the browser).

## Hard rules (project.md R1 to R8)
R1 no order without news_id and URL · R2 sold within 3 sessions (Alpaca calendar, holidays handled) · R3 8% buy size, 10% cap, trim above 9.8% · R4 uses `cash` not `buying_power`, subtracts open buy orders, 10% floor · R5 headline, URL, source, time, reason, confidence, trust stored per trade · R6 only exact `squad_1@pg27.mesaschool.co` with SPF and DKIM pass; plus-aliases ignored · R7 report every evening · R8 no approval step.
Also: long only, US common stock above $5, news older than 18h ignored, skip if moved more than 6%, stop loss 4%, 3% daily loss stop, one position per ticker, max 3 per sector, max 11 open. Model down means no new buys; exits still run.

## Verify a trade
`/karthik` lists each trade with reason, headline link, source, trust and confidence. Match the order in Alpaca by `client_order_id` (`al-buy-…`, stored as `trades.buy_order_id`). Fills are read back from Alpaca, never assumed.

## Run
```bash
npm install && npm test
cp .env.example .env.local   # fill in; never commit
npm run dry-run              # prints would-be orders, sends none
```
Set `DATABASE_URL` (Neon), run `npm run migrate` to create tables and seed config, deploy to Vercel, then set up the four cron jobs in `CRON.md`.

## Known gaps
- Nothing ran or was reported on 14 and 15 Dec; nothing is backfilled.
- Family view assumes an equal 1/14 share (labelled on screen); the brief gives no weights.
- Gemini cost is an estimate from token counts. Model id comes from `GEMINI_MODEL` (default `gemini-3.1-flash-lite`); confirm against `models.list`.
- SEC 8-K feed gives item headers, not full filing text. Fed releases only raise the buy threshold by 0.10 for 3 hours.
- Event dedupe is by ticker plus the first words of the headline; near-duplicates with different wording can slip through (one position per ticker still applies).
- Gmail Authentication-Results is trusted as the receiving server's verdict.
- Dashboards have not yet been checked against live data.
