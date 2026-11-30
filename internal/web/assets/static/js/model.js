import { api } from './api.js';

const API = {
  overview: '/api/overview',
  stocks: '/api/stocks',
};

export class MarketModel {
  overview({ mainOnly = false } = {}) {
    return api(API.overview + (mainOnly ? '?filter=main' : ''));
  }

  stocks({ query = '', page = 1, pageSize = 50, mainOnly = false } = {}) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (mainOnly) params.set('filter', 'main');
    params.set('page', String(page));
    params.set('page_size', String(pageSize));
    return api(API.stocks + '?' + params.toString());
  }
}
