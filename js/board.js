// Sprint board (Jira-style mock), API catalogue and team wiki page.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { esc, jsonHtml, statusClass, chainHtml, updateChain, reduceMotion } from './ui.js';

const KEY = 'ucl-board-v1';
const TYPE_ICON = {
  story: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" fill="#3EF2B0"/><path d="M4.5 3.5h5v7L7 8.8 4.5 10.5z" fill="#14061A"/></svg>',
  bug: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" fill="#FF6B6B"/><circle cx="7" cy="7" r="2.6" fill="#14061A"/></svg>',
  doc: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" fill="#B79CFF"/><path d="M4.5 4.5h5M4.5 7h5M4.5 9.5h3" stroke="#14061A" stroke-width="1.3" stroke-linecap="round"/></svg>',
};
const TYPE_LABEL = { story: 'Story', bug: 'Bug fix', doc: 'Docs' };

let d, cards, columns;

export async function init() {
  d = await loadData();
  initBoard();
  initCatalogue();
  initWiki();
}

/* ---------- Board ---------- */
function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  return d.board.cards.map(c => ({ ...c, column: (saved && saved[c.id] && d.board.columns.includes(saved[c.id])) ? saved[c.id] : c.column }));
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(cards.map(c => [c.id, c.column])))); } catch { /* storage unavailable */ }
}

function initBoard() {
  columns = d.board.columns;
  cards = load();
  renderBoard();
  document.getElementById('board-reset').addEventListener('click', () => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    cards = d.board.cards.map(c => ({ ...c }));
    renderBoard();
  });
}

function linkChip(l) {
  if (/^T\d+$/.test(l)) return `<button type="button" class="lchip" data-test="${l}">${l}</button>`;
  if (/^SUP-/.test(l)) return `<button type="button" class="lchip sup" data-go="tickets">${l}</button>`;
  return `<button type="button" class="lchip doc" data-view="steps">${esc(l)}</button>`;
}

function expandLinks(links) {
  // "T01–T05" style ranges are stored as explicit lists in board.json; show compactly when long.
  if (links.length > 3 && links.every(l => /^T\d+$/.test(l))) return [`${links[0]}`, `+${links.length - 1}`];
  return links;
}

function renderBoard() {
  const b = document.getElementById('board');
  b.innerHTML = columns.map(col => {
    const list = cards.filter(c => c.column === col);
    return `<div class="bcol" data-col="${esc(col)}">
      <div class="bcol-h"><span>${esc(col)}</span><span class="mono">${list.length}</span></div>
      <div class="bcol-list" role="list" aria-label="${esc(col)}">
        ${list.map(c => `<div class="bcard" role="listitem" tabindex="0" data-id="${c.id}" aria-label="${c.id}, ${esc(c.title)}, ${TYPE_LABEL[c.type]}, column ${esc(col)}. Arrow keys move it.">
          <p class="bcard-title">${esc(c.title)}</p>
          <div class="bcard-foot">
            <span class="btype" title="${TYPE_LABEL[c.type]}">${TYPE_ICON[c.type]}<span class="mono">${c.id}</span></span>
            <span class="blinks">${expandLinks(c.links).map(l => /^\+\d+$/.test(l) ? `<span class="lchip more" title="${c.links.join(', ')}">${l}</span>` : linkChip(l)).join('')}</span>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }).join('');

  b.querySelectorAll('.lchip[data-test]').forEach(x => x.addEventListener('click', async e => {
    e.stopPropagation();
    const m = await window.UCL.ensure('tests');
    m.openTest(x.dataset.test);
  }));
  b.querySelectorAll('.lchip[data-view]').forEach(x => x.addEventListener('click', e => {
    e.stopPropagation();
    window.UCL.drawer.open(x.dataset.view, { push: true });
  }));
  b.querySelectorAll('.lchip[data-go]').forEach(x => x.addEventListener('click', e => {
    e.stopPropagation();
    window.UCL.drawer.close(false);
    document.getElementById(x.dataset.go).scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' });
  }));
  b.querySelectorAll('.bcard').forEach(el => {
    el.addEventListener('keydown', e => {
      const c = cards.find(x => x.id === el.dataset.id);
      const i = columns.indexOf(c.column);
      let j = null;
      if (e.key === 'ArrowRight') j = Math.min(columns.length - 1, i + 1);
      if (e.key === 'ArrowLeft') j = Math.max(0, i - 1);
      if (j !== null && j !== i) { e.preventDefault(); move(c.id, columns[j], true); }
    });
    el.addEventListener('pointerdown', e => startDrag(e, el));
  });
}

