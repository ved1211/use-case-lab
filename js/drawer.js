// One reusable drawer. Views live in #store and move into the drawer when opened.
const $ = id => document.getElementById(id);
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const VIEWS = {
  inspector: { title: 'Behind the chat', module: 'demo' },
  trace: { title: 'Requirement trace', module: 'trace' },
  board: { title: 'Sprint board', module: 'board' },
  api: { title: 'API catalogue', module: 'board' },
  workflow: { title: 'Automated workflow', module: 'workflow' },
  handover: { title: 'Handover summary', module: 'handover' },
  wiki: { title: 'Wiki page', module: 'board' },
  steps: { title: 'How to add a use case' },
  rules: { title: 'Five rules for banking bots' },
  glossary: { title: 'Glossary' },
  tests: { title: 'All tests', module: 'tests' },
  testdetail: { title: 'Test', module: 'tests' },
  ticket: { title: 'Ticket investigation', module: 'tickets' },
};

const dw = $('dw'), body = $('dw-body'), back = $('dw-back'), bd = $('dw-backdrop');
let stack = [], opener = null, closeTimer = null;

function mount(id) {
  const store = $('store');
  [...body.children].forEach(c => store.appendChild(c));
  const v = $('view-' + id);
  body.appendChild(v);
  body.scrollTop = 0;
  $('dw-title').textContent = (VIEWS[id].dynTitle || VIEWS[id].title).toUpperCase();
  back.hidden = stack.length < 2;
}

export function isOpen() { return !dw.hidden; }

/** Open a view. push=true keeps the previous view for the back button. */
export async function open(id, { push = false, title } = {}) {
  const meta = VIEWS[id];
  if (!meta) return;
  meta.dynTitle = title || null;
  if (meta.module && window.UCL) await window.UCL.ensure(meta.module);
  clearTimeout(closeTimer);
  if (!isOpen()) {
    opener = document.activeElement;
    stack = [id];
    dw.hidden = false; bd.hidden = false;
    document.body.classList.add('dw-open');
    requestAnimationFrame(() => { dw.classList.add('open'); bd.classList.add('open'); });
    window.dispatchEvent(new CustomEvent('ucl:drawer', { detail: { open: true, id } }));
  } else if (push) {
    if (stack[stack.length - 1] !== id) stack.push(id);
  } else {
    stack = [id];
  }
  mount(id);
  window.dispatchEvent(new CustomEvent('ucl:view', { detail: id }));
  $('dw-close').focus({ preventScroll: true });
}

export function close(restore = true) {
  if (!isOpen()) return;
  dw.classList.remove('open'); bd.classList.remove('open');
  document.body.classList.remove('dw-open');
  closeTimer = setTimeout(() => {
    dw.hidden = true; bd.hidden = true;
    const store = $('store');
    [...body.children].forEach(c => store.appendChild(c));
  }, reduce() ? 0 : 450);
  window.dispatchEvent(new CustomEvent('ucl:drawer', { detail: { open: false } }));
  if (restore && opener && opener.isConnected) opener.focus({ preventScroll: true });
  stack = [];
}

back.addEventListener('click', () => {
  if (stack.length < 2) return;
  stack.pop();
  mount(stack[stack.length - 1]);
  $('dw-close').focus({ preventScroll: true });
});
$('dw-close').addEventListener('click', () => close());
bd.addEventListener('click', () => close());
document.addEventListener('keydown', e => {
  if (!isOpen()) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if (e.key === 'Tab') {
    const f = [...dw.querySelectorAll('button, summary, [href], input, [tabindex="0"]')]
      .filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!dw.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  }
});
