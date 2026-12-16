// Chat UI and the "under the hood" inspector.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { esc, jsonHtml, toCurl, copyText, statusClass, chainHtml, updateChain, setupTabs, sleep, reduceMotion, ICONS } from './ui.js';

let d, engine, api, state;
let lang = 'de';
let busy = false;
let current = Promise.resolve();
let replayId = 0;
let apiCount = 0;
let tabs;
const $ = id => document.getElementById(id);
const el = {};

export async function init() {
  d = await loadData();
  engine = d.engine;
  Object.assign(el, {
    log: $('chat-log'), form: $('chat-form'), input: $('chat-input'), reset: $('chat-reset'),
    timeout: $('sim-timeout'), error: $('sim-error'), banner: $('chat-banner'),
    und: $('und'), chain: $('state-chain'), stateMeta: $('state-meta'), slots: $('slots'),
    apiLog: $('api-log'), apiCount: $('api-count'),
  });
  el.chain.innerHTML = chainHtml();
  tabs = setupTabs($('view-inspector'));

  el.form.addEventListener('submit', e => {
    e.preventDefault();
    const text = el.input.value;
    el.input.value = '';
    replayId++;
    send(text);
  });
  el.reset.addEventListener('click', () => { replayId++; hideBanner(); after(() => reset()); });
  document.querySelectorAll('.seg [data-lang]').forEach(b => b.addEventListener('click', () => {
    replayId++; setLang(b.dataset.lang); after(() => reset());
  }));
  const syncInject = () => { if (api) api.inject = { timeout: el.timeout.checked, serverError: el.error.checked }; };
  el.timeout.addEventListener('change', syncInject);
  el.error.addEventListener('change', syncInject);
  reset();
}

/* ---------- Robot face (robot.js listens; no direct coupling) ---------- */
const FACE = {
  ask: ['block_start', 'ask_dob', 'ask_postcode', 'auth_retry', 'select_card', 'clarify_card', 'confirm'],
  lock: ['blocked'],
  handover: ['fraud_handover', 'api_handover', 'auth_handover', 'handed_over'],
  no: ['refuse_advice', 'injection'],
  think: ['api_retry', 'legacy_wait'],
};
let lastMode = 'listen';
function robot(detail) { window.dispatchEvent(new CustomEvent('robot', { detail })); }
function faceFor(key) {
  for (const [mode, keys] of Object.entries(FACE)) if (keys.includes(key)) return mode;
  return 'listen';
}

function after(fn) { current = current.then(fn, fn); return current; }

function setLang(l) {
  lang = l;
  document.querySelectorAll('.seg [data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
}

function reset(opts = {}) {
  api = createMockApi();
  api.inject = opts.inject ? { ...opts.inject } : { timeout: el.timeout.checked, serverError: el.error.checked };
  state = engine.initialState(lang, { legacy: !!opts.legacy });
  el.log.innerHTML = '';
  el.apiLog.innerHTML = '<p class="empty-note">No API calls yet. Newest appears on top.</p>';
  apiCount = 0; el.apiCount.textContent = '0';
  addBot(engine.greeting(state));
  lastMode = 'listen';
  robot({ mode: 'listen', card: 'active' });
  renderUnderstanding(null);
  renderState(state);
  renderSlots(state);
}

function showBanner(html, kind = '') {
  el.banner.innerHTML = html;
  el.banner.className = 'chat-banner ' + kind;
  el.banner.hidden = false;
}
function hideBanner() { el.banner.hidden = true; }

/* ---------- Chat ---------- */
function scrollLog() { el.log.scrollTop = el.log.scrollHeight; }

function addUser(text) {
  const b = document.createElement('div');
  b.className = 'msg user';
  const shown = text.length > 400 ? text.slice(0, 400) + ` ... (${text.length} characters)` : text;
  b.innerHTML = `<div class="bubble">${esc(shown) || '<span class="muted-i">(empty message)</span>'}</div>`;
  el.log.appendChild(b);
  animateIn(b);
  scrollLog();
}

function addBot(m) {
  el.log.querySelectorAll('.chips').forEach(c => c.remove());
  const b = document.createElement('div');
  b.className = 'msg bot' + (m.system ? ' system' : '');
  b.innerHTML = `<div class="bubble">${esc(m.text)}</div>${m.system ? '' : `<span class="msg-key mono">${esc(m.key)}</span>`}`;
  if (m.chips && m.chips.length) {
    const c = document.createElement('div');
    c.className = 'chips';
    m.chips.forEach(label => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'chip'; btn.textContent = label;
      btn.addEventListener('click', () => { replayId++; send(label); });
      c.appendChild(btn);
    });
    b.appendChild(c);
  }
  el.log.appendChild(b);
  animateIn(b);
  scrollLog();
}

