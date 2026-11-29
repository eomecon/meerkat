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
const SIGNAL_LABELS = { buy: '买入', sell: '卖出', neutral: '中性' };

const intFormatter = new Intl.NumberFormat('zh-CN');

function fmtInt(value) {
  return Number.isFinite(value) ? intFormatter.format(Math.round(value)) : '—';
}

function fmtPrice(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

function fmtSigned(value) {
  if (!Number.isFinite(value)) return '—';
  return (value > 0 ? '+' : '') + value.toFixed(2);
}

function fmtPct(value) {
  if (!Number.isFinite(value)) return '—';
  return (value > 0 ? '+' : '') + value.toFixed(2) + '%';
}

function fmtCompact(value) {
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

function dirClass(value) {
  if (!Number.isFinite(value)) return 'flat';
  if (value > 0) return 'up';
  if (value < 0) return 'down';
  return 'flat';
}

function marketLabel(market) {
  const value = String(market || '').toLowerCase();
  if (value === 'sh') return 'SH';
  if (value === 'sz') return 'SZ';
  if (value === 'bj') return 'BJ';
  return value ? value.toUpperCase().slice(0, 2) : '';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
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

function buildChartOption(items) {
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

      chartCard: $('chart-card'),
      chartName: $('chart-name'),
      chartCode: $('chart-code'),
      chartMarket: $('chart-market'),
      chartDate: $('chart-date'),
      chartClose: $('chart-close'),
      chartChange: $('chart-change'),
      chartTags: $('chart-tags'),
      chartSignal: $('chart-signal'),
      signalBadge: $('signal-badge'),
      signalScore: $('signal-score'),
      signalAlignment: $('signal-alignment'),
      signalAtr: $('signal-atr'),
      signalStop: $('signal-stop'),
      signalVotes: $('signal-votes'),
      rangeTabs: $('range-tabs'),
      chartEl: $('chart'),
      chartOverlay: $('chart-overlay'),
      chartOverlayInner: $('chart-overlay-inner'),
      chartOverlayText: $('chart-overlay-text'),
      chartRetry: $('chart-retry'),

      moversTabs: $('movers-tabs'),
      moversList: $('movers-list'),

      rankRows: $('rank-rows'),
      rankSub: $('rank-sub'),
      rankDate: $('rank-date'),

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
    this.dom.chartSpinner = this.dom.chartOverlayInner.querySelector('.spinner');
    this.chart = null;
    this.toastTimer = 0;

    this.bindEvents();
  }

  emit(name, ...args) {
    const handler = this.handlers[name];
    if (typeof handler === 'function') handler(...args);
  }

  setFilterMain(enabled) {
    this.dom.filterToggle.checked = Boolean(enabled);
  }

  bindEvents() {
    const d = this.dom;

    d.refreshBtn.addEventListener('click', () => this.emit('refresh'));
    d.bannerRetry.addEventListener('click', () => this.emit('refresh'));

    d.filterToggle.addEventListener('change', () => {
      this.emit('filterMain', d.filterToggle.checked);
    });

    d.moversTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-tab]');
      if (!btn) return;
      for (const tab of d.moversTabs.querySelectorAll('button[data-tab]')) {
        const active = tab === btn;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      this.emit('moversTab', btn.dataset.tab);
    });

    d.rangeTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-days]');
      if (!btn) return;
      for (const tab of d.rangeTabs.querySelectorAll('button')) {
        tab.classList.toggle('active', tab === btn);
      }
      this.emit('rangeDays', Number(btn.dataset.days));
    });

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

  renderMovers(list, hasOverview) {
    const d = this.dom;
    d.moversList.replaceChildren();
    if (!list.length) {
      d.moversList.append(el('li', 'mover-empty', hasOverview ? '暂无榜单数据' : '加载中…'));
      return;
    }

    list.forEach((item, index) => {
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
      d.moversList.append(li);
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
    for (const rows of [this.dom.stockRows, this.dom.rankRows]) {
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

  initChart() {
    if (!window.echarts) return false;
    this.chart = window.echarts.init(this.dom.chartEl, null, { renderer: 'canvas' });
    this.chart.setOption({
      backgroundColor: 'transparent',
      title: { text: '', show: false },
    });
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (this.chart) this.chart.resize();
      });
      observer.observe(this.dom.chartEl);
    } else {
      window.addEventListener('resize', () => {
        if (this.chart) this.chart.resize();
      });
    }
    return true;
  }

  showSelectedStock(code, name) {
    if (name) this.dom.chartName.textContent = name;
    this.dom.chartCode.textContent = code;
    this.dom.chartCode.classList.remove('hidden');
    this.renderChartTags(null);
    this.renderChartSignal(null);
  }

  renderChartTags(data) {
    const wrap = this.dom.chartTags;
    wrap.replaceChildren();
    if (!data) {
      wrap.classList.add('hidden');
      return;
    }

    const tags = [];
    if (data.industry) tags.push(['tag-industry', data.industry]);
    if (data.region) tags.push(['tag-region', data.region]);
    const concepts = Array.isArray(data.concepts) ? data.concepts : [];
    const shown = concepts.slice(0, 10);
    for (const concept of shown) tags.push(['tag-concept', concept]);
    if (!tags.length) {
      wrap.classList.add('hidden');
      return;
    }

    for (const [kind, text] of tags) {
      const tag = el('span', 'tag ' + kind, text);
      tag.title = text;
      wrap.append(tag);
    }
    if (concepts.length > shown.length) {
      const more = el('span', 'tag tag-more', '+' + (concepts.length - shown.length));
      more.title = concepts.slice(shown.length).join('、');
      wrap.append(more);
    }
    wrap.classList.remove('hidden');
  }

  renderChartSignal(signal) {
    const d = this.dom;
    d.signalVotes.replaceChildren();
    if (!signal) {
      d.chartSignal.classList.add('hidden');
      return;
    }
    d.chartSignal.classList.remove('hidden');

    const ready = signal.ready === true;
    const badge = d.signalBadge;
    if (!ready) {
      badge.textContent = '预热中';
      badge.className = 'signal-badge is-warmup';
      badge.title = '指标预热中，至少需要 34 根 K 线';
    } else if (signal.filtered) {
      badge.textContent = '过滤';
      badge.className = 'signal-badge is-neutral';
      badge.title = 'ATR 低于波动阈值，方向已过滤为中性';
    } else {
      const direction = signal.direction === 'buy' || signal.direction === 'sell' ? signal.direction : 'neutral';
      badge.textContent = { buy: '买入', sell: '卖出', neutral: '中性' }[direction];
      badge.className = 'signal-badge is-' + direction;
      badge.title = 'flytrap 多指标共振信号';
    }

    const score = Number(signal.score);
    const alignment = Number(signal.alignment);
    const atrPct = Number(signal.atr_pct);
    const stopLoss = Number(signal.stop_loss);
    d.signalScore.textContent = ready ? fmtSigned(score) : '—';
    d.signalScore.className = ready ? dirClass(score) : '';
    d.signalAlignment.textContent = ready && Number.isFinite(alignment) ? Math.round(alignment * 100) + '%' : '—';
    d.signalAtr.textContent = ready && Number.isFinite(atrPct) ? atrPct.toFixed(2) + '%' : '—';
    d.signalStop.textContent = ready && stopLoss > 0 ? fmtPrice(stopLoss) : '—';

    if (!ready || !Array.isArray(signal.votes)) return;
    for (const vote of signal.votes) {
      if (!vote || !vote.indicator) continue;
      const value = Number(vote.score);
      const text = Number.isFinite(value) ? (value > 0 ? '+' : '') + value.toFixed(2) : '—';
      const pill = el('span', 'signal-vote ' + dirClass(value), vote.indicator + ' ' + text);
      pill.title = '权重 ' + Number(vote.weight);
      d.signalVotes.append(pill);
    }
  }

  scrollChartIntoView() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      this.dom.chartCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  setChartLoading(text) {
    const d = this.dom;
    d.chartOverlay.classList.remove('hidden', 'is-message');
    d.chartSpinner.classList.remove('hidden');
    d.chartOverlayText.textContent = text;
    d.chartRetry.classList.add('hidden');
    d.chartRetry.onclick = null;
  }

  setChartMessage(title, detail, onRetry) {
    const d = this.dom;
    d.chartOverlay.classList.remove('hidden');
    d.chartOverlay.classList.add('is-message');
    d.chartSpinner.classList.add('hidden');
    d.chartOverlayText.textContent = detail ? title + '：' + detail : title;
    if (typeof onRetry === 'function') {
      d.chartRetry.classList.remove('hidden');
      d.chartRetry.onclick = onRetry;
    } else {
      d.chartRetry.classList.add('hidden');
      d.chartRetry.onclick = null;
    }
  }

  hideChartOverlay() {
    this.dom.chartOverlay.classList.add('hidden');
  }

  showChartError(message, retryCode) {
    const d = this.dom;
    d.chartClose.textContent = '—';
    d.chartChange.textContent = '';
    d.chartDate.textContent = '';
    this.renderChartTags(null);
    this.renderChartSignal(null);
    const onRetry = retryCode ? () => this.emit('retryKline', retryCode) : null;
    this.setChartMessage('K 线加载失败', message, onRetry);
  }

  renderChart(data) {
    const d = this.dom;
    const items = Array.isArray(data.items) ? data.items : [];

    d.chartName.textContent = data.name || data.code || '—';
    d.chartCode.textContent = data.code || '--';
    d.chartCode.classList.remove('hidden');
    const market = marketLabel(data.market);
    if (market) {
      d.chartMarket.textContent = market;
      d.chartMarket.classList.remove('hidden');
    } else {
      d.chartMarket.classList.add('hidden');
    }
    this.renderChartTags(data);
    this.renderChartSignal(data.signal);

    const last = items[items.length - 1];
    if (!last) {
      d.chartDate.textContent = '';
      d.chartClose.textContent = '—';
      d.chartClose.className = 'quote-price';
      d.chartChange.textContent = '';
      d.chartChange.className = 'quote-change';
      if (this.chart) this.chart.clear();
      const onRetry = data.code ? () => this.emit('retryKline', data.code) : null;
      this.setChartMessage('暂无 K 线数据', '该股票尚未同步日 K 数据', onRetry);
      return;
    }

    d.chartDate.textContent = '数据截至 ' + last.date;
    d.chartClose.textContent = fmtPrice(last.close);
    const trendClass = dirClass(last.pct_change != null ? last.pct_change : last.change);
    d.chartClose.className = 'quote-price ' + trendClass;

    const parts = [];
    if (last.change != null) parts.push(fmtSigned(last.change));
    if (last.pct_change != null) parts.push(fmtPct(last.pct_change));
    d.chartChange.textContent = parts.join('  ') || '—';
    d.chartChange.className = 'quote-change ' + trendClass;

    if (!this.chart && !this.initChart()) {
      const onRetry = data.code ? () => this.emit('retryKline', data.code) : null;
      this.setChartMessage('图表组件加载失败', '请刷新页面后重试', onRetry);
      return;
    }

    this.chart.setOption(buildChartOption(items), true);
    requestAnimationFrame(() => {
      if (this.chart) this.chart.resize();
    });
    this.hideChartOverlay();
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
