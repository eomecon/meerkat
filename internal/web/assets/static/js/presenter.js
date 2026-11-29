import { MarketModel } from './model.js';
import { DashboardView } from './view.js';

const FILTER_STORAGE_KEY = 'meerkat.filterMain';

function loadFilterMain() {
  try {
    return localStorage.getItem(FILTER_STORAGE_KEY) !== '0';
  } catch (_) {
    return true;
  }
}

function saveFilterMain(enabled) {
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, enabled ? '1' : '0');
  } catch (_) {
    /* localStorage 不可用时只保留当前会话状态 */
  }
}

export class DashboardPresenter {
  constructor(model = new MarketModel()) {
    this.model = model;
    this.state = {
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
      filterMain: loadFilterMain(),
      stocksSeq: 0,
      chartSeq: 0,
      overviewSeq: 0,
      refreshing: false,
    };
    this.searchTimer = 0;
    this.view = new DashboardView({
      refresh: () => this.refreshAll(),
      moversTab: (tab) => this.setMoversTab(tab),
      filterMain: (enabled) => this.setFilterMain(enabled),
      rangeDays: (days) => this.setDays(days),
      searchInput: (value) => this.onSearchInput(value),
      searchSubmit: (value) => this.onSearchSubmit(value),
      searchClear: () => this.onSearchClear(),
      prevPage: () => this.prevPage(),
      nextPage: () => this.nextPage(),
      selectStock: (code, name, options) => this.selectStock(code, name, options),
      retryStocks: () => this.loadStocks(),
      retryKline: (code) => this.loadKline(code),
    });
  }

