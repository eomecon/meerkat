import { api } from './api.js';

const MA_COLORS = {
  5: '#f2b44b',
  10: '#5aa9ff',
  20: '#b388ff',
  60: '#3ddc97',
};
const MA_PERIODS = [5, 10, 20, 60];
const UP_COLOR = '#f6465d';
const DOWN_COLOR = '#0ecb81';
const FLAT_COLOR = '#8b98ab';
export const SIGNAL_LABELS = { buy: '买入', sell: '卖出', neutral: '中性' };

const KIND_ORDER = [
  ['absorb', '低吸筑底'],
  ['range_cost', '箱体降成本'],
  ['breakout', '放量突破'],
  ['weak_rebound', '无量反抽'],
  ['distribution', '放量滞涨'],
  ['limit_board', '一字/连板'],
  ['abandoned', '地量遗弃'],
  ['unknown', '未分类'],
];
const KIND_LABEL = new Map(KIND_ORDER);

const TIER_ORDER = ['A', 'B', 'C'];
const TIER_LABEL = { A: 'A 板块内', B: 'B 板块外', C: 'C 观察' };
const GRADE_ORDER = ['full', 'near'];
const GRADE_LABEL = { full: '完整', near: '有瑕疵' };
const PATTERN_LABEL = {
  sudden_turn: '突然拐头',
  small_turn: '小转折',
  choppy: '大幅震荡',
  extended: '位置偏高',
  unknown: '未定',
};

const LIST_HINTS = {
  stocks: '全部 A 股 · 按代码排序',
  movers: '最新交易日涨跌幅前列 · 点击查看 K 线',
  billboard: '最新交易日龙虎榜 · 点击行查看席位明细',
  ranking: '按多指标共振分数排序 · 指标展示',
  screen: 'MA5/MA20 拐点分类 · 全量保留',
  firstboard: '质量首板 A/B/C 三档 · 点击查看 K 线',
  turnwatch: '刚拐头、未涨停 · 点击查看 K 线',
};

const intFormatter = new Intl.NumberFormat('zh-CN');

function fmtInt(value) {
  return Number.isFinite(value) ? intFormatter.format(Math.round(value)) : '—';
}

export function fmtPrice(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

export function fmtSigned(value) {
  if (!Number.isFinite(value)) return '—';
  return (value > 0 ? '+' : '') + value.toFixed(2);
}

export function fmtPct(value) {
  if (!Number.isFinite(value)) return '—';
  return (value > 0 ? '+' : '') + value.toFixed(2) + '%';
}

export function fmtCompact(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e8) return (value / 1e8).toFixed(2) + ' 亿';
  if (abs >= 1e4) return (value / 1e4).toFixed(2) + ' 万';
  return intFormatter.format(Math.round(value));
}

function fmtAxisVolume(value) {
  if (!Number.isFinite(value)) return '';
  if (value >= 1e8) return (value / 1e8).toFixed(1) + '亿';
  if (value >= 1e4) return (value / 1e4).toFixed(0) + '万';
  return String(value);
}

function fmtDateTime(raw) {
  if (!raw) return '—';
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return String(raw);
  return m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
}

export function dirClass(value) {
  if (!Number.isFinite(value)) return 'flat';
  if (value > 0) return 'up';
  if (value < 0) return 'down';
  return 'flat';
}

export function marketLabel(market) {
  const value = String(market || '').toLowerCase();
  if (value === 'sh') return 'SH';
  if (value === 'sz') return 'SZ';
  if (value === 'bj') return 'BJ';
  return value ? value.toUpperCase().slice(0, 2) : '';
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function fmtFixed(value, digits = 2) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(digits) : '—';
}

function fmtPos(value) {
  const num = Number(value);
  return Number.isFinite(num) ? (num * 100).toFixed(0) + '%' : '—';
}

function fmtSlope(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '<span class="flat">—</span>';
  return '<span class="' + dirClass(num) + '">' + fmtSigned(num) + '</span>';
}

function kindLabel(kind) {
  return KIND_LABEL.get(kind) || kind || '未分类';
}

function kindTag(kind) {
  const key = KIND_LABEL.has(kind) ? kind : 'unknown';
  return '<span class="kind-tag kind-' + key + '">' + escapeHtml(kindLabel(kind)) + '</span>';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function movingAverage(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = Number((sum / period).toFixed(3));
  }
  return out;
}

export function buildChartOption(items) {
  const dates = items.map((p) => p.date);
  const ohlc = items.map((p) => [p.open, p.close, p.low, p.high]);
  const closes = items.map((p) => p.close);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const volumes = items.map((p) => {
    let color = FLAT_COLOR;
    if (p.close > p.open) color = 'rgba(246, 70, 93, 0.55)';
    else if (p.close < p.open) color = 'rgba(14, 203, 129, 0.55)';
    return { value: p.volume, itemStyle: { color } };
  });

  const maData = {};
  for (const period of MA_PERIODS) {
    maData[period] = movingAverage(closes, period);
  }

  const maSeries = MA_PERIODS.map((period) => ({
    name: 'MA' + period,
    type: 'line',
    data: maData[period],
    smooth: true,
    showSymbol: false,
    connectNulls: false,
    lineStyle: { width: 1.2, color: MA_COLORS[period] },
    itemStyle: { color: MA_COLORS[period] },
    emphasis: { focus: 'series' },
    z: 4,
  }));

  const fontFamily = window.getComputedStyle(document.body).fontFamily;

  return {
    animation: !reducedMotion,
    animationDuration: 320,
    backgroundColor: 'transparent',
    textStyle: { fontFamily, color: '#a9b4c4' },
    tooltip: {
      trigger: 'axis',
      confine: true,
      borderWidth: 1,
      borderColor: '#2a3546',
      backgroundColor: 'rgba(15, 21, 30, 0.96)',
      padding: 10,
      textStyle: { color: '#e8eef7', fontSize: 12, fontFamily },
      extraCssText: 'box-shadow: 0 12px 30px -12px rgba(0,0,0,.8); border-radius: 9px;',
      axisPointer: {
        type: 'cross',
        crossStyle: { color: '#3a4658' },
        label: { backgroundColor: '#26303f', color: '#dfe7f2', fontSize: 10.5 },
      },
      formatter(params) {
        if (!params || !params.length) return '';
        const point = items[params[0].dataIndex];
        if (!point) return '';
        const cls = dirClass(point.pct_change != null ? point.pct_change : point.change);
        let html = '<div class="tt"><div class="tt-date">' + escapeHtml(point.date) + '</div>';
        const rows = [
          ['开盘', fmtPrice(point.open), ''],
          ['最高', fmtPrice(point.high), ''],
          ['最低', fmtPrice(point.low), ''],
          ['收盘', fmtPrice(point.close), cls],
          ['涨跌额', fmtSigned(point.change), cls],
          ['涨跌幅', fmtPct(point.pct_change), cls],
          ['成交量', fmtCompact(point.volume) + ' 手', ''],
        ];
        for (const [label, value, valueClass] of rows) {
          html += '<div class="tt-row"><span>' + label + '</span><b class="' + valueClass + '">' + value + '</b></div>';
        }
        for (const period of MA_PERIODS) {
          const value = maData[period][params[0].dataIndex];
          if (value == null) continue;
          html += '<div class="tt-row"><span>MA' + period + '</span><b>' + value.toFixed(2) + '</b></div>';
        }
        return html + '</div>';
      },
    },
    legend: {
      data: MA_PERIODS.map((period) => 'MA' + period),
      top: 4,
      right: 16,
      itemWidth: 14,
      itemHeight: 3,
      icon: 'roundRect',
      textStyle: { color: '#748196', fontSize: 11, fontFamily },
      inactiveColor: '#3b4657',
    },
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    grid: [
      { left: 12, right: 18, top: 38, height: '58%', containLabel: true },
      { left: 12, right: 18, top: '73%', height: '14%', containLabel: true },
    ],
    xAxis: [
      {
        type: 'category',
        data: dates,
        boundaryGap: true,
        axisLine: { lineStyle: { color: '#243044' } },
        axisTick: { show: false },
        axisLabel: { show: false },
        splitLine: { show: false },
        axisPointer: { label: { show: false } },
      },
      {
        type: 'category',
        gridIndex: 1,
        data: dates,
        boundaryGap: true,
        axisLine: { lineStyle: { color: '#243044' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#748196',
          fontSize: 10.5,
          hideOverlap: true,
          formatter: (value) => String(value).slice(5),
        },
        splitLine: { show: false },
      },
    ],
    yAxis: [
      {
        scale: true,
        position: 'left',
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#748196',
          fontSize: 10.5,
          formatter: (value) => Number(value).toFixed(2),
        },
        splitLine: { lineStyle: { color: '#19212d' } },
      },
      {
        scale: true,
        gridIndex: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#5f6c80',
          fontSize: 9.5,
          formatter: fmtAxisVolume,
        },
        splitLine: { show: false },
        splitNumber: 2,
      },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: 0, end: 100, minValueSpan: 10 },
      {
        type: 'slider',
        xAxisIndex: [0, 1],
        bottom: 4,
        height: 16,
        start: 0,
        end: 100,
        borderColor: 'transparent',
        backgroundColor: 'rgba(255,255,255,0.02)',
        fillerColor: 'rgba(242,180,75,0.12)',
        handleStyle: { color: '#f2b44b', borderColor: '#f2b44b' },
        moveHandleStyle: { color: '#2a3546' },
        dataBackground: {
          lineStyle: { color: '#243044' },
          areaStyle: { color: 'rgba(36,48,68,0.4)' },
        },
        selectedDataBackground: {
          lineStyle: { color: '#5c6d86' },
          areaStyle: { color: 'rgba(92,109,134,0.25)' },
        },
        textStyle: { color: '#748196', fontSize: 10 },
        brushSelect: false,
      },
    ],
    series: [
      {
        name: '日K',
        type: 'candlestick',
        data: ohlc,
        barMaxWidth: 12,
        itemStyle: {
          color: UP_COLOR,
          color0: DOWN_COLOR,
          borderColor: UP_COLOR,
          borderColor0: DOWN_COLOR,
        },
        emphasis: { itemStyle: { borderWidth: 1.5 } },
      },
      {
        name: '成交量',
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: volumes,
        barWidth: '60%',
      },
      ...maSeries,
    ],
  };
}

