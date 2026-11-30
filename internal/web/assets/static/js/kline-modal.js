import { api } from './api.js';
import {
  SIGNAL_LABELS,
  buildChartOption,
  dirClass,
  fmtPct,
  fmtPrice,
  fmtSigned,
  marketLabel,
} from './view.js';

const RANGE_DAYS = [20, 60, 120, 250];

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

class KlineModal {
  constructor() {
    this.dialog = null;
    this.chart = null;
    this.dom = null;
    this.code = '';
    this.name = '';
    this.days = 120;
    this.seq = 0;
  }

  ensure() {
    if (this.dialog) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'kline-dialog';
    dialog.setAttribute('aria-label', '个股日 K 线');
    dialog.innerHTML = `
      <div class="chart-card">
        <div class="chart-head">
          <div class="chart-id">
            <h2 id="kd-name">—</h2>
            <div class="chart-meta">
              <span class="badge" id="kd-code">--</span>
              <span class="badge badge-ghost hidden" id="kd-market"></span>
              <span class="muted small" id="kd-date"></span>
            </div>
          </div>
          <div class="chart-quote">
            <span class="quote-price" id="kd-price">—</span>
            <span class="quote-change" id="kd-change"></span>
          </div>
          <div class="segmented" id="kd-range" role="group" aria-label="K 线周期"></div>
          <button class="btn btn-ghost btn-small kline-close" id="kd-close" type="button" aria-label="关闭 K 线弹窗">关闭 ✕</button>
        </div>
        <div class="chart-tags hidden" id="kd-tags"></div>
        <div class="chart-signal hidden" id="kd-signal" aria-label="多指标共振信号">
          <span class="signal-label">共振</span>
          <span class="signal-badge" id="kd-badge">—</span>
          <span class="signal-metric">评分 <b id="kd-score">—</b></span>
          <span class="signal-metric">一致度 <b id="kd-align">—</b></span>
          <span class="signal-metric">ATR% <b id="kd-atr">—</b></span>
          <span class="signal-metric">止损 <b id="kd-stop">—</b></span>
          <span class="muted small">仅指标展示，不构成择时依据</span>
          <span class="signal-votes" id="kd-votes"></span>
        </div>
        <div class="chart-body">
          <div id="kd-chart" role="img" aria-label="日 K 线图"></div>
          <div class="chart-overlay" id="kd-overlay">
            <div class="chart-overlay-inner">
              <span class="spinner" aria-hidden="true"></span>
              <p id="kd-overlay-text">加载中…</p>
              <button class="btn btn-small hidden" id="kd-retry" type="button">重试</button>
            </div>
          </div>
        </div>
        <p class="chart-foot">日 K · 红涨绿跌 · 滚轮或拖动缩放 · Esc 关闭</p>
      </div>`;
    document.body.append(dialog);

    const $ = (id) => dialog.querySelector('#' + id);
    this.dialog = dialog;
    this.dom = {
      name: $('kd-name'),
      code: $('kd-code'),
      market: $('kd-market'),
      date: $('kd-date'),
      close: $('kd-price'),
      change: $('kd-change'),
      range: $('kd-range'),
      tags: $('kd-tags'),
      signal: $('kd-signal'),
      badge: $('kd-badge'),
      score: $('kd-score'),
      align: $('kd-align'),
      atr: $('kd-atr'),
      stop: $('kd-stop'),
      votes: $('kd-votes'),
      chartEl: $('kd-chart'),
      overlay: $('kd-overlay'),
      overlayText: $('kd-overlay-text'),
      retry: $('kd-retry'),
      closeBtn: $('kd-close'),
    };
    this.spinner = dialog.querySelector('.chart-overlay-inner .spinner');

    for (const days of RANGE_DAYS) {
      const button = makeEl('button', null, days === 20 ? '1 月' : days === 60 ? '3 月' : days === 120 ? '6 月' : '1 年');
      button.type = 'button';
      button.dataset.days = String(days);
      this.dom.range.append(button);
    }
    this.syncRange();

    this.dom.closeBtn.addEventListener('click', () => this.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) this.close();
    });
    this.dom.range.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-days]');
      if (!button) return;
      const days = Number(button.dataset.days);
      if (!Number.isFinite(days) || days === this.days) return;
      this.days = days;
      this.syncRange();
      this.load();
    });
    this.dom.retry.addEventListener('click', () => this.load());
  }

  syncRange() {
    if (!this.dom) return;
    for (const button of this.dom.range.querySelectorAll('button')) {
      button.classList.toggle('active', Number(button.dataset.days) === this.days);
    }
  }

  open(code, name) {
    const normalized = String(code || '').trim();
    if (!/^\d{6}$/.test(normalized)) return;

    this.ensure();
    this.code = normalized;
    this.name = name || '';
    this.resetHeader();
    if (!this.dialog.open) this.dialog.showModal();
    this.initChart();
    requestAnimationFrame(() => {
      if (this.chart) this.chart.resize();
    });
    this.load();
  }

  close() {
    if (this.dialog && this.dialog.open) this.dialog.close();
  }

  reloadIfOpen() {
    if (this.dialog && this.dialog.open && this.code) this.load();
  }

  initChart() {
    if (this.chart) return true;
    if (!window.echarts) return false;
    this.chart = window.echarts.init(this.dom.chartEl, null, { renderer: 'canvas' });
    this.chart.setOption({ backgroundColor: 'transparent' });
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

  resetHeader() {
    const d = this.dom;
    d.name.textContent = this.name || this.code;
    d.code.textContent = this.code;
    d.code.classList.remove('hidden');
    d.market.classList.add('hidden');
    d.date.textContent = '';
    d.close.textContent = '—';
    d.close.className = 'quote-price';
    d.change.textContent = '';
    d.change.className = 'quote-change';
    this.renderTags(null);
    this.renderSignal(null);
  }

  async load() {
    const seq = ++this.seq;
    const code = this.code;
    this.setLoading();

    try {
      const data = await api('/api/kline?code=' + encodeURIComponent(code) + '&days=' + this.days);
      if (seq !== this.seq || code !== this.code) return;
      this.render(data);
    } catch (err) {
      if (seq !== this.seq) return;
      this.showError(err.message || '加载失败');
    }
  }

  render(data) {
    const d = this.dom;
    const items = Array.isArray(data.items) ? data.items : [];

    d.name.textContent = data.name || data.code || this.name || this.code;
    d.code.textContent = data.code || this.code;
    const market = marketLabel(data.market);
    if (market) {
      d.market.textContent = market;
      d.market.classList.remove('hidden');
    } else {
      d.market.classList.add('hidden');
    }
    this.renderTags(data);
    this.renderSignal(data.signal);

    const last = items[items.length - 1];
    if (!last) {
      d.date.textContent = '';
      d.close.textContent = '—';
      d.close.className = 'quote-price';
      d.change.textContent = '';
      d.change.className = 'quote-change';
      if (this.chart) this.chart.clear();
      this.setMessage('暂无 K 线数据', '该股票尚未同步日 K 数据');
      return;
    }

    d.date.textContent = '数据截至 ' + last.date;
    const trendClass = dirClass(last.pct_change != null ? last.pct_change : last.change);
    d.close.textContent = fmtPrice(last.close);
    d.close.className = 'quote-price ' + trendClass;

    const parts = [];
    if (last.change != null) parts.push(fmtSigned(last.change));
    if (last.pct_change != null) parts.push(fmtPct(last.pct_change));
    d.change.textContent = parts.join('  ') || '—';
    d.change.className = 'quote-change ' + trendClass;

    if (!this.initChart()) {
      this.setMessage('图表组件加载失败', '请刷新页面后重试');
      return;
    }

    this.chart.setOption(buildChartOption(items), true);
    requestAnimationFrame(() => {
      if (this.chart) this.chart.resize();
    });
    this.hideOverlay();
  }

  renderTags(data) {
    const wrap = this.dom.tags;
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
      const tag = makeEl('span', 'tag ' + kind, text);
      tag.title = text;
      wrap.append(tag);
    }
    if (concepts.length > shown.length) {
      const more = makeEl('span', 'tag tag-more', '+' + (concepts.length - shown.length));
      more.title = concepts.slice(shown.length).join('、');
      wrap.append(more);
    }
    wrap.classList.remove('hidden');
  }

  renderSignal(signal) {
    const d = this.dom;
    d.votes.replaceChildren();
    if (!signal) {
      d.signal.classList.add('hidden');
      return;
    }
    d.signal.classList.remove('hidden');

    const ready = signal.ready === true;
    if (!ready) {
      d.badge.textContent = '预热中';
      d.badge.className = 'signal-badge is-warmup';
      d.badge.title = '指标预热中，至少需要 34 根 K 线';
    } else if (signal.filtered) {
      d.badge.textContent = '过滤';
      d.badge.className = 'signal-badge is-neutral';
      d.badge.title = 'ATR 低于波动阈值，方向已过滤为中性';
    } else {
      const direction = signal.direction === 'buy' || signal.direction === 'sell' ? signal.direction : 'neutral';
      d.badge.textContent = SIGNAL_LABELS[direction];
      d.badge.className = 'signal-badge is-' + direction;
      d.badge.title = 'flytrap 多指标共振信号';
    }

    const score = Number(signal.score);
    const alignment = Number(signal.alignment);
    const atrPct = Number(signal.atr_pct);
    const stopLoss = Number(signal.stop_loss);
    d.score.textContent = ready ? fmtSigned(score) : '—';
    d.score.className = ready ? dirClass(score) : '';
    d.align.textContent = ready && Number.isFinite(alignment) ? Math.round(alignment * 100) + '%' : '—';
    d.atr.textContent = ready && Number.isFinite(atrPct) ? atrPct.toFixed(2) + '%' : '—';
    d.stop.textContent = ready && stopLoss > 0 ? fmtPrice(stopLoss) : '—';

    if (!ready || !Array.isArray(signal.votes)) return;
    for (const vote of signal.votes) {
      if (!vote || !vote.indicator) continue;
      const value = Number(vote.score);
      const text = Number.isFinite(value) ? (value > 0 ? '+' : '') + value.toFixed(2) : '—';
      const pill = makeEl('span', 'signal-vote ' + dirClass(value), vote.indicator + ' ' + text);
      pill.title = '权重 ' + Number(vote.weight);
      d.votes.append(pill);
    }
  }

  setLoading() {
    this.dom.overlay.classList.remove('hidden', 'is-message');
    this.spinner.classList.remove('hidden');
    this.dom.overlayText.textContent = '加载 K 线…';
    this.dom.retry.classList.add('hidden');
    this.dom.retry.onclick = null;
  }

  setMessage(title, detail) {
    this.dom.overlay.classList.remove('hidden');
    this.dom.overlay.classList.add('is-message');
    this.spinner.classList.add('hidden');
    this.dom.overlayText.textContent = detail ? title + '：' + detail : title;
    this.dom.retry.classList.add('hidden');
  }

  hideOverlay() {
    this.dom.overlay.classList.add('hidden');
  }

  showError(message) {
    this.dom.close.textContent = '—';
    this.dom.change.textContent = '';
    this.dom.date.textContent = '';
    this.renderTags(null);
    this.renderSignal(null);
    this.setMessage('K 线加载失败', message);
    this.dom.retry.classList.remove('hidden');
  }
}

export const klineModal = new KlineModal();
