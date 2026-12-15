/* GATE EC Hub: applies the visitor's Appearance choices before the page draws (no flash of the wrong look),
   fades a background picture in over its tiny preview, and cross-fades when the look changes.
   bg:    grid (calm two-colour wash with a faint dot grid, default) | plain (the wash alone) |
          die (die-shot picture, always dark) | routing (routing picture, always light)
   mode:  auto (match the device) | light | dark      (pictures set their own mode)
   glass: clear | frosted
   fx:    auto | on | off   (light bending; auto = on for computers running Chrome or Edge) */
(function () {
  var d = document.documentElement, KEY = 'gatehub.look.v1', s = {};
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
  if (s.bg === 'auto') delete s.bg;                       // older setting: "match my device" is now under Mode
  var BGS = { plain: 1, grid: 1, die: 1, routing: 1 };
  var bg = function () { return BGS[s.bg] ? s.bg : 'grid'; };
  var picture = function () { return bg() === 'die' || bg() === 'routing'; };
  d.classList.add('js-wall');
  function apply() {
    var b = bg(), m = s.mode;
    d.setAttribute('data-bg', b);
    if (b === 'die' || (b !== 'routing' && m === 'dark')) d.setAttribute('data-theme', 'dark');
    else if (b === 'routing' || m === 'light') d.setAttribute('data-theme', 'light');
    else d.removeAttribute('data-theme');
    d.setAttribute('data-glass', s.glass === 'frosted' ? 'frosted' : 'clear');
    d.setAttribute('data-fx', s.fx === 'on' || s.fx === 'off' ? s.fx : 'auto');
  }
  function wallUrl() {   /* the same file the stylesheet picks */
    return 'assets/img/bg/' + bg() + (window.innerWidth <= 800 ? '-m' : '') + '.webp';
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
    if (!picture()) { w.classList.add('ready'); return; }
    var url = wallUrl(), cached = new Image();
    cached.src = url;
    if (cached.complete && cached.naturalWidth) { w.classList.add('ready', 'now'); requestAnimationFrame(function () { w.classList.remove('now'); }); return; }
    w.classList.remove('ready');
    load(url, function () { w.classList.add('ready'); });
  }
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', readyWall); else readyWall();

  function change() { apply(); readyWall(); window.dispatchEvent(new Event('gatehub-look')); }
  window.GateLook = {
    get: function () { return { bg: bg(), mode: s.mode || 'auto', glass: s.glass || 'clear', fx: s.fx || 'auto', picture: picture() }; },
    set: function (k, v) {
      if (s[k] === v || (k === 'mode' && picture())) return;
      s[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: still applies for this visit */ }
      var swap = function () {
        if (document.startViewTransition && !calm.matches) {
          d.classList.add('vt-look');
          var t = document.startViewTransition(change);
          t.finished.then(function () { d.classList.remove('vt-look'); }, function () { d.classList.remove('vt-look'); });
        } else change();
      };
      /* a picture is loaded first, so the cross-fade lands on the full picture, not its preview */
      if (k === 'bg' && picture()) load(wallUrl(), swap); else swap();
    }
  };
})();