export class DashboardView {
  constructor(handlers) {
    this.handlers = handlers || {};
    const $ = (id) => document.getElementById(id);
    this.dom = {
      marketPill: $('market-pill'),
      syncPill: $('sync-pill'),
      marketDate: $('market-date'),
      syncPillText: $('sync-pill-text'),
      refreshBtn: $('refresh-btn'),
      filterToggle: $('filter-toggle'),
      banner: $('banner'),
      bannerText: $('banner-text'),
      bannerRetry: $('banner-retry'),

      kpiDate: $('kpi-date'),
      kpiCoverage: $('kpi-coverage'),
      kpiUp: $('kpi-up'),
      kpiDown: $('kpi-down'),
      kpiFlat: $('kpi-flat'),
      kpiStocks: $('kpi-stocks'),
      kpiCovered: $('kpi-covered'),
      kpiVolume: $('kpi-volume'),
      breadthBar: $('breadth-bar'),
      bUp: $('b-up'),
      bFlat: $('b-flat'),
      bDown: $('b-down'),

      gainersList: $('gainers-list'),
      losersList: $('losers-list'),
      moversDate: $('movers-date'),

      listTabs: $('list-tabs'),
      listHint: $('list-hint'),
      panelStocks: $('panel-stocks'),
      panelMovers: $('panel-movers'),
      panelBillboard: $('panel-billboard'),
      panelRanking: $('panel-ranking'),
      panelScreen: $('panel-screen'),
      panelFirstBoard: $('panel-firstboard'),
      panelTurnWatch: $('panel-turnwatch'),

      billboardDate: $('billboard-date'),
      northToggle: $('north-toggle'),
      billboardRows: $('billboard-rows'),
      billboardInfo: $('billboard-info'),
      bbModal: $('billboard-modal'),
      bbTitle: $('bb-title'),
      bbSub: $('bb-sub'),
      bbReason: $('bb-reason'),
      bbBuySeats: $('bb-buy-seats'),
      bbSellSeats: $('bb-sell-seats'),
      bbClose: $('bb-close'),
      bbPrice: $('bb-price'),
      bbChange: $('bb-change'),
      bbChartDate: $('bb-chart-date'),
      bbRange: $('bb-range'),
      bbChartEl: $('bb-chart'),
      bbChartOverlay: $('bb-chart-overlay'),
      bbChartMsg: $('bb-chart-msg'),
      bbChartRetry: $('bb-chart-retry'),

      rankRows: $('rank-rows'),
      rankSub: $('rank-sub'),
      rankDate: $('rank-date'),

      screenDate: $('screen-date'),
      screenFilterHint: $('screen-filter-hint'),
      turnedToggle: $('turned-toggle'),
      kindTabs: $('kind-tabs'),
      screenRows: $('screen-rows'),
      screenInfo: $('screen-info'),

      firstboardDate: $('firstboard-date'),
      firstboardFilterHint: $('firstboard-filter-hint'),
      firstboardTabs: $('firstboard-tabs'),
      firstboardRows: $('firstboard-rows'),
      firstboardInfo: $('firstboard-info'),

      turnwatchDate: $('turnwatch-date'),
      turnwatchFilterHint: $('turnwatch-filter-hint'),
      turnwatchTabs: $('turnwatch-tabs'),
      turnwatchRows: $('turnwatch-rows'),
      turnwatchInfo: $('turnwatch-info'),

      syncChip: $('sync-chip'),
      syncOk: $('sync-ok'),
      syncEmpty: $('sync-empty'),
      syncError: $('sync-error'),
      syncLastRun: $('sync-last-run'),
      syncDetails: $('sync-details'),
      syncSummary: $('sync-summary'),
      syncErrors: $('sync-errors'),

      searchInput: $('search-input'),
      searchClear: $('search-clear'),
      tableWrap: $('table-wrap'),
      stockRows: $('stock-rows'),
      tableSub: $('table-sub'),
      tableInfo: $('table-info'),
      prevPage: $('prev-page'),
      nextPage: $('next-page'),
      pageInfo: $('page-info'),

      toast: $('toast'),
    };
    this.toastTimer = 0;
    this.billboardItems = new Map();
    this.bbChart = null;
    this.bbDays = 120;
    this.bbChartSeq = 0;

    this.bindEvents();
  }

  emit(name, ...args) {
    const handler = this.handlers[name];
    if (typeof handler === 'function') handler(...args);
  }

  setFilterMain(enabled) {
    this.dom.filterToggle.checked = Boolean(enabled);
  }

  setBillboardNorth(enabled) {
    this.dom.northToggle.setAttribute('aria-pressed', String(Boolean(enabled)));
  }

