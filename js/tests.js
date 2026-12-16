// Test runner UI: runs data/tests.json against engine.js and mockApi.js in the browser.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { runAll } from './runner.js';
import { esc, jsonHtml, statusClass, sleep, reduceMotion, ICONS } from './ui.js';

let d, tests, results = {}, filter = 'All', running = false, lastFocus = null;
const $ = id => document.getElementById(id);

export async function init() {
  d = await loadData();
  tests = d.tests.tests;
  renderFilters();
  renderRows();
  renderCoverage();
  $('s-total').textContent = tests.length;
  $('run-tests').addEventListener('click', () => run());
  $('drawer-close').addEventListener('click', closeDrawer);
  $('drawer-scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => {
    if ($('drawer').hidden) return;
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab') {
      const f = [...$('drawer').querySelectorAll('button, summary, [href], [tabindex="0"]')].filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('ucl:open-test', e => openTest(e.detail));

  // Run once automatically the first time the table is on screen.
  const obs = new IntersectionObserver(([en]) => {
    if (en.isIntersecting) { obs.disconnect(); if (!Object.keys(results).length) run(); }
  }, { threshold: 0, rootMargin: '0px 0px -30% 0px' });
  obs.observe(document.querySelector('.test-table-wrap'));
}

function categories() {
  return [...new Set(tests.map(t => t.category))];
}

function renderFilters() {
  const box = $('test-filters');
  box.innerHTML = ['All', ...categories()].map(c =>
    `<button type="button" class="fchip" aria-pressed="${c === filter}" data-cat="${esc(c)}">${esc(c)}<span class="mono">${c === 'All' ? tests.length : tests.filter(t => t.category === c).length}</span></button>`).join('');
  box.querySelectorAll('.fchip').forEach(b => b.addEventListener('click', () => {
    filter = b.dataset.cat;
    box.querySelectorAll('.fchip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    applyFilter();
  }));
}

function applyFilter() {
  document.querySelectorAll('#test-rows tr').forEach(tr => {
    tr.hidden = filter !== 'All' && tr.dataset.cat !== filter;
  });
}

function inputText(t) {
  if (t.steps.length === 1 && t.steps[0] === '') return '<span class="muted-i">(empty message)</span>';
  const parts = t.steps.map(s => s.length > 60 ? `${esc(s.slice(0, 48))}... <span class="muted-i">(${s.length} chars)</span>` : esc(s));
  return parts.length > 1 ? parts.join(' <span class="arrow">→</span> ') : parts[0];
}

function resultHtml(r) {
  if (!r) return '<span class="res res-none">not run</span>';
  if (r.result === 'pass') return `<span class="res res-pass">${ICONS.check}pass</span>`;
  if (r.result === 'gap') return `<span class="res res-gap">${ICONS.gap}known gap</span>`;
  return `<span class="res res-fail">${ICONS.cross}fail</span>`;
}

function renderRows() {
  $('test-rows').innerHTML = tests.map(t => `
    <tr data-id="${t.id}" data-cat="${esc(t.category)}" tabindex="0" aria-label="Test ${t.id}, open details">
      <td class="mono tid">${t.id}${t.inject ? '<span class="inj" title="error injected">inject</span>' : ''}</td>
      <td class="cat">${esc(t.category)}</td>
      <td class="mono lang">${t.lang}</td>
      <td class="input">${inputText(t)}</td>
      <td class="exp">${esc(t.expectText)}</td>
      <td class="act mono" data-act>-</td>
      <td class="result" data-res>${resultHtml(null)}</td>
    </tr>`).join('');
  document.querySelectorAll('#test-rows tr').forEach(tr => {
    tr.addEventListener('click', () => openTest(tr.dataset.id));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTest(tr.dataset.id); } });
  });
  applyFilter();
}

function renderCoverage() {
  const cats = categories();
  const total = tests.length;
  $('cov-bar').innerHTML = cats.map(c => {
    const list = tests.filter(t => t.category === c);
    const rs = list.map(t => results[t.id]).filter(Boolean);
    let st = 'none';
    if (rs.length === list.length) st = rs.some(r => r.result === 'fail') ? 'fail' : rs.some(r => r.result === 'gap') ? 'gap' : 'pass';
    return `<span class="cov-seg cov-${st}" style="flex:${list.length / total}" title="${esc(c)}: ${list.length}"></span>`;
  }).join('');
  $('cov-legend').innerHTML = cats.map(c => `<span>${esc(c)} <b>${tests.filter(t => t.category === c).length}</b></span>`).join('');
}

