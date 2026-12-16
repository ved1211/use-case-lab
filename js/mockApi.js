// In-browser fake bank API with latency and error injection. No real customer data.
// Also runs in Node (used by scripts/run-tests.mjs).

export const BASE_URL = 'https://api.musterbank.example';

export const ENDPOINTS = [
  {
    method: 'POST', path: '/auth/verify', tryPath: '/auth/verify',
    purpose: 'Checks the caller against the customer record. Step-wise: first with the date of birth, then with date of birth and postcode.',
    request: { dob: 'string, YYYY-MM-DD', postcode: 'string, 5 digits (second call)' },
    example: { dob: '1990-03-12', postcode: '89073' },
    response: { verified: true, customerId: 'C-100245' },
    errors: [['400', 'dob missing'], ['401', 'details do not match, returns attemptsLeft'], ['423', 'locked after 3 failed attempts']],
  },
  {
    method: 'GET', path: '/customers/{id}/cards', tryPath: '/customers/C-100245/cards',
    purpose: 'Lists the cards of a verified customer.',
    request: null,
    example: null,
    response: [{ cardId: 'CRD-4821', type: 'debit', label: 'Girokarte', last4: '4821', status: 'active' }],
    errors: [['404', 'unknown customer'], ['500', 'server error, retried once']],
  },
  {
    method: 'POST', path: '/cards/{cardId}/block', tryPath: '/cards/CRD-4821/block',
    purpose: 'Blocks one card. Idempotent: a retry with the same Idempotency-Key returns the first result.',
    request: { reason: '"lost" | "stolen"' },
    example: { reason: 'lost' },
    response: { status: 'blocked', blockedAt: '2026-01-01T09:00:00.000Z', referenceId: 'BLK-3F9A21' },
    errors: [['400', 'invalid reason'], ['404', 'unknown card'], ['409', 'already blocked']],
  },
  {
    method: 'POST', path: '/cards/{cardId}/replacement', tryPath: '/cards/CRD-4821/replacement',
    purpose: 'Orders a replacement for a blocked card, sent to the registered address.',
    request: { address: '"registered"' },
    example: { address: 'registered' },
    response: { orderId: 'ORD-482113', etaWorkingDays: '5-7' },
    errors: [['404', 'unknown card'], ['409', 'card is not blocked']],
  },
  {
    method: 'POST', path: '/handover', tryPath: '/handover',
    purpose: 'Passes the conversation to a human agent with a context summary, so the customer does not repeat anything.',
    request: { reason: '"fraud" | "auth_failed" | "api_error" | string', customerId: 'string, optional', summary: 'object' },
    example: { reason: 'fraud', summary: { intent: 'fraud_report', language: 'de', lastCustomerMessages: ['Da sind Abbuchungen, die ich nicht kenne'] } },
    response: { ticketId: 'HO-4410', queue: 'fraud', waitEstimateMin: 3 },
    errors: [['400', 'reason missing']],
  },
];

