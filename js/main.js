// Nav, appear animations, hero entrance and lazy section init.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- Nav ---------- */
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

const burger = $('.burger');
const menu = $('#menu');
function setMenu(open) {
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  menu.hidden = !open;
  document.body.style.overflow = open ? 'hidden' : '';
}
burger.addEventListener('click', () => setMenu(menu.hidden));
$$('#menu a').forEach(a => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); burger.focus(); } });
window.addEventListener('resize', () => { if (!menu.hidden) setMenu(false); });

// Active link
const links = $$('.nav-links a');
const sectionIds = links.map(a => a.getAttribute('href').slice(1));
const sections = sectionIds.map(id => document.getElementById(id)).filter(Boolean);
let navTick = false;
function updateActive() {
  navTick = false;
  const line = window.innerHeight * 0.4;
  let current = null;
  for (const s of sections) if (s.getBoundingClientRect().top <= line) current = s.id;
  const footer = document.querySelector('.footer');
  if (footer && footer.getBoundingClientRect().top < window.innerHeight * 0.6 && sections.length) current = sections[sections.length - 1].id;
  links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current));
}
window.addEventListener('scroll', () => { if (!navTick) { navTick = true; requestAnimationFrame(updateActive); } }, { passive: true });
window.addEventListener('resize', updateActive);
updateActive();

/* ---------- Hero video ---------- */
const video = $('.hero-video');
if (video) {
  if (reduceMotion) {
    video.remove();
  } else {
    const ready = () => video.classList.add('ready');
    if (video.readyState >= 2) ready(); else video.addEventListener('loadeddata', ready, { once: true });
    video.addEventListener('error', () => video.remove(), true);
    const heroVisObs = new IntersectionObserver(([en]) => {
      if (!video.isConnected) return;
      if (en.isIntersecting && !document.hidden) video.play().catch(() => {}); else video.pause();
    });
    heroVisObs.observe($('#top'));
    document.addEventListener('visibilitychange', () => {
      if (!video.isConnected) return;
      if (document.hidden) video.pause(); else video.play().catch(() => {});
    });
  }
}

/* ---------- Hero entrance ---------- */
function heroEntrance() {
  const gsap = window.gsap;
  if (reduceMotion || !gsap) return;
  const hero = $('#top');
  hero.classList.add('anim-pre');
  const ease = 'expo.out';
  $$('.reveal-hero', hero).forEach(el => {
    gsap.fromTo(el, { opacity: 0, y: 14, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 1.05, delay: +el.dataset.d || 0, ease, clearProps: 'transform' });
  });
  $$('.reveal-line', hero).forEach(el => {
    gsap.fromTo(el, { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.05, delay: +el.dataset.d || 0, ease, clearProps: 'transform' });
  });
  requestAnimationFrame(() => hero.classList.remove('anim-pre'));
}
heroEntrance();

/* ---------- Appear on scroll ---------- */
function appear() {
  const items = $$('.appear');
  if (reduceMotion || !('IntersectionObserver' in window)) { items.forEach(i => i.classList.add('in')); return; }
  const obs = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); obs.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  items.forEach(i => obs.observe(i));
}
document.documentElement.classList.add('js');
appear();

/* ---------- Counts from data files ---------- */
import('./data.js').then(m => m.loadData()).then(d => {
  const counts = {
    tests: d.tests.tests.length,
    endpoints: d.endpoints.length,
    gaps: d.tests.tests.filter(t => t.knownGap).length,
  };
  counts.passing = counts.tests - counts.gaps;
  $$('[data-count]').forEach(el => { const v = counts[el.dataset.count]; if (v !== undefined) el.textContent = v; });
}).catch(err => console.warn('Data load failed', err));

/* ---------- Lazy section init ---------- */
const modules = {
  sig: () => import('./signature.js'),
  demo: () => import('./demo.js'),
  tests: () => import('./tests.js'),
  requirements: () => import('./trace.js'),
  boards: () => import('./board.js'),
  workflow: () => import('./workflow.js'),
  tickets: () => import('./tickets.js'),
  docs: () => import('./docs.js'),
};
const started = {};
export function ensure(name) {
  if (!modules[name]) return Promise.resolve(null);
  if (!started[name]) started[name] = modules[name]().then(m => (m.init ? m.init().then(() => m) : m)).catch(err => { console.error(name, err); return null; });
  return started[name];
}
window.UCL = { ensure };

const lazyObs = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting) { ensure(en.target.dataset.module); lazyObs.unobserve(en.target); }
  });
}, { rootMargin: '400px 0px' });
$$('[data-module]').forEach(el => lazyObs.observe(el));

// Cross-section requests: replay a conversation in the demo.
document.addEventListener('ucl:replay', async e => {
  const m = await ensure('demo');
  if (m && m.replay) m.replay(e.detail);
});
