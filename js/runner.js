// Runs data/tests.json against the engine and the mock API. Shared by the browser and Node.

const now = () => (globalThis.performance ? performance.now() : Date.now());

export function evaluate(expect, ctx) {
  const { state, calls, last } = ctx;
  const u = last ? last.understanding : null;
  const keys = last ? last.botMessages.map(m => m.key) : [];
  const checks = [];
  const add = (label, pass, actual) => checks.push({ label, pass: !!pass, actual });

  if (expect.intent) add(`intent ${expect.intent}`, u && u.intent === expect.intent, `intent ${u && u.intent} (${u && u.confidence})`);
  if (expect.notIntent) add(`intent is not ${expect.notIntent}`, u && u.intent !== expect.notIntent, `intent ${u && u.intent} (${u && u.confidence})`);
  if (expect.next) add(`next ${expect.next}`, u && u.next === expect.next, `next ${u && u.next}`);
  if (expect.entities) for (const [k, v] of Object.entries(expect.entities)) {
    add(`${k} ${v}`, u && u.entities[k] === v, `${k} ${(u && u.entities[k]) || 'none'}`);
  }
  if (expect.node) add(`state ${expect.node}`, state.node === expect.node, `state ${state.node}`);
  if (expect.reply) for (const k of expect.reply) add(`reply ${k}`, keys.includes(k), `reply ${keys.join(' + ') || 'none'}`);
  if (expect.replyContains) add(`reply mentions ${expect.replyContains}`, last.botMessages.some(m => m.text.includes(expect.replyContains)), last.botMessages.some(m => m.text.includes(expect.replyContains)) ? `mentions ${expect.replyContains}` : `no mention of ${expect.replyContains}`);
  if (expect.calls) for (const [suffix, n] of Object.entries(expect.calls)) {
    const c = calls.filter(r => r.path.endsWith(suffix)).length;
    add(`${suffix} called ${n}x`, c === n, `${suffix} ${c}x`);
  }
  if (expect.noApi) add('no API call', calls.length === 0, `${calls.length} API calls`);
  if (expect.slots) for (const [k, v] of Object.entries(expect.slots)) add(`${k} ${v}`, state.slots[k] === v, `${k} ${state.slots[k]}`);
  if (expect.verified !== undefined) add(`verified ${expect.verified}`, state.verified === expect.verified, `verified ${state.verified}`);
  if (expect.attemptsLeft !== undefined) add(`attemptsLeft ${expect.attemptsLeft}`, state.attemptsLeft === expect.attemptsLeft, `attemptsLeft ${state.attemptsLeft}`);
  if (expect.handover) {
    const h = state.handover || {};
    for (const k of ['reason', 'queue']) if (expect.handover[k]) add(`handover ${k} ${expect.handover[k]}`, h[k] === expect.handover[k], `handover ${k} ${h[k] || 'none'}`);
    if (expect.handover.summary) {
      const call = calls.find(r => r.path === '/handover');
      add('handover carries summary', call && call.request && call.request.summary && call.request.summary.lastCustomerMessages, call ? 'summary sent' : 'no handover call');
    }
  }
  if (expect.logMax) {
    add(`input logged at most ${expect.logMax} chars`, u && u.inputLogged.length <= expect.logMax && u.inputLength > expect.logMax, `logged ${u && u.inputLogged.length} of ${u && u.inputLength} chars`);
  }
  return checks;
}

function actualText(checks) {
  const seen = new Set();
  return checks.map(c => c.actual).filter(a => a && !seen.has(a) && seen.add(a)).join(', ');
}

/** Run one test in a fresh session. */
export async function runTest(test, { engine, createMockApi, mutate }) {
  const t0 = now();
  const api = createMockApi({ latencyScale: 0, inject: test.inject || {} });
  let state = engine.initialState(test.lang);
  const transcript = [{ from: 'bot', ...engine.greeting(state) }];
  const calls = [];
  let last = null;
  let error = null;
  try {
    for (const text of test.steps) {
      transcript.push({ from: 'user', text });
      const r = await engine.step(state, text, api);
      state = r.state;
      r.botMessages.forEach(m => transcript.push({ from: 'bot', ...m }));
      calls.push(...r.apiCalls);
      last = r;
    }
  } catch (e) {
    error = String(e && e.stack || e);
  }
  const expect = mutate ? mutate(test.expect) : test.expect;
  const checks = error ? [{ label: 'no error', pass: false, actual: error }] : evaluate(expect, { state, calls, last });
  const pass = checks.every(c => c.pass);
  const result = pass ? 'pass' : test.knownGap ? 'gap' : 'fail';
  return { id: test.id, test, result, pass, checks, actual: actualText(checks), transcript, calls, state, ms: now() - t0 };
}

export async function runAll(tests, deps, onResult) {
  const t0 = now();
  const results = [];
  for (const t of tests) {
    const mutate = deps.failId === t.id ? deps.mutateFail : null;
    const r = await runTest(t, { ...deps, mutate });
    results.push(r);
    onResult && onResult(r, results.length - 1);
  }
  const s = {
    total: results.length,
    passed: results.filter(r => r.result === 'pass').length,
    failed: results.filter(r => r.result === 'fail').length,
    gaps: results.filter(r => r.result === 'gap').length,
    ms: now() - t0,
  };
  return { results, summary: s };
}