function animateIn(node) {
  if (reduceMotion() || !window.gsap) return;
  window.gsap.fromTo(node, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out', clearProps: 'all' });
}

let typingEl = null;
function typing(on) {
  if (on && !typingEl) {
    typingEl = document.createElement('div');
    typingEl.className = 'msg bot typing';
    typingEl.innerHTML = '<div class="bubble" aria-label="Assistant is typing"><span></span><span></span><span></span></div>';
    el.log.appendChild(typingEl);
    scrollLog();
  } else if (!on && typingEl) {
    typingEl.remove(); typingEl = null;
  }
}

function send(text) {
  return after(async () => {
    busy = true;
    el.form.classList.add('busy');
    addUser(text);
    el.log.querySelectorAll('.chips').forEach(c => c.remove());
    typing(true);
    await sleep(reduceMotion() ? 0 : 280);
    try {
      const res = await engine.step(state, text, api, {
        onMessage: m => { typing(false); addBot(m); typing(true); lastMode = faceFor(m.key); robot({ mode: lastMode }); },
        onCall: rec => {
          addCall(rec);
          if (/\/block$/.test(rec.path) && rec.status === 200) robot({ card: 'blocked' });
        },
        onState: s => renderState(s),
        onPending: on => robot({ mode: on ? 'think' : lastMode }),
      });
      state = res.state;
      renderUnderstanding(res.understanding);
      renderState(state);
      renderSlots(state);
      if (state.lang !== lang) setLang(state.lang);
    } catch (e) {
      console.error(e);
      addBot({ key: 'system', text: 'Something went wrong in the simulation. Press Reset to start again.', system: true, chips: [] });
    } finally {
      typing(false);
      busy = false;
      el.form.classList.remove('busy');
    }
  });
}

/* ---------- Inspector ---------- */
function renderUnderstanding(u) {
  const th = d.intents.thresholds;
  if (!u) {
    el.und.innerHTML = `<p class="empty-note">Send a message. Its intent and confidence appear here.</p>${ruleHtml(th)}`;
    return;
  }
  const pct = Math.round(u.confidence * 100);
  const band = u.confidence >= th.act ? 'act' : u.confidence >= th.clarify ? 'clarify' : 'fallback';
  const bandText = { act: 'act on it', clarify: 'ask to clarify', fallback: 'fallback' }[band];
  const kws = u.matched.length
    ? u.matched.map(m => `<span class="kw${m.fuzzy ? ' fuzzy' : ''}">${m.fuzzy ? `${esc(m.word)} <span aria-hidden="true">≈</span><span class="sr-only">is close to</span> ${esc(m.term)}` : esc(m.term)}<small>${esc(m.group)}</small></span>`).join('')
    : '<span class="muted-i">none</span>';
  const ents = Object.entries(u.entities || {}).map(([k, v]) => `<span class="kw">${esc(k)}: ${esc(v)}</span>`).join('') || '<span class="muted-i">none</span>';
  el.und.innerHTML = `
    <div class="und-top">
      <div><p class="lbl">Intent</p><p class="und-intent mono">${esc(u.intent)}</p></div>
      <div><p class="lbl">Language</p><p class="und-val mono">${esc(u.lang)}</p></div>
      <div><p class="lbl">Next</p><p class="und-val mono">${esc(u.next ?? 'in context')}</p></div>
    </div>
    <p class="lbl">Confidence <span class="mono conf-num">${u.confidence.toFixed(2)}</span> <span class="band band-${band}">${bandText}</span></p>
    <div class="conf" role="meter" aria-valuemin="0" aria-valuemax="1" aria-valuenow="${u.confidence}" aria-label="Confidence">
      <div class="conf-fill" style="width:${pct}%"></div>
      <span class="conf-mark" style="left:${th.clarify * 100}%"></span><span class="conf-mark" style="left:${th.act * 100}%"></span>
    </div>
    <p class="lbl">Matched words</p><div class="kws">${kws}</div>
    <p class="lbl">Details found</p><div class="kws">${ents}</div>
    ${u.inputLength > u.inputLogged.length ? `<p class="und-note mono">Input was ${u.inputLength} characters. The log keeps the first ${u.inputLogged.length}.</p>` : ''}
    ${ruleHtml(th)}`;
  if (window.gsap && !reduceMotion()) window.gsap.from(el.und.querySelector('.conf-fill'), { width: 0, duration: 0.6, ease: 'power3.out' });
}

function ruleHtml(th) {
  return `<p class="rule mono">Act at ${th.act} or more. Ask between ${th.clarify} and ${th.act}. Safety checks run first.</p>`;
}

function renderState(s) {
  updateChain(el.chain, s);
  const path = s.path && s.path.length ? s.path.join(' → ') : 'waiting for the customer';
  el.stateMeta.innerHTML = `
    <p><span class="lbl-i">current</span> ${esc(s.node)}</p>
    <p><span class="lbl-i">this turn</span> ${esc(path)}</p>
    <p><span class="lbl-i">waiting for</span> ${esc(s.awaiting || 'a new request')}</p>
    ${s.handover ? `<p><span class="lbl-i">handover</span> ${esc(s.handover.reason)} → queue ${esc(s.handover.queue || '?')}, ticket ${esc(s.handover.ticketId || '?')}</p>` : ''}
    ${s.options && s.options.legacy ? '<p class="legacy-flag">legacy engine flag is on (old behaviour)</p>' : ''}`;
}

function renderSlots(s) {
  const desc = {
    dob: 'date of birth, checked by /auth/verify',
    postcode: 'postcode of the registered address',
    card_id: 'which card to block',
    confirmed: 'explicit yes before blocking',
    replacement: 'replacement card wanted',
  };
  const rows = Object.entries(s.slots).map(([k, v]) => {
    const filled = v !== null && v !== undefined;
    return `<tr><td class="mono">${k}</td><td>${desc[k]}</td><td class="mono">${filled ? esc(String(v)) : '<span class="muted-i">empty</span>'}</td><td><span class="slot-st ${filled ? 'filled' : 'missing'}">${filled ? 'filled' : 'missing'}</span></td></tr>`;
  }).join('');
  el.slots.innerHTML = `<table class="slots-table"><thead><tr><th>Slot</th><th>Meaning</th><th>Value</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="und-note mono">verified: ${s.verified} · auth attempts left: ${s.attemptsLeft}</p>`;
}

function addCall(rec) {
  if (!apiCount) el.apiLog.innerHTML = '';
  apiCount++;
  el.apiCount.textContent = String(apiCount);
  const row = document.createElement('details');
  row.className = 'api-row';
  const st = typeof rec.status === 'number' ? rec.status : 'TIMEOUT';
  row.innerHTML = `
    <summary>
      <span class="chev">${ICONS.chevron}</span>
      <span class="method m-${rec.method.toLowerCase()}">${rec.method}</span>
      <span class="path mono">${esc(rec.path)}</span>
      <span class="status ${statusClass(rec.status)} mono">${st}</span>
      <span class="ms mono">${rec.ms} ms</span>
    </summary>
    <div class="api-body">
      ${rec.headers ? `<p class="lbl">Headers</p><pre class="code">${jsonHtml(rec.headers)}</pre>` : ''}
      <p class="lbl">Request</p><pre class="code">${rec.request ? jsonHtml(rec.request) : '<span class="j-p">no body</span>'}</pre>
      <p class="lbl">Response</p><pre class="code">${jsonHtml(rec.response)}</pre>
      <button type="button" class="btn-text copy">${ICONS.copy} Copy as cURL</button>
    </div>`;
  row.querySelector('.copy').addEventListener('click', async e => {
    const b = e.currentTarget;
    const ok = await copyText(toCurl(rec));
    b.lastChild.textContent = ok ? ' Copied' : ' Copy failed';
    setTimeout(() => { b.lastChild.textContent = ' Copy as cURL'; }, 1600);
  });
  if (rec.path === '/handover') row.open = true;
  el.apiLog.prepend(row);
  if (!reduceMotion() && window.gsap) window.gsap.fromTo(row, { backgroundColor: 'rgba(62,242,176,.16)' }, { backgroundColor: 'rgba(62,242,176,0)', duration: 1.2 });
}

/* ---------- Replay (from tests and tickets) ---------- */
export async function replay({ steps, lang: l = 'de', inject = null, legacy = false, label = '', tab = 'api', pause = 650 }) {
  const id = ++replayId;
  document.getElementById('demo').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  setLang(l);
  el.timeout.checked = !!(inject && inject.timeout);
  el.error.checked = !!(inject && inject.serverError);
  await after(() => reset({ legacy, inject: inject || { timeout: false, serverError: false } }));
  if (label) showBanner(label, legacy ? 'legacy' : ''); else hideBanner();
  if (tab) tabs.select(tab);
  await sleep(reduceMotion() ? 0 : 700);
  for (const s of steps) {
    if (id !== replayId) return;
    await send(s);
    await sleep(reduceMotion() ? 0 : pause);
  }
}