function move(id, col, refocus) {
  const c = cards.find(x => x.id === id);
  c.column = col;
  save();
  renderBoard();
  const el = document.querySelector(`.bcard[data-id="${id}"]`);
  if (refocus && el) el.focus();
  if (el && window.gsap && !reduceMotion()) window.gsap.fromTo(el, { scale: 0.96, boxShadow: '0 0 0 2px rgba(62,242,176,.8)' }, { scale: 1, boxShadow: '0 0 0 0px rgba(62,242,176,0)', duration: 0.5, clearProps: 'all' });
}

function startDrag(e, el) {
  if (e.button !== 0 || e.target.closest('.lchip')) return;
  const touch = e.pointerType === 'touch';
  const sx = e.clientX, sy = e.clientY;
  let ghost = null, over = null, armed = !touch, timer = null;
  const rect = el.getBoundingClientRect();
  if (touch) timer = setTimeout(() => { armed = true; el.classList.add('armed'); if (navigator.vibrate) navigator.vibrate(10); }, 320);
  const blockScroll = ev => { if (armed) ev.preventDefault(); };
  el.addEventListener('touchmove', blockScroll, { passive: false });
  const onMove = ev => {
    if (!armed) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) cleanup();
      return;
    }
    if (!ghost) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      ghost = el.cloneNode(true);
      ghost.classList.add('ghost');
      ghost.style.width = rect.width + 'px';
      document.body.appendChild(ghost);
      el.classList.add('dragging');
    }
    ev.preventDefault();
    ghost.style.transform = `translate(${ev.clientX - (sx - rect.left)}px, ${ev.clientY - (sy - rect.top)}px) rotate(2deg)`;
    ghost.style.visibility = 'hidden';
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    ghost.style.visibility = '';
    const col = under && under.closest('.bcol');
    if (over && over !== col) over.classList.remove('over');
    over = col;
    if (over) over.classList.add('over');
  };
  function cleanup() {
    clearTimeout(timer);
    el.classList.remove('armed');
    el.removeEventListener('touchmove', blockScroll);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  }
  function onUp() {
    cleanup();
    if (!ghost) return;
    ghost.remove();
    el.classList.remove('dragging');
    if (over) { over.classList.remove('over'); move(el.dataset.id, over.dataset.col); }
  }
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

/* ---------- API catalogue ---------- */
function initCatalogue() {
  const api = createMockApi();
  const box = document.getElementById('api-cat');
  box.innerHTML = d.endpoints.map((ep, i) => `
    <div class="ep">
      <div class="ep-head">
        <span class="method m-${ep.method.toLowerCase()}">${ep.method}</span>
        <code class="ep-path">${esc(ep.path)}</code>
        <p class="ep-purpose">${esc(ep.purpose)}</p>
        <button type="button" class="ep-try" data-i="${i}">Try it</button>
      </div>
      <div class="ep-grid">
        <div><p class="lbl">Request schema</p><pre class="code">${ep.request ? jsonHtml(ep.request) : '<span class="j-p">no body</span>'}</pre></div>
        <div><p class="lbl">Example response</p><pre class="code">${jsonHtml(ep.response)}</pre></div>
        <div><p class="lbl">Error codes</p><table class="errs">${ep.errors.map(([c, t]) => `<tr><td class="mono ${statusClass(+c)}">${c}</td><td>${esc(t)}</td></tr>`).join('')}</table></div>
      </div>
      <div class="ep-live" id="ep-live-${i}" hidden></div>
    </div>`).join('');
  box.querySelectorAll('.ep-try').forEach(btn => btn.addEventListener('click', async () => {
    const ep = d.endpoints[+btn.dataset.i];
    const out = document.getElementById('ep-live-' + btn.dataset.i);
    btn.disabled = true;
    out.hidden = false;
    out.innerHTML = `<p class="mono ep-live-h">${ep.method} ${esc(ep.tryPath)} <span class="muted-i">waiting for the mock API...</span></p>`;
    const headers = ep.path.endsWith('/block') ? { 'Idempotency-Key': 'try-it-' + Date.now() } : {};
    const rec = await api.request(ep.method, ep.tryPath, ep.example, headers);
    out.innerHTML = `<p class="mono ep-live-h">${ep.method} ${esc(ep.tryPath)} <span class="status ${statusClass(rec.status)}">${rec.status}</span> <span class="muted-i">${rec.ms} ms, simulated</span></p>
      ${ep.example ? `<p class="lbl">Sent</p><pre class="code">${jsonHtml(ep.example)}</pre>` : ''}
      <p class="lbl">Live response</p><pre class="code">${jsonHtml(rec.response)}</pre>`;
    btn.disabled = false;
  }));
}

