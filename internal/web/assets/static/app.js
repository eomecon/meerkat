(() => {
  'use strict';

  const API = {
    overview: '/api/overview',
    stocks: '/api/stocks',
    kline: '/api/kline',
  };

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

  const state = {
    overview: null,
    page: 1,
    pageSize: 50,
    total: 0,
    pages: 1,
    query: '',
    items: [],
    selected: null,
    days: 120,
    moversTab: 'gainers',
    chart: null,
    chartSeq: 0,
    stocksSeq: 0,
    refreshing: false,
    toastTimer: 0,
  };

  const $ = (id) => document.getElementById(id);
  const dom = {
    marketPill: $('market-pill'),
    syncPill: $('sync-pill'),
    marketDate: $('market-date'),
    syncPillText: $('sync-pill-text'),
    refreshBtn: $('refresh-btn'),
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
    rangeTabs: $('range-tabs'),
    chartEl: $('chart'),
    chartOverlay: $('chart-overlay'),
    chartOverlayInner: $('chart-overlay-inner'),
    chartOverlayText: $('chart-overlay-text'),
    chartRetry: $('chart-retry'),

    moversTabs: $('movers-tabs'),
    moversList: $('movers-list'),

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
  dom.chartSpinner = dom.chartOverlayInner.querySelector('.spinner');

  /* ---------- 格式化 ---------- */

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

  /* ---------- 网络 ---------- */

  async function api(path) {
    const res = await fetch(path, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      let message = '请求失败（HTTP ' + res.status + '）';
      try {
        const body = await res.json();
        if (body && typeof body.error === 'string') message = body.error;
      } catch (_) {
        /* 保留默认错误信息 */
      }
      throw new Error(message);
    }
    return res.json();
  }

  /* ---------- 概览 ---------- */

  async function loadOverview(options) {
    const silent = Boolean(options && options.silent);
    try {
      const data = await api(API.overview);
      state.overview = data;
      renderOverview(data);
      return true;
    } catch (err) {
      dom.marketPill.classList.remove('is-ok', 'is-warn');
      dom.marketPill.classList.add('is-error');
      dom.marketDate.textContent = '连接失败';
      dom.syncPill.classList.remove('is-ok', 'is-warn');
      dom.syncPill.classList.add('is-error');
      dom.syncPillText.textContent = '连接失败';
      if (!silent) {
        showBanner('行情概览加载失败：' + err.message, 'error', true);
        showToast('行情概览加载失败：' + err.message, true);
      }
      return false;
    }
  }

  function renderOverview(data) {
    const hasData = Boolean(data.latest_date);
    const sync = data.sync || {};

    dom.kpiDate.textContent = data.latest_date || '暂无数据';
    dom.kpiCoverage.textContent = data.stock_count
      ? '覆盖 ' + fmtInt(data.covered) + ' / ' + fmtInt(data.stock_count) + ' 只'
      : '暂无股票数据';

    dom.kpiUp.textContent = fmtInt(data.up);
    dom.kpiDown.textContent = fmtInt(data.down);
    dom.kpiFlat.textContent = '平盘 ' + fmtInt(data.flat) + ' 只';

    const breadthTotal = Math.max(1, data.up + data.down + data.flat);
    dom.bUp.style.width = ((data.up / breadthTotal) * 100).toFixed(2) + '%';
    dom.bFlat.style.width = ((data.flat / breadthTotal) * 100).toFixed(2) + '%';
    dom.bDown.style.width = ((data.down / breadthTotal) * 100).toFixed(2) + '%';
    dom.breadthBar.setAttribute(
      'aria-label',
      '上涨 ' + data.up + ' 家，下跌 ' + data.down + ' 家，平盘 ' + data.flat + ' 家',
    );

    dom.kpiStocks.textContent = hasData ? fmtInt(data.stock_count) : '—';
    if (hasData && data.stock_count > 0) {
      const ratio = (data.covered / data.stock_count) * 100;
      dom.kpiCovered.textContent = '已同步 ' + fmtInt(data.covered) + ' 只（' + ratio.toFixed(1) + '%）';
    } else {
      dom.kpiCovered.textContent = '已同步 —';
    }
    dom.kpiVolume.textContent = hasData ? fmtCompact(data.volume) : '—';

    dom.marketPill.classList.remove('is-ok', 'is-warn', 'is-error');
    if (hasData) {
      dom.marketPill.classList.add('is-ok');
      dom.marketDate.textContent = '最新交易日 ' + data.latest_date;
    } else {
      dom.marketDate.textContent = '暂无数据';
    }

    dom.syncPill.classList.remove('is-ok', 'is-warn', 'is-error');
    if (sync.error > 0) {
      dom.syncPill.classList.add('is-warn');
      dom.syncPillText.textContent = '同步异常 ' + sync.error;
    } else if (sync.total > 0) {
      dom.syncPill.classList.add('is-ok');
      dom.syncPillText.textContent = '同步正常';
    } else {
      dom.syncPillText.textContent = '尚未同步';
    }
    dom.syncPill.title = sync.last_run ? '最近同步：' + sync.last_run : '同步状态';

    renderSync(sync);
    renderMovers();

    if (hasData) {
      hideBanner();
    } else {
      showBanner('数据库中还没有 K 线数据，请先执行 meerkat sync --mode full --days 120。', 'warn', false);
    }
  }

  function renderSync(sync) {
    dom.syncOk.textContent = fmtInt(sync.ok || 0);
    dom.syncEmpty.textContent = fmtInt(sync.empty || 0);
    dom.syncError.textContent = fmtInt(sync.error || 0);
    dom.syncLastRun.textContent = fmtDateTime(sync.last_run);
    dom.syncLastRun.title = sync.last_run || '';
    dom.syncLastRun.classList.add('is-time');

    dom.syncChip.classList.remove('is-ok', 'is-warn', 'is-error');
    if (sync.error > 0) {
      dom.syncChip.classList.add('is-error');
      dom.syncChip.textContent = '异常 ' + sync.error;
    } else if (sync.total > 0) {
      dom.syncChip.classList.add('is-ok');
      dom.syncChip.textContent = '正常';
    } else {
      dom.syncChip.textContent = '无记录';
    }

    const errors = Array.isArray(sync.errors) ? sync.errors : [];
    dom.syncErrors.replaceChildren();
    if (errors.length === 0) {
      dom.syncDetails.classList.add('hidden');
      dom.syncDetails.open = false;
      return;
    }

    dom.syncDetails.classList.remove('hidden');
    dom.syncSummary.textContent = '失败明细（' + errors.length + '）';
    for (const item of errors) {
      const li = document.createElement('li');
      const head = el('div', 'sync-err-head');
      head.append(el('span', null, item.code || '未知代码'), el('span', null, fmtDateTime(item.last_run)));
      li.append(head);
      if (item.last_date) {
        li.append(el('p', 'sync-err-msg', '最后交易日 ' + item.last_date));
      }
      li.append(el('p', 'sync-err-msg', item.error || '未知错误'));
      dom.syncErrors.append(li);
    }
  }

  /* ---------- 涨跌幅榜 ---------- */

  function renderMovers() {
    const data = state.overview;
    const list = data
      ? (state.moversTab === 'gainers' ? data.gainers : data.losers) || []
      : [];

    dom.moversList.replaceChildren();
    if (!list.length) {
      dom.moversList.append(el('li', 'mover-empty', data ? '暂无榜单数据' : '加载中…'));
      return;
    }

    list.forEach((item, index) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mover';
      btn.title = '查看 ' + (item.name || item.code) + ' 的 K 线';
      btn.addEventListener('click', () => selectStock(item.code, item.name));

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
      dom.moversList.append(li);
    });
  }

  /* ---------- 股票列表 ---------- */

  async function loadStocks(options) {
    const silent = Boolean(options && options.silent);
    const seq = ++state.stocksSeq;
    renderTableLoading();

    const params = new URLSearchParams();
    if (state.query) params.set('q', state.query);
    params.set('page', String(state.page));
    params.set('page_size', String(state.pageSize));

    try {
      const data = await api(API.stocks + '?' + params.toString());
      if (seq !== state.stocksSeq) return false;

      state.total = data.total;
      state.page = data.page;
      state.pages = Math.max(1, Math.ceil(data.total / Math.max(1, data.page_size)));
      state.items = Array.isArray(data.items) ? data.items : [];
      renderStocks(data);
      return true;
    } catch (err) {
      if (seq !== state.stocksSeq) return false;
      renderTableError(err.message);
      if (!silent) showToast('股票列表加载失败：' + err.message, true);
      return false;
    }
  }

  function renderTableLoading() {
    dom.tableWrap.setAttribute('aria-busy', 'true');
    dom.stockRows.replaceChildren();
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
      dom.stockRows.append(tr);
    }
    dom.tableInfo.textContent = '正在加载…';
    dom.tableSub.textContent = state.query ? '搜索“' + state.query + '”' : '按代码排序';
    dom.prevPage.disabled = true;
    dom.nextPage.disabled = true;
    dom.pageInfo.textContent = state.page + ' / ' + state.pages;
  }

  function renderTableError(message) {
    dom.tableWrap.removeAttribute('aria-busy');
    dom.stockRows.replaceChildren();
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.className = 'table-empty';
    td.colSpan = 7;
    td.append(document.createTextNode('加载失败：' + message + ' '));
    const retry = el('button', 'btn btn-small', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => loadStocks());
    td.append(retry);
    tr.append(td);
    dom.stockRows.append(tr);
    dom.tableInfo.textContent = '加载失败';
  }

  function renderStocks(data) {
    dom.tableWrap.removeAttribute('aria-busy');
    dom.stockRows.replaceChildren();
    const items = state.items;

    if (!items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.className = 'table-empty';
      td.colSpan = 7;
      td.textContent = state.query
        ? '没有找到匹配“' + state.query + '”的股票'
        : '暂无股票数据，请先运行同步任务';
      tr.append(td);
      dom.stockRows.append(tr);
    } else {
      for (const item of items) {
        dom.stockRows.append(buildStockRow(item));
      }
    }

    dom.tableSub.textContent = state.query
      ? '搜索“' + state.query + '” · ' + fmtInt(data.total) + ' 条结果'
      : '全部 A 股 · 按代码排序';
    dom.tableInfo.textContent = data.total
      ? '共 ' + fmtInt(data.total) + ' 只 · 第 ' + data.page + ' / ' + state.pages + ' 页'
      : '共 0 只';
    dom.pageInfo.textContent = data.page + ' / ' + state.pages;
    dom.prevPage.disabled = data.page <= 1;
    dom.nextPage.disabled = data.page >= state.pages;

    if (!state.selected) {
      if (items.length) {
        selectStock(items[0].code, items[0].name, { noScroll: true });
      } else {
        setChartMessage('暂无 K 线数据', '请先运行同步任务', null);
      }
    }
  }

  function buildStockRow(item) {
    const tr = document.createElement('tr');
    tr.dataset.code = item.code;
    if (item.code === state.selected) tr.classList.add('is-selected');
    tr.addEventListener('click', () => selectStock(item.code, item.name));

    const codeTd = document.createElement('td');
    const codeWrap = el('div', 'code-cell');
    const codeBtn = el('button', 'code-btn', item.code);
    codeBtn.type = 'button';
    codeBtn.setAttribute('aria-label', '查看 ' + (item.name || item.code) + ' 的 K 线');
    if (item.code === state.selected) codeBtn.setAttribute('aria-current', 'true');
    codeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectStock(item.code, item.name);
    });
    codeWrap.append(codeBtn);
    const market = marketLabel(item.market);
    if (market) codeWrap.append(el('span', 'mkt', market));
    codeTd.append(codeWrap);
    tr.append(codeTd);

    const nameTd = document.createElement('td');
    nameTd.append(el('span', 'stock-name', item.name || item.code));
    tr.append(nameTd);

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

  function updateSelectedRow() {
    for (const tr of dom.stockRows.querySelectorAll('tr[data-code]')) {
      const selected = tr.dataset.code === state.selected;
      tr.classList.toggle('is-selected', selected);
      const btn = tr.querySelector('.code-btn');
      if (!btn) continue;
      if (selected) {
        btn.setAttribute('aria-current', 'true');
      } else {
        btn.removeAttribute('aria-current');
      }
    }
  }

  /* ---------- K 线 ---------- */

  function initChart() {
    if (!window.echarts) return false;
    state.chart = window.echarts.init(dom.chartEl, null, { renderer: 'canvas' });
    state.chart.setOption({
      backgroundColor: 'transparent',
      title: { text: '', show: false },
    });
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => {
        if (state.chart) state.chart.resize();
      });
      observer.observe(dom.chartEl);
    } else {
      window.addEventListener('resize', () => {
        if (state.chart) state.chart.resize();
      });
    }
    return true;
  }

  function selectStock(code, name, options) {
    const opts = options || {};
    if (!/^\d{6}$/.test(String(code || ''))) return;
    if (state.selected === code && !opts.force) {
      updateSelectedRow();
      return;
    }

    state.selected = code;
    updateSelectedRow();

    if (name) dom.chartName.textContent = name;
    dom.chartCode.textContent = code;
    dom.chartCode.classList.remove('hidden');

    if (location.hash !== '#' + code) {
      history.replaceState(null, '', '#' + code);
    }

    loadKline(code);

    if (!opts.noScroll && window.matchMedia('(max-width: 900px)').matches) {
      dom.chartCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function loadKline(code) {
    const seq = ++state.chartSeq;
    setChartLoading('加载 K 线…');

    try {
      const data = await api(API.kline + '?code=' + encodeURIComponent(code) + '&days=' + state.days);
      if (seq !== state.chartSeq) return false;
      renderChart(data);
      return true;
    } catch (err) {
      if (seq !== state.chartSeq) return false;
      dom.chartClose.textContent = '—';
      dom.chartChange.textContent = '';
      dom.chartDate.textContent = '';
      setChartMessage('K 线加载失败', err.message, code);
      showToast('K 线加载失败：' + err.message, true);
      return false;
    }
  }

  function setChartLoading(text) {
    dom.chartOverlay.classList.remove('hidden', 'is-message');
    dom.chartSpinner.classList.remove('hidden');
    dom.chartOverlayText.textContent = text;
    dom.chartRetry.classList.add('hidden');
    dom.chartRetry.onclick = null;
  }

  function setChartMessage(title, detail, retryCode) {
    dom.chartOverlay.classList.remove('hidden');
    dom.chartOverlay.classList.add('is-message');
    dom.chartSpinner.classList.add('hidden');
    dom.chartOverlayText.textContent = detail ? title + '：' + detail : title;
    if (retryCode) {
      dom.chartRetry.classList.remove('hidden');
      dom.chartRetry.onclick = () => loadKline(retryCode);
    } else {
      dom.chartRetry.classList.add('hidden');
      dom.chartRetry.onclick = null;
    }
  }

  function hideChartOverlay() {
    dom.chartOverlay.classList.add('hidden');
  }

  function renderChart(data) {
    const items = Array.isArray(data.items) ? data.items : [];

    dom.chartName.textContent = data.name || data.code || '—';
    dom.chartCode.textContent = data.code || '--';
    dom.chartCode.classList.remove('hidden');
    const market = marketLabel(data.market);
    if (market) {
      dom.chartMarket.textContent = market;
      dom.chartMarket.classList.remove('hidden');
    } else {
      dom.chartMarket.classList.add('hidden');
    }

    const last = items[items.length - 1];
    if (!last) {
      dom.chartDate.textContent = '';
      dom.chartClose.textContent = '—';
      dom.chartClose.className = 'quote-price';
      dom.chartChange.textContent = '';
      dom.chartChange.className = 'quote-change';
      if (state.chart) state.chart.clear();
      setChartMessage('暂无 K 线数据', '该股票尚未同步日 K 数据', data.code);
      return;
    }

    dom.chartDate.textContent = '数据截至 ' + last.date;
    dom.chartClose.textContent = fmtPrice(last.close);
    const trendClass = dirClass(last.pct_change != null ? last.pct_change : last.change);
    dom.chartClose.className = 'quote-price ' + trendClass;

    const parts = [];
    if (last.change != null) parts.push(fmtSigned(last.change));
    if (last.pct_change != null) parts.push(fmtPct(last.pct_change));
    dom.chartChange.textContent = parts.join('  ') || '—';
    dom.chartChange.className = 'quote-change ' + trendClass;

    if (!state.chart && !initChart()) {
      setChartMessage('图表组件加载失败', '请刷新页面后重试', data.code);
      return;
    }

    state.chart.setOption(buildChartOption(items), true);
    requestAnimationFrame(() => {
      if (state.chart) state.chart.resize();
    });
    hideChartOverlay();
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

  /* ---------- 交互 ---------- */

  function showBanner(message, mode, retryable) {
    dom.banner.classList.remove('hidden');
    dom.banner.classList.toggle('is-error', mode === 'error');
    dom.bannerText.textContent = message;
    dom.bannerRetry.classList.toggle('hidden', !retryable);
  }

  function hideBanner() {
    dom.banner.classList.add('hidden');
  }

  function showToast(message, isError) {
    dom.toast.textContent = message;
    dom.toast.classList.toggle('is-error', Boolean(isError));
    dom.toast.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, 3600);
  }

  async function refreshAll() {
    if (state.refreshing) return;
    state.refreshing = true;
    dom.refreshBtn.classList.add('is-spinning');
    dom.refreshBtn.disabled = true;

    try {
      const tasks = [loadOverview(), loadStocks()];
      if (state.selected) tasks.push(loadKline(state.selected));
      const results = await Promise.all(tasks);
      if (results.every(Boolean)) showToast('数据已刷新');
    } finally {
      state.refreshing = false;
      dom.refreshBtn.classList.remove('is-spinning');
      dom.refreshBtn.disabled = false;
    }
  }

  function bindEvents() {
    dom.refreshBtn.addEventListener('click', refreshAll);
    dom.bannerRetry.addEventListener('click', refreshAll);

    dom.moversTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-tab]');
      if (!btn || btn.dataset.tab === state.moversTab) return;
      state.moversTab = btn.dataset.tab;
      for (const tab of dom.moversTabs.querySelectorAll('button[data-tab]')) {
        const active = tab === btn;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      renderMovers();
    });

    dom.rangeTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-days]');
      if (!btn) return;
      const days = Number(btn.dataset.days);
      if (!Number.isFinite(days) || days === state.days) return;
      state.days = days;
      for (const tab of dom.rangeTabs.querySelectorAll('button')) {
        tab.classList.toggle('active', tab === btn);
      }
      if (state.selected) loadKline(state.selected);
    });

    let searchTimer = 0;
    const runSearch = () => {
      state.query = dom.searchInput.value.trim();
      state.page = 1;
      loadStocks();
    };

    dom.searchInput.addEventListener('input', () => {
      const value = dom.searchInput.value.trim();
      dom.searchClear.classList.toggle('hidden', value.length === 0);
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(runSearch, 280);
    });

    dom.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        clearTimeout(searchTimer);
        runSearch();
      }
    });

    dom.searchClear.addEventListener('click', () => {
      dom.searchInput.value = '';
      dom.searchClear.classList.add('hidden');
      clearTimeout(searchTimer);
      state.query = '';
      state.page = 1;
      loadStocks();
      dom.searchInput.focus();
    });

    dom.prevPage.addEventListener('click', () => {
      if (state.page <= 1) return;
      state.page -= 1;
      dom.tableWrap.scrollTop = 0;
      loadStocks();
    });

    dom.nextPage.addEventListener('click', () => {
      if (state.page >= state.pages) return;
      state.page += 1;
      dom.tableWrap.scrollTop = 0;
      loadStocks();
    });

    window.addEventListener('hashchange', () => {
      const match = location.hash.match(/^#(\d{6})$/);
      if (match) selectStock(match[1], null, { noScroll: true });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement === dom.searchInput && dom.searchInput.value) {
        dom.searchInput.value = '';
        dom.searchClear.classList.add('hidden');
        state.query = '';
        state.page = 1;
        loadStocks();
      }
    });

    window.setInterval(() => {
      if (!document.hidden) loadOverview({ silent: true });
    }, 60000);
  }

  function init() {
    if (!initChart()) {
      setChartMessage('图表组件加载失败', '请刷新页面后重试', null);
    }
    bindEvents();

    const match = location.hash.match(/^#(\d{6})$/);
    if (match) selectStock(match[1], null, { noScroll: true });

    loadOverview();
    loadStocks();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
