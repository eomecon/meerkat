import { MarketModel } from './model.js';
import { DashboardView } from './view.js';
import { klineModal } from './kline-modal.js';

const FILTER_STORAGE_KEY = 'meerkat.filterMain';
const LIST_TAB_STORAGE_KEY = 'meerkat.listTab';
const LIST_TABS = ['stocks', 'movers', 'billboard', 'ranking', 'screen', 'firstboard', 'turnwatch'];
const SCREEN_LIMIT = 300;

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

function loadListTab() {
  try {
    const tab = localStorage.getItem(LIST_TAB_STORAGE_KEY);
    return LIST_TABS.includes(tab) ? tab : 'stocks';
  } catch (_) {
    return 'stocks';
  }
}

function saveListTab(tab) {
  try {
    localStorage.setItem(LIST_TAB_STORAGE_KEY, tab);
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
      filterMain: loadFilterMain(),
      listTab: loadListTab(),
      screenKind: '',
      screenTurned: false,
      screenLoaded: false,
      firstboardTier: '',
      firstboardLoaded: false,
      turnwatchGrade: '',
      turnwatchLoaded: false,
      billboardNorth: false,
      billboardLoaded: false,
      stocksSeq: 0,
      overviewSeq: 0,
      screenSeq: 0,
      firstboardSeq: 0,
      turnwatchSeq: 0,
      billboardSeq: 0,
      refreshing: false,
    };
    this.searchTimer = 0;
    this.view = new DashboardView({
      refresh: () => this.refreshAll(),
      filterMain: (enabled) => this.setFilterMain(enabled),
      listTab: (tab) => this.setListTab(tab),
      screenKind: (kind) => this.setScreenKind(kind),
      screenTurned: (turned) => this.setScreenTurned(turned),
      retryScreen: () => this.loadScreen(),
      firstboardTier: (tier) => this.setFirstBoardTier(tier),
      retryFirstBoard: () => this.loadFirstBoard(),
      turnwatchGrade: (grade) => this.setTurnWatchGrade(grade),
      retryTurnWatch: () => this.loadTurnWatch(),
      billboardNorth: (northOnly) => this.setBillboardNorth(northOnly),
      retryBillboard: () => this.loadBillboard(),
      searchInput: (value) => this.onSearchInput(value),
      searchSubmit: (value) => this.onSearchSubmit(value),
      searchClear: () => this.onSearchClear(),
      prevPage: () => this.prevPage(),
      nextPage: () => this.nextPage(),
      selectStock: (code, name) => this.selectStock(code, name),
      retryStocks: () => this.loadStocks(),
    });
  }

  init() {
    this.view.setFilterMain(this.state.filterMain);
    this.view.setListTab(this.state.listTab);
    this.view.setBillboardNorth(this.state.billboardNorth);
    this.bindGlobalEvents();

    const match = location.hash.match(/^#(\d{6})$/);
    if (match) this.selectStock(match[1], null);

    this.loadOverview();
    this.loadStocks();
    if (this.state.listTab === 'screen') this.loadScreen();
    if (this.state.listTab === 'firstboard') this.loadFirstBoard();
    if (this.state.listTab === 'turnwatch') this.loadTurnWatch();
    if (this.state.listTab === 'billboard') this.loadBillboard();
  }

  bindGlobalEvents() {
    window.addEventListener('hashchange', () => {
      const match = location.hash.match(/^#(\d{6})$/);
      if (match) this.selectStock(match[1], null);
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
    this.view.renderMovers(this.state.overview);
  }

  setFilterMain(enabled) {
    const value = Boolean(enabled);
    if (value === this.state.filterMain) return;
    this.state.filterMain = value;
    saveFilterMain(value);
    this.state.page = 1;
    this.loadOverview();
    this.loadStocks();
    if (this.state.screenLoaded || this.state.listTab === 'screen') {
      this.loadScreen({ silent: true });
    }
    if (this.state.firstboardLoaded || this.state.listTab === 'firstboard') {
      this.loadFirstBoard({ silent: true });
    }
    if (this.state.turnwatchLoaded || this.state.listTab === 'turnwatch') {
      this.loadTurnWatch({ silent: true });
    }
    if (this.state.billboardLoaded || this.state.listTab === 'billboard') {
      this.loadBillboard({ silent: true });
    }
  }

  setListTab(tab) {
    if (!LIST_TABS.includes(tab) || tab === this.state.listTab) return;
    this.state.listTab = tab;
    saveListTab(tab);
    this.view.setListTab(tab);
    if (tab === 'screen' && !this.state.screenLoaded) this.loadScreen();
    if (tab === 'firstboard' && !this.state.firstboardLoaded) this.loadFirstBoard();
    if (tab === 'turnwatch' && !this.state.turnwatchLoaded) this.loadTurnWatch();
    if (tab === 'billboard' && !this.state.billboardLoaded) this.loadBillboard();
  }

  setScreenKind(kind) {
    const value = String(kind || '');
    if (value === this.state.screenKind) return;
    this.state.screenKind = value;
    this.loadScreen();
  }

  setScreenTurned(turned) {
    const value = Boolean(turned);
    if (value === this.state.screenTurned) return;
    this.state.screenTurned = value;
    this.loadScreen();
  }

  async loadScreen(options) {
    const silent = Boolean(options && options.silent);
    if (!silent) this.view.renderScreenLoading();

    const seq = ++this.state.screenSeq;
    try {
      const data = await this.model.screen({
        kind: this.state.screenKind,
        turned: this.state.screenTurned,
        limit: SCREEN_LIMIT,
        mainOnly: this.state.filterMain,
      });
      if (seq !== this.state.screenSeq) return false;
      this.state.screenLoaded = true;
      this.view.renderScreen(data, {
        kind: this.state.screenKind,
        turned: this.state.screenTurned,
      });
      this.view.updateSelectedRow(this.state.selected);
      return true;
    } catch (err) {
      if (seq !== this.state.screenSeq) return false;
      this.view.renderScreenError(err.message);
      if (!silent) this.view.showToast('拐点分类加载失败：' + err.message, true);
      return false;
    }
  }

  setFirstBoardTier(tier) {
    const value = String(tier || '');
    if (value === this.state.firstboardTier) return;
    this.state.firstboardTier = value;
    this.loadFirstBoard();
  }

  async loadFirstBoard(options) {
    const silent = Boolean(options && options.silent);
    if (!silent) this.view.renderFirstBoardLoading();

    const seq = ++this.state.firstboardSeq;
    try {
      const data = await this.model.firstboard({
        tier: this.state.firstboardTier,
        limit: SCREEN_LIMIT,
        mainOnly: this.state.filterMain,
      });
      if (seq !== this.state.firstboardSeq) return false;
      this.state.firstboardLoaded = true;
      this.view.renderFirstBoard(data, { tier: this.state.firstboardTier });
      this.view.updateSelectedRow(this.state.selected);
      return true;
    } catch (err) {
      if (seq !== this.state.firstboardSeq) return false;
      this.view.renderFirstBoardError(err.message);
      if (!silent) this.view.showToast('质量首板加载失败：' + err.message, true);
      return false;
    }
  }

  setTurnWatchGrade(grade) {
    const value = String(grade || '');
    if (value === this.state.turnwatchGrade) return;
    this.state.turnwatchGrade = value;
    this.loadTurnWatch();
  }

  async loadTurnWatch(options) {
    const silent = Boolean(options && options.silent);
    if (!silent) this.view.renderTurnWatchLoading();

    const seq = ++this.state.turnwatchSeq;
    try {
      // latest_date 由 /api/turnwatch 服务端直接给出，不再依赖 /api/overview
      const data = await this.model.turnwatch({
        grade: this.state.turnwatchGrade,
        limit: SCREEN_LIMIT,
        mainOnly: this.state.filterMain,
      });
      if (seq !== this.state.turnwatchSeq) return false;
      this.state.turnwatchLoaded = true;
      this.view.renderTurnWatch(data, { grade: this.state.turnwatchGrade });
      this.view.updateSelectedRow(this.state.selected);
      return true;
    } catch (err) {
      if (seq !== this.state.turnwatchSeq) return false;
      this.view.renderTurnWatchError(err.message);
      if (!silent) this.view.showToast('拐头观察加载失败：' + err.message, true);
      return false;
    }
  }

  setBillboardNorth(northOnly) {
    const value = Boolean(northOnly);
    if (value === this.state.billboardNorth) return;
    this.state.billboardNorth = value;
    this.view.setBillboardNorth(value);
    this.loadBillboard();
  }

  async loadBillboard(options) {
    const silent = Boolean(options && options.silent);
    if (!silent) this.view.renderBillboardLoading();

    const seq = ++this.state.billboardSeq;
    try {
      const data = await this.model.billboard({
        northOnly: this.state.billboardNorth,
        mainOnly: this.state.filterMain,
      });
      if (seq !== this.state.billboardSeq) return false;
      this.state.billboardLoaded = true;
      this.view.renderBillboard(data, { northOnly: this.state.billboardNorth });
      return true;
    } catch (err) {
      if (seq !== this.state.billboardSeq) return false;
      this.view.renderBillboardError(err.message);
      if (!silent) this.view.showToast('龙虎榜加载失败：' + err.message, true);
      return false;
    }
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

      return true;
    } catch (err) {
      if (seq !== this.state.stocksSeq) return false;
      this.view.renderTableError(err.message);
      if (!silent) this.view.showToast('股票列表加载失败：' + err.message, true);
      return false;
    }
  }

  selectStock(code, name) {
    const normalized = String(code || '');
    if (!/^\d{6}$/.test(normalized)) return;

    this.state.selected = normalized;
    this.view.updateSelectedRow(normalized);

    if (location.hash !== '#' + normalized) {
      history.replaceState(null, '', '#' + normalized);
    }

    klineModal.open(normalized, name);
  }

  async refreshAll() {
    if (this.state.refreshing) return;
    this.state.refreshing = true;
    this.view.setRefreshBusy(true);

    try {
      const tasks = [this.loadOverview(), this.loadStocks()];
      if (this.state.screenLoaded || this.state.listTab === 'screen') {
        tasks.push(this.loadScreen({ silent: true }));
      }
      if (this.state.firstboardLoaded || this.state.listTab === 'firstboard') {
        tasks.push(this.loadFirstBoard({ silent: true }));
      }
      if (this.state.turnwatchLoaded || this.state.listTab === 'turnwatch') {
        tasks.push(this.loadTurnWatch({ silent: true }));
      }
      if (this.state.billboardLoaded || this.state.listTab === 'billboard') {
        tasks.push(this.loadBillboard({ silent: true }));
      }
      const results = await Promise.all(tasks);
      klineModal.reloadIfOpen();
      if (results.every(Boolean)) this.view.showToast('数据已刷新');
    } finally {
      this.state.refreshing = false;
      this.view.setRefreshBusy(false);
    }
  }
}
