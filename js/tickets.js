// Support tickets: one at a time in the section, full investigation in the drawer.
import { loadData } from './data.js';
import { esc, sleep, reduceMotion } from './ui.js';

const $ = id => document.getElementById(id);
let list, cur = 0;

export async function init() {
  const d = await loadData();
  list = d.tickets.tickets;
  paint();
  $('tk-prev').addEventListener('click', () => go(-1));
  $('tk-next').addEventListener('click', () => go(1));
  $('tk-repro').addEventListener('click', () => reproduce(list[cur]));
  $('tk-full').addEventListener('click', () => {
    renderFull(list[cur]);
    window.UCL.drawer.open('ticket', { title: `${list[cur].id} investigation` });
  });
}

function paint() {
  const t = list[cur], other = list[(cur + 1) % list.length];
  $('tk-num').textContent = String(cur + 1).padStart(2, '0');
  $('tk-id').textContent = t.id;
  $('tk-prio').textContent = t.priority.toUpperCase();
  $('tk-quote').innerHTML = `<span class="bk">“${esc(t.quote)}”</span>`;
  $('tk-rows').innerHTML = Object.entries(t.short).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('tk-ghost').textContent = `“${other.quote}”`;
}

async function go(dir) {
  const sec = $('tickets');
  sec.classList.add('tk-out');
  await sleep(reduceMotion() ? 0 : 450);
  cur = (cur + dir + list.length) % list.length;
  paint();
  sec.classList.remove('tk-out');
}

function reproduce(t) {
  const sup2 = t.id === 'SUP-2';
  document.dispatchEvent(new CustomEvent('ucl:replay', { detail: {
    steps: t.reproduceSteps,
    lang: 'de',
    legacy: true,
    inject: sup2 ? { timeout: true, serverError: false } : null,
    tab: sup2 ? 'api' : 'state',
    label: sup2
      ? 'SUP-2 · legacy engine + timeout. Each call waits 3 s. Reset returns to the fix.'
      : 'SUP-1 · legacy engine. The customer means the private card. Reset returns to the fix.',
  } }));
}

function diff(before, after) {
  const row = (lines, other, kind) => lines.map((l, i) => {
    const changed = l !== other[i];
    return `<span class="dl${changed ? ' ' + kind : ''}"><span class="dn">${i + 1}</span><span class="dm">${changed ? (kind === 'del' ? '-' : '+') : ' '}</span>${esc(l) || ' '}</span>`;
  }).join('');
  return `<div class="diff">
    <div><p class="diff-h mono">before</p><pre class="mono">${row(before, after, 'del')}</pre></div>
    <div><p class="diff-h mono">after</p><pre class="mono">${row(after, before, 'add')}</pre></div>
  </div>`;
}

function renderFull(t) {
  const steps = [
    ['Report', `<p>${esc(t.report)}</p>`],
    ['Reproduce', `<p>${esc(t.reproduce)}</p><button type="button" class="ep-try tk-repro2">Reproduce in demo</button>`],
    ['Root cause', `<p>${esc(t.rootCause)}</p>${diff(t.before, t.after)}`],
    ['Fix', `<p>${esc(t.fix)}</p>`],
    ['Regression test', `<p>${esc(t.regression)}</p><div>${t.tests.map(id => `<button type="button" class="tchip" data-test="${id}">${id}</button>`).join('')}<span class="mono fine"> BOARD ${t.board}</span></div>`],
  ];
  const box = $('ticket-full');
  box.innerHTML = `<p class="lead">${esc(t.title)}. Priority ${esc(t.priority.toLowerCase())}, resolved.</p>
    <ol class="tk-steps">${steps.map(([h, b], n) => `<li class="tk-step"><span class="tk-n mono">0${n + 1}</span><div><h4>${h}</h4>${b}</div></li>`).join('')}</ol>`;
  box.querySelector('.tk-repro2').addEventListener('click', () => reproduce(t));
  box.querySelectorAll('.tchip[data-test]').forEach(b => b.addEventListener('click', async () => {
    const m = await window.UCL.ensure('tests');
    m.openTest(b.dataset.test);
  }));
}
