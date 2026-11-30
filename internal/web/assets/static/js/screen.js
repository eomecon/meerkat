import { api } from './api.js';
import { klineModal } from './kline-modal.js';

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
const LIMIT = 300;

const state = {
  kind: '',
  turned: false,
  loading: false,
  seq: 0,
  data: null,
};

const el = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function fmt(value, digits = 2) {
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
  const cls = num > 0 ? 'up' : num < 0 ? 'down' : 'flat';
  return '<span class="' + cls + '">' + (num > 0 ? '+' : '') + num.toFixed(2) + '</span>';
}

function kindLabel(kind) {
  return KIND_LABEL.get(kind) || kind || '未分类';
}

function kindTag(kind) {
  const key = KIND_LABEL.has(kind) ? kind : 'unknown';
  return '<span class="kind-tag kind-' + key + '">' + esc(kindLabel(kind)) + '</span>';
}

function bucketMap() {
  const map = new Map();
  for (const bucket of state.data?.buckets || []) {
    map.set(bucket.kind, bucket);
  }
  return map;
}

function currentTotal() {
  if (!state.data) return 0;
  if (!state.kind) return state.data.total || 0;
  return bucketMap().get(state.kind)?.total || 0;
}

function renderTabs() {
  const buckets = bucketMap();
  let html = tabButton('', '全部', state.data?.total || 0);
  for (const [kind, label] of KIND_ORDER) {
    html += tabButton(kind, label, buckets.get(kind)?.total || 0);
  }
  el('kind-tabs').innerHTML = html;

  for (const button of el('kind-tabs').querySelectorAll('.tab')) {
    const active = button.dataset.kind === state.kind;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  }
}

function tabButton(kind, label, count) {
  const active = kind === state.kind;
  return '<button class="tab' + (active ? ' active' : '') + '" type="button" role="tab" ' +
    'aria-selected="' + (active ? 'true' : 'false') + '" data-kind="' + esc(kind) + '">' +
    esc(label) + '<span class="tab-count">' + count + '</span></button>';
}

function renderRows() {
  const rows = state.data?.items || [];
  if (!rows.length) {
    el('screen-rows').innerHTML =
      '<tr><td class="table-empty" colspan="16">暂无分类数据，请先运行数据同步</td></tr>';
    return;
  }

  el('screen-rows').innerHTML = rows.map((item, index) => {
    const code = esc(item.code);
    const href = '/#' + encodeURIComponent(item.code);
    return '<tr data-code="' + code + '" data-name="' + esc(item.name) + '">' +
      '<td class="rank-no">' + (index + 1) + '</td>' +
      '<td><a class="code-btn" href="' + href + '">' + code + '</a></td>' +
      '<td><span class="stock-name">' + esc(item.name) + '</span></td>' +
      '<td class="industry-cell">' + esc(item.industry) + '</td>' +
      '<td>' + kindTag(item.kind) + '</td>' +
      '<td>' + (item.pass
        ? '<span class="pass-chip is-on">入选</span>'
        : '<span class="pass-chip is-off">未入选</span>') + '</td>' +
      '<td>' + (item.turned_up
        ? '<span class="pass-chip is-on">已拐头</span>'
        : '<span class="pass-chip is-off">—</span>') + '</td>' +
      '<td>' + (item.obv_div
        ? '<span class="pass-chip is-on">背离</span>'
        : '<span class="pass-chip is-off">—</span>') + '</td>' +
      '<td class="num price">' + fmt(item.close) + '</td>' +
      '<td class="num">' + fmtPos(item.pos) + '</td>' +
      '<td class="num">' + fmt(item.vol_ratio) + '</td>' +
      '<td class="num">' + fmt(item.obv_eff) + '</td>' +
      '<td class="num">' + fmt(item.amp_expand) + '</td>' +
      '<td class="num">' + fmtSlope(item.ma5_slope) + '</td>' +
      '<td class="num">' + fmtSlope(item.ma20_slope) + '</td>' +
      '<td class="num">' + fmt(item.atr_pct) + '</td>' +
      '</tr>';
  }).join('');
}

function renderMeta() {
  const data = state.data;
  el('screen-date').textContent = data?.trade_date || '无数据';
  el('total-text').textContent = data ? '共 ' + (data.total || 0) + ' 只' : '—';
  el('filter-hint').textContent = state.kind ? '筛选：' + kindLabel(state.kind) : '全部类别';
  if (!data) {
    el('screen-info').textContent = '正在加载…';
    return;
  }

  const total = currentTotal();
  const shown = data.items?.length || 0;
  let info = '共 ' + total + ' 只 · 显示 ' + shown + ' 条 · 分类日 ' + (data.trade_date || '—');
  if (shown < total) {
    info += ' · 单次最多返回 ' + LIMIT + ' 条';
  }
  el('screen-info').textContent = info;
}

function showBanner(message) {
  el('banner-text').textContent = message;
  el('banner').classList.remove('hidden');
}

function hideBanner() {
  el('banner').classList.add('hidden');
}

async function load() {
  const seq = ++state.seq;
  state.loading = true;
  el('refresh-btn').classList.add('is-spinning');
  el('refresh-btn').disabled = true;

  const params = new URLSearchParams();
  if (state.kind) params.set('kind', state.kind);
  if (state.turned) params.set('turned', '1');
  params.set('limit', String(LIMIT));

  try {
    const data = await api('/api/screen?' + params.toString());
    if (seq !== state.seq) return;
    state.data = {
      trade_date: data.trade_date || '',
      total: data.total || 0,
      buckets: Array.isArray(data.buckets) ? data.buckets : [],
      items: Array.isArray(data.items) ? data.items : [],
    };
    hideBanner();
    renderTabs();
    renderRows();
    renderMeta();
  } catch (err) {
    if (seq !== state.seq) return;
    showBanner(err.message || '加载拐点分类失败');
    el('screen-info').textContent = '加载失败';
  } finally {
    if (seq === state.seq) {
      state.loading = false;
      el('refresh-btn').classList.remove('is-spinning');
      el('refresh-btn').disabled = false;
    }
  }
}

function renderToggle() {
  const button = el('turned-toggle');
  button.classList.toggle('is-on', state.turned);
  button.setAttribute('aria-pressed', state.turned ? 'true' : 'false');
}

function init() {
  renderTabs();
  renderToggle();
  renderMeta();

  el('kind-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('.tab');
    if (!button || button.dataset.kind === state.kind) return;
    state.kind = button.dataset.kind || '';
    renderTabs();
    load();
  });

  el('turned-toggle').addEventListener('click', () => {
    state.turned = !state.turned;
    renderToggle();
    load();
  });

  el('screen-rows').addEventListener('click', (event) => {
    const row = event.target.closest('tr[data-code]');
    if (!row) return;
    event.preventDefault();
    klineModal.open(row.dataset.code, row.dataset.name);
  });

  el('refresh-btn').addEventListener('click', load);
  el('banner-retry').addEventListener('click', load);

  load();
}

init();
