/* GATE EC Hub: glass behaviour.
   1. Liveliness: pieces you can press spring back, a soft light follows the pointer, and a flash of
      light starts where you touch.
   2. The Appearance control in the footer (light or dark).
   3. Sliding pill in every row of options.  4. Glass dropdowns.
   The glass itself is frosted and drawn entirely in CSS (style.css). Nothing redraws on pointer move
   except one small light spot (moved by transform). */
(() => {
  'use strict';
  const L = window.GateLook || { get: () => ({ mode: 'auto' }), set() {} };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ======================================================================
     1. Liveliness
     ====================================================================== */
  const HOSTS = '.btn, .tile, .ext, .course, .pager a, .seg button, .tabs a, .more-btn, .search-btn, .account-btn, ' +
    '.more-sheet a, a.chip, .topic-row, .toc a, .palette-results a, .brand, .item, .rep .btn, .gsel';
  const BUZZ = '.seg button, .tabs a, .more-btn, .item, #doneBtn';
  function host(el) {
    const h = el && el.closest && el.closest(HOSTS);
    if (!h || h.disabled) return null;
    if (!h.classList.contains('fx-host')) {
      h.classList.add('fx-host');
      const s = document.createElement('span'); s.className = 'sheen'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<i></i>';
      h.prepend(s);
    }
    return h;
  }
  const spot = h => h.querySelector(':scope > .sheen > i');
  function flash(h, x, y) {
    const i = spot(h);
    if (!i || calm.matches || !i.animate) return;
    i.style.translate = `${x}px ${y}px`;
    i.animate([{ opacity: .95, scale: .3 }, { opacity: 0, scale: 1.8 }], { duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }
  let down = null;
  const release = () => { if (down) { down.classList.remove('down'); down = null; } };
  document.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const h = host(e.target);
    if (!h) return;
    const b = h.getBoundingClientRect(), w = b.width;
    h.style.setProperty('--press', w < 90 ? .9 : w < 220 ? .95 : w < 520 ? .975 : .988);
    h.classList.add('down'); down = h;
    flash(h, e.clientX - b.left, e.clientY - b.top);
    if (e.pointerType === 'touch' && navigator.vibrate && h.matches(BUZZ) && !calm.matches) { try { navigator.vibrate(8); } catch (err) { /* not allowed */ } }
  }, { passive: true });
  ['pointerup', 'pointercancel', 'dragstart'].forEach(t => document.addEventListener(t, release, { passive: true }));
  window.addEventListener('blur', release);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const h = host(document.activeElement);
    if (!h) return;
    flash(h, h.offsetWidth / 2, h.offsetHeight / 2);
  });
  /* the light under the pointer: one transform per frame, on one small element */
  let pend = null;
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (pend) { pend.e = e; return; }
    pend = { e };
    requestAnimationFrame(() => {
      const ev = pend.e; pend = null;
      const h = host(ev.target);
      if (!h) return;
      const i = spot(h), b = h.getBoundingClientRect();
      if (i) i.style.translate = `${ev.clientX - b.left}px ${ev.clientY - b.top}px`;
    });
  }, { passive: true });
  document.addEventListener('touchstart', () => {}, { passive: true });   // lets iOS show :active states

  /* ======================================================================
     2. Appearance control (footer)
     ====================================================================== */
  const box = document.getElementById('look');
  function paint() {
    if (box) box.querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', String(L.get()[b.dataset.look] === b.dataset.v)));
  }
  if (box) box.addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (b) L.set(b.dataset.look, b.dataset.v, e.clientX, e.clientY); });
  window.addEventListener('gatehub-look', paint);
  paint();

  /* ======================================================================
     3. Sliding pill in every row of options, like the tab bar
     ====================================================================== */
  const segRO = window.ResizeObserver ? new ResizeObserver(es => es.forEach(e => placeSeg(e.target, false))) : null;
  function placeSeg(seg, animate) {
    let lens = seg.querySelector(':scope > .seg-lens');
    if (!lens) {
      lens = document.createElement('span'); lens.className = 'seg-lens still'; lens.setAttribute('aria-hidden', 'true');
      seg.prepend(lens); seg.classList.add('lensed'); if (segRO) segRO.observe(seg);
      animate = false;
    }
    const on = seg.querySelector(':scope > button[aria-pressed="true"]');
    if (!on || !on.offsetWidth) { lens.style.opacity = 0; return; }
    if (!animate) lens.classList.add('still');
    Object.assign(lens.style, { left: on.offsetLeft + 'px', top: on.offsetTop + 'px', width: on.offsetWidth + 'px', height: on.offsetHeight + 'px', opacity: 1 });
    if (animate && lens._on !== on && !calm.matches) { lens.classList.remove('jelly'); void lens.offsetWidth; lens.classList.add('jelly'); }
    lens._on = on;
    if (!animate) requestAnimationFrame(() => lens.classList.remove('still'));
  }

  /* ======================================================================
     4. Glass dropdowns. Phones draw <select> with their own system picker,
        so each one gets a glass button and list. The <select> stays (hidden)
        and keeps the value, so code that reads .value or listens for 'change' still works.
     ====================================================================== */
  const CHEV = '<svg class="gsel-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let pop = null;
  function nameOf(sel) {
    if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label');
    const lab = sel.labels && sel.labels[0];
    return lab ? (lab.querySelector('span') || lab).textContent.trim() : '';
  }
  function enhance(sel) {
    sel.dataset.glass = '1';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'gsel'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const label = () => {
      const o = sel.options[sel.selectedIndex], t = o ? o.text : '';
      btn.innerHTML = `<span>${t.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';')}</span>${CHEV}`;
      btn.setAttribute('aria-label', (nameOf(sel) ? nameOf(sel) + ', ' : '') + t);
    };
    label();
    sel.addEventListener('change', label);
    btn.addEventListener('click', () => (pop && pop._btn === btn ? close(true) : open(sel, btn)));
    btn.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(sel, btn); } });
    sel.hidden = true;
    sel.after(btn);
  }
  function close(refocus) {
    if (!pop) return;
    const b = pop._btn; pop.remove(); pop = null;
    b.setAttribute('aria-expanded', 'false');
    if (refocus) b.focus();
  }
  function open(sel, btn) {
    close(false);
    pop = document.createElement('div');
    pop.className = 'gsel-pop'; pop.setAttribute('role', 'listbox'); pop.setAttribute('aria-label', nameOf(sel) || 'Options'); pop._btn = btn;
    [...sel.options].forEach((o, i) => {
      const d = document.createElement('div');
      d.setAttribute('role', 'option'); d.tabIndex = -1; d.dataset.i = i; d.textContent = o.text;
      d.setAttribute('aria-selected', String(i === sel.selectedIndex));
      pop.append(d);
    });
    document.body.append(pop);
    /* place it under the button, or above when there's more room there; keep clear of the phone tab bar */
    const r = btn.getBoundingClientRect(), tabs = document.querySelector('.tabs');
    const floor = tabs && getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().top - 8 : innerHeight - 8;
    const below = floor - r.bottom - 6, above = r.top - 14;
    const up = below < 220 && above > below;
    pop.style.minWidth = r.width + 'px';
    pop.style.maxHeight = Math.max(160, up ? above : below) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    if (up) { pop.style.bottom = (innerHeight - r.top + 6) + 'px'; pop.classList.add('up'); } else pop.style.top = (r.bottom + 6) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    const cur = pop.children[Math.max(0, sel.selectedIndex)];
    cur.focus(); cur.scrollIntoView({ block: 'nearest' });
    pop.addEventListener('click', e => { const d = e.target.closest('[role=option]'); if (d) pick(sel, +d.dataset.i); });
    pop.addEventListener('keydown', e => {
      const items = [...pop.children], i = items.indexOf(document.activeElement);
      const go = j => { const t = items[Math.max(0, Math.min(items.length - 1, j))]; t.focus(); t.scrollIntoView({ block: 'nearest' }); };
      if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i - 1);
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(items.length - 1);
      else if (e.key === 'Enter' || e.key === ' ') { if (i >= 0) pick(sel, i); }
      else if (e.key === 'Escape') close(true);
      else if (e.key === 'Tab') { close(true); return; }
      else return;
      e.preventDefault();
    });
  }
  function pick(sel, i) {
    const changed = sel.selectedIndex !== i;
    sel.selectedIndex = i;
    close(true);
    if (changed) { sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  document.addEventListener('pointerdown', e => { if (pop && !pop.contains(e.target) && !pop._btn.contains(e.target)) close(false); }, true);
  window.addEventListener('scroll', e => { if (pop && !(e.target instanceof Node && pop.contains(e.target))) close(false); }, true);
  window.addEventListener('resize', () => close(false));
  window.addEventListener('hashchange', () => close(false));

  /* new pages bring new rows of options and dropdowns: set them up as they appear */
  const fresh = new Set();
  function sweep() {
    document.querySelectorAll('select:not([data-glass])').forEach(enhance);
    document.querySelectorAll('.seg:not(.lensed)').forEach(seg => placeSeg(seg, false));
    fresh.forEach(seg => { if (seg.isConnected) placeSeg(seg, true); }); fresh.clear();
  }
  let swept = 0;
  new MutationObserver(ms => {
    for (const m of ms) if (m.type === 'attributes') { const seg = m.target.parentElement; if (seg && seg.classList.contains('lensed')) fresh.add(seg); }
    cancelAnimationFrame(swept); swept = requestAnimationFrame(sweep);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  sweep();
})();
