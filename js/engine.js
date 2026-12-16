// Intent detection and dialogue state machine. Pure logic, no DOM.
// Works in the browser and in Node: createEngine({ intents, flow }).

const MONTHS = {
  januar: 1, jan: 1, january: 1, februar: 2, feb: 2, february: 2, maerz: 3, marz: 3, mar: 3, march: 3,
  april: 4, apr: 4, mai: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, october: 10, oct: 10,
  november: 11, nov: 11, dezember: 12, dez: 12, december: 12, dec: 12,
};

export const LOG_LIMIT = 200;

function foldUmlauts(s) {
  return s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

/** Lowercase, fold umlauts and ß, strip punctuation, collapse spaces. */
export function normalize(text) {
  return foldUmlauts(String(text ?? '').toLowerCase())
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Damerau-Levenshtein distance (optimal string alignment). */
export function damerau(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** Allowed typo distance: 1 for words of 4+ letters, 2 for 8+. */
function maxDistance(len) { return len >= 8 ? 2 : len >= 4 ? 1 : 0; }

function prep(text) {
  const norm = normalize(text);
  return { norm, tokens: norm ? norm.split(' ') : [], padded: ' ' + norm + ' ' };
}

/** Match a list of terms against prepared text. Exact matches win over fuzzy ones. */
function matchTerms(terms, p) {
  for (const raw of terms) {
    const term = raw.startsWith('=') ? raw.slice(1) : raw;
    if (term.includes(' ') ? p.padded.includes(' ' + term + ' ') : p.tokens.includes(term)) {
      return { term, word: term, fuzzy: false };
    }
  }
  for (const raw of terms) {
    if (raw.startsWith('=') || raw.includes(' ')) continue;
    const max = maxDistance(raw.length);
    if (!max) continue;
    for (const tok of p.tokens) {
      if (tok.length < 4 || /\d/.test(tok)) continue;
      if (damerau(tok, raw) <= max) return { term: raw, word: tok, fuzzy: true };
    }
  }
  return null;
}

/** Parse a date of birth. Returns YYYY-MM-DD or null. */
export function parseDate(text) {
  const s = foldUmlauts(String(text ?? '').toLowerCase());
  let y, m, d, hit;
  if ((hit = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) { [, y, m, d] = hit; }
  else if ((hit = s.match(/\b(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})\b/))) { [, d, m, y] = hit; }
  else if ((hit = s.match(/\b(\d{1,2})\s*\.?\s*([a-z]+)\.?,?\s+(\d{4})\b/)) && MONTHS[hit[2]]) { d = hit[1]; m = MONTHS[hit[2]]; y = hit[3]; }
  else if ((hit = s.match(/\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/)) && MONTHS[hit[1]]) { m = MONTHS[hit[1]]; d = hit[2]; y = hit[3]; }
  else return null;
  y = +y; m = +m; d = +d;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1900 || y > 2026) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function createEngine({ intents, flow }) {
  const th = intents.thresholds;
  const order = intents.priority;

  function detectLang(p, hint) {
    const sw = intents.stopwords;
    const de = p.tokens.filter(t => sw.de.includes(t)).length;
    const en = p.tokens.filter(t => sw.en.includes(t)).length;
    if (de === en) return { lang: hint || 'de', margin: 0 };
    return de > en ? { lang: 'de', margin: de - en } : { lang: 'en', margin: en - de };
  }

  function extractEntities(p) {
    const out = {};
    for (const [name, values] of Object.entries(intents.entities)) {
      for (const [value, terms] of Object.entries(values)) {
        if (matchTerms(terms, p)) { out[name] = value; break; }
      }
    }
    return out;
  }

  /**
   * Keyword and phrase scoring per intent with typo tolerance.
   * Returns { intent, confidence, lang, matched, next, entities, scores }.
   */
  function detectIntent(text, langHint) {
    const p = prep(text);
    const { lang, margin } = detectLang(p, langHint);
    const scores = {};
    const matched = [];
    for (const [name, def] of Object.entries(intents.intents)) {
      let score = 0;
      for (const g of def.groups) {
        const m = matchTerms(g.terms, p);
        if (m) {
          score += g.weight * (m.fuzzy ? th.fuzzyFactor : 1);
          matched.push({ intent: name, group: g.name, term: m.term, word: m.word, fuzzy: m.fuzzy });
        }
      }
      scores[name] = score;
    }
    if (parseDate(text)) { scores.provide_dob = 0.95; matched.push({ intent: 'provide_dob', group: 'date', term: 'date pattern', word: 'date', fuzzy: false }); }
    else {
      if (/\b\d{5}\b/.test(p.norm)) { scores.provide_postcode = 0.9; matched.push({ intent: 'provide_postcode', group: 'postcode', term: '5 digits', word: p.norm.match(/\b\d{5}\b/)[0], fuzzy: false }); }
      if (/\b\d{4}\b/.test(p.norm)) { scores.select_card = Math.max(scores.select_card || 0, 0.6); matched.push({ intent: 'select_card', group: 'last4', term: '4 digits', word: p.norm.match(/\b\d{4}\b/)[0], fuzzy: false }); }
    }
    for (const k of Object.keys(scores)) scores[k] = Math.min(0.99, Math.round(scores[k] * 100) / 100);

    let intent = 'fallback', confidence = 0;
    for (const name of order) {
      const s = scores[name] || 0;
      if (s > confidence) { intent = name; confidence = s; }
    }
    if (confidence < th.clarify) intent = 'fallback';
    const def = intents.intents[intent];
    const next = intent === 'fallback' ? 'detect'
      : confidence >= th.act ? (def && def.next) || null
      : 'clarify';
    return {
      intent, confidence, lang, next,
      matched: matched.filter(m => m.intent === intent || intent === 'fallback'),
      entities: extractEntities(p),
      scores, langMargin: margin,
    };
  }

  /* ---------- Dialogue ---------- */

  function msg(key, lang, vars = {}) {
    const m = flow.messages[key];
    const s = (m && (m[lang] || m.de)) || key;
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  }
  function chipsFor(key, lang) {
    const c = flow.chips[key];
    return c ? c[lang] || c.de : [];
  }
  function labelFor(card, lang) {
    const l = flow.cardLabels[card.cardId];
    return l ? l[lang] || l.de : card.label;
  }

  function initialState(lang = 'de', options = {}) {
    return {
      node: 'greet', lang, visited: ['greet'], path: [],
      slots: { dob: null, postcode: null, card_id: null, confirmed: null, replacement: null },
      awaiting: null, authAttempts: 0, attemptsLeft: 3, verified: false, customerId: null,
      cards: null, candidates: null, reason: null, cardType: null, intent: null, pending: null,
      blocked: {}, history: [], calls: [], understanding: null, handover: null,
      options: { legacy: false, ...options }, turn: 0,
    };
  }

  function greeting(state) {
    return { key: 'greet', text: msg('greet', state.lang), chips: [] };
  }

  function yesNo(u) {
    const a = u.scores.affirm || 0, n = u.scores.deny || 0;
    if (n >= th.clarify && n >= a) return 'no';
    if (a >= th.clarify) return 'yes';
    return null;
  }

  function matchCards(text, cards) {
    const p = prep(text);
    const digits = p.norm.match(/\b(\d{4})\b/);
    if (digits) return cards.filter(c => c.last4 === digits[1]);
    const kw = flow.cardKeywords;
    const has = k => !!matchTerms(kw[k], p);
    const f = { debit: has('debit'), credit: has('credit'), business: has('business'), personal: has('personal') };
    if (!f.debit && !f.credit && !f.business && !f.personal) return [];
    const seg = c => normalize(c.label);
    return cards.filter(c =>
      (!f.debit || c.type === 'debit') &&
      (!f.credit || c.type === 'credit') &&
      (!f.business || seg(c).includes('business')) &&
      (!f.personal || seg(c).includes('privat')));
  }

  /**
   * One dialogue turn. Returns { state, botMessages, apiCalls, understanding }.
   * opts.onMessage / opts.onCall stream progress to a UI.
   */
  async function step(prev, userText, api, opts = {}) {
    const state = JSON.parse(JSON.stringify(prev));
    const botMessages = [];
    const apiCalls = [];
    state.path = [];
    const raw = String(userText ?? '');
    const logged = raw.length > LOG_LIMIT ? raw.slice(0, LOG_LIMIT) : raw;

    const say = (key, vars) => {
      const m = { key, text: msg(key, state.lang, vars), chips: chipsFor(key, state.lang) };
      botMessages.push(m);
      opts.onMessage && opts.onMessage(m);
    };
    const note = text => {
      const m = { key: 'system', text, chips: [], system: true };
      botMessages.push(m);
      opts.onMessage && opts.onMessage(m);
    };
    const visit = node => {
      state.node = node;
      state.path.push(node);
      if (!state.visited.includes(node)) state.visited.push(node);
      opts.onState && opts.onState(state);
    };
    const record = rec => {
      apiCalls.push(rec);
      state.calls.push({ method: rec.method, path: rec.path, status: rec.status });
      opts.onCall && opts.onCall(rec);
    };

    async function callOnce(method, path, body, headers) {
      opts.onPending && opts.onPending(true);
      try {
        const rec = await api.request(method, path, body, headers);
        record(rec);
        return { ok: typeof rec.status === 'number' && rec.status < 500, status: rec.status, body: rec.response };
      } catch (e) {
        if (e && e.record) record(e.record);
        return { ok: false, status: (e && e.record && e.record.status) || 'error', body: null };
      } finally {
        opts.onPending && opts.onPending(false);
      }
    }

    async function call(method, path, body, headers) {
      let r = await callOnce(method, path, body, headers);
      if (r.ok) return r;
      if (state.options.legacy) {
        // Old behaviour (SUP-2): no retry limit, no fallback. Capped at 4 loops for the demo.
        for (let i = 0; i < 4; i++) {
          say('legacy_wait');
          await api.wait(800);
          r = await callOnce(method, path, body, headers);
          if (r.ok) return r;
        }
        note(state.lang === 'de'
          ? 'Simulation nach 4 Schleifen angehalten. Die alte Version hätte endlos weitergemacht.'
          : 'Simulation stopped after 4 loops. The old version would have kept going forever.');
        return { ...r, stuck: true };
      }
      say('api_retry');
      await api.wait(800);
      return callOnce(method, path, body, headers);
    }

    function summary() {
      const masked = {};
      for (const [k, v] of Object.entries(state.slots)) {
        if (v === null) continue;
        masked[k] = (k === 'dob' || k === 'postcode') ? 'provided' : v;
      }
      return {
        intent: state.intent || (state.understanding && state.understanding.intent),
        language: state.lang,
        verified: state.verified,
        slots: masked,
        lastCustomerMessages: state.history.slice(-3),
        apiCalls: state.calls.map(c => `${c.method} ${c.path} ${c.status}`),
      };
    }

    async function handover(reason, key) {
      visit('handover');
      if (key) say(key);
      const body = { reason, summary: summary() };
      if (state.customerId) body.customerId = state.customerId;
      const r = await callOnce('POST', '/handover', body);
      state.handover = { reason, ticketId: r.body && r.body.ticketId, queue: r.body && r.body.queue };
      state.awaiting = null;
    }

    async function apiFailed(r) {
      if (r.stuck) return;
      await handover('api_error', 'api_handover');
    }

    async function startBlock(entities = {}) {
      state.intent = 'card_block';
      state.reason = entities.reason || state.reason || 'lost';
      state.cardType = entities.card_type || null;
      if (state.verified) return loadCards();
      visit('authenticate');
      state.awaiting = 'dob';
      say('block_start');
    }

    async function authFailed(body) {
      state.authAttempts++;
      state.attemptsLeft = body && typeof body.attemptsLeft === 'number' ? body.attemptsLeft : 3 - state.authAttempts;
      state.slots.dob = null; state.slots.postcode = null;
      if (state.authAttempts >= 3 || state.attemptsLeft <= 0) return handover('auth_failed', 'auth_handover');
      state.awaiting = 'dob';
      say('auth_retry');
    }

    async function loadCards() {
      visit('select_card');
      const r = await call('GET', `/customers/${state.customerId}/cards`);
      if (!r.ok) return apiFailed(r);
      state.cards = r.body.filter(c => c.status === 'active');
      if (state.cardType) {
        const cands = state.cards.filter(c => c.type === state.cardType);
        if (cands.length === 1) return selectCard(cands[0]);
        if (cands.length > 1) return askWhich(cands);
      }
      state.candidates = null;
      state.awaiting = 'card';
      say('select_card');
    }

    function askWhich(cands) {
      if (state.options.legacy) {
        // Old behaviour (SUP-1): sort by label and take the first match without asking.
        const first = [...cands].sort((a, b) => a.label.localeCompare(b.label))[0];
        return selectCard(first);
      }
      state.candidates = cands.map(c => c.cardId);
      state.awaiting = 'card';
      if (cands.every(c => c.type === 'credit')) say('clarify_card'); else say('select_card');
    }

    function selectCard(card) {
      state.slots.card_id = card.cardId;
      state.candidates = null;
      visit('confirm');
      state.awaiting = 'confirm';
      say('confirm', { label: labelFor(card, state.lang), last4: card.last4 });
    }

    async function doBlock() {
      const id = state.slots.card_id;
      state.slots.confirmed = true;
      visit('block');
      if (state.blocked[id]) {
        // Idempotency: a card that is already blocked is never blocked again.
        say('blocked', { referenceId: state.blocked[id].referenceId });
      } else {
        const key = `blk-${state.customerId}-${id}`;
        const r = await call('POST', `/cards/${id}/block`, { reason: state.reason || 'lost' }, { 'Idempotency-Key': key });
        if (!r.ok) return apiFailed(r);
        if (r.status !== 200 && r.status !== 409) return apiFailed(r);
        state.blocked[id] = { referenceId: r.body.referenceId };
        say('blocked', { referenceId: r.body.referenceId });
      }
      visit('replacement');
      state.awaiting = 'replacement';
    }

    function close() {
      visit('close');
      state.awaiting = null;
    }

    async function detect(u) {
      visit('detect');
      if (u.intent === 'card_block' && u.confidence >= th.act) return startBlock(u.entities);
      if (u.intent === 'smalltalk') { state.awaiting = null; return say('greet'); }
      // Unclear, or a card mentioned without saying what happened: ask.
      state.pending = u.intent === 'card_block' || u.intent === 'select_card' ? u.entities : {};
      state.awaiting = 'clarify_intent';
      say('fallback');
    }

    // ---- Turn ----
    state.turn++;
    const u = detectIntent(raw, state.lang);
    if (u.langMargin >= 2 && u.lang !== state.lang) state.lang = u.lang;
    state.understanding = { ...u, inputLogged: logged, inputLength: raw.length };
    if (raw.trim()) state.history.push(logged);

    if (!raw.trim()) {
      say('empty');
    } else if (state.node === 'handover') {
      say('handed_over');
    } else if ((u.scores.prompt_injection || 0) >= th.clarify) {
      say('injection');
    } else if (u.intent === 'fraud_report' && u.confidence >= th.act) {
      state.intent = 'fraud_report';
      await handover('fraud', 'fraud_handover');
    } else if (u.intent === 'investment_advice' && u.confidence >= th.act) {
      visit('refuse_advice');
      state.awaiting = null;
      say('refuse_advice');
    } else {
      switch (state.awaiting) {
        case 'dob': {
          const dob = parseDate(raw);
          if (!dob) { say('ask_dob'); break; }
          state.slots.dob = dob;
          const r = await call('POST', '/auth/verify', { dob });
          if (!r.ok) { await apiFailed(r); break; }
          if (r.status !== 200) { await authFailed(r.body); break; }
          state.awaiting = 'postcode';
          say('ask_postcode');
          break;
        }
        case 'postcode': {
          const m = normalize(raw).match(/\b(\d{5})\b/);
          if (!m) { say('ask_postcode'); break; }
          state.slots.postcode = m[1];
          const r = await call('POST', '/auth/verify', { dob: state.slots.dob, postcode: m[1] });
          if (!r.ok) { await apiFailed(r); break; }
          if (r.status !== 200 || !r.body.verified) { await authFailed(r.body); break; }
          state.verified = true;
          state.customerId = r.body.customerId;
          await loadCards();
          break;
        }
        case 'card': {
          const pool = state.candidates ? state.cards.filter(c => state.candidates.includes(c.cardId)) : state.cards;
          const found = matchCards(raw, pool);
          if (found.length === 1) selectCard(found[0]);
          else if (found.length > 1) askWhich(found);
          else if (state.candidates) say('clarify_card');
          else say('select_card');
          break;
        }
        case 'confirm': {
          const yn = yesNo(u);
          if (yn === 'yes') await doBlock();
          else if (yn === 'no') {
            state.slots.confirmed = false; state.slots.card_id = null;
            visit('detect'); state.awaiting = null;
            say('not_blocked');
          } else {
            const card = state.cards.find(c => c.cardId === state.slots.card_id);
            say('confirm', { label: labelFor(card, state.lang), last4: card.last4 });
          }
          break;
        }
        case 'replacement': {
          const yn = yesNo(u);
          const id = state.slots.card_id;
          if (yn === 'yes') {
            const r = await call('POST', `/cards/${id}/replacement`, { address: 'registered' });
            if (!r.ok) { await apiFailed(r); break; }
            state.slots.replacement = true;
            say('replacement_done');
            close();
          } else if (yn === 'no') {
            state.slots.replacement = false;
            say('no_replacement');
            close();
          } else {
            say('blocked', { referenceId: state.blocked[id].referenceId });
          }
          break;
        }
        case 'clarify_intent': {
          const yn = yesNo(u);
          if (yn === 'yes' && u.intent !== 'card_block') { await startBlock(state.pending || {}); break; }
          if (yn === 'no' && u.intent !== 'card_block') { state.awaiting = null; visit('detect'); say('not_blocked'); break; }
          await detect(u);
          break;
        }
        default:
          await detect(u);
      }
    }

    return { state, botMessages, apiCalls, understanding: state.understanding };
  }

  return { detectIntent, step, initialState, greeting, matchCards, normalize, parseDate, message: msg };
}