export async function run() {
  if (running) return;
  running = true;
  const btn = $('run-tests');
  btn.disabled = true;
  btn.querySelector('span').textContent = 'Running...';
  results = {};
  document.querySelectorAll('#test-rows tr').forEach(tr => {
    tr.querySelector('[data-res]').innerHTML = '<span class="res res-run">running</span>';
    tr.querySelector('[data-act]').textContent = '-';
    tr.classList.remove('is-pass', 'is-fail', 'is-gap');
  });
  ['s-passed', 's-failed', 's-gaps', 's-ms'].forEach(id => { $(id).textContent = '-'; });
  renderCoverage();

  const { results: list, summary } = await runAll(tests, { engine: d.engine, createMockApi });
  list.forEach(r => { results[r.id] = r; });

  // Reveal results one row after another.
  const stagger = reduceMotion() ? 0 : 40;
  let passed = 0, failed = 0, gaps = 0;
  for (const r of list) {
    const tr = document.querySelector(`#test-rows tr[data-id="${r.id}"]`);
    tr.querySelector('[data-res]').innerHTML = resultHtml(r);
    tr.querySelector('[data-act]').textContent = r.actual;
    tr.classList.add('is-' + r.result);
    if (r.result === 'pass') passed++; else if (r.result === 'gap') gaps++; else failed++;
    $('s-passed').textContent = passed; $('s-failed').textContent = failed; $('s-gaps').textContent = gaps;
    if (stagger) await sleep(stagger);
  }
  $('s-ms').textContent = `${summary.ms.toFixed(0)} ms`;
  renderCoverage();
  btn.disabled = false;
  btn.querySelector('span').textContent = 'Run all tests';
  running = false;
  return summary;
}

/* ---------- Drawer ---------- */
async function openTest(id) {
  const t = tests.find(x => x.id === id);
  if (!t) return;
  let r = results[id];
  if (!r) {
    const { results: one } = await runAll([t], { engine: d.engine, createMockApi });
    r = one[0];
  }
  lastFocus = document.activeElement;
  $('drawer-title').textContent = `${t.id} · ${t.category}`;
  const checks = r.checks.map(c => `<li class="${c.pass ? 'ok' : 'no'}">${c.pass ? ICONS.check : ICONS.cross}<span>expected <b>${esc(c.label)}</b><br><span class="mono got">got ${esc(c.actual)}</span></span></li>`).join('');
  const convo = r.transcript.map(m => m.from === 'user'
    ? `<div class="msg user"><div class="bubble">${m.text ? esc(m.text.length > 300 ? m.text.slice(0, 300) + ` ... (${m.text.length} characters)` : m.text) : '<span class="muted-i">(empty message)</span>'}</div></div>`
    : `<div class="msg bot${m.system ? ' system' : ''}"><div class="bubble">${esc(m.text)}</div><span class="msg-key mono">${esc(m.key)}</span></div>`).join('');
  const calls = r.calls.length ? r.calls.map(c => `
    <details class="api-row"><summary><span class="chev">${ICONS.chevron}</span><span class="method m-${c.method.toLowerCase()}">${c.method}</span><span class="path mono">${esc(c.path)}</span><span class="status ${statusClass(c.status)} mono">${typeof c.status === 'number' ? c.status : 'TIMEOUT'}</span></summary>
    <div class="api-body"><p class="lbl">Request</p><pre class="code">${c.request ? jsonHtml(c.request) : '<span class="j-p">no body</span>'}</pre><p class="lbl">Response</p><pre class="code">${jsonHtml(c.response)}</pre></div></details>`).join('')
    : '<p class="empty-note">No API calls in this test.</p>';
  $('drawer-body').innerHTML = `
    <div class="d-meta mono">
      <span>lang ${t.lang}</span><span>${t.ac.join(', ')}</span>${t.inject ? `<span>inject ${esc(JSON.stringify(t.inject))}</span>` : ''}
      <span class="d-res">${resultHtml(r)}</span>
    </div>
    ${t.knownGap ? `<div class="gap-note"><b>Known gap.</b> ${esc(t.knownGap)}</div>` : ''}
    <p class="lbl">Checks</p><ul class="checks">${checks}</ul>
    <p class="lbl">Conversation</p><div class="d-convo">${convo}</div>
    <p class="lbl">API calls</p><div class="api-log">${calls}</div>
    <button type="button" class="btn btn-primary d-replay"><span>Replay in demo</span></button>`;
  $('drawer-body').querySelector('.d-replay').addEventListener('click', () => {
    closeDrawer(false);
    document.dispatchEvent(new CustomEvent('ucl:replay', { detail: {
      steps: t.steps, lang: t.lang, inject: t.inject || null,
      label: `Replaying ${t.id}: ${esc(t.expectText)}${t.inject ? ` · injected ${esc(Object.entries(t.inject).map(([k, v]) => `${k} on ${v}`).join(', '))}` : ''}`,
    } }));
  });
  $('drawer').hidden = false;
  $('drawer-scrim').hidden = false;
  document.body.classList.add('drawer-open');
  requestAnimationFrame(() => $('drawer').classList.add('open'));
  $('drawer-close').focus();
}

function closeDrawer(restore = true) {
  const dr = $('drawer');
  dr.classList.remove('open');
  $('drawer-scrim').hidden = true;
  document.body.classList.remove('drawer-open');
  setTimeout(() => { dr.hidden = true; }, reduceMotion() ? 0 : 300);
  if (restore && lastFocus) lastFocus.focus();
}
