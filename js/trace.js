// Requirement traceability: story → acceptance criteria → design → tests, one row per criterion.
import { loadData } from './data.js';
import { esc } from './ui.js';

export async function init() {
  const d = await loadData();
  const { requirement, acceptanceCriteria: acs, tests } = d.tests;
  const root = document.getElementById('trace');
  document.getElementById('trace-story-text').textContent = requirement;
  document.getElementById('trace-rows').innerHTML = acs.map(a => {
    const ids = tests.filter(t => t.ac.includes(a.id));
    const design = a.design.map(x => {
      const [kind] = x.split(' ');
      const k = ['intent', 'slot', 'state', 'reply'].includes(kind) ? kind : /^(GET|POST)$/.test(kind) ? 'api' : 'rule';
      return `<span class="dchip d-${k}">${esc(x)}</span>`;
    }).join('');
    return `<div class="trow trace-item" data-chain="${a.id}" tabindex="0">
      <div><span class="ac-id">${a.id}</span><p>${esc(a.text)}</p></div>
      <div class="dchips">${design}</div>
      <div><span class="ac-id">${ids.length} tests</span><div class="tchips">${ids.map(t => `<button type="button" class="tchip${t.knownGap ? ' gap' : ''}" data-test="${t.id}" title="${esc(t.category)}: ${esc(t.expectText)}">${t.id}</button>`).join('')}</div></div>
    </div>`;
  }).join('');

  root.querySelectorAll('.tchip').forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    const m = await window.UCL.ensure('tests');
    m.openTest(b.dataset.test);
  }));

  const items = [...root.querySelectorAll('.trace-item')];
  let pinned = null;
  const highlight = chain => {
    root.classList.toggle('focusing', !!chain && chain !== 'all');
    items.forEach(it => it.classList.toggle('lit', !!chain && (chain === 'all' || it.dataset.chain === chain)));
  };
  items.forEach(it => {
    it.addEventListener('mouseenter', () => { if (!pinned) highlight(it.dataset.chain); });
    it.addEventListener('mouseleave', () => { if (!pinned) highlight(null); });
    it.addEventListener('focus', () => highlight(it.dataset.chain));
    it.addEventListener('blur', () => { if (!pinned) highlight(null); });
    it.addEventListener('click', () => { pinned = pinned === it.dataset.chain ? null : it.dataset.chain; highlight(pinned); });
  });
}
