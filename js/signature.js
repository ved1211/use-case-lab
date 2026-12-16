// Hero signature animation: what the customer says becomes what the platform does.
// The JSON is whatever engine.detectIntent() returns for each sentence; nothing is hard-coded.
import { loadData } from './data.js';

const UTTERANCES = [
  'Ich habe meine Karte verloren.',
  'Someone stole my credit card.',
  'Da sind Abbuchungen, die ich nicht kenne.',
];
const SCRAMBLE = '{}[]":,.0123456789abcdef';
const TYPE_MS = 45, HOLD_MS = 700, SHOW_MS = 2200, FADE_MS = 300;

function compactJson(r) {
  const o = { intent: r.intent, confidence: r.confidence, lang: r.lang, next: r.next };
  return '{ ' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }';
}

/** Class per character: key, string, number, punctuation. */
function classify(json) {
  const cls = new Array(json.length).fill('j-p');
  const re = /"(?:[^"\\]|\\.)*"(\s*:)?|-?\d+(?:\.\d+)?|\b(?:true|false|null)\b/g;
  let m;
  while ((m = re.exec(json))) {
    const isKey = !!m[1];
    const c = m[0].startsWith('"') ? (isKey ? 'j-k' : 'j-s') : /\d/.test(m[0]) ? 'j-n' : 'j-b';
    const end = m.index + (isKey ? m[0].length - m[1].length : m[0].length);
    for (let i = m.index; i < end; i++) cls[i] = c;
  }
  return cls;
}

function spans(chars, classes) {
  let html = '', run = '', cur = null;
  const flush = () => { if (run) html += `<span class="${cur}">${run}</span>`; run = ''; };
  for (let i = 0; i < chars.length; i++) {
    if (classes[i] !== cur) { flush(); cur = classes[i]; }
    const ch = chars[i];
    run += ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch;
  }
  flush();
  return html;
}

export async function init() {
  const d = await loadData();
  const card = document.getElementById('sig');
  const textEl = document.getElementById('sig-text');
  const jsonEl = document.getElementById('sig-json');
  if (!card) return;

  const items = UTTERANCES.map(u => {
    const json = compactJson(d.engine.detectIntent(u));
    return { u, json, cls: classify(json) };
  });

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const weak = (navigator.hardwareConcurrency || 8) <= 4 && window.innerWidth < 768;
  if (reduce || weak) {
    textEl.textContent = items[0].u;
    jsonEl.innerHTML = spans(items[0].json.split(''), items[0].cls);
    card.classList.add('no-caret');
    return;
  }

  let idx = 0, phase = 'type', phaseStart = 0, raf = 0, running = false, pausedAt = 0;
  let timing = null;

  const startPhase = (p, t) => { phase = p; phaseStart = t; };

  function setupDecode(item) {
    // Each position cycles through random characters, staggered left to right, then settles.
    timing = item.json.split('').map((_, i) => ({ start: i * 12, dur: 280 + Math.random() * 240 }));
  }

  function frame(t) {
    if (!running) return;
    const item = items[idx];
    const el = t - phaseStart;
    if (phase === 'type') {
      card.style.opacity = '1';
      const n = Math.min(item.u.length, Math.floor(el / TYPE_MS));
      textEl.textContent = item.u.slice(0, n);
      jsonEl.innerHTML = '<span class="j-p">listening</span>';
      if (n >= item.u.length) startPhase('hold', t);
    } else if (phase === 'hold') {
      if (el >= HOLD_MS) { setupDecode(item); startPhase('decode', t); card.classList.add('no-caret'); }
    } else if (phase === 'decode') {
      const chars = [], classes = [];
      let done = true;
      for (let i = 0; i < item.json.length; i++) {
        const tm = timing[i];
        if (el < tm.start) {
          chars.push(item.u[i] || ' '); classes.push('j-src');
          done = false;
        } else if (el < tm.start + tm.dur) {
          chars.push(SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)]); classes.push('j-scr');
          done = false;
        } else {
          chars.push(item.json[i]); classes.push(item.cls[i]);
        }
      }
      jsonEl.innerHTML = spans(chars, classes);
      if (done) startPhase('show', t);
    } else if (phase === 'show') {
      if (el >= SHOW_MS) startPhase('fade', t);
    } else if (phase === 'fade') {
      card.style.opacity = String(Math.max(0.15, 1 - el / FADE_MS));
      if (el >= FADE_MS) {
        idx = (idx + 1) % items.length;
        textEl.textContent = '';
        card.classList.remove('no-caret');
        startPhase('type', t);
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function play() {
    if (running) return;
    running = true;
    const now = performance.now();
    if (pausedAt) phaseStart += now - pausedAt; else phaseStart = now;
    pausedAt = 0;
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    if (!running) return;
    running = false;
    pausedAt = performance.now();
    cancelAnimationFrame(raf);
  }

  textEl.textContent = '';
  let inView = true;
  new IntersectionObserver(([en]) => {
    inView = en.isIntersecting;
    if (inView && !document.hidden) play(); else pause();
  }).observe(card);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (inView) play(); });
  play();
}
