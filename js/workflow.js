// Animated automation pipeline. Step 4 runs the real test suite through the engine.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { runAll } from './runner.js';
import { esc, sleep, reduceMotion } from './ui.js';

const NODES = [
  { id: 'req', title: 'New requirement', sub: 'customer team form' },
  { id: 'jira', title: 'Create Jira story', sub: 'UC-108' },
  { id: 'llm', title: 'Draft intents and tests', sub: 'LLM step, human review', lock: true },
  { id: 'test', title: 'Run regression tests', sub: 'runs data/tests.json' },
  { id: 'gate', title: 'All passed?', diamond: true },
  { id: 'deploy', title: 'Deploy to staging', sub: 'platform webhook' },
  { id: 'wiki', title: 'Update wiki page', sub: 'Confluence' },
  { id: 'notify', title: 'Notify team channel', sub: 'chat message' },
  { id: 'bug', title: 'Open bug ticket', sub: 'with failing test IDs', bad: true },
];

// Two layouts: wide (left to right) and narrow (top to bottom).
function layout(wide) {
  if (wide) {
    const W = 190, H = 66, G = 30, y1 = 30, y2 = 190, y3 = 300;
    const X = [0, W + G, 2 * (W + G), 3 * (W + G)];
    const gx = X[3] + W + G + 56, rx = gx + 80;
    const P = {
      req: [X[0], y1], jira: [X[1], y1], llm: [X[2], y1], test: [X[3], y1],
      gate: [gx, y1 + H / 2],
      deploy: [X[3], y2], wiki: [X[2], y2], notify: [X[1], y2],
      bug: [X[3], y3],
    };
    const m = y1 + H / 2;
    const edges = [
      { from: 'req', to: 'jira', d: `M${X[0] + W},${m} H${X[1]}` },
      { from: 'jira', to: 'llm', d: `M${X[1] + W},${m} H${X[2]}` },
      { from: 'llm', to: 'test', d: `M${X[2] + W},${m} H${X[3]}` },
      { from: 'test', to: 'gate', d: `M${X[3] + W},${m} H${gx - 56}` },
      { from: 'gate', to: 'deploy', d: `M${gx},${m + 56} V${y2 + H / 2} H${X[3] + W}`, label: ['yes', gx + 10, y2 - 6] },
      { from: 'deploy', to: 'wiki', d: `M${X[3]},${y2 + H / 2} H${X[2] + W}` },
      { from: 'wiki', to: 'notify', d: `M${X[2]},${y2 + H / 2} H${X[1] + W}` },
      { from: 'gate', to: 'bug', d: `M${gx + 56},${m} H${rx} V${y3 + H / 2} H${X[3] + W}`, label: ['no', gx + 62, m - 10] },
    ];
    return { W, H, P, edges, vb: [-2, 0, rx + 12, 380] };
  }
  const W = 260, H = 62, x = 20, step = 92;
  const ys = { req: 10, jira: 10 + step, llm: 10 + step * 2, test: 10 + step * 3 };
  const gy = ys.test + step + 40;
  const P = {
    req: [x, ys.req], jira: [x, ys.jira], llm: [x, ys.llm], test: [x, ys.test],
    gate: [x + W / 2, gy],
    deploy: [x, gy + 100], wiki: [x, gy + 100 + step], notify: [x, gy + 100 + step * 2],
    bug: [x, gy + 100 + step * 3 + 20],
  };
  const cx = x + W / 2;
  const edges = [
    { from: 'req', to: 'jira', d: `M${cx},${ys.req + H} V${ys.jira}` },
    { from: 'jira', to: 'llm', d: `M${cx},${ys.jira + H} V${ys.llm}` },
    { from: 'llm', to: 'test', d: `M${cx},${ys.llm + H} V${ys.test}` },
    { from: 'test', to: 'gate', d: `M${cx},${ys.test + H} V${gy - 50}` },
    { from: 'gate', to: 'deploy', d: `M${cx},${gy + 50} V${P.deploy[1]}`, label: ['yes', cx + 8, gy + 74] },
    { from: 'deploy', to: 'wiki', d: `M${cx},${P.deploy[1] + H} V${P.wiki[1]}` },
    { from: 'wiki', to: 'notify', d: `M${cx},${P.wiki[1] + H} V${P.notify[1]}` },
    { from: 'gate', to: 'bug', d: `M${cx + 50},${gy} H${x + W + 22} V${P.bug[1] + H / 2} H${x + W}`, label: ['no', cx + 62, gy - 8] },
  ];
  return { W, H, P, edges, vb: [0, 0, 310, P.bug[1] + H + 12] };
}

