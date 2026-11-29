import { api } from './api.js';

const API = {
  overview: '/api/overview',
  stocks: '/api/stocks',
  kline: '/api/kline',
};

export class MarketModel {
  overview() {
    return api(API.overview);
  }

  stocks({ query = '', page = 1, pageSize = 50 } = {}) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    params.set('page', String(page));
    params.set('page_size', String(pageSize));
    return api(API.stocks + '?' + params.toString());
  }

  kline(code, days = 120) {
    return api(API.kline + '?code=' + encodeURIComponent(code) + '&days=' + days);
  }
}
