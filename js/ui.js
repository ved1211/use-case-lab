// Small shared UI helpers.
import { BASE_URL } from './mockApi.js';

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Pretty JSON with syntax colours: keys, strings, numbers, booleans. */
export function jsonHtml(value, indent = 2) {
  if (value === undefined) return '<span class="j-p">none</span>';
  const src = JSON.stringify(value, null, indent);
  const safe = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return safe.replace(/("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, m => {
    let cls = 'j-n';
    if (m.startsWith('"')) cls = /:$/.test(m) ? 'j-k' : 'j-s';
    else if (/true|false|null/.test(m)) cls = 'j-b';
    if (cls === 'j-k') return `<span class="j-k">${m.replace(/:$/, '')}</span><span class="j-p">:</span>`;
    return `<span class="${cls}">${m}</span>`;
  }).replace(/([{}\[\],])/g, '<span class="j-p">$1</span>');
}

export function toCurl(rec) {
  const parts = [`curl -X ${rec.method} '${BASE_URL}${rec.path}'`];
  if (rec.headers) for (const [k, v] of Object.entries(rec.headers)) parts.push(`  -H '${k}: ${v}'`);
  if (rec.request) {
    parts.push(`  -H 'Content-Type: application/json'`);
    parts.push(`  -d '${JSON.stringify(rec.request).replace(/'/g, "'\\''")}'`);
  }
  return parts.join(' \\\n');
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

export function statusClass(s) {
  if (typeof s !== 'number') return 'st-err';
  if (s < 300) return 'st-ok';
  if (s < 500) return 'st-warn';
  return 'st-err';
}

/* ---------- Dialogue state chain ---------- */
export const MAIN_NODES = ['greet', 'detect', 'authenticate', 'select_card', 'confirm', 'block', 'replacement', 'close'];
export const SIDE_NODES = ['handover', 'refuse_advice'];

export function chainHtml() {
  const main = MAIN_NODES.map((n, i) => `${i ? '<span class="chain-edge" aria-hidden="true"></span>' : ''}<span class="chain-node" data-node="${n}">${n}</span>`).join('');
  const side = SIDE_NODES.map(n => `<span class="chain-node side" data-node="${n}">${n}</span>`).join('');
  return `<div class="chain" role="img" aria-label="Dialogue states: ${MAIN_NODES.join(', ')}; side branches ${SIDE_NODES.join(' and ')}">
    <div class="chain-main">${main}</div>
    <div class="chain-side"><span class="chain-side-label">side branches</span>${side}</div>
  </div>`;
}

export function updateChain(root, state) {
  if (!root) return;
  root.querySelectorAll('.chain-node').forEach(el => {
    const n = el.dataset.node;
    const was = el.classList.contains('current');
    el.classList.toggle('visited', state.visited.includes(n));
    el.classList.toggle('current', state.node === n);
    if (!was && state.node === n && window.gsap && !reduceMotion()) {
      window.gsap.fromTo(el, { scale: 0.86 }, { scale: 1, duration: 0.35, ease: 'back.out(2)' });
    }
  });
  root.querySelectorAll('.chain-main .chain-edge').forEach((edge, i) => {
    edge.classList.toggle('on', state.visited.includes(MAIN_NODES[i + 1]));
  });
}

/** Accessible tabs: buttons[role=tab] with aria-controls. */
export function setupTabs(root, onChange) {
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const select = (tab, focus) => {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    onChange && onChange(tab);
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', e => {
      let j = null;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') j = 0;
      if (e.key === 'End') j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); select(tabs[j], true); }
    });
  });
  return { select: id => { const t = tabs.find(x => x.dataset.tab === id); if (t) select(t); } };
}

export const ICONS = {
  check: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.4l3 3 6-6.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  gap: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.8l5.6 10H1.4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 5.6v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="7" cy="10.3" r=".8" fill="currentColor"/></svg>',
  chevron: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5L7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  send: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2.5 9h11M9.5 4.5L14 9l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><rect x="4" y="4" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8.5 2.5V2A1 1 0 0 0 7.5 1h-5A1 1 0 0 0 1.5 2v5a1 1 0 0 0 1 1H3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
};