  bindEvents() {
    const d = this.dom;

    d.refreshBtn.addEventListener('click', () => this.emit('refresh'));
    d.bannerRetry.addEventListener('click', () => this.emit('refresh'));

    d.filterToggle.addEventListener('change', () => {
      this.emit('filterMain', d.filterToggle.checked);
    });

    d.listTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-list]');
      if (btn) this.emit('listTab', btn.dataset.list);
    });

    d.kindTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-kind]');
      if (btn) this.emit('screenKind', btn.dataset.kind || '');
    });

    d.turnedToggle.addEventListener('click', () => {
      this.emit('screenTurned', d.turnedToggle.getAttribute('aria-pressed') !== 'true');
    });

    d.screenRows.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-code]');
      if (row) this.emit('selectStock', row.dataset.code, row.dataset.name);
    });

    d.firstboardTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-tier]');
      if (btn) this.emit('firstboardTier', btn.dataset.tier || '');
    });

    d.firstboardRows.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-code]');
      if (row) this.emit('selectStock', row.dataset.code, row.dataset.name);
    });

    d.turnwatchTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-grade]');
      if (btn) this.emit('turnwatchGrade', btn.dataset.grade || '');
    });

    d.turnwatchRows.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-code]');
      if (row) this.emit('selectStock', row.dataset.code, row.dataset.name);
    });

    d.northToggle.addEventListener('click', () => {
      this.emit('billboardNorth', d.northToggle.getAttribute('aria-pressed') !== 'true');
    });

    d.billboardRows.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-trade-id]');
      const item = row && this.billboardItems.get(row.dataset.tradeId);
      if (item) this.openBillboard(item);
    });

    d.bbClose.addEventListener('click', () => d.bbModal.close());
    d.bbModal.addEventListener('click', (event) => {
      if (event.target === d.bbModal) d.bbModal.close();
    });
    d.bbModal.addEventListener('close', () => {
      this.bbChartSeq += 1;
    });
    d.bbRange.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-days]');
      if (!button) return;
      const days = Number(button.dataset.days);
      if (!Number.isFinite(days) || days === this.bbDays) return;
      this.bbDays = days;
      this.syncBillboardRange();
      this.loadBillboardChart();
    });
    d.bbChartRetry.addEventListener('click', () => this.loadBillboardChart());

    d.searchInput.addEventListener('input', () => {
      const value = d.searchInput.value;
      d.searchClear.classList.toggle('hidden', value.trim().length === 0);
      this.emit('searchInput', value);
    });

    d.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.emit('searchSubmit', d.searchInput.value);
    });

    d.searchClear.addEventListener('click', () => {
      d.searchInput.value = '';
      d.searchClear.classList.add('hidden');
      this.emit('searchClear');
      d.searchInput.focus();
    });

    d.prevPage.addEventListener('click', () => this.emit('prevPage'));
    d.nextPage.addEventListener('click', () => this.emit('nextPage'));
  }

  renderOverview(data) {
    const d = this.dom;
    const hasData = Boolean(data.latest_date);
    const sync = data.sync || {};

    d.kpiDate.textContent = data.latest_date || '暂无数据';
    d.kpiCoverage.textContent = data.stock_count
      ? '覆盖 ' + fmtInt(data.covered) + ' / ' + fmtInt(data.stock_count) + ' 只'
      : '暂无股票数据';

    d.kpiUp.textContent = fmtInt(data.up);
    d.kpiDown.textContent = fmtInt(data.down);
    d.kpiFlat.textContent = '平盘 ' + fmtInt(data.flat) + ' 只';

    const breadthTotal = Math.max(1, data.up + data.down + data.flat);
    d.bUp.style.width = ((data.up / breadthTotal) * 100).toFixed(2) + '%';
    d.bFlat.style.width = ((data.flat / breadthTotal) * 100).toFixed(2) + '%';
    d.bDown.style.width = ((data.down / breadthTotal) * 100).toFixed(2) + '%';
    d.breadthBar.setAttribute(
      'aria-label',
      '上涨 ' + data.up + ' 家，下跌 ' + data.down + ' 家，平盘 ' + data.flat + ' 家',
    );

    d.kpiStocks.textContent = hasData ? fmtInt(data.stock_count) : '—';
    if (hasData && data.stock_count > 0) {
      const ratio = (data.covered / data.stock_count) * 100;
      d.kpiCovered.textContent = '已同步 ' + fmtInt(data.covered) + ' 只（' + ratio.toFixed(1) + '%）';
    } else {
      d.kpiCovered.textContent = '已同步 —';
    }
    d.kpiVolume.textContent = hasData ? fmtCompact(data.volume) : '—';

    d.marketPill.classList.remove('is-ok', 'is-warn', 'is-error');
    if (hasData) {
      d.marketPill.classList.add('is-ok');
      d.marketDate.textContent = '最新交易日 ' + data.latest_date;
    } else {
      d.marketDate.textContent = '暂无数据';
    }

    d.syncPill.classList.remove('is-ok', 'is-warn', 'is-error');
    if (sync.error > 0) {
      d.syncPill.classList.add('is-warn');
      d.syncPillText.textContent = '同步异常 ' + sync.error;
    } else if (sync.total > 0) {
      d.syncPill.classList.add('is-ok');
      d.syncPillText.textContent = '同步正常';
    } else {
      d.syncPillText.textContent = '尚未同步';
    }
    d.syncPill.title = sync.last_run ? '最近同步：' + sync.last_run : '同步状态';

    this.renderSync(sync);
    this.renderRanking(data.signals || [], data.latest_date);

    if (hasData) {
      this.hideBanner();
    } else {
      this.showBanner('数据库中还没有 K 线数据，请先执行 meerkat sync --mode full --days 120。', 'warn', false);
    }
  }

  showOverviewError() {
    const d = this.dom;
    d.marketPill.classList.remove('is-ok', 'is-warn');
    d.marketPill.classList.add('is-error');
    d.marketDate.textContent = '连接失败';
    d.syncPill.classList.remove('is-ok', 'is-warn');
    d.syncPill.classList.add('is-error');
    d.syncPillText.textContent = '连接失败';
  }

  renderSync(sync) {
    const d = this.dom;
    d.syncOk.textContent = fmtInt(sync.ok || 0);
    d.syncEmpty.textContent = fmtInt(sync.empty || 0);
    d.syncError.textContent = fmtInt(sync.error || 0);
    d.syncLastRun.textContent = fmtDateTime(sync.last_run);
    d.syncLastRun.title = sync.last_run || '';
    d.syncLastRun.classList.add('is-time');

    d.syncChip.classList.remove('is-ok', 'is-warn', 'is-error');
    if (sync.error > 0) {
      d.syncChip.classList.add('is-error');
      d.syncChip.textContent = '异常 ' + sync.error;
    } else if (sync.total > 0) {
      d.syncChip.classList.add('is-ok');
      d.syncChip.textContent = '正常';
    } else {
      d.syncChip.textContent = '无记录';
    }

    const errors = Array.isArray(sync.errors) ? sync.errors : [];
    d.syncErrors.replaceChildren();
    if (errors.length === 0) {
      d.syncDetails.classList.add('hidden');
      d.syncDetails.open = false;
      return;
    }

    d.syncDetails.classList.remove('hidden');
    d.syncSummary.textContent = '失败明细（' + errors.length + '）';
    for (const item of errors) {
      const li = document.createElement('li');
      const head = el('div', 'sync-err-head');
      head.append(el('span', null, item.code || '未知代码'), el('span', null, fmtDateTime(item.last_run)));
      li.append(head);
      if (item.last_date) {
        li.append(el('p', 'sync-err-msg', '最后交易日 ' + item.last_date));
      }
      li.append(el('p', 'sync-err-msg', item.error || '未知错误'));
      d.syncErrors.append(li);
    }
  }

  renderMovers(overview) {
    const d = this.dom;
    const ready = Boolean(overview);
    d.moversDate.textContent = overview && overview.latest_date ? '数据截至 ' + overview.latest_date : '';
    this.renderMoverList(d.gainersList, overview ? overview.gainers : [], ready);
    this.renderMoverList(d.losersList, overview ? overview.losers : [], ready);
  }

  renderMoverList(target, list, ready) {
    const items = Array.isArray(list) ? list : [];
    target.replaceChildren();
    if (!items.length) {
      target.append(el('li', 'mover-empty', ready ? '暂无榜单数据' : '加载中…'));
      return;
    }

    items.forEach((item, index) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mover';
      btn.title = '查看 ' + (item.name || item.code) + ' 的 K 线';
      btn.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

      const identity = el('span', 'mover-id');
      identity.append(
        el('span', 'mover-name', item.name || item.code),
        el('span', 'mover-code', item.code),
      );

      const pct = Number(item.pct_change);
      btn.append(
        el('span', 'mover-rank', String(index + 1).padStart(2, '0')),
        identity,
        el('span', 'mover-price', fmtPrice(Number(item.close))),
        el('span', 'mover-pct ' + dirClass(pct), fmtPct(pct)),
      );
      li.append(btn);
      target.append(li);
    });
  }

  renderRanking(items, latestDate) {
    const d = this.dom;
    const list = Array.isArray(items) ? items : [];
    d.rankRows.replaceChildren();
    d.rankDate.textContent = latestDate ? '数据截至 ' + latestDate : '';
    d.rankSub.textContent = list.length
      ? '按多指标共振分数排序，仅为指标展示 · 前 ' + list.length + ' 只'
      : '按多指标共振分数排序，仅为指标展示';

    if (!list.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', '暂无评分数据，请先运行同步任务生成共振信号');
      td.colSpan = 9;
      tr.append(td);
      d.rankRows.append(tr);
      return;
    }

    for (const item of list) {
      const tr = document.createElement('tr');
      tr.dataset.code = item.code;
      tr.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

      const rankTd = document.createElement('td');
      rankTd.className = 'rank-col';
      rankTd.append(el('span', 'rank-no', String(item.rank || 0).padStart(2, '0')));
      tr.append(rankTd);

      const codeTd = document.createElement('td');
      const codeBtn = el('button', 'code-btn', item.code);
      codeBtn.type = 'button';
      codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
      codeBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.emit('selectStock', item.code, item.name);
      });
      codeTd.append(codeBtn);
      tr.append(codeTd);

      const nameTd = document.createElement('td');
      nameTd.append(el('span', 'stock-name', item.name || item.code));
      tr.append(nameTd);

      const industryTd = el('td', 'col-industry');
      industryTd.append(el('span', 'industry-cell', item.industry || '—'));
      tr.append(industryTd);

      const scoreTd = el('td', 'num');
      scoreTd.append(el('span', 'rank-score ' + dirClass(Number(item.score)), fmtSigned(Number(item.score))));
      tr.append(scoreTd);

      const direction = item.direction === 'buy' || item.direction === 'sell' ? item.direction : 'neutral';
      const dirTd = document.createElement('td');
      dirTd.append(el('span', 'rank-dir is-' + direction, SIGNAL_LABELS[direction]));
      tr.append(dirTd);

      const alignment = Number(item.alignment);
      const alignTd = el('td', 'num col-align');
      alignTd.append(el('span', 'rank-align', Number.isFinite(alignment) ? Math.round(alignment * 100) + '%' : '—'));
      tr.append(alignTd);

      const closeTd = el('td', 'num');
      closeTd.append(el('span', 'price', fmtPrice(Number(item.close))));
      tr.append(closeTd);

      const stopLoss = Number(item.stop_loss);
      const stopTd = el('td', 'num col-stop');
      stopTd.append(el('span', 'rank-stop', stopLoss > 0 ? fmtPrice(stopLoss) : '—'));
      tr.append(stopTd);

      d.rankRows.append(tr);
    }
  }

  renderBillboardLoading() {
    const d = this.dom;
    this.billboardItems.clear();
    d.billboardRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty', '正在加载龙虎榜…');
    td.colSpan = 12;
    tr.append(td);
    d.billboardRows.append(tr);
    d.billboardInfo.textContent = '正在加载…';
  }

  renderBillboardError(message) {
    const d = this.dom;
    this.billboardItems.clear();
    d.billboardRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty');
    td.colSpan = 12;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => this.emit('retryBillboard'));
    td.append(retry);
    tr.append(td);
    d.billboardRows.append(tr);
    d.billboardInfo.textContent = '加载失败';
    d.billboardDate.textContent = '—';
  }

  renderBillboard(data, { northOnly = false } = {}) {
    const d = this.dom;
    const rows = Array.isArray(data.items) ? data.items : [];
    this.billboardItems.clear();
    d.billboardDate.textContent = data.trade_date ? '榜单日 ' + data.trade_date : '无数据';
    d.billboardRows.replaceChildren();

    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', northOnly
        ? '当前交易日没有北向席位登榜的个股'
        : '暂无龙虎榜数据，请先运行 ./bin/meerkat billboard');
      td.colSpan = 12;
      tr.append(td);
      d.billboardRows.append(tr);
      d.billboardInfo.textContent = '共 0 条' + (northOnly ? ' · 只看北向席位' : '');
      return;
    }

    const total = Number(data.total) || rows.length;
    rows.forEach((item, index) => d.billboardRows.append(this.buildBillboardRow(item, index)));
    d.billboardInfo.textContent = '共 ' + total + ' 条 · 显示 ' + rows.length + ' 条'
      + (northOnly ? ' · 只看北向席位' : '') + ' · 榜单日 ' + (data.trade_date || '—');
  }

  buildBillboardRow(item, index) {
    this.billboardItems.set(item.trade_id, item);
    const tr = document.createElement('tr');
    tr.dataset.tradeId = item.trade_id;
    if (item.northbound) tr.classList.add('is-north');
    tr.title = '点击查看 ' + (item.name || item.code) + ' 的买卖席位';

    tr.append(el('td', 'rank-col', String(index + 1).padStart(2, '0')));
    tr.append(el('td', 'bb-code', item.code));
    tr.append(el('td', null, item.name || item.code));

    const industryTd = el('td', 'col-industry');
    industryTd.append(el('span', 'industry-cell', item.industry || '—'));
    tr.append(industryTd);

    tr.append(el('td', 'num', fmtPrice(Number(item.close))));

    const pct = Number(item.pct_change);
    const pctTd = el('td', 'num');
    pctTd.append(el('span', dirClass(pct), fmtPct(pct)));
    tr.append(pctTd);

    const turnover = Number(item.turnover_rate);
    tr.append(el('td', 'num', Number.isFinite(turnover) ? turnover.toFixed(2) + '%' : '—'));

    const reasonTd = el('td', 'bb-reason');
    reasonTd.title = item.reason || '';
    reasonTd.append(el('span', null, item.reason || '—'));
    tr.append(reasonTd);

    tr.append(this.moneyCell(item.buy_amt));
    tr.append(this.moneyCell(item.sell_amt));
    tr.append(this.moneyCell(item.net_amt, true));

    const northTd = document.createElement('td');
    if (item.northbound) northTd.append(el('span', 'bb-north', '北向'));
    tr.append(northTd);

    return tr;
  }

  moneyCell(value, signed) {
    const td = el('td', 'num');
    const num = Number(value);
    if (!Number.isFinite(num)) {
      td.textContent = '—';
      return td;
    }
    td.title = fmtInt(num) + ' 元';
    td.append(el('span', signed ? dirClass(num) : null, fmtCompact(num)));
    return td;
  }

  openBillboard(item) {
    const d = this.dom;
    this.billboardItem = item;

    d.bbTitle.textContent = (item.name || item.code) + ' ' + item.code;
    const parts = [];
    if (item.trade_date) parts.push(item.trade_date);
    parts.push('收盘 ' + fmtPrice(Number(item.close)));
    parts.push(fmtPct(Number(item.pct_change)));
    if (Number.isFinite(Number(item.turnover_rate))) parts.push('换手 ' + Number(item.turnover_rate).toFixed(2) + '%');
    d.bbSub.textContent = parts.join(' · ');
    d.bbReason.textContent = [item.reason, item.note].filter(Boolean).join(' · ');

    const seats = Array.isArray(item.seats) ? item.seats : [];
    this.renderSeats(d.bbBuySeats, seats.filter((seat) => seat.side === 'buy'), 'buy');
    this.renderSeats(d.bbSellSeats, seats.filter((seat) => seat.side === 'sell'), 'sell');

    if (typeof d.bbModal.showModal === 'function') d.bbModal.showModal();
    else d.bbModal.setAttribute('open', '');

    this.syncBillboardRange();
    this.initBillboardChart();
    requestAnimationFrame(() => {
      if (this.bbChart) this.bbChart.resize();
    });
    this.loadBillboardChart();
  }

  syncBillboardRange() {
    const d = this.dom;
    d.bbRange.replaceChildren();
    for (const days of [20, 60, 120, 250]) {
      const label = days === 20 ? '1 月' : days === 60 ? '3 月' : days === 120 ? '6 月' : '1 年';
      const button = el('button', days === this.bbDays ? 'active' : null, label);
      button.type = 'button';
      button.dataset.days = String(days);
      d.bbRange.append(button);
    }
  }

  initBillboardChart() {
    if (this.bbChart || !window.echarts) return Boolean(this.bbChart);
    this.bbChart = window.echarts.init(this.dom.bbChartEl, null, { renderer: 'canvas' });
    this.bbChart.setOption({ backgroundColor: 'transparent' });
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (this.bbChart) this.bbChart.resize();
      });
      observer.observe(this.dom.bbChartEl);
    }
    return true;
  }

  async loadBillboardChart() {
    const item = this.billboardItem;
    if (!item) return;

    const seq = ++this.bbChartSeq;
    const code = item.code;
    this.setBillboardChartLoading();

    try {
      const data = await api('/api/kline?code=' + encodeURIComponent(code) + '&days=' + this.bbDays);
      if (seq !== this.bbChartSeq) return;
      this.renderBillboardChart(data);
    } catch (err) {
      if (seq !== this.bbChartSeq) return;
      this.setBillboardChartMessage('K 线加载失败：' + (err.message || '未知错误'));
    }
  }

  renderBillboardChart(data) {
    const d = this.dom;
    const items = Array.isArray(data.items) ? data.items : [];
    const last = items[items.length - 1];

    if (!last) {
      d.bbChartDate.textContent = '';
      d.bbPrice.textContent = '—';
      d.bbPrice.className = 'quote-price';
      d.bbChange.textContent = '';
      d.bbChange.className = 'quote-change';
      if (this.bbChart) this.bbChart.clear();
      this.setBillboardChartMessage('暂无 K 线数据');
      return;
    }

    const trend = dirClass(last.pct_change != null ? last.pct_change : last.change);
    d.bbChartDate.textContent = '截至 ' + last.date;
    d.bbPrice.textContent = fmtPrice(last.close);
    d.bbPrice.className = 'quote-price ' + trend;
    const parts = [];
    if (last.change != null) parts.push(fmtSigned(last.change));
    if (last.pct_change != null) parts.push(fmtPct(last.pct_change));
    d.bbChange.textContent = parts.join('  ') || '—';
    d.bbChange.className = 'quote-change ' + trend;

    if (!this.initBillboardChart()) {
      this.setBillboardChartMessage('图表组件加载失败，请刷新页面后重试');
      return;
    }
    this.bbChart.setOption(buildChartOption(items), true);
    requestAnimationFrame(() => {
      if (this.bbChart) this.bbChart.resize();
    });
    d.bbChartOverlay.classList.add('hidden');
  }

  setBillboardChartLoading() {
    const d = this.dom;
    d.bbChartOverlay.classList.remove('hidden', 'is-message');
    d.bbChartOverlay.querySelector('.spinner').classList.remove('hidden');
    d.bbChartMsg.textContent = '加载 K 线…';
    d.bbChartRetry.classList.add('hidden');
  }

  setBillboardChartMessage(message) {
    const d = this.dom;
    d.bbChartOverlay.classList.remove('hidden');
    d.bbChartOverlay.classList.add('is-message');
    d.bbChartOverlay.querySelector('.spinner').classList.add('hidden');
    d.bbChartMsg.textContent = message;
    d.bbChartRetry.classList.remove('hidden');
  }

  renderSeats(target, seats, side) {
    target.replaceChildren();
    if (!seats.length) {
      target.append(el('li', 'bb-seat-empty', side === 'buy' ? '暂无买入席位数据' : '暂无卖出席位数据'));
      return;
    }
    const ordered = seats.slice().sort((a, b) => (Number(a.rank) || 0) - (Number(b.rank) || 0));
    for (const seat of ordered) {
      const li = document.createElement('li');
      li.className = 'bb-seat';
      const head = el('div', 'bb-seat-head');
      head.append(el('span', 'bb-seat-rank', String(seat.rank || 0)));
      head.append(el('span', 'bb-seat-dept', seat.dept || '—'));
      if (seat.northbound) head.append(el('span', 'bb-north', '北向'));
      li.append(head);

      const amounts = el('div', 'bb-seat-amounts');
      const amount = side === 'buy' ? seat.buy : seat.sell;
      amounts.append(el('span', 'bb-seat-label', side === 'buy' ? '买入' : '卖出'));
      amounts.append(el('span', null, fmtCompact(Number(amount))));
      if (Number.isFinite(Number(seat.net))) {
        amounts.append(el('span', 'bb-seat-label', '净额'));
        amounts.append(el('span', dirClass(Number(seat.net)), fmtCompact(Number(seat.net))));
      }
      li.append(amounts);
      target.append(li);
    }
  }

  setListTab(tab) {
    const d = this.dom;
    const key = LIST_HINTS[tab] ? tab : 'stocks';
    for (const btn of d.listTabs.querySelectorAll('button[data-list]')) {
      const active = btn.dataset.list === key;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    d.panelStocks.hidden = key !== 'stocks';
    d.panelMovers.hidden = key !== 'movers';
    d.panelBillboard.hidden = key !== 'billboard';
    d.panelRanking.hidden = key !== 'ranking';
    d.panelScreen.hidden = key !== 'screen';
    d.panelFirstBoard.hidden = key !== 'firstboard';
    d.panelTurnWatch.hidden = key !== 'turnwatch';
    d.listHint.textContent = LIST_HINTS[key];
  }

  renderScreenTabs(kind, buckets) {
    const d = this.dom;
    const counts = new Map();
    let total = 0;
    for (const bucket of Array.isArray(buckets) ? buckets : []) {
      const count = Number(bucket.total) || 0;
      counts.set(bucket.kind, count);
      total += count;
    }

    const make = (value, label, count) => {
      const active = value === kind;
      const btn = el('button', 'tab' + (active ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(active));
      btn.dataset.kind = value;
      btn.append(document.createTextNode(label), el('span', 'tab-count', String(count)));
      return btn;
    };

    d.kindTabs.replaceChildren(make('', '全部', total));
    for (const [value, label] of KIND_ORDER) {
      d.kindTabs.append(make(value, label, counts.get(value) || 0));
    }
  }

  renderScreenToggle(turned) {
    const btn = this.dom.turnedToggle;
    const on = Boolean(turned);
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
  }

  renderScreenLoading() {
    const d = this.dom;
    d.screenRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty', '正在加载拐点分类…');
    td.colSpan = 16;
    tr.append(td);
    d.screenRows.append(tr);
    d.screenInfo.textContent = '正在加载…';
  }

  renderScreenError(message) {
    const d = this.dom;
    d.screenRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty');
    td.colSpan = 16;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => this.emit('retryScreen'));
    td.append(retry);
    tr.append(td);
    d.screenRows.append(tr);
    d.screenInfo.textContent = '加载失败';
  }

  renderScreen(data, { kind = '', turned = false } = {}) {
    const d = this.dom;
    const rows = Array.isArray(data.items) ? data.items : [];
    const buckets = Array.isArray(data.buckets) ? data.buckets : [];

    this.renderScreenTabs(kind, buckets);
    this.renderScreenToggle(turned);
    d.screenDate.textContent = data.trade_date ? '分类日 ' + data.trade_date : '无数据';
    d.screenFilterHint.textContent = kind ? '筛选：' + kindLabel(kind) : '全部类别';

    const total = kind
      ? (buckets.find((bucket) => bucket.kind === kind) || {}).total || 0
      : Number(data.total) || 0;
    let info = '共 ' + total + ' 只 · 显示 ' + rows.length + ' 条 · 分类日 ' + (data.trade_date || '—');
    if (rows.length < total) info += ' · 单次最多返回 300 条';
    d.screenInfo.textContent = info;

    d.screenRows.replaceChildren();
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', turned ? '当前没有已拐头的股票' : '暂无分类数据，请先运行数据同步');
      td.colSpan = 16;
      tr.append(td);
      d.screenRows.append(tr);
      return;
    }

    rows.forEach((item, index) => d.screenRows.append(this.buildScreenRow(item, index)));
  }

  buildScreenRow(item, index) {
    const tr = document.createElement('tr');
    tr.dataset.code = item.code;
    tr.dataset.name = item.name || '';
    tr.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

    tr.append(el('td', 'rank-no', index + 1));

    const codeTd = document.createElement('td');
    const codeBtn = el('button', 'code-btn', item.code);
    codeBtn.type = 'button';
    codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
    codeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.emit('selectStock', item.code, item.name);
    });
    codeTd.append(codeBtn);
    tr.append(codeTd);

    const nameTd = document.createElement('td');
    nameTd.append(el('span', 'stock-name', item.name || item.code));
    tr.append(nameTd);

    tr.append(el('td', 'industry-cell', item.industry || '—'));

    const kindTd = document.createElement('td');
    const key = KIND_LABEL.has(item.kind) ? item.kind : 'unknown';
    kindTd.append(el('span', 'kind-tag kind-' + key, kindLabel(item.kind)));
    tr.append(kindTd);

    const chip = (on, label) => el('span', 'pass-chip ' + (on ? 'is-on' : 'is-off'), on ? label : '—');
    const passTd = document.createElement('td');
    passTd.append(chip(Boolean(item.pass), '入选'));
    tr.append(passTd);

    const turnedTd = document.createElement('td');
    turnedTd.append(chip(Boolean(item.turned_up), '已拐头'));
    tr.append(turnedTd);

    const obvTd = document.createElement('td');
    obvTd.append(chip(Boolean(item.obv_div), '背离'));
    tr.append(obvTd);

    tr.append(el('td', 'num price', fmtFixed(item.close)));
    tr.append(el('td', 'num', fmtPos(item.pos)));
    tr.append(el('td', 'num', fmtFixed(item.vol_ratio)));
    tr.append(el('td', 'num', fmtFixed(item.obv_eff)));
    tr.append(el('td', 'num', fmtFixed(item.amp_expand)));

    const ma5Td = el('td', 'num');
    ma5Td.innerHTML = fmtSlope(item.ma5_slope);
    tr.append(ma5Td);

    const ma20Td = el('td', 'num');
    ma20Td.innerHTML = fmtSlope(item.ma20_slope);
    tr.append(ma20Td);

    tr.append(el('td', 'num', fmtFixed(item.atr_pct)));
    return tr;
  }

  renderFirstBoardTabs(tier, buckets) {
    const d = this.dom;
    const counts = new Map();
    let total = 0;
    for (const bucket of Array.isArray(buckets) ? buckets : []) {
      const count = Number(bucket.total) || 0;
      counts.set(bucket.tier, count);
      total += count;
    }

    const make = (value, label, count) => {
      const active = value === tier;
      const btn = el('button', 'tab' + (active ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(active));
      btn.dataset.tier = value;
      btn.append(document.createTextNode(label), el('span', 'tab-count', String(count)));
      return btn;
    };

    d.firstboardTabs.replaceChildren(make('', '全部', total));
    for (const value of TIER_ORDER) {
      d.firstboardTabs.append(make(value, TIER_LABEL[value], counts.get(value) || 0));
    }
  }

  renderFirstBoardLoading() {
    const d = this.dom;
    d.firstboardRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty', '正在加载质量首板…');
    td.colSpan = 15;
    tr.append(td);
    d.firstboardRows.append(tr);
    d.firstboardInfo.textContent = '正在加载…';
  }

  renderFirstBoardError(message) {
    const d = this.dom;
    d.firstboardRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty');
    td.colSpan = 15;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => this.emit('retryFirstBoard'));
    td.append(retry);
    tr.append(td);
    d.firstboardRows.append(tr);
    d.firstboardInfo.textContent = '加载失败';
    d.firstboardDate.textContent = '—';
  }

  renderFirstBoard(data, { tier = '' } = {}) {
    const d = this.dom;
    const rows = Array.isArray(data.items) ? data.items : [];
    const buckets = Array.isArray(data.buckets) ? data.buckets : [];

    this.renderFirstBoardTabs(tier, buckets);
    d.firstboardDate.textContent = data.trade_date ? '首板日 ' + data.trade_date : '无数据';
    d.firstboardFilterHint.textContent = tier ? '筛选：' + (TIER_LABEL[tier] || tier) : '全部档位';

    const selectedBucket = buckets.find((bucket) => bucket.tier === tier);
    const total = tier ? Number(selectedBucket && selectedBucket.total) || 0 : Number(data.total) || 0;
    const passed = buckets
      .filter((bucket) => bucket.tier === 'A' || bucket.tier === 'B')
      .reduce((sum, bucket) => sum + (Number(bucket.passed) || 0), 0);
    let info = '共 ' + total + ' 只 · 入选 A/B ' + passed + ' 只 · 显示 ' + rows.length + ' 条';
    if (rows.length < total) info += ' · 单次最多返回 300 条';
    d.firstboardInfo.textContent = info;

    d.firstboardRows.replaceChildren();
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', '当前交易日没有符合条件的质量首板');
      td.colSpan = 16;
      tr.append(td);
      d.firstboardRows.append(tr);
      return;
    }

    rows.forEach((item, index) => d.firstboardRows.append(this.buildFirstBoardRow(item, index)));
  }

  buildFirstBoardRow(item, index) {
    const tr = document.createElement('tr');
    tr.dataset.code = item.code;
    tr.dataset.name = item.name || '';
    tr.title = Array.isArray(item.reasons) ? item.reasons.join(' · ') : '';
    tr.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

    tr.append(el('td', 'rank-no', index + 1));

    const codeTd = document.createElement('td');
    const codeBtn = el('button', 'code-btn', item.code);
    codeBtn.type = 'button';
    codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
    codeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.emit('selectStock', item.code, item.name);
    });
    codeTd.append(codeBtn);
    tr.append(codeTd);

    const nameTd = document.createElement('td');
    nameTd.append(el('span', 'stock-name', item.name || item.code));
    tr.append(nameTd);

    tr.append(el('td', 'industry-cell', item.industry || '—'));

    const tierKey = String(item.tier || '').toLowerCase();
    const tierTd = document.createElement('td');
    tierTd.append(el('span', 'tier-tag is-' + tierKey, TIER_LABEL[item.tier] || item.tier || '—'));
    tr.append(tierTd);

    tr.append(el('td', null, PATTERN_LABEL[item.pattern] || item.pattern || '—'));

    const turnTd = el('td', 'num');
    turnTd.innerHTML = item.turn
      ? '<span class="up">拐头 ' + fmtFixed(item.turn_volx) + 'x</span> <span class="' +
        dirClass(Number(item.turn_ext)) + '">' + fmtPct(Number(item.turn_ext) * 100) + '</span>'
      : '<span class="flat">—</span>';
    tr.append(turnTd);

    const qualityTd = el('td', 'num');
    qualityTd.append(el('span', 'quality-score', (Number(item.quality) || 0) + '/7'));
    tr.append(qualityTd);

    tr.append(el('td', 'num price', fmtFixed(item.close)));
    tr.append(el('td', 'num', fmtFixed(item.vol_ratio)));
    tr.append(el('td', 'num', fmtFixed(item.k)));

    const obvTd = el('td', 'num');
    obvTd.innerHTML = fmtSlope(Number(item.obv_dev) * 100);
    tr.append(obvTd);

    const slopeTd = el('td', 'num');
    slopeTd.innerHTML = fmtSlope(item.ma20_slope);
    tr.append(slopeTd);

    tr.append(el('td', 'num', fmtInt(item.sector_limit_ups)));

    const momentumTd = el('td', 'num');
    momentumTd.append(el('span', dirClass(Number(item.sector_momentum5)),
      fmtPct(Number(item.sector_momentum5) * 100)));
    tr.append(momentumTd);

    const reasonTd = el('td', 'fb-reason');
    const reasons = Array.isArray(item.reasons) ? item.reasons : [];
    reasonTd.append(el('span', null, reasons.join(' · ') || '—'));
    tr.append(reasonTd);

    return tr;
  }

  renderTurnWatchTabs(grade, buckets) {
    const d = this.dom;
    const counts = new Map();
    let total = 0;
    for (const bucket of Array.isArray(buckets) ? buckets : []) {
      const count = Number(bucket.total) || 0;
      counts.set(bucket.grade, count);
      total += count;
    }

    const make = (value, label, count) => {
      const active = value === grade;
      const btn = el('button', 'tab' + (active ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(active));
      btn.dataset.grade = value;
      btn.append(document.createTextNode(label), el('span', 'tab-count', String(count)));
      return btn;
    };

    d.turnwatchTabs.replaceChildren(make('', '全部', total));
    for (const value of GRADE_ORDER) {
      d.turnwatchTabs.append(make(value, GRADE_LABEL[value], counts.get(value) || 0));
    }
  }

  renderTurnWatchLoading() {
    const d = this.dom;
    d.turnwatchRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty', '正在加载拐头观察…');
    td.colSpan = 16;
    tr.append(td);
    d.turnwatchRows.append(tr);
    d.turnwatchInfo.textContent = '正在加载…';
  }

  renderTurnWatchError(message) {
    const d = this.dom;
    d.turnwatchRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = el('td', 'table-empty');
    td.colSpan = 16;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => this.emit('retryTurnWatch'));
    td.append(retry);
    tr.append(td);
    d.turnwatchRows.append(tr);
    d.turnwatchInfo.textContent = '加载失败';
    d.turnwatchDate.textContent = '—';
  }

  renderTurnWatch(data, { grade = '' } = {}) {
    const d = this.dom;
    const rows = Array.isArray(data.items) ? data.items : [];
    const buckets = Array.isArray(data.buckets) ? data.buckets : [];

    const observeDate = data.trade_date || '';
    // 只认 /api/turnwatch 自带的 latest_date；拿不到就绝不回显旧名单
    const latestDate = (data.latest_date || '').trim();
    if (!latestDate) {
      this.renderTurnWatchTabs('', []);
      d.turnwatchDate.textContent = '无法确认最新交易日';
      d.turnwatchFilterHint.textContent = '全部档位';
      d.turnwatchInfo.textContent = '拿不到全市场最新交易日，名单暂不显示';
      d.turnwatchRows.replaceChildren();
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.className = 'table-empty';
      td.colSpan = 16;
      td.append('无法确认最新交易日，');
      const retry = el('button', 'link-btn', '点击重试');
      retry.addEventListener('click', () => this.emit('retryTurnWatch'));
      td.append(retry);
      tr.append(td);
      d.turnwatchRows.append(tr);
      return;
    }

    const hasToday = observeDate !== '' && latestDate === observeDate;
    if (!hasToday) {
      // 当日没有数据：只标明「无数据」，绝不回显上一个交易日的名单
      const day = latestDate;
      this.renderTurnWatchTabs('', []);
      d.turnwatchDate.textContent = '观察日 ' + day + ' · 当日无数据';
      d.turnwatchFilterHint.textContent = '全部档位';
      d.turnwatchInfo.textContent = '当日没有形态成立的股票';
      d.turnwatchRows.replaceChildren();
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', day + ' 全市场没有形态成立的股票');
      td.colSpan = 16;
      tr.append(td);
      d.turnwatchRows.append(tr);
      return;
    }

    this.renderTurnWatchTabs(grade, buckets);
    d.turnwatchDate.textContent = observeDate ? '观察日 ' + observeDate : '无数据';
    d.turnwatchFilterHint.textContent = grade ? '筛选：' + (GRADE_LABEL[grade] || grade) : '全部档位';

    const selectedBucket = buckets.find((bucket) => bucket.grade === grade);
    const total = grade ? Number(selectedBucket && selectedBucket.total) || 0 : Number(data.total) || 0;
    const full = (buckets.find((bucket) => bucket.grade === 'full') || {}).total || 0;
    let info = '共 ' + total + ' 只 · 完整 ' + full + ' 只 · 显示 ' + rows.length + ' 条';
    if (rows.length < total) info += ' · 单次最多返回 300 条';
    d.turnwatchInfo.textContent = info;

    d.turnwatchRows.replaceChildren();
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'table-empty', '当前交易日没有处于拐头观察窗口的股票');
      td.colSpan = 16;
      tr.append(td);
      d.turnwatchRows.append(tr);
      return;
    }

    rows.forEach((item, index) => d.turnwatchRows.append(this.buildTurnWatchRow(item, index)));
  }

  buildTurnWatchRow(item, index) {
    const tr = document.createElement('tr');
    tr.dataset.code = item.code;
    tr.dataset.name = item.name || '';
    tr.title = Array.isArray(item.reasons) ? item.reasons.join(' · ') : '';
    tr.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

    tr.append(el('td', 'rank-no', index + 1));

    const codeTd = document.createElement('td');
    const codeBtn = el('button', 'code-btn', item.code);
    codeBtn.type = 'button';
    codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
    codeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.emit('selectStock', item.code, item.name);
    });
    codeTd.append(codeBtn);
    tr.append(codeTd);

    const nameTd = document.createElement('td');
    nameTd.append(el('span', 'stock-name', item.name || item.code));
    tr.append(nameTd);

    tr.append(el('td', 'industry-cell', item.industry || '—'));

    const gradeKey = item.pass ? 'full' : 'near';
    const gradeTd = document.createElement('td');
    gradeTd.append(el('span', 'tier-tag is-' + gradeKey, GRADE_LABEL[gradeKey]));
    tr.append(gradeTd);

    tr.append(el('td', 'num quality-score', (Number(item.shape) || 0) + '/12'));
    tr.append(el('td', 'num quality-score', (Number(item.quality) || 0) + '/9'));

    const turnTd = el('td', 'num');
    turnTd.innerHTML = '<span class="up">' + fmtFixed(item.volx) + 'x</span>';
    tr.append(turnTd);

    tr.append(el('td', 'num price', fmtFixed(item.close)));

    const gainTd = el('td', 'num');
    gainTd.innerHTML = '<span class="' + dirClass(Number(item.gain)) + '">' +
      fmtPct(Number(item.gain) * 100) + '</span>';
    tr.append(gainTd);

    tr.append(el('td', 'num', fmtFixed(item.k)));
    tr.append(el('td', 'num', fmtFixed(item.amp20)));

    const slopeTd = el('td', 'num');
    slopeTd.innerHTML = fmtSlope(item.ma20_slope);
    tr.append(slopeTd);

    const extTd = el('td', 'num');
    extTd.innerHTML = '<span class="' + dirClass(Number(item.ext)) + '">' +
      fmtPct(Number(item.ext) * 100) + '</span>';
    tr.append(extTd);

    const turnDateTd = el('td');
    turnDateTd.append(el('span', null, item.turn_date || '—'));
    turnDateTd.append(el('span', 'muted small', ' D' + (Number(item.days_since_turn) || 0)));
    tr.append(turnDateTd);

    const reasonTd = el('td', 'fb-reason');
    const reasons = Array.isArray(item.reasons) ? item.reasons : [];
    reasonTd.append(el('span', null, reasons.join(' · ') || '—'));
    tr.append(reasonTd);

    return tr;
  }

  renderTableLoading({ query, page, pages, filtered }) {
    const d = this.dom;
    d.tableWrap.setAttribute('aria-busy', 'true');
    d.stockRows.replaceChildren();
    const widths = ['56%', '70%', '44%', '48%', '52%', '62%', '58%'];
    for (let row = 0; row < 8; row += 1) {
      const tr = document.createElement('tr');
      widths.forEach((width, col) => {
        const td = document.createElement('td');
        if (col >= 2) td.className = 'num';
        const bar = el('div', 'skeleton-cell');
        bar.style.width = width;
        if (col >= 2) bar.style.marginLeft = 'auto';
        td.append(bar);
        tr.append(td);
      });
      d.stockRows.append(tr);
    }
    d.tableInfo.textContent = '正在加载…';
    d.tableSub.textContent = query
      ? '搜索“' + query + '”'
      : filtered
        ? '已过滤 300/301/688/920/ST · 按代码排序'
        : '按代码排序';
    d.prevPage.disabled = true;
    d.nextPage.disabled = true;
    d.pageInfo.textContent = page + ' / ' + pages;
  }

  renderTableError(message) {
    const d = this.dom;
    d.tableWrap.removeAttribute('aria-busy');
    d.stockRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.className = 'table-empty';
    td.colSpan = 7;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => this.emit('retryStocks'));
    td.append(retry);
    tr.append(td);
    d.stockRows.append(tr);
    d.tableInfo.textContent = '加载失败';
  }

  renderStocks({ items, total, page, pages, query, selected, filtered }) {
    const d = this.dom;
    d.tableWrap.removeAttribute('aria-busy');
    d.stockRows.replaceChildren();

    if (!items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.className = 'table-empty';
      td.colSpan = 8;
      td.textContent = query
        ? '没有找到匹配“' + query + '”的股票'
        : '暂无股票数据，请先运行同步任务';
      tr.append(td);
      d.stockRows.append(tr);
    } else {
      for (const item of items) {
        d.stockRows.append(this.buildStockRow(item, selected));
      }
    }

    d.tableSub.textContent = query
      ? '搜索“' + query + '” · ' + fmtInt(total) + ' 条结果'
      : filtered
        ? '已过滤 300/301/688/920/ST · 按代码排序'
        : '全部 A 股 · 按代码排序';
    d.tableInfo.textContent = total
      ? '共 ' + fmtInt(total) + ' 只 · 第 ' + page + ' / ' + pages + ' 页'
      : '共 0 只';
    d.pageInfo.textContent = page + ' / ' + pages;
    d.prevPage.disabled = page <= 1;
    d.nextPage.disabled = page >= pages;
  }

  buildStockRow(item, selected) {
    const tr = document.createElement('tr');
    tr.dataset.code = item.code;
    if (item.code === selected) tr.classList.add('is-selected');
    tr.addEventListener('click', () => this.emit('selectStock', item.code, item.name));

    const codeTd = document.createElement('td');
    const codeWrap = el('div', 'code-cell');
    const codeBtn = el('button', 'code-btn', item.code);
    codeBtn.type = 'button';
    codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
    if (item.code === selected) codeBtn.setAttribute('aria-current', 'true');
    codeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.emit('selectStock', item.code, item.name);
    });
    codeWrap.append(codeBtn);
    const market = marketLabel(item.market);
    if (market) codeWrap.append(el('span', 'mkt', market));
    codeTd.append(codeWrap);
    tr.append(codeTd);

    const nameTd = document.createElement('td');
    nameTd.append(el('span', 'stock-name', item.name || item.code));
    tr.append(nameTd);

    const industryTd = document.createElement('td');
    industryTd.className = 'col-industry';
    const industry = el('span', 'industry-cell', item.industry || '—');
    const region = item.region || '';
    industryTd.title = [item.industry, region].filter(Boolean).join(' · ');
    industryTd.append(industry);
    tr.append(industryTd);

    const trend = item.pct_change != null ? item.pct_change : item.change;
    const trendClass = dirClass(trend);

    const closeTd = el('td', 'num');
    if (item.close == null) {
      closeTd.append(el('span', 'not-synced', '未同步'));
    } else {
      closeTd.append(el('span', 'price ' + trendClass, fmtPrice(item.close)));
    }
    tr.append(closeTd);

    const changeTd = el('td', 'num');
    if (item.change == null) {
      changeTd.append(el('span', 'flat', '—'));
    } else {
      changeTd.append(el('span', trendClass, fmtSigned(item.change)));
    }
    tr.append(changeTd);

    const pctTd = el('td', 'num');
    if (item.pct_change == null) {
      pctTd.append(el('span', 'flat', '—'));
    } else {
      pctTd.append(el('span', trendClass, fmtPct(item.pct_change)));
    }
    tr.append(pctTd);

    const volumeTd = el('td', 'num');
    volumeTd.append(el('span', 'vol', item.volume == null ? '—' : fmtCompact(item.volume)));
    tr.append(volumeTd);

    const dateTd = el('td', 'num');
    dateTd.append(el('span', 'date-cell', item.trade_date || '—'));
    tr.append(dateTd);

    return tr;
  }

  updateSelectedRow(selected) {
    for (const rows of [this.dom.stockRows, this.dom.rankRows, this.dom.screenRows, this.dom.firstboardRows, this.dom.turnwatchRows]) {
      for (const tr of rows.querySelectorAll('tr[data-code]')) {
        const active = tr.dataset.code === selected;
        tr.classList.toggle('is-selected', active);
        const btn = tr.querySelector('.code-btn');
        if (!btn) continue;
        if (active) {
          btn.setAttribute('aria-current', 'true');
        } else {
          btn.removeAttribute('aria-current');
        }
      }
    }
  }

  showBanner(message, mode, retryable) {
    const d = this.dom;
    d.banner.classList.remove('hidden');
    d.banner.classList.toggle('is-error', mode === 'error');
    d.bannerText.textContent = message;
    d.bannerRetry.classList.toggle('hidden', !retryable);
  }

  hideBanner() {
    this.dom.banner.classList.add('hidden');
  }

  showToast(message, isError) {
    const d = this.dom;
    d.toast.textContent = message;
    d.toast.classList.toggle('is-error', Boolean(isError));
    d.toast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      d.toast.classList.remove('is-visible');
    }, 3600);
  }

  setRefreshBusy(busy) {
    const d = this.dom;
    d.refreshBtn.classList.toggle('is-spinning', busy);
    d.refreshBtn.disabled = busy;
  }

  setSearchClearVisible(visible) {
    this.dom.searchClear.classList.toggle('hidden', !visible);
  }

  searchValue() {
    return this.dom.searchInput.value;
  }

  isSearchFocused() {
    return document.activeElement === this.dom.searchInput;
  }

  clearSearch() {
    this.dom.searchInput.value = '';
    this.dom.searchClear.classList.add('hidden');
  }

  focusSearch() {
    this.dom.searchInput.focus();
  }

  scrollTableTop() {
    this.dom.tableWrap.scrollTop = 0;
  }
}
