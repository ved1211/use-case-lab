// Support tickets: report, reproduce, root cause, fix, regression test.
import { loadData } from './data.js';
import { esc, reduceMotion } from './ui.js';

export async function init() {
  const d = await loadData();
  const box = document.getElementById('tickets-list');
  box.innerHTML = d.tickets.tickets.map((t, i) => ticketHtml(t, i)).join('');

  box.querySelectorAll('.tk-toggle').forEach(btn => btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    const body = document.getElementById(btn.getAttribute('aria-controls'));
    body.hidden = !open;
    if (open && window.gsap && !reduceMotion()) {
      window.gsap.from(body.querySelectorAll('.tk-step'), { opacity: 0, y: 10, duration: 0.5, stagger: 0.07, ease: 'power3.out', clearProps: 'all' });
    }
  }));

  box.querySelectorAll('.tk-repro').forEach(btn => btn.addEventListener('click', () => {
    const t = d.tickets.tickets.find(x => x.id === btn.dataset.id);
    const sup2 = t.id === 'SUP-2';
    document.dispatchEvent(new CustomEvent('ucl:replay', { detail: {
      steps: t.reproduceSteps,
      lang: 'de',
      legacy: true,
      inject: sup2 ? { timeout: true, serverError: false } : null,
      tab: sup2 ? 'api' : 'state',
      label: sup2
        ? 'Reproducing SUP-2 with the legacy engine flag and Simulate API timeout on. Each call waits 3 seconds. Press Reset to return to the fixed engine.'
        : 'Reproducing SUP-1 with the legacy engine flag. The customer means the personal credit card. Watch which card the old logic picks. Press Reset to return to the fixed engine.',
    } }));
  }));

  box.querySelectorAll('.tchip[data-test]').forEach(b => b.addEventListener('click', async () => {
    await window.UCL.ensure('tests');
    window.dispatchEvent(new CustomEvent('ucl:open-test', { detail: b.dataset.test }));
  }));
}

function diff(before, after) {
  const row = (lines, other, kind) => lines.map((l, i) => {
    const changed = l !== other[i];
    return `<span class="dl${changed ? ' ' + kind : ''}"><span class="dn">${i + 1}</span><span class="dm">${changed ? (kind === 'del' ? '-' : '+') : ' '}</span>${esc(l) || ' '}</span>`;
  }).join('');
  return `<div class="diff">
    <div class="diff-col"><p class="diff-h mono">before</p><pre class="mono">${row(before, after, 'del')}</pre></div>
    <div class="diff-col"><p class="diff-h mono">after</p><pre class="mono">${row(after, before, 'add')}</pre></div>
  </div>`;
}

function ticketHtml(t, i) {
  const steps = [
    ['Report', `<p>${esc(t.report)}</p>`],
    ['Reproduce', `<p>${esc(t.reproduce)}</p><button type="button" class="btn btn-ghost btn-sm tk-repro" data-id="${t.id}"><span>Reproduce in demo</span></button>`],
    ['Root cause', `<p>${esc(t.rootCause)}</p>${diff(t.before, t.after)}`],
    ['Fix', `<p>${esc(t.fix)}</p>`],
    ['Regression test', `<p>${esc(t.regression)}</p><div class="tk-links">${t.tests.map(id => `<button type="button" class="tchip" data-test="${id}">${id}</button>`).join('')}<a class="tk-board mono" href="#boards">Board: ${t.board}</a></div>`],
  ];
  return `<article class="card-light ticket">
    <button type="button" class="tk-toggle" aria-expanded="${i === 0}" aria-controls="tk-body-${t.id}">
      <span class="tk-id mono">${t.id}</span>
      <span class="tk-title">${esc(t.title)}</span>
      <span class="tk-prio prio-${t.priority.toLowerCase()} mono">${t.priority}</span>
      <span class="tk-status mono">Resolved</span>
      <span class="tk-plus" aria-hidden="true"></span>
    </button>
    <div class="tk-body" id="tk-body-${t.id}" ${i === 0 ? '' : 'hidden'}>
      <ol class="tk-steps">${steps.map(([h, b], n) => `<li class="tk-step"><span class="tk-n mono">${n + 1}</span><div><h4>${h}</h4>${b}</div></li>`).join('')}</ol>
    </div>
  </article>`;
}
