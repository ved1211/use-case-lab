// Page chrome: top bar, nav, rail, reveal, intro typing, lazy modules, Inside strip.
import * as drawer from './drawer.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
document.body.classList.add('js');

/* ---------- Lazy modules ---------- */
const modules = {
  demo: () => import('./demo.js'),
  tests: () => import('./tests.js'),
  trace: () => import('./trace.js'),
  board: () => import('./board.js'),
  workflow: () => import('./workflow.js'),
  tickets: () => import('./tickets.js'),
  handover: () => import('./handover.js'),
};
const started = {};
function ensure(name) {
  if (!modules[name]) return Promise.resolve(null);
  if (!started[name]) started[name] = modules[name]().then(m => (m.init ? m.init().then(() => m) : m)).catch(err => { console.error(name, err); return null; });
  return started[name];
}
window.UCL = { ensure, drawer };

/* ---------- Top bar ---------- */
const hideBar = () => document.body.classList.add('bar-gone');
$('#topbar-x').addEventListener('click', hideBar);
const onScrollBar = () => { if (window.scrollY > 40) hideBar(); };
window.addEventListener('scroll', onScrollBar, { passive: true });
onScrollBar();

/* ---------- Sections: rail, active link, reveal ---------- */
const sections = $$('.sec');
const railLabel = $('#rail-label');
const railPos = { INTRO: 0, DEMO: 22, INSIDE: 44, TESTS: 66, TICKETS: 88 };
const visible = new Map();
const railObs = new IntersectionObserver(entries => {
  entries.forEach(en => visible.set(en.target, en.intersectionRatio));
  let best = null, ratio = 0;
  visible.forEach((r, s) => { if (r > ratio) { ratio = r; best = s; } });
  if (best && ratio > 0.5) {
    const name = best.dataset.rail;
    railLabel.style.top = railPos[name] + '%';
    railLabel.querySelector('b').textContent = name;
    $$('.menu-links a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + best.id));
  }
}, { threshold: [0, 0.25, 0.5, 0.51, 0.75, 1] });
sections.forEach(s => railObs.observe(s));

const revealObs = new IntersectionObserver(entries => {
  entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); revealObs.unobserve(en.target); } });
}, { threshold: 0.15 });
sections.forEach(s => { if (reduceMotion) s.classList.add('in'); else revealObs.observe(s); });

/* ---------- Menu ---------- */
const mbtn = $('#rail-menu'), mmenu = $('#mmenu');
function setMenu(open) {
  mmenu.hidden = !open;
  mbtn.setAttribute('aria-expanded', String(open));
  if (open) mmenu.querySelector('a').focus();
}
mbtn.addEventListener('click', () => setMenu(mmenu.hidden));
$$('#mmenu a').forEach(a => a.addEventListener('click', () => setMenu(false)));
mmenu.addEventListener('click', e => { if (e.target === mmenu) setMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !mmenu.hidden) { setMenu(false); mbtn.focus(); } });

/* ---------- Counts + intro typing ---------- */
import('./data.js').then(m => m.loadData()).then(d => {
  const counts = { tests: d.tests.tests.length, endpoints: d.endpoints.length };
  $$('[data-count]').forEach(el => { const v = counts[el.dataset.count]; if (v !== undefined) el.textContent = v; });
  typeLoop(d.engine);
}).catch(err => console.warn('Data load failed', err));

