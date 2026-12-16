// Handover summary: runs the fraud test conversation through the engine and shows what the colleague receives.
import { loadData } from './data.js';
import { createMockApi } from './mockApi.js';
import { runAll } from './runner.js';
import { esc, jsonHtml } from './ui.js';

export async function init() {
  const d = await loadData();
  const t = d.tests.tests.find(x => x.category === 'Fraud');
  const { results } = await runAll([t], { engine: d.engine, createMockApi });
  const r = results[0];
  const call = r.calls.find(c => c.path === '/handover');
  const out = document.getElementById('handover-out');
  if (!call) { out.innerHTML = '<p class="empty-note">No handover in this run.</p>'; return; }
  const req = call.request || {};
  const res = call.response || {};
  out.innerHTML = `
    <div class="ho-meta"><div><span>From test</span>${esc(t.id)}</div><div><span>Queue</span>${esc(res.queue ?? req.queue ?? '-')}</div><div><span>Reason</span>${esc(req.reason ?? '-')}</div></div>
    <p class="lbl">Customer said</p><p>“${esc(t.steps[0])}”</p>
    <p class="lbl">POST /handover body</p><pre class="code">${jsonHtml(req)}</pre>
    <p class="fine mono">Date of birth and postcode are masked in every summary.</p>`;
}
