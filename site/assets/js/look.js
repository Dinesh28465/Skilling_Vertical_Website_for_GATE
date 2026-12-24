/* GATE EC Hub: applies the visitor's light/dark choice before the page draws (no flash of the wrong look).
   mode: auto (match the device) | light | dark
   Changing it spreads the new look out in a circle from where you tapped (View Transitions; a plain
   switch in browsers without them or with reduced motion). */
(function () {
  var d = document.documentElement, KEY = 'gatehub.look.v1', s = {};
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
  if ('bg' in s || 'glass' in s || 'fx' in s) {   // older settings: background pictures, clear glass, light bending are gone
    if (!s.mode && s.bg === 'die') s.mode = 'dark';        // keep the light/dark that a picture gave them
    if (!s.mode && s.bg === 'routing') s.mode = 'light';
    delete s.bg; delete s.glass; delete s.fx;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
  }
  function apply() {
    if (s.mode === 'dark' || s.mode === 'light') d.setAttribute('data-theme', s.mode);
    else d.removeAttribute('data-theme');
  }
  apply();

  function change() { apply(); window.dispatchEvent(new Event('gatehub-look')); }
  window.GateLook = {
    get: function () { return { mode: s.mode || 'auto' }; },
    isDark: function () { return d.getAttribute('data-theme') ? d.getAttribute('data-theme') === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; },
    set: function (k, v, x, y) {
      if (s[k] === v) return;
      var was = this.isDark();
      s[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: still applies for this visit */ }
      if (!document.startViewTransition || calm.matches) return change();
      if (x == null) { x = innerWidth / 2; y = innerHeight / 2; }
      d.classList.add('vt-look');
      var t = document.startViewTransition(change), self = this;
      t.ready.then(function () {
        if (self.isDark() === was) return;   /* nothing visible changes (e.g. Auto that matches the device) */
        var r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        d.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 700, easing: 'cubic-bezier(.6, 0, .3, 1)', pseudoElement: '::view-transition-new(root)' });
      }, function () {});
      t.finished.then(function () { d.classList.remove('vt-look'); }, function () { d.classList.remove('vt-look'); });
    }
  };
})();