  init() {
    if (!this.view.initChart()) {
      this.view.setChartMessage('图表组件加载失败', '请刷新页面后重试', null);
    }
    this.view.setFilterMain(this.state.filterMain);
    this.bindGlobalEvents();

    const match = location.hash.match(/^#(\d{6})$/);
    if (match) this.selectStock(match[1], null, { noScroll: true });

    this.loadOverview();
    this.loadStocks();
  }

  bindGlobalEvents() {
    window.addEventListener('hashchange', () => {
      const match = location.hash.match(/^#(\d{6})$/);
      if (match) this.selectStock(match[1], null, { noScroll: true });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (this.view.isSearchFocused() && this.view.searchValue()) {
        clearTimeout(this.searchTimer);
        this.view.clearSearch();
        this.state.query = '';
        this.state.page = 1;
        this.loadStocks();
      }
    });

    window.setInterval(() => {
      if (!document.hidden) this.loadOverview({ silent: true });
    }, 60000);
  }

  async loadOverview(options) {
    const silent = Boolean(options && options.silent);
    const seq = ++this.state.overviewSeq;
    try {
      const data = await this.model.overview({ mainOnly: this.state.filterMain });
      if (seq !== this.state.overviewSeq) return false;
      this.state.overview = data;
      this.view.renderOverview(data);
      this.renderMovers();
      this.view.updateSelectedRow(this.state.selected);
      return true;
    } catch (err) {
      if (seq !== this.state.overviewSeq) return false;
      this.view.showOverviewError();
      if (!silent) {
        this.view.showBanner('行情概览加载失败：' + err.message, 'error', true);
        this.view.showToast('行情概览加载失败：' + err.message, true);
      }
      return false;
    }
  }

  renderMovers() {
    const { overview, moversTab } = this.state;
    const list = overview ? (moversTab === 'gainers' ? overview.gainers : overview.losers) || [] : [];
    this.view.renderMovers(list, Boolean(overview));
  }

  setMoversTab(tab) {
    if (tab !== 'gainers' && tab !== 'losers') return;
    if (tab === this.state.moversTab) return;
    this.state.moversTab = tab;
    this.renderMovers();
  }

  setFilterMain(enabled) {
    const value = Boolean(enabled);
    if (value === this.state.filterMain) return;
    this.state.filterMain = value;
    saveFilterMain(value);
    this.state.page = 1;
    this.loadOverview();
    this.loadStocks();
  }

  setDays(days) {
    if (!Number.isFinite(days) || days === this.state.days) return;
    this.state.days = days;
    if (this.state.selected) this.loadKline(this.state.selected);
  }

  onSearchInput(value) {
    this.view.setSearchClearVisible(value.trim().length > 0);
    clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => this.applySearch(value), 280);
  }

  onSearchSubmit(value) {
    clearTimeout(this.searchTimer);
    this.applySearch(value);
  }

  onSearchClear() {
    clearTimeout(this.searchTimer);
    this.state.query = '';
    this.state.page = 1;
    this.loadStocks();
  }

  applySearch(value) {
    this.state.query = String(value || '').trim();
    this.state.page = 1;
    this.loadStocks();
  }

  prevPage() {
    if (this.state.page <= 1) return;
    this.state.page -= 1;
    this.view.scrollTableTop();
    this.loadStocks();
  }

  nextPage() {
    if (this.state.page >= this.state.pages) return;
    this.state.page += 1;
    this.view.scrollTableTop();
    this.loadStocks();
  }

  async loadStocks(options) {
    const silent = Boolean(options && options.silent);
    const seq = ++this.state.stocksSeq;
    this.view.renderTableLoading({
      query: this.state.query,
      page: this.state.page,
      pages: this.state.pages,
      filtered: this.state.filterMain,
    });

    try {
      const data = await this.model.stocks({
        query: this.state.query,
        page: this.state.page,
        pageSize: this.state.pageSize,
        mainOnly: this.state.filterMain,
      });
      if (seq !== this.state.stocksSeq) return false;

      this.state.total = data.total;
      this.state.page = data.page;
      this.state.pages = Math.max(1, Math.ceil(data.total / Math.max(1, data.page_size)));
      this.state.items = Array.isArray(data.items) ? data.items : [];
      this.view.renderStocks({
        items: this.state.items,
        total: data.total,
        page: data.page,
        pages: this.state.pages,
        query: this.state.query,
        selected: this.state.selected,
        filtered: this.state.filterMain,
      });

      if (!this.state.selected) {
        if (this.state.items.length) {
          this.selectStock(this.state.items[0].code, this.state.items[0].name, { noScroll: true });
        } else {
          this.view.setChartMessage('暂无 K 线数据', '请先运行同步任务', null);
        }
      }
      return true;
    } catch (err) {
      if (seq !== this.state.stocksSeq) return false;
      this.view.renderTableError(err.message);
      if (!silent) this.view.showToast('股票列表加载失败：' + err.message, true);
      return false;
    }
  }

  selectStock(code, name, options) {
    const opts = options || {};
    if (!/^\d{6}$/.test(String(code || ''))) return;
    if (this.state.selected === code && !opts.force) {
      this.view.updateSelectedRow(code);
      return;
    }

    this.state.selected = code;
    this.view.updateSelectedRow(code);
    this.view.showSelectedStock(code, name);

    if (location.hash !== '#' + code) {
      history.replaceState(null, '', '#' + code);
    }

    this.loadKline(code);

    if (!opts.noScroll) this.view.scrollChartIntoView();
  }

  async loadKline(code) {
    const seq = ++this.state.chartSeq;
    this.view.setChartLoading('加载 K 线…');

    try {
      const data = await this.model.kline(code, this.state.days);
      if (seq !== this.state.chartSeq) return false;
      this.view.renderChart(data);
      return true;
    } catch (err) {
      if (seq !== this.state.chartSeq) return false;
      this.view.showChartError(err.message, code);
      this.view.showToast('K 线加载失败：' + err.message, true);
      return false;
    }
  }

  async refreshAll() {
    if (this.state.refreshing) return;
    this.state.refreshing = true;
    this.view.setRefreshBusy(true);

    try {
      const tasks = [this.loadOverview(), this.loadStocks()];
      if (this.state.selected) tasks.push(this.loadKline(this.state.selected));
      const results = await Promise.all(tasks);
      if (results.every(Boolean)) this.view.showToast('数据已刷新');
    } finally {
      this.state.refreshing = false;
      this.view.setRefreshBusy(false);
    }
  }
}