const MESSAGES = [
  'Ich habe meine Karte verloren.',
  'Someone stole my credit card.',
  'Da sind Abbuchungen, die ich nicht kenne.',
  'Soll ich in Bitcoin investieren?',
];
function engineLine(engine, text) {
  const u = engine.detectIntent(text);
  const next = u.next ? ` · NEXT ${u.next}` : '';
  return `→ INTENT ${u.intent} · ${u.confidence.toFixed(2)}${next}`.toUpperCase();
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function typeLoop(engine) {
  const el = $('#prompt-text'), out = $('#prompt-out');
  if (reduceMotion) { el.textContent = MESSAGES[0]; out.textContent = engineLine(engine, MESSAGES[0]); return; }
  let i = 0;
  el.textContent = '';
  for (;;) {
    const msg = MESSAGES[i % MESSAGES.length];
    out.style.opacity = 0;
    for (let k = 1; k <= msg.length; k++) {
      el.textContent = msg.slice(0, k);
      await wait(38);
      while (document.hidden) await wait(400);
    }
    out.textContent = engineLine(engine, msg);
    out.style.opacity = 1;
    await wait(2600);
    let t = el.textContent;
    while (t.length) { t = t.slice(0, -2); el.textContent = t; await wait(14); }
    await wait(250);
    i++;
  }
}

/* ---------- Demo: start the chat when near ---------- */
const nearObs = new IntersectionObserver(entries => {
  entries.forEach(en => { if (en.isIntersecting) { ensure(en.target.dataset.lazy); nearObs.unobserve(en.target); } });
}, { rootMargin: '300px 0px' });
$('#demo').dataset.lazy = 'demo'; nearObs.observe($('#demo'));
$('#tests').dataset.lazy = 'tests'; nearObs.observe($('#tests'));
$('#tickets').dataset.lazy = 'tickets'; nearObs.observe($('#tickets'));

$('#open-inspector').addEventListener('click', () => drawer.open('inspector'));
$('#tc-toggle').addEventListener('click', e => {
  const tc = $('#tc'), open = tc.hidden;
  tc.hidden = !open;
  e.currentTarget.setAttribute('aria-expanded', String(open));
  e.currentTarget.textContent = open ? 'TEST CUSTOMER −' : 'TEST CUSTOMER +';
});

/* ---------- Tests buttons ---------- */
async function runTests() { const m = await ensure('tests'); if (m) m.run(); }
$('#run-tests').addEventListener('click', runTests);
$('#see-tests').addEventListener('click', () => drawer.open('tests'));
$('#nav-run').addEventListener('click', () => {
  $('#tests').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
  runTests();
});

/* ---------- Replay requests ---------- */
document.addEventListener('ucl:replay', async e => {
  drawer.close(false);
  const m = await ensure('demo');
  if (m && m.replay) m.replay(e.detail);
});
window.addEventListener('ucl:open-test', e => {
  ensure('tests').then(m => m && m.openTest(e.detail));
});

/* ---------- Inside strip ---------- */
const TOOLS = [
  ['trace', 'Requirement trace'], ['board', 'Sprint board'], ['api', 'API catalogue'],
  ['workflow', 'Automated workflow'], ['handover', 'Handover summary'], ['wiki', 'Wiki page'],
  ['steps', 'How to add a use case'], ['rules', 'Five rules for banking bots'], ['glossary', 'Glossary'],
];
const track = $('#strip');
const N = TOOLS.length;
// Two copies so the strip can loop without a visible jump.
track.innerHTML = [...TOOLS, ...TOOLS].map(([id, label], i) => `
  <button type="button" class="stab" data-view="${id}" ${i >= N ? 'tabindex="-1" aria-hidden="true"' : ''}>
    <span class="fr" aria-hidden="true"></span><span class="n">${String((i % N) + 1).padStart(2, '0')}</span><span class="l">${label}</span>
  </button>`).join('');
const tabs = $$('.stab', track);
tabs.forEach(t => t.addEventListener('click', () => drawer.open(t.dataset.view)));
let idx = 0, paused = false, inView = false;
function paint() {
  tabs.forEach((t, i) => {
    t.classList.toggle('on', i === idx);
    t.classList.toggle('past', i < idx);
  });
  track.style.transform = `translateX(${-idx * 33}vw)`;
  if (window.innerWidth <= 900) track.style.transform = `translateX(${-idx * 78}vw)`;
}
function stepStrip() {
  if (paused || !inView || document.body.classList.contains('dw-open') || document.hidden) return;
  track.classList.add('anim');
  idx++;
  paint();
  if (idx >= N) {
    setTimeout(() => { track.classList.remove('anim'); idx = 0; paint(); }, 950);
  }
}
paint();
const wrap = $('#strip-wrap');
wrap.addEventListener('mouseenter', () => { paused = true; });
wrap.addEventListener('mouseleave', () => { paused = false; });
wrap.addEventListener('focusin', e => {
  paused = true;
  const i = tabs.indexOf(e.target.closest('.stab'));
  if (i >= 0 && i !== idx) { track.classList.add('anim'); idx = i; paint(); }
});
wrap.addEventListener('focusout', () => { paused = false; });
new IntersectionObserver(([en]) => { inView = en.isIntersecting; }).observe(wrap);
window.addEventListener('resize', paint);
if (!reduceMotion) setInterval(stepStrip, 2400);
