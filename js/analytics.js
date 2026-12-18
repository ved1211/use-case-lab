// Google Analytics 4, loaded only after the visitor accepts. The choice is kept in localStorage.
const GA_ID = 'G-DKSPVKFF1K';
const KEY = 'ucl-consent-v1';
let loaded = false;

function getChoice() { try { return localStorage.getItem(KEY); } catch { return null; } }
function setChoice(v) { try { localStorage.setItem(KEY, v); } catch { /* storage unavailable */ } }

function load() {
  if (loaded) return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', {
    analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  });
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
}

export function track(name, params = {}) {
  if (loaded && window.gtag) window.gtag('event', name, params);
}

function banner() {
  if (document.getElementById('consent')) return;
  const el = document.createElement('div');
  el.id = 'consent';
  el.className = 'consent mono';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Analytics consent');
  el.innerHTML = `<p>Allow anonymous analytics? <span class="dimtxt">Google Analytics, no ads.</span></p>
    <div class="consent-btns"><button type="button" data-c="denied">DECLINE</button><button type="button" class="on" data-c="granted">ACCEPT</button></div>`;
  el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    setChoice(b.dataset.c);
    el.remove();
    if (b.dataset.c === 'granted') load();
    else if (loaded) {
      // Withdrawn after accepting: stop storage and remove GA cookies.
      window.gtag('consent', 'update', { analytics_storage: 'denied' });
      document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => n.startsWith('_ga'))
        .forEach(n => { document.cookie = `${n}=; Max-Age=0; path=/; domain=.${location.hostname}`; document.cookie = `${n}=; Max-Age=0; path=/`; });
    }
  }));
  document.body.appendChild(el);
}

const choice = getChoice();
if (choice === 'granted') load();
else if (choice !== 'denied') banner();
const settings = document.getElementById('consent-settings');
if (settings) settings.addEventListener('click', banner);

/* ---------- Events (read page events, no coupling to other modules) ---------- */
const form = document.getElementById('chat-form');
if (form) form.addEventListener('submit', () => track('chat_message', { lang: document.querySelector('.seg [aria-pressed="true"]')?.dataset.lang || '' }));
document.addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (chip) track('chat_chip', { label: chip.textContent.trim().slice(0, 40) });
  if (e.target.closest('#run-tests, #nav-run')) track('tests_run');
  if (e.target.closest('#wf-run')) track('workflow_run', { inject_failure: !!document.getElementById('wf-fail')?.checked });
  if (e.target.closest('#tk-repro, .tk-repro2')) track('ticket_reproduce', { ticket: document.getElementById('tk-id')?.textContent || '' });
});
window.addEventListener('ucl:view', e => track('drawer_open', { view: e.detail }));