let d, L, wide, running = false;
const $ = id => document.getElementById(id);

export async function init() {
  d = await loadData();
  render();
  window.addEventListener('ucl:view', e => { if (e.detail === 'workflow' && !running) requestAnimationFrame(render); });
  window.addEventListener('resize', () => {
    if (isWide() !== wide && !running) render();
  });
  $('wf-run').addEventListener('click', run);
  checkRecording();
}

const isWide = () => { const b = document.getElementById('wf-diagram'); return (b && b.clientWidth ? b.clientWidth : window.innerWidth) >= 1000; };

function render() {
  wide = isWide();
  L = layout(wide);
  const { W, H, P, edges, vb } = L;
  const lock = '<path d="M-5,-1 v-3 a5,5 0 0 1 10,0 v3" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="-7" y="-1" width="14" height="10" rx="2" fill="currentColor"/>';
  const nodes = NODES.map(n => {
    const [x, y] = P[n.id];
    if (n.diamond) {
      return `<g class="wf-node diamond" data-id="${n.id}" transform="translate(${x},${y})">
        <path d="M0,-56 L56,0 L0,56 L-56,0 Z"/><text y="5" text-anchor="middle" class="t1">${n.title}</text></g>`;
    }
    return `<g class="wf-node${n.bad ? ' bad' : ''}" data-id="${n.id}" transform="translate(${x},${y})">
      <rect width="${W}" height="${H}" rx="0"/>
      <text x="16" y="28" class="t1">${esc(n.title)}</text>
      <text x="16" y="47" class="t2">${esc(n.sub)}</text>
      ${n.lock ? `<g class="lock" transform="translate(${W - 18},${H / 2 + 6})">${lock}</g>` : ''}
    </g>`;
  }).join('');
  const es = edges.map((e, i) => `<path class="wf-edge" data-i="${i}" d="${e.d}"/>${e.label ? `<text class="wf-elabel" x="${e.label[1]}" y="${e.label[2]}">${e.label[0]}</text>` : ''}`).join('');
  $('wf-diagram').innerHTML = `<svg viewBox="${vb.join(' ')}" class="wf-svg ${wide ? 'wide' : 'narrow'}" preserveAspectRatio="xMidYMin meet">
    <defs><marker id="wf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" class="wf-arrowhead"/></marker></defs>
    <g class="edges">${es}</g><g class="nodes">${nodes}</g><circle class="wf-token" r="7" cx="0" cy="0" opacity="0"/></svg>`;
}

const ts = () => new Date().toTimeString().slice(0, 8);
function log(op, detail, status = '', cls = '') {
  const pre = $('wf-log');
  const idle = pre.querySelector('.wf-idle');
  if (idle) pre.textContent = '';
  const line = document.createElement('span');
  line.className = 'wf-line ' + cls;
  line.innerHTML = `<span class="wf-ts">${ts()}</span>  <span class="wf-op">${esc(op)}</span>  ${esc(detail)}${status ? `  <span class="wf-st">${esc(status)}</span>` : ''}`;
  pre.appendChild(line);
  pre.scrollTop = pre.scrollHeight;
}

function light(id, state) {
  const g = document.querySelector(`.wf-node[data-id="${id}"]`);
  if (g) { g.classList.remove('active', 'done', 'failed', 'skipped'); if (state) g.classList.add(state); }
}

