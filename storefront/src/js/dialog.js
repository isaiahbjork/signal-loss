// Modal drawer helper: focus trap, Escape, page lock, focus return.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"]), summary';
let open = null;

// Page lock that holds on iOS Safari too: the body is pinned in place (position: fixed at the current
// scroll offset), so wheel, trackpad and touch scrolling can't move the page behind a drawer, menu or modal.
// The drawer panels scroll on their own (overscroll-behavior: contain, data-lenis-prevent) and the
// scroll position comes back exactly on unlock.
let locks = 0;
let savedY = 0;
let pinned = null;
// the sticky header (or its Shopify section wrapper) would scroll away with a pinned body: hold it where it is
const stickyHeader = () => { for (let el = document.querySelector('[data-header]'); el && el !== document.body; el = el.parentElement) if (getComputedStyle(el).position === 'sticky') return el; return null; };
export function lockPage() {
  if (locks++) return;
  const de = document.documentElement;
  savedY = window.scrollY;
  const bar = window.innerWidth - de.clientWidth; // keep the layout from jumping when the scrollbar goes
  pinned = stickyHeader();
  const r = pinned?.getBoundingClientRect().top;
  de.classList.add('is-locked');
  de.style.scrollBehavior = 'auto';
  Object.assign(document.body.style, { position: 'fixed', top: `${-savedY}px`, left: '0', right: '0', width: '100%', paddingRight: bar ? `${bar}px` : '' });
  if (pinned) { pinned.style.position = 'relative'; pinned.style.top = '0px'; pinned.style.top = `${r - pinned.getBoundingClientRect().top}px`; }
  window.lenis?.stop?.();
}
export function unlockPage() {
  if (!locks || --locks) return;
  const de = document.documentElement;
  de.classList.remove('is-locked');
  Object.assign(document.body.style, { position: '', top: '', left: '', right: '', width: '', paddingRight: '' });
  if (pinned) { pinned.style.position = ''; pinned.style.top = ''; pinned = null; }
  window.scrollTo(0, savedY);
  de.style.scrollBehavior = '';
  window.lenis?.start?.();
}

export function openDialog(el, opener) {
  if (open) closeDialog(open, { refocus: false });
  el.hidden = false;
  el._opener = opener || document.activeElement;
  lockPage();
  const panel = el.querySelector('.drawer__panel');
  panel.setAttribute('data-lenis-prevent', '');
  (el.querySelector('[data-autofocus]') || panel).focus({ preventScroll: true });
  el._key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(el); }
    if (e.key === 'Tab') {
      const f = [...panel.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!panel.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; } // focus lost to a re-render
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', el._key); // document-level: Escape still works if a re-render drops focus
  open = el;
}
export function closeDialog(el, { refocus = true } = {}) {
  if (el.hidden) return;
  el.hidden = true;
  document.removeEventListener('keydown', el._key);
  unlockPage();
  if (refocus) el._opener?.focus?.({ preventScroll: true });
  open = null;
}
