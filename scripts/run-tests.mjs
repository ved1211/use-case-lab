// Runs data/tests.json headless: node scripts/run-tests.mjs
import { readFileSync } from 'node:fs';
import { createEngine } from '../js/engine.js';
import { createMockApi } from '../js/mockApi.js';
import { runAll } from '../js/runner.js';

const read = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const engine = createEngine({ intents: read('intents.json'), flow: read('flow.json') });
const { tests } = read('tests.json');

const mark = { pass: 'PASS', fail: 'FAIL', gap: 'GAP ' };
const { results, summary } = await runAll(tests, { engine, createMockApi }, r => {
  const line = `${mark[r.result]}  ${r.id}  ${r.test.category.padEnd(15)} ${r.test.lang}  ${r.actual}`;
  console.log(line);
  if (r.result === 'fail') r.checks.filter(c => !c.pass).forEach(c => console.log(`        expected ${c.label}, got ${c.actual}`));
});

console.log(`\n${summary.total} tests: ${summary.passed} passed, ${summary.gaps} known gaps, ${summary.failed} failed (${Math.round(summary.ms)} ms)`);
process.exit(summary.failed > 0 ? 1 : 0);
