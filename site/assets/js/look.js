/* GATE EC Hub: applies the visitor's Appearance choices before the page draws (no flash of the wrong look),
   fades the full background in over its tiny preview, and cross-fades when the look changes.
   bg:    auto (match the device's light/dark setting) | die (die shot, dark) | routing (routing, light)
   glass: clear | frosted
   fx:    auto | on | off   (light bending; auto = on for computers running Chrome or Edge) */
(function () {
  var d = document.documentElement, KEY = 'gatehub.look.v1', s = {};
  var darkPref = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
  d.classList.add('js-wall');
  function apply() {
    if (s.bg === 'die') d.setAttribute('data-theme', 'dark');
    else if (s.bg === 'routing') d.setAttribute('data-theme', 'light');
    else d.removeAttribute('data-theme');
    d.setAttribute('data-glass', s.glass === 'frosted' ? 'frosted' : 'clear');
    d.setAttribute('data-fx', s.fx === 'on' || s.fx === 'off' ? s.fx : 'auto');
  }
  function wallUrl() {   /* the same file the stylesheet picks */
    var dark = s.bg === 'die' || (s.bg !== 'routing' && darkPref.matches);
    return 'assets/img/bg/' + (dark ? 'die' : 'routing') + (window.innerWidth <= 800 ? '-m' : '') + '.webp';
  }
  function load(url, done) {
    var img = new Image(), fired = false;
    var go = function () { if (!fired) { fired = true; done(img); } };
    img.onload = function () { if (img.decode) img.decode().then(go, go); else go(); };
    img.onerror = go;
    img.src = url;
    if (img.complete && img.naturalWidth) go();
    setTimeout(go, 2500);
  }
  function readyWall() {
    var w = document.querySelector('.wall');
    if (!w) return;
    var url = wallUrl(), cached = new Image();
    cached.src = url;
    if (cached.complete && cached.naturalWidth) { w.classList.add('ready', 'now'); requestAnimationFrame(function () { w.classList.remove('now'); }); return; }
    load(url, function () { w.classList.add('ready'); });
  }
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', readyWall); else readyWall();
  if (darkPref.addEventListener) darkPref.addEventListener('change', function () { if (!s.bg || s.bg === 'auto') readyWall(); });

  function change() { apply(); window.dispatchEvent(new Event('gatehub-look')); }
  window.GateLook = {
    get: function () { return { bg: s.bg || 'auto', glass: s.glass || 'clear', fx: s.fx || 'auto' }; },
    set: function (k, v) {
      if (s[k] === v) return;
      s[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: still applies for this visit */ }
      var swap = function () {
        if (document.startViewTransition && !calm.matches) {
          d.classList.add('vt-look');
          var t = document.startViewTransition(change);
          t.finished.then(function () { d.classList.remove('vt-look'); }, function () { d.classList.remove('vt-look'); });
        } else change();
      };
      /* a new background is loaded first, so the cross-fade lands on the full picture, not the preview */
      if (k === 'bg') load(wallUrl(), swap); else swap();
    }
  };
})();
