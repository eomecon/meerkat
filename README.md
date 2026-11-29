# meerkat

A 股日 K 数据同步服务。使用 [XGo](https://github.com/goplus/xgo) 开发，通过 WebSocket 连接 SurrealDB，支持定时增量同步和全量同步最近 120 个交易日。

## 特性

- **全量同步**：一次拉取最近 N 个交易日（默认 120）的日 K 数据。
- **增量同步**：按股票记录最近交易日，只拉取缺失区间，支持断点续传。
- **定时任务**：cron 表达式，默认工作日 18:00（Asia/Shanghai）。
- **非交易日跳过**：以上证指数最近日 K 判断当天是否为交易日。
- **幂等写入**：记录 ID 为 `代码_日期`，重复执行不会产生重复数据。
- **多源容错**：腾讯日 K 接口按沪深/北交所选择最优通道，失败时自动降级到备用域名和新浪行情。
- **容错**：HTTP 超时/重试、请求限速、单只股票失败不影响整体，失败状态落库。
- **自动修复**：同步状态丢失时回退查询 kline 最新日期；缺失区间会在下次同步补齐。
- **行情看板**：内嵌 Web 页面，展示市场概览、涨跌幅榜、股票搜索与个股日 K 线，无需单独构建前端。
- **只读 HTTP API**：提供概览、股票列表和 K 线 JSON 接口，便于二次开发。
- **命令行**：基于 [goplus/cobra](https://github.com/goplus/cobra)，支持子命令、`--help` 与 shell 补全。

## 数据流

```text
新浪财经股票列表 ─────────────────┐
                                 ├──> 并发拉取/解析 ──> 计算涨跌 ──> SurrealDB (WebSocket)
腾讯日 K（沪深 kline / 北交所 newfqkline，失败降级新浪）──┘
```

## 环境要求

- XGo >= 1.8（`xgo version`）
- Docker（用于运行 SurrealDB）
- 可访问新浪、腾讯公开行情接口

## 快速开始

### 1. 启动 SurrealDB

```bash
docker compose -f deploy/docker-compose.yml up -d
```

默认监听 `127.0.0.1:8000`，账号 `root/root`，数据持久化到 Docker volume。

### 2. 构建

```bash
make build
```

### 3. 全量同步最近 120 个交易日

```bash
./bin/meerkat sync --mode full --days 120
```

### 4. 增量同步

```bash
./bin/meerkat sync --mode incr
```

### 5. 启动常驻服务与行情看板

```bash
./bin/meerkat serve
```

默认在每个工作日 18:00（Asia/Shanghai）执行一次增量同步，启动时立即执行一次。浏览器打开 <http://127.0.0.1:8080> 即可查看行情看板。

## 行情看板

页面由 Go 服务直接托管，静态资源编译进二进制，不需要 Node.js 或前端构建步骤。

- 市场概览：最新交易日、涨跌家数、覆盖率和总成交量。
- 个股日 K：蜡烛图、成交量、MA5/10/20/60、缩放与 1 月 / 3 月 / 6 月 / 1 年切换。
- 涨跌幅榜：最近交易日涨幅榜与跌幅榜，点击切换个股。
- 股票列表：按代码或名称搜索，分页浏览，附带最近交易日快照。
- 同步状态：成功 / 空数据 / 失败数量、最近同步时间与失败明细。

### API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/overview` | 市场概览、涨跌幅榜与同步状态 |
| GET | `/api/stocks?q=&page=1&page_size=50` | 股票分页列表及最近行情快照 |
| GET | `/api/kline?code=600000&days=120` | 个股日 K 序列 |

参数限制：`q` 最多 40 个字符；`page` 为 1..100000；`page_size` 为 10..200（默认 50）；`days` 为 1..700（默认 120）。`code` 支持 6 位代码或 `sh` / `sz` / `bj` 前缀。

服务默认只监听 `127.0.0.1:8080`，且不内置登录鉴权。需要对外访问时，请通过反向代理增加 HTTPS 与访问控制。

## 命令行

```text
meerkat sync  [--mode full|incr] [--days 120] [--limit N] [--codes 600000,000001] [--concurrency N]
meerkat serve [--cron "0 18 * * 1-5"] [--addr 127.0.0.1:8080] [--initial=true] [--skip-holidays=true]
meerkat version
```

命令行基于 [goplus/cobra](https://github.com/goplus/cobra)，支持 `--help`、命令补全和 `--version`。

| 参数 | 说明 |
| --- | --- |
| `--mode` | `full` 全量、`incr` 增量（默认） |
| `--days` | 全量同步的交易日数量，默认读取 `SYNC_DAYS`，未设置时为 120 |
| `--limit` | 只同步前 N 只股票，调试用 |
| `--codes` | 只同步指定代码/带市场前缀代码，逗号分隔，调试用 |
| `--concurrency` | 并发数，默认读取 `SYNC_CONCURRENCY`，未设置时为 6 |
| `--cron` | 定时表达式，默认读取 `SYNC_CRON`，未设置时为 `0 18 * * 1-5` |
| `--addr` | Web 服务监听地址，默认读取 `HTTP_ADDR`，未设置时为 `127.0.0.1:8080` |
| `--initial` | serve 启动时是否立即同步，默认 true |
| `--skip-holidays` | serve 是否跳过非交易日，默认 true |

## 配置

全部配置均可通过环境变量设置，`--days` / `--concurrency` / `--cron` / `--addr` 等命令行参数可覆盖对应配置。`.env.example` 提供了示例。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SURREAL_URL` | `ws://127.0.0.1:8000` | SurrealDB WebSocket 地址 |
| `SURREAL_USER` | `root` | 用户名 |
| `SURREAL_PASS` | `root` | 密码 |
| `SURREAL_NS` | `meerkat` | 命名空间 |
| `SURREAL_DB` | `market` | 数据库 |
| `SYNC_CONCURRENCY` | `6` | 并发数（1..64） |
| `SYNC_RATE_LIMIT` | `10` | 每秒请求上限，0 表示不限速 |
| `SYNC_TIMEOUT` | `15s` | 单次 HTTP 超时 |
| `SYNC_DAYS` | `120` | 全量交易日数量 |
| `SYNC_CRON` | `0 18 * * 1-5` | 定时表达式 |
| `SYNC_TZ` | `Asia/Shanghai` | 定时任务时区 |
| `HTTP_ADDR` | `127.0.0.1:8080` | Web 服务监听地址 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |

## 表结构

### `stock`：股票基础信息

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | string | 6 位代码，如 `600000` |
| `symbol` | string | 带市场前缀，如 `sh600000` |
| `name` | string | 股票名称 |
| `market` | string | `sh` / `sz` / `bj` |
| `updated_at` | datetime | 更新时间 |

记录 ID 为 `stock:⟨代码⟩`。

### `kline`：日 K 线

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | string | 股票代码 |
| `trade_date` | string | 交易日 `YYYY-MM-DD` |
| `open` / `high` / `low` / `close` | number | 未复权价格 |
| `volume` | number | 成交量，单位：手 |
| `change` | option\<number\> | 涨跌额（收盘价差） |
| `pct_change` | option\<number\> | 涨跌幅（%），保留 4 位小数 |
| `updated_at` | datetime | 更新时间 |

记录 ID 为 `kline:⟨代码_日期⟩`，并建立 `(code, trade_date)` 与 `trade_date` 索引。

### `sync_state`：同步状态

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | string | 股票代码 |
| `last_date` | option\<string\> | 已入库的最近交易日 |
| `last_count` | int | 最近一次写入的行数 |
| `status` | string | `ok` / `empty` / `error` |
| `error` | option\<string\> | 失败原因（截断至 500 字符） |
| `last_run` | datetime | 最近一次同步时间 |

## 查询示例

```sql
-- 某只股票最近 10 个交易日
SELECT trade_date, open, high, low, close, volume, pct_change
FROM kline
WHERE code = '600000'
ORDER BY trade_date DESC
LIMIT 10;

-- 某个交易日全市场涨幅榜
SELECT code, close, pct_change
FROM kline
WHERE trade_date = '2026-11-27'
ORDER BY pct_change DESC
LIMIT 20;

-- 查看同步失败的股票
SELECT code, last_date, error, last_run
FROM sync_state
WHERE status = 'error'
ORDER BY last_run DESC;
```

## 数据口径与限制

- 行情源优先腾讯公开接口，采用**不复权**日 K；成交量单位为**手**。腾讯科创板（688/689）日 K 的成交量原始单位为股，同步时统一换算为手；腾讯不可用时自动降级到新浪，成交量也会由股换算为手。
- `pct_change` 基于不复权收盘价计算。除权除息日会出现较大跳变（例如 000028 在 2026-06-24 实施 `10派6.16元送1股`，当日 `pct_change` 约为 -13.7%），这是不复权数据的正常现象。
- 当天 15:30 之前运行不会写入当日尚未定型的 K 线。
- 新股、停牌股票返回不足 120 根时，按实际可用数量写入。
- 全量同步会刷新股票列表并覆盖窗口内已有数据；增量同步会重写最近一根 K 线以修正数据。
- 公开接口可能限流或调整，可通过 `SYNC_RATE_LIMIT`、`SYNC_CONCURRENCY` 调整抓取速度。

## 开发

```bash
make test     # xgo test ./...
make build    # 生成 bin/meerkat
```

目录结构：

```text
main.xgo                  CLI 入口与定时任务
internal/config           环境变量配置
internal/source           新浪列表 / 腾讯日 K 抓取与解析
internal/store            SurrealDB 读写、表结构与看板查询
internal/syncer           同步编排、并发、增量计算
internal/web              HTTP API、静态页面托管
internal/web/assets       内嵌页面、样式、脚本与 ECharts
deploy/docker-compose.yml SurrealDB 部署
```

## 说明

- 生产环境请修改 SurrealDB 默认账号密码，并同步更新 `SURREAL_USER` / `SURREAL_PASS`。
- 本项目仅用于行情数据同步，不构成任何投资建议。
