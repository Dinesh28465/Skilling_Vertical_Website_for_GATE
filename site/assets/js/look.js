/* GATE EC Hub: applies the visitor's Appearance choices before the page draws (no flash of the wrong look)
   and cross-fades when the look changes. The background itself is always the dot grid (style.css).
   mode:  auto (match the device) | light | dark
   glass: clear | frosted
   fx:    auto | on | off   (light bending; auto = on for computers running Chrome or Edge) */
(function () {
  var d = document.documentElement, KEY = 'gatehub.look.v1', s = {};
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
  if ('bg' in s) {   // older settings chose a background picture; only the dot grid is left
    if (!s.mode && s.bg === 'die') s.mode = 'dark';        // keep the light/dark that picture gave them
    if (!s.mode && s.bg === 'routing') s.mode = 'light';
    delete s.bg;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
  }
  function apply() {
    if (s.mode === 'dark' || s.mode === 'light') d.setAttribute('data-theme', s.mode);
    else d.removeAttribute('data-theme');
    d.setAttribute('data-glass', s.glass === 'frosted' ? 'frosted' : 'clear');
    d.setAttribute('data-fx', s.fx === 'on' || s.fx === 'off' ? s.fx : 'auto');
  }
  apply();

  function change() { apply(); window.dispatchEvent(new Event('gatehub-look')); }
  window.GateLook = {
    get: function () { return { mode: s.mode || 'auto', glass: s.glass || 'clear', fx: s.fx || 'auto' }; },
    set: function (k, v) {
      if (s[k] === v) return;
      s[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: still applies for this visit */ }
      if (document.startViewTransition && !calm.matches) {
        d.classList.add('vt-look');
        var t = document.startViewTransition(change);
        t.finished.then(function () { d.classList.remove('vt-look'); }, function () { d.classList.remove('vt-look'); });
      } else change();
    }
  };
})();
