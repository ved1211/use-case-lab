// Loads the JSON data files once and builds a shared engine instance.
import { createEngine } from './engine.js';
import { ENDPOINTS } from './mockApi.js';

const base = new URL('../data/', import.meta.url);
const files = ['intents', 'flow', 'tests', 'tickets', 'board'];
let cache = null;

export function loadData() {
  if (!cache) {
    cache = Promise.all(files.map(f => fetch(new URL(f + '.json', base)).then(r => {
      if (!r.ok) throw new Error(`${f}.json: ${r.status}`);
      return r.json();
    }))).then(list => {
      const d = Object.fromEntries(files.map((f, i) => [f, list[i]]));
      d.endpoints = ENDPOINTS;
      d.engine = createEngine({ intents: d.intents, flow: d.flow });
      return d;
    });
  }
  return cache;
}
