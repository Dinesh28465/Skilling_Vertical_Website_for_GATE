/* GATE EC Hub: applies the visitor's Appearance choices before the page draws (no flash of the wrong look).
   bg:    auto (match the device's light/dark setting) | die (die shot, dark) | routing (routing, light)
   glass: clear | frosted
   fx:    auto | on | off   (light bending; auto = on for computers running Chrome or Edge) */
(function () {
  var d = document.documentElement, KEY = 'gatehub.look.v1', s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
  function apply() {
    if (s.bg === 'die') d.setAttribute('data-theme', 'dark');
    else if (s.bg === 'routing') d.setAttribute('data-theme', 'light');
    else d.removeAttribute('data-theme');
    d.setAttribute('data-glass', s.glass === 'frosted' ? 'frosted' : 'clear');
    d.setAttribute('data-fx', s.fx === 'on' || s.fx === 'off' ? s.fx : 'auto');
  }
  apply();
  window.GateLook = {
    get: function () { return { bg: s.bg || 'auto', glass: s.glass || 'clear', fx: s.fx || 'auto' }; },
    set: function (k, v) {
      s[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: still applies for this visit */ }
      apply();
      window.dispatchEvent(new Event('gatehub-look'));
    }
  };
})();
