# meerkat

<p align="center">
  <a href="README.md">English</a> &nbsp;|&nbsp; <b>简体中文</b>
</p>

A 股日 K 数据同步服务。使用 [XGo](https://github.com/goplus/xgo) 开发，通过 WebSocket 连接 [SurrealDB](https://github.com/surrealdb/surrealdb)，支持定时增量同步和全量同步最近 120 个交易日。

## 特性

- **全量同步**：一次拉取最近 N 个交易日（默认 120）的日 K 数据。
- **增量同步**：按股票记录最近交易日，只拉取缺失区间，支持断点续传。
- **定时任务**：cron 表达式，默认工作日 18:00（Asia/Shanghai）。
- **非交易日跳过**：以上证指数最近日 K 判断当天是否为交易日。
- **幂等写入**：记录 ID 为 `代码_日期`，重复执行不会产生重复数据。
- **多源容错**：腾讯日 K 接口按沪深/北交所选择最优通道，失败时自动降级到备用域名和新浪行情。
- **个股分类**：从东财获取行业、地域和概念标签，随股票列表一起刷新；分类拉取失败只记录日志，不影响日 K 同步。
- **共振信号**：接入 [flytrap](https://github.com/eomecon/flytrap)，用 EMA、MACD、KDJ、BOLL、RSI、OBV、SAR 计算多指标共振评分、方向、一致度和 ATR 止损参考。
- **指标共振榜**：每次同步后重算全市场最新信号，看板按共振分数排序并列展示前 10 只，仅指标展示，不构成择时依据。
- **板块过滤**：看板开关可隐藏 300/301/688/920 与 ST/*ST 股票，作用于指标共振榜、涨跌幅榜和股票列表。
- **容错**：HTTP 超时/重试、请求限速、单只股票失败不影响整体，失败状态落库。
- **自动修复**：同步状态丢失时回退查询 kline 最新日期；缺失区间会在下次同步补齐。
- **行情看板**：内嵌 Web 页面，展示市场概览、涨跌幅榜、股票搜索与个股日 K 线，无需单独构建前端。
- **只读 HTTP API**：基于 [goplus/yap](https://github.com/goplus/yap)，提供概览、股票列表和 K 线 JSON 接口，便于二次开发。
- **命令行**：基于 [goplus/cobra](https://github.com/goplus/cobra)，支持子命令、`--help` 与 shell 补全。

## 数据流

```text
新浪财经股票列表 ────> 股票基础信息 ─────────────┐
东财个股分类 ────────> 行业/地域/概念 ───────────┼──> SurrealDB (WebSocket)
腾讯日 K ────────────> 日 K 与涨跌计算 ──────────┘
```

## 架构

后端按依赖方向分层，`main.xgo` 作为组合根完成依赖装配：

```text
main.xgo
  └─> internal/web          HTTP 传输层：参数校验、JSON、静态资源
        └─> internal/service 应用服务：同步编排、行情查询用例
              ├─> internal/domain   领域模型与错误
              ├─> internal/analysis 共振信号：日 K 转 flytrap 输入并计算
              ├─> internal/store    SurrealDB 仓储实现
              └─> internal/source   行情源网关：新浪列表、东财分类、腾讯日 K
```

`service` 定义 `SyncRepository`、`MarketRepository`、`StockSource` 接口，`store` 与 `source` 分别实现，因此应用服务不依赖具体的数据库或行情供应商。

HTTP 路由使用 XGo 原生的 yap 引擎（`yap.App` / `yap.Context`），以 `http.Handler` 形式嵌入 cobra 的 `serve` 子命令，保留 `http.Server` 的超时、优雅退出和内嵌静态资源。

前端采用 MVP 分层，纯 ES Module，无需构建：

```text
app.js              组合根：创建 Presenter 并启动
js/model.js         Model：调用只读 API
js/view.js          View：DOM 缓存、格式化、ECharts 渲染
js/presenter.js     Presenter：页面状态、事件编排、请求时序
js/api.js           统一的 fetch 与错误处理
```

## 环境要求

- XGo >= 1.8（`xgo version`）
- Docker（用于运行 [SurrealDB](https://github.com/surrealdb/surrealdb)）
- 可访问新浪、东财、腾讯公开行情接口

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
- 个股日 K：蜡烛图、成交量、MA5/10/20/60、缩放、1 月 / 3 月 / 6 月 / 1 年切换，以及行业/地域/概念标签。
- 共振信号：K 线上方展示买入 / 卖出 / 中性、评分、一致度、ATR% 与止损参考，并附各指标投票。
- 涨跌幅榜：最近交易日涨幅榜与跌幅榜，点击切换个股。
- 指标共振榜：按 flytrap 共振分数排序展示前 10 只，附方向、一致度、收盘价与止损参考，点击切换个股；仅指标展示，不构成择时依据。
- 股票列表：按代码、名称或行业搜索，分页浏览，附带行业与最近交易日快照。
- 板块过滤开关：隐藏 300/301/688/920 与 ST/*ST 股票，作用于指标共振榜、涨跌幅榜和股票列表，选择会保存在浏览器。
- 同步状态：成功 / 空数据 / 失败数量、最近同步时间与失败明细。

### API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/overview` | 市场概览、涨跌幅榜、共振指标榜与同步状态 |
| GET | `/api/stocks?q=&page=1&page_size=50` | 股票分页列表及行业/地域、最近行情快照 |
| GET | `/api/kline?code=600000&days=120` | 个股日 K 序列、行业/地域/概念分类及最新共振信号 |

`q` 匹配代码、名称、行业或地域。参数限制：`q` 最多 40 个字符；`page` 为 1..100000；`page_size` 为 10..200（默认 50）；`days` 为 1..700（默认 120）。`code` 支持 6 位代码或 `sh` / `sz` / `bj` 前缀。`filter=main` 隐藏 300/301/688/920 与 ST/*ST 股票，省略或传 `filter=all` 显示全部。

服务默认只监听 `127.0.0.1:8080`，且不内置登录鉴权。需要对外访问时，请通过反向代理增加 HTTPS 与访问控制。

## 共振信号

`/api/kline` 会调用 [flytrap](https://github.com/eomecon/flytrap) 计算最新一根 K 线的多指标共振结果：

- 指标：EMA、MACD、KDJ、BOLL、RSI、OBV、SAR；ATR 不参与方向投票，只用于波动过滤和止损。
- 输出：`direction`（`buy` / `sell` / `neutral`）、`score`（-100..100）、`alignment`（0..1）、`atr_pct`、`stop_loss`，以及各指标的 `votes`。
- 默认参数：EMA 12/26、MACD 12/26/9、KDJ 9/3/3、BOLL 20/2、ATR 14、RSI 14、OBV 30、SAR 0.02/0.2；买入阈值 40、卖出阈值 -40、最小一致度 0.5。
- 信号固定使用最近最多 120 根 K 线，与图表周期无关；前 33 根为指标预热期，第 34 根开始 `ready=true`。
- 个股图表信号在查询时计算；每次全市场同步结束后，服务还会基于已入库 K 线重算全市场最新信号并写入 `signal` 表，由 `/api/overview` 返回评分前 10。使用 `--codes` / `--limit` 的定向调试同步不会触发这次刷新。
- 只有已完成预热且未被波动阈值过滤的信号参与共振榜；刷新失败时保留上一次快照，不影响日 K 同步结果。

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
| `industry` | option\<string\> | 东财行业，如 `银行Ⅱ` |
| `region` | option\<string\> | 地域板块，如 `上海板块` |
| `concepts` | option\<array\<string\>\> | 概念标签，如 `互联网金融` |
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

### `signal`：最新共振信号

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | string | 股票代码 |
| `trade_date` | string | 信号使用的最近交易日 |
| `direction` | string | `buy` / `sell` / `neutral` |
| `score` | number | 共振评分，-100..100 |
| `alignment` | number | 指标一致度，0..1 |
| `ready` | bool | 是否已完成预热 |
| `filtered` | bool | 是否被波动阈值过滤 |
| `close` | number | 信号 K 线收盘价 |
| `atr` / `atr_pct` | number | ATR 及 ATR 占收盘价百分比 |
| `stop_loss` | number | 基于 ATR 的止损参考 |
| `updated_at` | datetime | 最近刷新时间 |

记录 ID 为 `signal:⟨代码⟩`，每只股票保留一行，并建立 `score` 索引。共振榜只读取 `ready = true` 且 `filtered = false` 的记录，按 `score` 降序排列。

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

-- 共振分数前 10
SELECT code, trade_date, direction, score, alignment, close, stop_loss
FROM signal
WHERE ready = true AND filtered = false
ORDER BY score DESC
LIMIT 10;

-- 查看同步失败的股票
SELECT code, last_date, error, last_run
FROM sync_state
WHERE status = 'error'
ORDER BY last_run DESC;

-- 行业分布
SELECT industry, count() AS stocks
FROM stock
WHERE industry IS NOT NONE
GROUP BY industry
ORDER BY stocks DESC;
```

## 数据口径与限制

- 行情源优先腾讯公开接口，采用**不复权**日 K；成交量单位为**手**。腾讯科创板（688/689）日 K 的成交量原始单位为股，同步时统一换算为手；腾讯不可用时自动降级到新浪，成交量也会由股换算为手。
- `pct_change` 基于不复权收盘价计算。除权除息日会出现较大跳变（例如 000028 在 2026-06-24 实施 `10派6.16元送1股`，当日 `pct_change` 约为 -13.7%），这是不复权数据的正常现象。
- 当天 15:30 之前运行不会写入当日尚未定型的 K 线。
- 新股、停牌股票返回不足 120 根时，按实际可用数量写入。
- 行业、地域和概念标签来自东财公开行情列表，每次同步随股票列表一起刷新。分类拉取失败只记录日志并保留已有值，不影响本次同步。
- 个股共振信号基于最近最多 120 根 K 线在查询时计算，K 线不足 34 根时处于预热期。全市场共振榜是每次全市场同步后生成的快照，对应最近一个已入库交易日。技术指标均为滞后指标，信号仅供研究参考；榜单仅指标展示，不构成择时依据。
- 全量同步会刷新股票列表并覆盖窗口内已有数据；增量同步会重写最近一根 K 线以修正数据。
- 公开接口可能限流或调整，可通过 `SYNC_RATE_LIMIT`、`SYNC_CONCURRENCY` 调整抓取速度。

## 开发

```bash
make test     # xgo test ./...
make build    # 生成 bin/meerkat
```

目录结构：

```text
README.md                  英文 README（默认）
README.zh-CN.md            简体中文 README
main.xgo                   组合根：CLI、定时任务、依赖装配
internal/config            环境变量配置
internal/domain            领域模型与错误
internal/service           应用服务：同步编排、行情查询
internal/analysis          共振信号：flytrap 适配与计算
internal/source            行情源网关：新浪列表 / 东财分类 / 腾讯日 K
internal/store             SurrealDB 仓储：表结构、读写与看板查询
internal/web               HTTP 传输层（yap 路由）与静态页面托管
internal/web/assets        内嵌页面、样式、脚本与 ECharts
  static/app.js            前端组合根
  static/js/api.js         统一请求与错误处理
  static/js/model.js       Model：数据访问
  static/js/view.js        View：DOM、格式化与图表
  static/js/presenter.js   Presenter：状态与交互编排
deploy/docker-compose.yml  SurrealDB 部署
```

## 说明

- 生产环境请修改 SurrealDB 默认账号密码，并同步更新 `SURREAL_USER` / `SURREAL_PASS`。
- 本项目仅用于行情数据同步，不构成任何投资建议。
