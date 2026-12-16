// Test runner UI: runs data/tests.json against engine.js and mockApi.js in the browser.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { runAll } from './runner.js';
import { esc, jsonHtml, statusClass, sleep, reduceMotion, ICONS } from './ui.js';

let d, tests, results = {}, filter = 'All', running = false;
const $ = id => document.getElementById(id);
const SHOWN = [['Happy path', 'HAPPY PATH'], ['Typos', 'TYPOS'], ['Authentication', 'AUTH'], ['Fraud', 'FRAUD'], ['API errors', 'API ERRORS']];

function robot(detail) { window.dispatchEvent(new CustomEvent('robot', { detail })); }

export async function init() {
  d = await loadData();
  tests = d.tests.tests;
  renderFilters();
  renderRows();
  renderCats();
  // Run once automatically the first time most of the section is on screen.
  const sec = $('tests');
  const obs = new IntersectionObserver(([en]) => {
    if (en.intersectionRatio > 0.6) {
      obs.disconnect();
      setTimeout(() => { if (!Object.keys(results).length && !running) run(); }, 500);
    }
  }, { threshold: [0, 0.6, 0.8] });
  obs.observe(sec);
}

function categories() { return [...new Set(tests.map(t => t.category))]; }

function renderCats() {
  const rows = SHOWN.map(([cat, label]) => {
    const list = tests.filter(t => t.category === cat);
    const done = list.filter(t => results[t.id]);
    const pass = done.filter(t => results[t.id].result === 'pass').length;
    return `<li>${label}<b>${done.length ? pass : '–'}/${list.length}</b></li>`;
  });
  const gaps = tests.filter(t => t.knownGap).length;
  rows.push(`<li class="dim">KNOWN GAPS<b>${gaps}</b></li>`);
  $('t-cats').innerHTML = rows.join('');
}

function renderFilters() {
  const box = $('test-filters');
  box.innerHTML = ['All', ...categories()].map(c =>
    `<button type="button" class="fchip" aria-pressed="${c === filter}" data-cat="${esc(c)}">${esc(c)}<span>${c === 'All' ? tests.length : tests.filter(t => t.category === c).length}</span></button>`).join('');
  box.querySelectorAll('.fchip').forEach(b => b.addEventListener('click', () => {
    filter = b.dataset.cat;
    box.querySelectorAll('.fchip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    document.querySelectorAll('#test-rows tr').forEach(tr => { tr.hidden = filter !== 'All' && tr.dataset.cat !== filter; });
  }));
}

function inputText(t) {
  if (t.steps.length === 1 && t.steps[0] === '') return '<span class="muted-i">(empty message)</span>';
  const parts = t.steps.map(s => s.length > 60 ? `${esc(s.slice(0, 40))}... <span class="muted-i">(${s.length} chars)</span>` : esc(s));
  return parts.length > 1 ? parts.join(' <span class="arrow">→</span> ') : parts[0];
}

function resultHtml(r) {
  if (!r) return '<span class="res res-none">not run</span>';
  if (r.result === 'pass') return `<span class="res res-pass">${ICONS.check}pass</span>`;
  if (r.result === 'gap') return `<span class="res res-gap">${ICONS.gap}gap</span>`;
  return `<span class="res res-fail">${ICONS.cross}fail</span>`;
}

function renderRows() {
  $('test-rows').innerHTML = tests.map(t => `
    <tr data-id="${t.id}" data-cat="${esc(t.category)}" tabindex="0" aria-label="Test ${t.id}, open details">
      <td class="mono tid">${t.id}${t.inject ? '<span class="inj">inject</span>' : ''}<small>${esc(t.category)} · ${t.lang}</small></td>
      <td>${inputText(t)}</td>
      <td>${esc(t.expectText)}</td>
      <td data-res>${resultHtml(results[t.id])}</td>
    </tr>`).join('');
  document.querySelectorAll('#test-rows tr').forEach(tr => {
    tr.addEventListener('click', () => openTest(tr.dataset.id));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTest(tr.dataset.id); } });
  });
}