function travel(i) {
  const path = document.querySelector(`.wf-edge[data-i="${i}"]`);
  const token = document.querySelector('.wf-token');
  path.classList.add('lit');
  if (reduceMotion()) return Promise.resolve();
  const len = path.getTotalLength();
  const dur = Math.max(380, len * 2.6);
  return new Promise(res => {
    const t0 = performance.now();
    const f = t => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const p = path.getPointAtLength(e * len);
      token.setAttribute('cx', p.x); token.setAttribute('cy', p.y); token.setAttribute('opacity', '1');
      if (k < 1) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
}

async function run() {
  if (running) return;
  running = true;
  const btn = $('wf-run');
  btn.disabled = true; btn.querySelector('span').textContent = 'RUNNING…';
  render();
  $('wf-log').textContent = '';
  const fail = $('wf-fail').checked;
  const pause = ms => sleep(reduceMotion() ? 0 : ms);

  light('req', 'active');
  log('form.submitted', '"Let customers freeze a card for a few days instead of blocking it"', 'received');
  await pause(500); light('req', 'done');
  await travel(0); light('jira', 'active');
  log('jira.createIssue', 'UC-108 Story "Temporary card freeze"', '201 Created');
  await pause(500); light('jira', 'done');
  await travel(1); light('llm', 'active');
  log('llm.draft', 'intents, phrasings DE/EN and test cases for UC-108', 'draft ready');
  await pause(500);
  log('review.gate', 'a product owner reviews the draft before it is merged', 'approved', 'muted');
  await pause(450); light('llm', 'done');
  await travel(2); light('test', 'active');
  log('tests.run', `running data/tests.json against engine.js${fail ? ' (injected failure in T17)' : ''}`);

  const { results, summary } = await runAll(d.tests.tests, {
    engine: d.engine, createMockApi,
    failId: fail ? 'T17' : null,
    mutateFail: exp => ({ ...exp, calls: { '/block': 0 } }),
  });
  const failed = results.filter(r => r.result === 'fail');
  const gaps = results.filter(r => r.result === 'gap');
  await pause(400);
  log('tests.result', `${summary.total} tests: ${summary.passed} passed, ${summary.gaps} known gaps, ${summary.failed} failed`, `${summary.ms.toFixed(0)} ms`, failed.length ? 'bad' : 'ok');
  log('tests.gate', `known gaps excluded from the gate: ${gaps.map(r => r.id).join(', ') || 'none'}`, '', 'muted');
  light('test', 'done');
  await travel(3); light('gate', 'active');
  await pause(450);

  if (!failed.length) {
    light('gate', 'done');
    log('gate', 'all gated tests passed', 'yes', 'ok');
    await travel(4); light('deploy', 'active');
    log('platform.deploy', 'use case card_block + UC-108 to staging', '200 OK');
    await pause(450); light('deploy', 'done');
    await travel(5); light('wiki', 'active');
    log('confluence.updatePage', '"Use case: Card block", test results attached', '200 OK');
    await pause(450); light('wiki', 'done');
    await travel(6); light('notify', 'active');
    log('chat.postMessage', '#cards-team: UC-108 is on staging, tests green', '200 OK');
    await pause(400); light('notify', 'done');
    light('bug', 'skipped');
  } else {
    light('gate', 'failed');
    log('gate', `failing: ${failed.map(r => r.id).join(', ')}`, 'no', 'bad');
    await travel(7); light('bug', 'active');
    log('jira.createIssue', `UC-109 Bug "Regression in ${failed.map(r => r.id).join(', ')}" linked to UC-108`, '201 Created', 'bad');
    await pause(400); light('bug', 'done');
    ['deploy', 'wiki', 'notify'].forEach(id => light(id, 'skipped'));
    log('workflow', 'stopped before deploy; nothing reached staging', '', 'muted');
  }
  const token = document.querySelector('.wf-token');
  if (token) token.setAttribute('opacity', '0');
  btn.disabled = false; btn.querySelector('span').textContent = 'RUN AGAIN';
  running = false;
}

async function checkRecording() {
  // Optional screen recording. assets/manifest.json names it when one has been added.
  try {
    const m = await fetch(new URL('../assets/manifest.json', import.meta.url)).then(r => (r.ok ? r.json() : null));
    if (!m || !m.recording) return;
    const url = new URL('../' + m.recording, import.meta.url);
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return;
    $('wf-recording').innerHTML = `<figure class="wf-rec"><video controls preload="none" playsinline ${m.poster ? `poster="${esc(m.poster)}"` : ''} src="${esc(m.recording)}"></video>
      <figcaption class="fine">Screen recording: building a workflow like this one</figcaption></figure>`;
  } catch { /* no recording */ }
}