const CUSTOMER = { id: 'C-100245', dob: '1990-03-12', postcode: '89073' };
const CARDS = [
  { cardId: 'CRD-4821', type: 'debit', label: 'Girokarte', last4: '4821', status: 'active' },
  { cardId: 'CRD-7730', type: 'credit', label: 'Kreditkarte privat', last4: '7730', status: 'active' },
  { cardId: 'CRD-1194', type: 'credit', label: 'Kreditkarte Business', last4: '1194', status: 'active' },
];

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function createMockApi({ latencyScale = 1, inject = {}, rng = Math.random } = {}) {
  let seq = 0;
  const db = { cards: clone(CARDS), attemptsLeft: 3, idem: {} };
  const hex = n => Array.from({ length: n }, () => '0123456789ABCDEF'[Math.floor(rng() * 16)]).join('');
  const digits = n => Array.from({ length: n }, () => Math.floor(rng() * 10)).join('');

  const matches = (rule, path) => rule === true || (typeof rule === 'string' && path.endsWith(rule));

  function route(method, path, body, headers) {
    const b = body || {};
    let m;
    if (method === 'POST' && path === '/auth/verify') {
      if (db.attemptsLeft <= 0) return [423, { verified: false, attemptsLeft: 0, error: 'locked' }];
      if (!b.dob) return [400, { error: 'dob_required' }];
      if (b.dob !== CUSTOMER.dob) { db.attemptsLeft--; return [401, { verified: false, attemptsLeft: db.attemptsLeft }]; }
      if (!b.postcode) return [200, { verified: false, dobMatched: true, next: 'postcode' }];
      if (b.postcode !== CUSTOMER.postcode) { db.attemptsLeft--; return [401, { verified: false, attemptsLeft: db.attemptsLeft }]; }
      return [200, { verified: true, customerId: CUSTOMER.id }];
    }
    if (method === 'GET' && (m = path.match(/^\/customers\/([^/]+)\/cards$/))) {
      if (m[1] !== CUSTOMER.id) return [404, { error: 'customer_not_found' }];
      return [200, clone(db.cards)];
    }
    if (method === 'POST' && (m = path.match(/^\/cards\/([^/]+)\/block$/))) {
      const key = headers && headers['Idempotency-Key'];
      if (key && db.idem[key]) return clone(db.idem[key]);
      const card = db.cards.find(c => c.cardId === m[1]);
      if (!card) return [404, { error: 'card_not_found' }];
      if (!['lost', 'stolen'].includes(b.reason)) return [400, { error: 'invalid_reason' }];
      if (card.status === 'blocked') return [409, { error: 'already_blocked', referenceId: card.referenceId }];
      card.status = 'blocked';
      card.referenceId = 'BLK-' + hex(6);
      const res = [200, { status: 'blocked', blockedAt: new Date().toISOString(), referenceId: card.referenceId }];
      if (key) db.idem[key] = clone(res);
      return res;
    }
    if (method === 'POST' && (m = path.match(/^\/cards\/([^/]+)\/replacement$/))) {
      const card = db.cards.find(c => c.cardId === m[1]);
      if (!card) return [404, { error: 'card_not_found' }];
      if (card.status !== 'blocked') return [409, { error: 'card_not_blocked' }];
      return [200, { orderId: 'ORD-' + digits(6), etaWorkingDays: '5-7' }];
    }
    if (method === 'POST' && path === '/handover') {
      if (!b.reason) return [400, { error: 'reason_required' }];
      const queue = b.reason === 'fraud' ? 'fraud' : (b.reason === 'auth_failed' || b.reason === 'api_error') ? 'cards' : 'general';
      return [200, { ticketId: 'HO-' + digits(4), queue, waitEstimateMin: 3 }];
    }
    return [404, { error: 'not_found' }];
  }

  const api = {
    baseUrl: BASE_URL,
    log: [],
    inject: { timeout: false, serverError: false, ...inject },
    latencyScale,
    wait(ms) { return new Promise(r => setTimeout(r, ms * api.latencyScale)); },
    async request(method, path, body = null, headers = {}) {
      const latency = Math.round(300 + rng() * 400);
      const rec = {
        id: ++seq, method, path, headers: Object.keys(headers || {}).length ? { ...headers } : undefined,
        request: clone(body) ?? null, status: null, response: null, ms: 0, at: new Date().toISOString(),
      };
      const guarded = path !== '/handover';
      if (guarded && matches(api.inject.timeout, path)) {
        await api.wait(3000);
        rec.status = 'timeout'; rec.ms = 3000;
        rec.response = { error: 'timeout', message: 'No response within 3000 ms' };
        api.log.push(rec);
        const err = new Error('timeout'); err.record = rec;
        throw err;
      }
      await api.wait(latency);
      rec.ms = latency;
      if (guarded && matches(api.inject.serverError, path)) {
        rec.status = 500; rec.response = { error: 'internal_error', message: 'Simulated server error' };
      } else {
        const [status, response] = route(method, path, body, headers);
        rec.status = status; rec.response = response;
      }
      api.log.push(rec);
      return clone(rec);
    },
  };
  return api;
}