/* ---------- Wiki ---------- */
function initWiki() {
  const w = document.getElementById('wiki');
  const toc = [['goal', 'Goal'], ['scope', 'Scope and out of scope'], ['flow', 'Flow'], ['data', 'Data the bot may use'], ['handover', 'Handover rules'], ['questions', 'Open questions']];
  w.innerHTML = `
    <nav class="wiki-crumbs" aria-label="Breadcrumb"><span>Conversational AI</span><span>/</span><span>Use cases</span><span>/</span><span aria-current="page">Card block</span></nav>
    <header class="wiki-head">
      <h3>Use case: Card block</h3>
      <div class="wiki-meta"><span class="lozenge">Approved</span><span>Page owner: <b>Product</b></span><span>Linked: UC-101 to UC-107</span></div>
    </header>
    <div class="wiki-body">
      <aside class="wiki-toc"><p>On this page</p><ol>${toc.map(([id, t]) => `<li><a href="#w-${id}">${t}</a></li>`).join('')}</ol></aside>
      <div class="wiki-content">
        <h4 id="w-goal">Goal</h4>
        <p>Customers block a lost or stolen card in the chat, any time. The assistant verifies, confirms the right card and offers a replacement.</p>
        <h4 id="w-scope">Scope and out of scope</h4>
        <div class="wiki-cols">
          <div><p class="wiki-sub">In scope</p><ul><li>Lost or stolen debit and credit cards</li><li>German and English, including typos and dialect</li><li>Replacement card to the registered address</li><li>Handover for suspected fraud and for failures</li></ul></div>
          <div><p class="wiki-sub">Out of scope</p><ul><li>Changing card limits or PINs</li><li>Cards kept by an ATM (planned, UC-107)</li><li>Any advice on investments</li><li>Sending a replacement to a new address</li></ul></div>
        </div>
        <h4 id="w-flow">Flow</h4>
        <div class="wiki-flow">${chainHtml()}</div>
        <h4 id="w-data">Data the bot may use</h4>
        <table class="wiki-table"><thead><tr><th>Data</th><th>Why</th><th>Kept in the transcript</th></tr></thead><tbody>
          <tr><td>Date of birth, postcode</td><td>Verification only</td><td>No, shown as "provided"</td></tr>
          <tr><td>Card list (label, last 4 digits)</td><td>Choosing the card</td><td>Last 4 digits only</td></tr>
          <tr><td>Block reference, replacement order</td><td>Confirmation to the customer</td><td>Yes</td></tr>
          <tr><td>Full card numbers, balances, transactions</td><td>Never needed for this use case</td><td>Never requested</td></tr>
        </tbody></table>
        <h4 id="w-handover">Handover rules</h4>
        <ul class="wiki-list">
          <li><b>Suspected fraud</b> (unknown payments): straight to the fraud queue, before verification.</li>
          <li><b>Three failed verifications</b>: cards queue, reason auth_failed.</li>
          <li><b>Bank system fails twice</b>: cards queue, reason api_error. The customer hears about 116 116.</li>
          <li>Every handover carries a summary. Intent, language, slots, last messages and API calls.</li>
        </ul>
        <h4 id="w-questions">Open questions</h4>
        <ol class="wiki-list">
          <li><b>Negation.</b> "nicht verloren" still reads as a lost card (T31). Rule or LLM step? UC-106.</li>
          <li><b>Cards kept by an ATM.</b> A block, or its own card_retained flow? Cards team decides, UC-107.</li>
        </ol>
      </div>
    </div>`;
  const flow = w.querySelector('.wiki-flow');
  updateChain(flow, { node: 'close', visited: ['greet', 'detect', 'authenticate', 'select_card', 'confirm', 'block', 'replacement', 'close'] });
  w.querySelectorAll('.wiki-toc a').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const t = document.querySelector(a.getAttribute('href'));
    if (t) t.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  }));
}
