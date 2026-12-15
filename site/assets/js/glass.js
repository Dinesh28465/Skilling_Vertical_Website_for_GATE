/* GATE EC Hub: liquid glass.
   1. Refraction: small pieces of glass (menu bar, buttons, tiles, number boxes) bend the picture behind
      them at their edges and split it into red, green and blue, like real glass. Chrome and Edge only;
      other browsers keep frosted glass. Off by default on phones and slower computers.
   2. Liveliness: pieces you can press spring back, a soft light follows the pointer, and a flash of
      light starts where you touch.
   3. The Appearance controls in the footer (background, glass, light bending).
   Speed rules: nothing redraws on pointer move except one small light spot (moved by transform);
   distortion maps are shared between same-sized pieces, built only for pieces on screen, at half size for
   big ones, and either straight after a page is drawn (so it arrives bending) or in short idle slices. */
(() => {
  'use strict';
  const L = window.GateLook || { get: () => ({ bg: 'auto', glass: 'clear', fx: 'auto' }), set() {} };
  const ua = navigator.userAgent;
  const canRefract = /Chrome\//.test(ua) && !/Firefox\//.test(ua) && 'ResizeObserver' in window && 'IntersectionObserver' in window;
  const lowPower = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) < 4 ||
    (navigator.deviceMemory || 8) < 4 || !!(navigator.connection && navigator.connection.saveData) ||
    matchMedia('(prefers-reduced-transparency: reduce)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SLOW = 'gatehub.fx.slow';
  const slowHere = () => { try { return sessionStorage.getItem(SLOW) === '1'; } catch (e) { return false; } };
  const fxWanted = () => {
    const s = L.get();
    if (!canRefract || s.glass === 'frosted') return false;
    return s.fx === 'on' || (s.fx !== 'off' && !lowPower && !slowHere());
  };

  /* ======================================================================
     1. Refraction
     ====================================================================== */
  /* bezel: how far in from the edge the glass curves (px); scale: how strongly it bends;
     chroma: how far apart red and blue land (0.3 = blue bends 30% more than green, red 30% less) */
  const RULES = [
    ['.nav', { bezel: 22, scale: 50, chroma: .28 }],
    ['.hero-copy, .count', { bezel: 50, scale: 84, chroma: .24 }],
    ['.tile, .ext, .course, .pager a', { bezel: 34, scale: 70, chroma: .32 }],
    ['.stat', { bezel: 20, scale: 44, chroma: .34 }],
    ['.btn:not(.ghost), .search-btn, .account-btn', { bezel: 20, scale: 44, chroma: .36 }]
  ];
  const ALL = RULES.map(r => r[0]).join(', ');
  const NS = 'http://www.w3.org/2000/svg';
  let defs = null;
  const maps = new Map(), filters = new Map();

  function makeMap(w, h, r, bezel) {
    const key = [w, h, r, bezel].join('x');
    if (maps.has(key)) return maps.get(key);
    const q = w * h > 160000 ? 2 : 1, cw = Math.ceil(w / q), ch = Math.ceil(h / q);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d'), img = x.createImageData(cw, ch), d = img.data;
    const hw = w / 2, hh = h / 2;
    /* The lens is shaped by a rounder copy of the outline (corner radius at least the bezel), so the
       bending direction turns smoothly around each corner instead of creasing along the diagonal. */
    const rn = Math.min(Math.max(r, bezel), hw, hh);
    d.fill(128);
    for (let j = 0; j < ch; j++) {
      const py = (j + .5) * q - hh, ay = Math.abs(py), ny0 = ay - (hh - rn);
      for (let i = 0; i < cw; i++) {
        const k = (j * cw + i) * 4; d[k + 3] = 255;
        const px = (i + .5) * q - hw, ax = Math.abs(px), nx0 = ax - (hw - rn);
        if (nx0 < -bezel && ny0 < -bezel) continue;                   // flat middle: no bending
        const ux = Math.max(nx0, 0), uy = Math.max(ny0, 0), ul = Math.hypot(ux, uy);
        const dist = Math.max(0, -(ul + Math.min(Math.max(nx0, ny0), 0) - rn));   // distance in from the rounded edge
        if (dist >= bezel) continue;
        let nx, ny;                                                    // outward direction of the edge
        if (ul > 0) { nx = ux / ul * Math.sign(px); ny = uy / ul * Math.sign(py); }
        else if (nx0 > ny0) { nx = Math.sign(px); ny = 0; } else { nx = 0; ny = Math.sign(py); }
        const s = dist / bezel, m = Math.pow(1 - s, 2.2);              // smooth: bends most at the rim, no sudden stretch
        d[k] = 128 - nx * m * 127; d[k + 1] = 128 - ny * m * 127;     // look further inside near the rim: a convex edge
      }
    }
    x.putImageData(img, 0, 0);
    const url = c.toDataURL('image/png');
    maps.set(key, url);
    return url;
  }

  function filterId(w, h, r, o) {
    const key = [w, h, r, o.bezel, o.scale, o.chroma].join('_');
    if (filters.has(key)) return filters.get(key);
    if (!defs) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      defs = document.createElementNS(NS, 'defs'); svg.appendChild(defs); document.body.appendChild(svg);
    }
    const id = 'lg' + filters.size + '_' + Math.random().toString(36).slice(2, 6);
    const f = document.createElementNS(NS, 'filter');
    const pad = 40;
    [['id', id], ['x', -pad], ['y', -pad], ['width', w + 2 * pad], ['height', h + 2 * pad], ['filterUnits', 'userSpaceOnUse'],
      ['primitiveUnits', 'userSpaceOnUse'], ['color-interpolation-filters', 'sRGB']].forEach(([k, v]) => f.setAttribute(k, v));
    const S = o.scale, ca = o.chroma;
    const dm = (sc, res) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${sc}" xChannelSelector="R" yChannelSelector="G" result="${res}"/>`;
    const only = (inp, m, res) => `<feColorMatrix in="${inp}" type="matrix" values="${m}" result="${res}"/>`;
    /* red bends least and blue most, so the edges fringe into colour */
    f.innerHTML = `<feFlood flood-color="rgb(128,128,128)" result="flat"/>` +
      `<feImage href="${makeMap(w, h, r, o.bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="img"/>` +
      `<feComposite in="img" in2="flat" operator="over" result="map"/>` +
      dm(S * (1 - ca), 'dr') + only('dr', '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', 'r') +
      dm(S, 'dg') + only('dg', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', 'g') +
      dm(S * (1 + ca), 'db') + only('db', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0', 'b') +
      '<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/>';
    defs.appendChild(f);
    filters.set(key, id);
    return id;
  }

  let on = false;
  const tracked = new Set(), seen = new Set(), queue = new Set();
  const idle = window.requestIdleCallback || (f => setTimeout(() => f({ timeRemaining: () => 8 }), 40));
  let pumping = false;
  /* some browsers never report idle time, so each round always does up to ~10 ms of work */
  function pump(dl) {
    pumping = false;
    const t0 = performance.now();
    for (const el of queue) {
      if (performance.now() - t0 > 10 && !(dl && dl.timeRemaining() > 4)) break;
      queue.delete(el);
      if (on && el.isConnected) apply(el);
    }
    if (queue.size) kick(); else tidy();
  }
  const kick = () => { if (!pumping) { pumping = true; idle(pump, { timeout: 250 }); } };
  function ruleFor(el) { for (const [sel, o] of RULES) if (el.matches(sel)) return o; return null; }
  function apply(el) {
    const o = ruleFor(el);
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!o || w < 8 || h < 8 || getComputedStyle(el).display === 'none') return;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const bezel = Math.min(o.bezel, Math.min(w, h) / 2 - 1);
    const scale = Math.round(Math.min(o.scale, Math.min(w, h) * .62));
    const key = [w, h, Math.round(r), Math.round(bezel), scale].join();
    if (el.dataset.lgk === key && el.style.getPropertyValue('--lg-filter')) return;
    const id = filterId(w, h, Math.round(r), Object.assign({}, o, { bezel: Math.round(bezel), scale }));
    el.dataset.lgk = key; el.dataset.lgid = id;
    el.style.setProperty('--lg-filter', `url(#${id}) saturate(150%) brightness(1.03)`);
    el.style.setProperty('--lg-filter-soft', `blur(12px) url(#${id}) saturate(170%)`);
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) { seen.add(e.target); queue.add(e.target); } else seen.delete(e.target); });
    kick();
  }, { rootMargin: '250px' }) : null;
  let rt;
  const ro = 'ResizeObserver' in window ? new ResizeObserver(es => {
    es.forEach(e => { if (seen.has(e.target)) queue.add(e.target); });
    clearTimeout(rt); rt = setTimeout(kick, 160);
  }) : null;
  function scan() {
    for (const el of tracked) if (!el.isConnected) { tracked.delete(el); seen.delete(el); io.unobserve(el); ro.unobserve(el); }
    if (!on) return;
    const vh = window.innerHeight || 800;
    document.querySelectorAll(ALL).forEach(el => {
      if (tracked.has(el)) return;
      tracked.add(el); io.observe(el); ro.observe(el);
      /* queue what is on screen now, without waiting for the observer (it can lag in background tabs) */
      const r = el.getBoundingClientRect();
      if (r.bottom > -250 && r.top < vh + 250) { seen.add(el); queue.add(el); }
    });
    if (queue.size) kick();
  }
  function tidy() {   // drop filters no piece on the page uses any more
    if (filters.size < 50) return;
    const used = new Set([...tracked].map(el => el.dataset.lgid));
    for (const [k, id] of filters) if (!used.has(id)) { const f = document.getElementById(id); if (f) f.remove(); filters.delete(k); }
  }
  function setOn(v) {
    if (v === on) { if (on) scan(); return; }
    on = v;
    if (!on) {
      tracked.forEach(el => { el.style.removeProperty('--lg-filter'); el.style.removeProperty('--lg-filter-soft'); delete el.dataset.lgk; io.unobserve(el); ro.unobserve(el); });
      tracked.clear(); seen.clear(); queue.clear();
    } else scan();
  }
  function now() {
    if (!on) return;
    scan();
    const t0 = performance.now();
    for (const el of queue) {
      if (performance.now() - t0 > 40) break;
      queue.delete(el);
      if (el.isConnected) apply(el);
    }
    if (queue.size) kick();
  }
  window.GateGlass = { now };
  if (canRefract) {
    let mt;
    const mo = new MutationObserver(() => { clearTimeout(mt); mt = setTimeout(scan, 80); });
    const app = document.getElementById('app');
    if (app) mo.observe(app, { childList: true, subtree: true });
    setOn(fxWanted());
    now();   /* build the pieces on screen straight away rather than waiting for idle time */
  }

  /* ======================================================================
     2. Liveliness
     ====================================================================== */
  const HOSTS = '.btn, .tile, .ext, .course, .pager a, .seg button, .tabs a, .more-btn, .search-btn, .account-btn, ' +
    '.more-sheet a, a.chip, .topic-row, .toc a, .palette-results a, .brand, .item, .rep .btn';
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
  /* the menu bar frosts over once page text can scroll under it: one class change, nothing per frame */
  const bar = document.querySelector('.topbar');
  let under = null;
  /* Auto mode checks the first few seconds of scrolling once. If most frames are slow, bending is switched
     off for this visit (a single change, no flicker). Choosing On in Appearance always keeps it. */
  let lastScroll = 0, probe = null;
  function watch() {
    if (probe || !on || L.get().fx !== 'auto' || slowHere()) return;
    probe = { n: 0, slow: 0, t: performance.now() };
    const tick = t => {
      const dt = t - probe.t; probe.t = t;
      if (t - lastScroll < 150) { probe.n++; if (dt > 30) probe.slow++; }
      if (probe.n >= 45) {
        if (probe.slow / probe.n > .5) { try { sessionStorage.setItem(SLOW, '1'); } catch (e) { /* ignore */ } setOn(false); paint(); }
        return;
      }
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  const onScroll = () => {
    const v = window.scrollY > 24; if (v !== under && bar) { under = v; bar.classList.toggle('scrolled', v); }
    lastScroll = performance.now(); watch();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ======================================================================
     3. Appearance controls (footer)
     ====================================================================== */
  const box = document.getElementById('look');
  function paint() {
    if (!box) return;
    const s = L.get();
    box.querySelectorAll('[data-look]').forEach(b => {
      b.setAttribute('aria-pressed', String(s[b.dataset.look] === b.dataset.v));
      if (b.dataset.look === 'mode') { if (s.picture) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); }
    });
    const note = box.querySelector('#lookNote');
    if (note) note.textContent = s.picture ? `The ${s.bg === 'die' ? 'die shot is always dark' : 'routing picture is always light'}, so Mode is set by the picture.`
      : s.bg === 'plain' && canRefract && s.fx !== 'off' ? 'Tip: on a plain background the glass has little to bend. Choose Dot grid to see the light bending and colour split.'
      : !canRefract ? 'Light bending needs Chrome or Edge. This browser shows frosted glass with the same highlights.'
      : s.glass === 'frosted' ? 'Frosted glass is easiest to read. Light bending is paused while it is on.'
      : s.fx === 'auto' && (lowPower || slowHere()) ? 'Light bending is off on this device to keep scrolling smooth. Choose On to try it.' : '';
  }
  if (box) box.addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (b) L.set(b.dataset.look, b.dataset.v); });
  window.addEventListener('gatehub-look', () => { paint(); if (canRefract) setOn(fxWanted()); });
  paint();
})();
