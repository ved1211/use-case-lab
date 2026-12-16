// Docs pages: simple in-page navigation.
export async function init() {
  const links = [...document.querySelectorAll('.docs-link')];
  const pages = [...document.querySelectorAll('.docs-page')];
  links.forEach(l => l.addEventListener('click', () => {
    links.forEach(x => x.removeAttribute('aria-current'));
    l.setAttribute('aria-current', 'page');
    pages.forEach(p => { p.hidden = p.id !== l.dataset.page; });
    if (window.matchMedia('(max-width:900px)').matches) document.getElementById(l.dataset.page).scrollIntoView({ block: 'start' });
  }));
}
