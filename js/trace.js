// Requirement traceability: story → acceptance criteria → platform design → tests.
import { loadData } from './data.js';
import { esc } from './ui.js';

export async function init() {
  const d = await loadData();
  const { requirement, acceptanceCriteria: acs, tests } = d.tests;
  const root = document.getElementById('trace');
  document.getElementById('trace-story-text').textContent = requirement;

  document.getElementById('trace-ac').innerHTML = acs.map(a => `
    <div class="card-light trace-item ac" data-chain="${a.id}" tabindex="0">
      <span class="mono ac-id">${a.id}</span><p>${esc(a.text)}</p>
    </div>`).join('');

  document.getElementById('trace-design').innerHTML = acs.map(a => `
    <div class="card-light trace-item design" data-chain="${a.id}" tabindex="0">
      <span class="mono ac-id">${a.id}</span>
      <div class="dchips">${a.design.map(x => {
        const [kind] = x.split(' ');
        const k = ['intent', 'slot', 'state', 'reply'].includes(kind) ? kind : /^(GET|POST)$/.test(kind) ? 'api' : 'rule';
        return `<span class="dchip d-${k}">${esc(x)}</span>`;
      }).join('')}</div>
    </div>`).join('');

  document.getElementById('trace-tests').innerHTML = acs.map(a => {
    const ids = tests.filter(t => t.ac.includes(a.id));
    return `<div class="card-light trace-item tests" data-chain="${a.id}" tabindex="0">
      <span class="mono ac-id">${a.id} · ${ids.length} tests</span>
      <div class="tchips">${ids.map(t => `<button type="button" class="tchip${t.knownGap ? ' gap' : ''}" data-test="${t.id}" title="${esc(t.category)}: ${esc(t.expectText)}">${t.id}</button>`).join('')}</div>
    </div>`;
  }).join('');

  root.querySelectorAll('.tchip').forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    await window.UCL.ensure('tests');
    window.dispatchEvent(new CustomEvent('ucl:open-test', { detail: b.dataset.test }));
  }));

  // Highlighting
  const items = [...root.querySelectorAll('.trace-item')];
  let pinned = null;
  const highlight = chain => {
    root.classList.toggle('focusing', !!chain);
    items.forEach(it => {
      const c = it.dataset.chain;
      it.classList.toggle('lit', !!chain && (chain === 'all' || c === chain || c === 'all'));
    });
    root.querySelectorAll('.trace-lines path').forEach(p => {
      p.classList.toggle('lit', !!chain && (chain === 'all' || p.dataset.chain === chain));
    });
  };
  items.forEach(it => {
    it.addEventListener('mouseenter', () => { if (!pinned) highlight(it.dataset.chain); });
    it.addEventListener('mouseleave', () => { if (!pinned) highlight(null); });
    it.addEventListener('focus', () => highlight(it.dataset.chain));
    it.addEventListener('blur', () => { if (!pinned) highlight(null); });
    it.addEventListener('click', () => {
      pinned = pinned === it.dataset.chain ? null : it.dataset.chain;
      highlight(pinned);
    });
  });

  // Lines
  const svg = document.getElementById('trace-lines');
  const draw = () => {
    const wide = window.matchMedia('(min-width:1024px)').matches;
    svg.innerHTML = '';
    if (!wide) return;
    const box = root.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    svg.setAttribute('width', box.width); svg.setAttribute('height', box.height);
    const col = n => [...root.querySelectorAll(`[data-col="${n}"] .trace-item`)];
    const story = col(0)[0];
    const pts = (a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const x1 = ra.right - box.left, y1 = ra.top + ra.height / 2 - box.top;
      const x2 = rb.left - box.left, y2 = rb.top + rb.height / 2 - box.top;
      const mx = (x1 + x2) / 2;
      return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    };
    let html = '';
    const [acsEl, desEl, tstEl] = [col(1), col(2), col(3)];
    acsEl.forEach((a, i) => {
      const id = a.dataset.chain;
      html += `<path data-chain="${id}" d="${pts(story, a)}"/>`;
      if (desEl[i]) html += `<path data-chain="${id}" d="${pts(a, desEl[i])}"/>`;
      if (desEl[i] && tstEl[i]) html += `<path data-chain="${id}" d="${pts(desEl[i], tstEl[i])}"/>`;
    });
    svg.innerHTML = html;
  };
  draw();
  new ResizeObserver(() => draw()).observe(root);
  if (document.fonts) document.fonts.ready.then(draw);
}
