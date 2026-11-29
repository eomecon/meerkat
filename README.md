# meerkat

<p align="center">
  <b>English</b> &nbsp;|&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

An A-share daily K-line data sync service. Built with [XGo](https://github.com/goplus/xgo), it connects to [SurrealDB](https://github.com/surrealdb/surrealdb) over WebSocket and supports scheduled incremental sync plus full sync of the latest 120 trading days.

## Features

- **Full sync**: fetch the latest N trading days (120 by default) of daily K-line data in one run.
- **Incremental sync**: track the latest synced trading date per stock, fetch only missing ranges, and resume from where it left off.
- **Scheduled runs**: cron expression, weekdays at 18:00 (Asia/Shanghai) by default.
- **Non-trading-day skip**: uses the latest SSE Composite Index daily bar to decide whether today is a trading day.
- **Idempotent writes**: record IDs use `code_date`, so reruns do not create duplicates.
- **Multi-source fallback**: the Tencent daily K-line endpoint picks the best channel for Shanghai/Shenzhen vs. Beijing, and falls back to alternate domains and Sina on failure.
- **Stock classification**: industry, region, and concept tags from Eastmoney, refreshed with the stock list; a classification fetch failure is logged without failing the K-line sync.
- **Resonance signal**: integrates [flytrap](https://github.com/eomecon/flytrap) to combine EMA, MACD, KDJ, BOLL, RSI, OBV, and SAR into a score, direction, alignment, and ATR-based stop-loss reference.
- **Resonance indicator board**: recomputes the whole market's latest signals after each sync and shows the top 10 by score on the dashboard, as indicator display only — not a basis for market timing.
- **Board/ST filter**: a dashboard switch hides 300/301/688/920 and ST/*ST stocks from the indicator board, movers, and stock list.
- **Resilience**: HTTP timeouts/retries, rate limiting, per-stock failures do not abort the run, and failure state is persisted.
- **Self-healing**: when sync state is lost, falls back to the latest date in `kline`; missing ranges are filled on the next run.
- **Dashboard**: embedded web page with market overview, gainers/losers, stock search, and per-stock daily candlesticks; no separate frontend build.
- **Read-only HTTP API**: powered by [goplus/yap](https://github.com/goplus/yap), exposes overview, stock list, and K-line JSON endpoints.
- **CLI**: built on [goplus/cobra](https://github.com/goplus/cobra), with subcommands, `--help`, and shell completion.

## Data flow

```text
Sina stock list ──────> stock basics ──────────────┐
Eastmoney classify ───> industry/region/concepts ──┼──> SurrealDB (WebSocket)
Tencent daily K ──────> daily bars + change ────────┘
```

## Architecture

The backend is layered along the dependency direction, with `main.xgo` as the composition root:

```text
main.xgo
  └─> internal/web          HTTP transport: validation, JSON, static assets
        └─> internal/service application services: sync orchestration, market queries
              ├─> internal/domain   domain models and errors
              ├─> internal/analysis resonance signal: daily K to flytrap input and evaluation
              ├─> internal/store    SurrealDB repository implementation
              └─> internal/source   market data gateway: Sina list, Eastmoney classification, Tencent daily K
```

`service` defines the `SyncRepository`, `MarketRepository`, and `StockSource` interfaces; `store` and `source` implement them, so application services do not depend on a specific database or market data vendor.

HTTP routing uses XGo's native yap engine (`yap.App` / `yap.Context`), embedded as an `http.Handler` in cobra's `serve` subcommand, preserving `http.Server` timeouts, graceful shutdown, and embedded static assets.

The frontend follows MVP layering with plain ES modules and no build step:

```text
app.js              composition root: create the Presenter and start
js/model.js         Model: calls the read-only API
js/view.js          View: DOM cache, formatting, ECharts rendering
js/presenter.js     Presenter: page state, event orchestration, request sequencing
js/api.js           shared fetch and error handling
```

## Requirements

- XGo >= 1.8 (`xgo version`)
- Docker (to run [SurrealDB](https://github.com/surrealdb/surrealdb))
- Network access to the public Sina, Eastmoney, and Tencent market data endpoints

## Quick start

### 1. Start SurrealDB

```bash
docker compose -f deploy/docker-compose.yml up -d
```

It listens on `127.0.0.1:8000` by default with `root/root` credentials; data is persisted in a Docker volume.

### 2. Build

```bash
make build
```

### 3. Full sync of the latest 120 trading days

```bash
./bin/meerkat sync --mode full --days 120
```

### 4. Incremental sync

```bash
./bin/meerkat sync --mode incr
```

### 5. Run the long-running service and dashboard

```bash
./bin/meerkat serve
```

By default it runs an incremental sync at 18:00 (Asia/Shanghai) on weekdays and once at startup. Open <http://127.0.0.1:8080> for the dashboard.

## Dashboard

The page is served directly by the Go service; static assets are compiled into the binary, so no Node.js or frontend build step is required.

- Market overview: latest trading day, advancers/decliners, coverage, and total volume.
- Per-stock daily K: candlesticks, volume, MA5/10/20/60, zoom, 1M / 3M / 6M / 1Y ranges, and industry/region/concept tags.
- Resonance signal: buy / sell / neutral, score, alignment, ATR%, and stop-loss reference above the chart, with each indicator's vote.
- Gainers/losers: top gainers and losers for the latest trading day; click to switch stocks.
- Resonance indicator board: top 10 stocks by flytrap resonance score, with direction, alignment, close, and stop-loss; click to switch stocks. Indicator display only — not a basis for market timing.
- Stock list: search by code, name, or industry, paginated, with industry and latest-day quotes.
- Board/ST filter switch: hides 300/301/688/920 and ST/*ST stocks from the indicator board, movers, and stock list; the choice is remembered in the browser.
- Sync status: success / empty / failed counts, last sync time, and failure details.

### API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/overview` | Market overview, movers, resonance indicator board, and sync status |
| GET | `/api/stocks?q=&page=1&page_size=50` | Paginated stock list with industry/region and latest quotes |
| GET | `/api/kline?code=600000&days=120` | Daily K-line series, industry/region/concept classification, and the latest resonance signal |

`q` matches code, name, industry, or region. Parameter limits: `q` is at most 40 characters; `page` is 1..100000; `page_size` is 10..200 (default 50); `days` is 1..700 (default 120). `code` accepts a 6-digit code or a `sh` / `sz` / `bj` prefix. `filter=main` hides 300/301/688/920 and ST/*ST stocks; omit it or use `filter=all` to include everything.

The service listens on `127.0.0.1:8080` by default and has no built-in authentication. For external access, put it behind a reverse proxy with HTTPS and access control.

## Resonance signal

`/api/kline` calls [flytrap](https://github.com/eomecon/flytrap) to compute the latest bar's multi-indicator resonance:

- Indicators: EMA, MACD, KDJ, BOLL, RSI, OBV, and SAR; ATR does not vote and is used only for volatility filtering and stop-loss.
- Output: `direction` (`buy` / `sell` / `neutral`), `score` (-100..100), `alignment` (0..1), `atr_pct`, `stop_loss`, and each indicator's `votes`.
- Defaults: EMA 12/26, MACD 12/26/9, KDJ 9/3/3, BOLL 20/2, ATR 14, RSI 14, OBV 30, SAR 0.02/0.2; buy threshold 40, sell threshold -40, minimum alignment 0.5.
- The signal always uses the latest 120 bars at most, independent of the chart range; the first 33 bars are warm-up and `ready=true` starts at bar 34.
- The per-stock chart signal is computed at query time. After each full or incremental sync, the service also recomputes the whole market's latest signal from the stored K-lines, writes it to the `signal` table, and exposes the top 10 by score through `/api/overview`. Targeted debug runs (`--codes` / `--limit`) skip this refresh.
- Only ready, unfiltered signals participate in the board; a failed board refresh keeps the previous snapshot and does not fail the K-line sync.

## CLI

```text
meerkat sync  [--mode full|incr] [--days 120] [--limit N] [--codes 600000,000001] [--concurrency N]
meerkat serve [--cron "0 18 * * 1-5"] [--addr 127.0.0.1:8080] [--initial=true] [--skip-holidays=true]
meerkat version
```

The CLI is built on [goplus/cobra](https://github.com/goplus/cobra) and supports `--help`, command completion, and `--version`.

| Flag | Description |
| --- | --- |
| `--mode` | `full` for full sync, `incr` for incremental (default) |
| `--days` | Number of trading days for full sync; defaults to `SYNC_DAYS`, or 120 if unset |
| `--limit` | Sync only the first N stocks (debug) |
| `--codes` | Sync only the given codes / market-prefixed codes, comma-separated (debug) |
| `--concurrency` | Concurrency; defaults to `SYNC_CONCURRENCY`, or 6 if unset |
| `--cron` | Cron expression; defaults to `SYNC_CRON`, or `0 18 * * 1-5` if unset |
| `--addr` | Web listen address; defaults to `HTTP_ADDR`, or `127.0.0.1:8080` if unset |
| `--initial` | Whether `serve` syncs immediately at startup (default true) |
| `--skip-holidays` | Whether `serve` skips non-trading days (default true) |

## Configuration

All settings can be provided via environment variables; flags such as `--days` / `--concurrency` / `--cron` / `--addr` override the corresponding values. See `.env.example` for examples.

| Variable | Default | Description |
| --- | --- | --- |
| `SURREAL_URL` | `ws://127.0.0.1:8000` | SurrealDB WebSocket URL |
| `SURREAL_USER` | `root` | Username |
| `SURREAL_PASS` | `root` | Password |
| `SURREAL_NS` | `meerkat` | Namespace |
| `SURREAL_DB` | `market` | Database |
| `SYNC_CONCURRENCY` | `6` | Concurrency (1..64) |
| `SYNC_RATE_LIMIT` | `10` | Requests per second; 0 means unlimited |
| `SYNC_TIMEOUT` | `15s` | Per-request HTTP timeout |
| `SYNC_DAYS` | `120` | Number of trading days for full sync |
| `SYNC_CRON` | `0 18 * * 1-5` | Cron expression |
| `SYNC_TZ` | `Asia/Shanghai` | Scheduler timezone |
| `HTTP_ADDR` | `127.0.0.1:8080` | Web listen address |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |

## Schema

### `stock`: stock basics

| Field | Type | Description |
| --- | --- | --- |
| `code` | string | 6-digit code, e.g. `600000` |
| `symbol` | string | Market-prefixed symbol, e.g. `sh600000` |
| `name` | string | Stock name |
| `market` | string | `sh` / `sz` / `bj` |
| `industry` | option\<string\> | Eastmoney industry, e.g. `银行Ⅱ` |
| `region` | option\<string\> | Region board, e.g. `上海板块` |
| `concepts` | option\<array\<string\>\> | Concept tags, e.g. `互联网金融` |
| `updated_at` | datetime | Last update time |

Record ID is `stock:⟨code⟩`.

### `kline`: daily K-line

| Field | Type | Description |
| --- | --- | --- |
| `code` | string | Stock code |
| `trade_date` | string | Trading day `YYYY-MM-DD` |
| `open` / `high` / `low` / `close` | number | Unadjusted prices |
| `volume` | number | Volume in lots (手) |
| `change` | option\<number\> | Price change (close difference) |
| `pct_change` | option\<number\> | Percentage change (%), 4 decimal places |
| `updated_at` | datetime | Last update time |

Record ID is `kline:⟨code_date⟩`, with indexes on `(code, trade_date)` and `trade_date`.

### `signal`: latest resonance signal

| Field | Type | Description |
| --- | --- | --- |
| `code` | string | Stock code |
| `trade_date` | string | Last trading day used by the signal |
| `direction` | string | `buy` / `sell` / `neutral` |
| `score` | number | Resonance score, -100..100 |
| `alignment` | number | Indicator alignment, 0..1 |
| `ready` | bool | Whether the warm-up period is complete |
| `filtered` | bool | Whether the direction was filtered by the volatility threshold |
| `close` | number | Close price of the signal bar |
| `atr` / `atr_pct` | number | ATR and ATR as a percentage of close |
| `stop_loss` | number | ATR-based stop-loss reference |
| `updated_at` | datetime | Last refresh time |

Record ID is `signal:⟨code⟩`; the table keeps one row per stock and has an index on `score`. The board query only reads `ready = true` and `filtered = false`, ordered by `score DESC`.

### `sync_state`: sync state

| Field | Type | Description |
| --- | --- | --- |
| `code` | string | Stock code |
| `last_date` | option\<string\> | Latest trading day stored |
| `last_count` | int | Rows written in the last run |
| `status` | string | `ok` / `empty` / `error` |
| `error` | option\<string\> | Failure reason (truncated to 500 chars) |
| `last_run` | datetime | Last sync time |

## Query examples

```sql
-- Latest 10 trading days for a stock
SELECT trade_date, open, high, low, close, volume, pct_change
FROM kline
WHERE code = '600000'
ORDER BY trade_date DESC
LIMIT 10;

-- Market-wide gainers for a trading day
SELECT code, close, pct_change
FROM kline
WHERE trade_date = '2026-11-27'
ORDER BY pct_change DESC
LIMIT 20;

-- Top resonance scores
SELECT code, trade_date, direction, score, alignment, close, stop_loss
FROM signal
WHERE ready = true AND filtered = false
ORDER BY score DESC
LIMIT 10;

-- Stocks whose last sync failed
SELECT code, last_date, error, last_run
FROM sync_state
WHERE status = 'error'
ORDER BY last_run DESC;

-- Industry distribution
SELECT industry, count() AS stocks
FROM stock
WHERE industry IS NOT NONE
GROUP BY industry
ORDER BY stocks DESC;
```

## Data conventions and limitations

- Market data comes from Tencent's public endpoints first, using **unadjusted** daily K-lines; volume is in **lots (手)**. For Tencent STAR Market (688/689) daily K-lines, raw volume is in shares and is converted to lots during sync; when Tencent is unavailable, the client falls back to Sina, where volume is also converted from shares to lots.
- `pct_change` is computed from unadjusted closes. Ex-dividend/ex-rights days can show large jumps (e.g. 000028 implemented `10派6.16元送1股` on 2026-06-24, and `pct_change` was about -13.7% that day); this is expected for unadjusted data.
- Runs before 15:30 on a trading day do not write the current day's still-forming K-line.
- New listings and suspended stocks may return fewer than 120 bars; the available count is written as-is.
- Industry, region, and concept tags come from Eastmoney's public quote list and are refreshed with the stock list on every sync. A classification failure is logged and preserves previously stored values; it does not fail the run.
- The per-stock signal is computed at query time from the latest 120 bars at most; it stays in warm-up until 34 bars are available. The market-wide ranking is a snapshot refreshed after each full-market sync, so it reflects the latest stored trading day. Technical indicators are lagging and the signal is for research only; the board is indicator display only — not a basis for market timing.
- Full sync refreshes the stock list and overwrites existing data in the window; incremental sync rewrites the latest bar to correct it.
- Public endpoints may rate-limit or change; tune `SYNC_RATE_LIMIT` and `SYNC_CONCURRENCY` to adjust fetch speed.

## Development

```bash
make test     # xgo test ./...
make build    # build bin/meerkat
```

Directory layout:

```text
README.md                  English README (default)
README.zh-CN.md            简体中文 README
main.xgo                   composition root: CLI, scheduler, dependency wiring
internal/config            environment configuration
internal/domain            domain models and errors
internal/service           application services: sync orchestration, market queries
internal/analysis          resonance signal: flytrap adapter and evaluation
internal/source            market data gateway: Sina list / Eastmoney classification / Tencent daily K
internal/store             SurrealDB repository: schema, reads/writes, dashboard queries
internal/web               HTTP transport (yap routing) and static page hosting
internal/web/assets        embedded pages, styles, scripts, and ECharts
  static/app.js            frontend composition root
  static/js/api.js         shared request and error handling
  static/js/model.js       Model: data access
  static/js/view.js        View: DOM, formatting, charts
  static/js/presenter.js   Presenter: state and interaction orchestration
deploy/docker-compose.yml  SurrealDB deployment
```

## Notes

- For production, change the default SurrealDB credentials and update `SURREAL_USER` / `SURREAL_PASS` accordingly.
- This project is for market data synchronization only and does not constitute investment advice.
