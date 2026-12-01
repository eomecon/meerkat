import { api } from './api.js';

const API = {
  overview: '/api/overview',
  stocks: '/api/stocks',
  screen: '/api/screen',
  firstboard: '/api/firstboard',
  turnwatch: '/api/turnwatch',
  billboard: '/api/billboard',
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

  billboard({ northOnly = false, mainOnly = false } = {}) {
    const params = new URLSearchParams();
    if (northOnly) params.set('north', '1');
    if (mainOnly) params.set('filter', 'main');
    const query = params.toString();
    return api(API.billboard + (query ? '?' + query : ''));
  }

  screen({ kind = '', turned = false, limit = 300, mainOnly = false } = {}) {
    const params = new URLSearchParams();
    if (kind) params.set('kind', kind);
    if (turned) params.set('turned', '1');
    if (mainOnly) params.set('filter', 'main');
    params.set('limit', String(limit));
    return api(API.screen + '?' + params.toString());
  }

  firstboard({ tier = '', limit = 300, mainOnly = false } = {}) {
    const params = new URLSearchParams();
    if (tier) params.set('tier', tier);
    if (mainOnly) params.set('filter', 'main');
    params.set('limit', String(limit));
    return api(API.firstboard + '?' + params.toString());
  }

  turnwatch({ grade = '', limit = 300, mainOnly = false } = {}) {
    const params = new URLSearchParams();
    if (grade) params.set('grade', grade);
    if (mainOnly) params.set('filter', 'main');
    params.set('limit', String(limit));
    return api(API.turnwatch + '?' + params.toString());
  }
}