export async function run() {
  if (running) return;
  running = true;
  const btn = $('run-tests');
  btn.disabled = true;
  btn.querySelector('span').textContent = 'RUNNING…';
  results = {};
  $('t-count').textContent = '0';
  $('t-label').textContent = 'RUNNING';
  $('t-progress').style.width = '0%';
  renderCats();
  document.querySelectorAll('#test-rows [data-res]').forEach(td => { td.innerHTML = '<span class="res res-run">running</span>'; });
  robot({ progress: 0, label: '0' });

  const { results: list, summary } = await runAll(tests, { engine: d.engine, createMockApi });

  // Reveal results one after another.
  const stagger = reduceMotion() ? 0 : 45;
  let passed = 0, failed = 0, gaps = 0, n = 0;
  for (const r of list) {
    results[r.id] = r;
    n++;
    if (r.result === 'pass') passed++; else if (r.result === 'gap') gaps++; else failed++;
    const td = document.querySelector(`#test-rows tr[data-id="${r.id}"] [data-res]`);
    if (td) td.innerHTML = resultHtml(r);
    $('t-count').textContent = passed;
    $('t-progress').style.width = (n / list.length * 100) + '%';
    robot({ progress: passed / list.length, label: String(passed) });
    if (stagger) { renderCats(); await sleep(stagger); }
  }
  renderCats();
  $('t-label').textContent = 'TESTS PASSED';
  $('t-stats').innerHTML = `<span class="bk">${gaps} KNOWN GAPS · ${failed} FAILED · ${summary.ms.toFixed(0)} MS</span>`;
  btn.disabled = false;
  btn.querySelector('span').textContent = 'RUN AGAIN';
  running = false;
  return summary;
}

/* ---------- Row detail (pushed onto the drawer) ---------- */
export async function openTest(id) {
  const t = tests.find(x => x.id === id);
  if (!t) return;
  let r = results[id];
  if (!r) {
    const { results: one } = await runAll([t], { engine: d.engine, createMockApi });
    r = one[0];
  }
  const checks = r.checks.map(c => `<li class="${c.pass ? 'ok' : 'no'}">${c.pass ? ICONS.check : ICONS.cross}<span>expected <b>${esc(c.label)}</b><br><span class="mono got">got ${esc(c.actual)}</span></span></li>`).join('');
  const convo = r.transcript.map(m => m.from === 'user'
    ? `<div class="msg user">${m.text ? esc(m.text.length > 300 ? m.text.slice(0, 300) + ` ... (${m.text.length} characters)` : m.text) : '<span class="muted-i">(empty message)</span>'}</div>`
    : `<div class="msg bot${m.system ? ' system' : ''}"><div class="bubble">${esc(m.text)}</div><span class="msg-key mono">${esc(m.key)}</span></div>`).join('');
  const calls = r.calls.length ? r.calls.map(c => `
    <details class="api-row"><summary><span class="chev">${ICONS.chevron}</span><span class="method m-${c.method.toLowerCase()}">${c.method}</span><span class="path mono">${esc(c.path)}</span><span class="status ${statusClass(c.status)} mono">${typeof c.status === 'number' ? c.status : 'TIMEOUT'}</span></summary>
    <div class="api-body"><p class="lbl">Request</p><pre class="code">${c.request ? jsonHtml(c.request) : '<span class="j-p">no body</span>'}</pre><p class="lbl">Response</p><pre class="code">${jsonHtml(c.response)}</pre></div></details>`).join('')
    : '<p class="empty-note">No API calls in this test.</p>';
  $('td-body').innerHTML = `
    <div class="d-meta mono">
      <span>${esc(t.category)}</span><span>lang ${t.lang}</span><span>${t.ac.join(', ')}</span>${t.inject ? `<span>inject ${esc(Object.entries(t.inject).map(([k, v]) => `${k} on ${v}`).join(', '))}</span>` : ''}
      <span>${resultHtml(r)}</span>
    </div>
    ${t.knownGap ? `<div class="gap-note"><b>Known gap.</b> ${esc(t.knownGap)}</div>` : ''}
    <p class="lbl">Checks</p><ul class="checks">${checks}</ul>
    <p class="lbl">Conversation</p><div class="d-convo">${convo}</div>
    <p class="lbl">API calls</p><div class="api-log">${calls}</div>
    <button type="button" class="pbtn mono d-replay"><i class="gs gs-t"></i><i class="gs gs-l"></i>REPLAY IN DEMO</button>`;
  $('td-body').querySelector('.d-replay').addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('ucl:replay', { detail: {
      steps: t.steps, lang: t.lang, inject: t.inject || null,
      label: `Replaying ${t.id}: ${esc(t.expectText)}${t.inject ? ' · error injected' : ''}`,
    } }));
  });
  const dw = window.UCL.drawer;
  await dw.open('testdetail', { push: dw.isOpen(), title: `${t.id} · ${t.category}` });
}
