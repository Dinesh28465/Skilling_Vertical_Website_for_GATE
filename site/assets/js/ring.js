/* GATE EC Hub: the ring of subject posters on the home page, drawn on the graphics card (WebGL 2).
   Each poster is one curved sheet of paper. Everything follows the scroll through a spring, so wheel
   steps and touch flicks both come out as one smooth movement:
       0 – .05  the headline fades; the posters wait round the edges of the screen, clear of it
     .05 – .34  one after another, the posters swoop in and settle into a ring, which then turns on its own
     .42 – .54  the ring slides to the side and leans over, and the subject list comes out
     .58 – .98  the arrow steps down the list; the ring stops and turns each subject to the front
   Light splits into colours (chromatic aberration) where a poster moves fast, near the screen's edges, and
   along one side of a loose sheet. Opening a subject: its poster flies out and grows to fill the screen while the
   others scatter, the page changes underneath, and the sheet rolls up like paper. Without WebGL 2 the page simply shows the headline and the list. */
(function () {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SIZES = {   /* poster width and height, ring radius, viewing distance (px); where the ring's middle sits down the stage */
    wide: { w: 164, h: 232, R: 290, P: 1100, y: .48, rad: 14 },
    mid: { w: 138, h: 196, R: 244, P: 1100, y: .48, rad: 12 },
    narrow: { w: 96, h: 136, R: 168, P: 800, y: .45, rad: 8 }
  };
  /* where each poster waits before you scroll: round the edges of the screen, clear of the headline.
     x and y are fractions of the stage from its middle, then depth (px), turn and lean (deg) */
  const SCATTER = {
    wide: [[-.3, -.5, 60, 14, -10], [-.05, -.55, -120, -20, 8], [.22, -.5, 100, 18, -6], [.46, -.25, 40, -16, 10], [.46, .22, 140, 24, -8],
      [.34, .52, -80, -12, 6], [.08, .55, 120, 20, -10], [-.22, .52, -40, -26, 12], [-.46, .18, 160, 16, -4], [-.46, -.3, -60, -10, 9]],
/* on a small screen posters overlap in the air: these depths match their places in the ring, so none swaps front and back */
    narrow: [[-.5, -.38, -10, 16, -10], [-.24, -.35, 26, -20, 8], [.02, -.41, 53, 22, -6], [.27, -.36, 60, -14, 12], [.52, -.4, 43, 26, -8],
      [-.52, .34, 10, -18, 6], [-.26, .36, -26, 24, -12], [0, .33, -53, -22, 10], [.25, .35, -60, 18, -6], [.5, .34, -43, -26, 8]]
  };
  const RAD = Math.PI / 180, SHUTTER = 1 / 60, MAX_SMEAR = 46;   /* px */
  const clamp01 = v => Math.min(1, Math.max(0, v)), soft = t => t * t * t * (t * (6 * t - 15) + 10);   /* starts and stops with no jolt */
  const norm = d => ((d + 180) % 360 + 360) % 360 - 180;

  /* ---------- shaders ---------- */
  const VERT = `#version 300 es
  layout(location=0) in vec4 a;             /* xy: place on the sheet (-1..1); zw: 1 on the see-through margin round it */
  uniform mat4 uM, uM0;                     /* the poster now, and one shutter-time ago */
  uniform vec3 uV, uV0;                     /* ring's middle on screen (px), viewing distance */
  uniform vec2 uHalf, uPad, uRes, uAxis;
  uniform vec2 uCurl, uHalf0;               /* curl now and before; size before */
  uniform vec4 uRoll, uRoll0;               /* rolling up: direction (xy), how far the roll has got, its radius (0: not rolling) */
  out vec2 vL, vVel; out vec3 vN;
  /* paper: flat in the middle, both ends curling up along uAxis; the margin carries on straight */
  vec3 sheet(vec2 p, float c, vec4 r, out vec3 n) {
    if (r.w > 0.) {
      float a = dot(p, r.xy) - r.z; n = vec3(0., 0., 1.);
      if (a <= 0.) return vec3(p, 0.);
      float R = r.w * (1. - .012 * min(a / r.w, 40.)), f = a / R;   /* each turn sits just inside the last */
      n = vec3(-r.xy * sin(f), cos(f));
      return vec3(p + r.xy * (R * sin(f) - a), r.w - R * cos(f));
    }
    float H = uHalf.y, s = dot(p, uAxis) / H, m = min(abs(s), 1.), e = abs(s) - m, g = 3. * c * m * m;
    n = normalize(vec3(-uAxis * g * sign(s), 1.));
    return vec3(p - uAxis * sign(s) * H * (.9 * c * c * m * m * m * m * m + .5 * g * g * e), H * (c * m * m * m + g * e));
  }
  vec3 see(vec3 w, vec3 v) { float f = (v.z - w.z) / v.z; return vec3(w.xy + v.xy * f, f); }
  void main() {
    vL = a.xy * uHalf + a.zw * uPad;
    vec3 n, n0;
    vec3 q = see((uM * vec4(sheet(vL, uCurl.x, uRoll, n), 1.)).xyz, uV), q0 = see((uM0 * vec4(sheet(a.xy * uHalf0 + a.zw * uPad, uCurl.y, uRoll0, n0), 1.)).xyz, uV0);
    vVel = q.xy / q.z - q0.xy / q0.z;
    vN = mat3(uM) * n;
    gl_Position = vec4((q.xy / uRes * 2. - q.z) * vec2(1., -1.), q.z * (.9 * q.z - .5), q.z);   /* depth: only the rolling sheet uses it */
  }`;
  const FRAG = `#version 300 es
  precision highp float;
  in vec2 vL, vVel; in vec3 vN;
  uniform sampler2D uTex;
  uniform vec2 uHalf, uRes, uDir;
  uniform vec3 uGround, uV;
  uniform float uRad, uPx, uHi, uWash, uAlpha, uLoose, uOpen;   /* uOpen: 0 a poster in the ring, 1 the opening sheet, 2 its shadow */
  uniform sampler2D uText;                  /* the opening sheet's lettering, kept in proportion while the paper changes shape */
  uniform vec2 uArt;                        /* half the size of the lettering's own A4 area */
  uniform vec4 uShade;
  out vec4 o;
  float edge(vec2 p) { vec2 q = abs(p) - uHalf + uRad; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uRad; }
  vec4 art(vec2 p, vec2 gx, vec2 gy, float aa) {
    float d = edge(p), rim = clamp((d + 1. + 2. * uHi) / aa + .5, 0., 1.) * (.16 + .66 * uHi);
    vec3 c = textureGrad(uTex, p / (2. * uHalf) + .5, gx, gy).rgb;
    if (uOpen > .5 && gl_FrontFacing) { vec2 k = uHalf / uArt; c = mix(c, vec3(1.), textureGrad(uText, p / (2. * uArt) + .5, gx * k, gy * k).a); }
    return vec4(mix(c, vec3(1.), rim), 1.) * clamp(.5 - d / aa, 0., 1.);
  }
  void main() {
    if (uOpen > 1.5) {   /* the shadow the roll throws on the page it uncovers */
      float w = uShade.w, a = dot(vL, uShade.xy) - uShade.z;
      o = vec4(0., 0., 0., .36 * smoothstep(-w, w * .6, a) * exp(-max(0., a - w * .6) / (w * 1.1))); return;
    }
    vec2 lx = dFdx(vL), ly = dFdy(vL), at = vec2(gl_FragCoord.x, uRes.y * uPx - gl_FragCoord.y) / uPx, q = at / uRes * 2. - 1.;
    vec3 n = normalize(vN);
    /* how far light smears at this point, in screen px: speed, then the lens near the screen's edges, then glancing sheets */
    float sp = length(vVel);
    vec2 s = vVel * max(0., sp - 1.6) / max(sp, .001) * 1.15;
    s += sign(q) * vec2(24., 18.) * smoothstep(vec2(.74, .82), vec2(1.06, 1.12), abs(q));
    s.x += clamp((at.x - uV.x) / 60., -1., 1.) * 9. * smoothstep(.6, .97, 1. - abs(n.z)) * (1. - uLoose);
    s *= min(1., ${MAX_SMEAR}. / max(length(s), .001));
    vec2 m = (lx * s.x - ly * s.y) * uPx;
    /* a loose sheet also blurs along one side */
    float side = smoothstep(.05, 1.1, dot(vL / uHalf, uDir));
    m += uDir * side * side * 20. * uLoose;
    m *= min(1., uHalf.x * 1.3 / max(length(m), .001));
    /* one screen pixel, measured along the paper and straight across its edge (they differ a lot on a slanted sheet) */
    float d0 = edge(vL), aa = max(.02, length(vec2(dFdx(d0), dFdy(d0)))), grain = max(length(lx), length(ly)), len = length(m);
    if (d0 > len * .5 + aa) discard;
    float flip = gl_FrontFacing ? 1. : -1.;   /* the back shows the poster too, the right way round */
    vec2 F = vec2(flip, 1.), p = vL * F, T = .5 / uHalf;
    m *= F; lx *= F; ly *= F;
    vec3 C, K;
    if (len < grain * .7) { vec4 c = art(p, lx * T, ly * T, aa); C = c.rgb; K = vec3(c.a); }
    else {
      const int N = 16;
      vec2 st = m / float(N), g = (lx + (dot(lx, st) < 0. ? -st : st)) * T;
      vec3 W = vec3(0.); C = K = W;
      for (int i = 0; i < N; i++) {          /* red, green and blue each blur round their own point along the smear */
        float x = (float(i) + .5) / float(N) * 2. - 1.;
        vec3 w = max(vec3(0.), 1. - abs(x - vec3(-.34, 0., .34)) / .66); w = w * w * (3. - 2. * w);
        vec4 c = art(p + m * .5 * x, g, ly * T, aa + len / float(N));
        C += c.rgb * w; K += c.a * w; W += w;
      }
      C /= W; K /= W;
    }
    C = min(C * clamp(1. + .4 * (dot(n * flip, vec3(-.28, -.42, .86)) - .73), .72, 1.1), K);   /* light from the top left shows the curl; .73 is a poster at the front of the ring */
    if (uOpen > .5) {
      C += K * (fract(sin(dot(floor(vL), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .06;   /* paper grain, equally fine whatever the sheet's size */
      if (!gl_FrontFacing) C = mix(vec3(.985, .955, .9), C / max(K, .001), .14) * K * clamp(.52 + .58 * abs(n.z) - .22 * n.y, .42, 1.04);   /* the back of the paper, rounded by the light */
      C = clamp(C, vec3(0.), K);
    } else if (!gl_FrontFacing) C = mix(C, uGround * K, .5 * uWash);
    /* one alpha has to serve three colours: cover as much as the widest one, and fill the others with the page's colour */
    float A = max(K.r, max(K.g, K.b));
    o = vec4(C + uGround * (A - K), A) * uAlpha;
  }`;

  /* ---------- graphics set-up ---------- */
  const canvas = document.createElement('canvas');
  canvas.className = 'ring-gl';
  let gl = null, prog = null, ready = false, U = {}, mesh = null, fine = null, blank = null, tex = [], artKey = '', queue = [], ground = [1, 1, 1];
  function setup() {
    /* only with a real graphics card: drawn by the processor instead, this would make the whole page crawl */
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');   /* browsers don't always own up to it, so check the driver's name too */
    if (/swiftshader|llvmpipe|softpipe|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) { gl = null; return false; }
    ready = false; prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    return true;
  }
  /* a sheet: a grid fine enough to curve, with one extra row and column all round for the smear to spill into */
  function grid(NX, NY) {
    const v = [], idx = [], vao = gl.createVertexArray();
    for (let j = 0; j < NY + 3; j++) for (let i = 0; i < NX + 3; i++) {
      const x = Math.min(NX, Math.max(0, i - 1)) / NX * 2 - 1, y = Math.min(NY, Math.max(0, j - 1)) / NY * 2 - 1;
      v.push(x, y, i === 0 ? -1 : i === NX + 2 ? 1 : 0, j === 0 ? -1 : j === NY + 2 ? 1 : 0);
      if (i && j) { const a = j * (NX + 3) + i; idx.push(a, a - 1, a - NX - 4, a, a - NX - 4, a - NX - 3); }
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    return { vao, n: idx.length };
  }
  /* the card compiles the shaders in the background; pick them up once they are done instead of making the page wait */
  function finish() {
    const bg = gl.getExtension('KHR_parallel_shader_compile');
    if (bg && !gl.getProgramParameter(prog, bg.COMPLETION_STATUS_KHR)) return;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) { console.warn('Ring: ' + (gl.getProgramInfoLog(prog) || 'shader failed')); gl = null; home.onFail(); }
      return;
    }
    gl.useProgram(prog);
    U = {};
    for (let i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(prog, i).name; U[n] = gl.getUniformLocation(prog, n); }
    mesh = grid(8, 22); fine = grid(56, 56);
    gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uText, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blank = gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.activeTexture(gl.TEXTURE0);
    gl.frontFace(gl.CW);   /* y runs down here, which turns the triangles round */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    tex = []; artKey = ''; ready = true; measure();
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; if (op) { const o = op; endOpen(); if (!o.covered) o.onCover(); } });   /* phones drop it when short of memory */
  canvas.addEventListener('webglcontextrestored', () => { if (setup()) wake(); });

  /* ---------- poster artwork, painted once per poster ---------- */
  const mix = (hex, to, k) => { const c = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), a = c(hex), b = c(to); return `rgb(${a.map((v, i) => Math.round(v * k + b[i] * (1 - k)))})`; };
  let noise = null;
  function grain() {   /* paper grain: a small tile of faint light and dark specks */
    if (noise) return noise;
    noise = document.createElement('canvas'); noise.width = noise.height = 180;
    const x = noise.getContext('2d'), im = x.createImageData(180, 180);
    for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.random() < .5 ? 0 : 255; im.data[i + 3] = Math.random() * 26; }
    x.putImageData(im, 0, 0);
    return noise;
  }
  function paint(d, H, compact, part) {   /* part: 'paper' or 'text' for just that; otherwise the whole poster */
    const c = document.createElement('canvas'), g = c.getContext('2d'), E = H / 14.5, W = Math.round(E * 10.25);   /* E: one em */
    c.width = W; c.height = H;
    const wash = (deg, stops) => {   /* a CSS linear-gradient */
      const s = Math.sin(deg * RAD), k = -Math.cos(deg * RAD), L = (Math.abs(W * s) + Math.abs(H * k)) / 2;
      const f = g.createLinearGradient(W / 2 - s * L, H / 2 - k * L, W / 2 + s * L, H / 2 + k * L);
      stops.forEach(([at, col]) => f.addColorStop(at, col)); g.fillStyle = f; g.fillRect(0, 0, W, H);
    };
    if (part !== 'text') {
    wash(165, [[0, d.a], [.55, d.b], [1, mix(d.b, '#14040a', .45)]]);
    wash(115, [[0, 'rgb(255 255 255 / .16)'], [.38, 'rgb(255 255 255 / 0)'], [.38, 'rgb(0 0 0 / 0)'], [1, 'rgb(0 0 0 / .1)']]);
    }
    if (part === 'paper') return c;
    if (!part) { g.save(); g.scale(E / 16, E / 16); g.fillStyle = g.createPattern(grain(), 'repeat'); g.fillRect(0, 0, W * 16 / E, H * 16 / E); g.restore(); }
    const css = getComputedStyle(document.documentElement), font = css.getPropertyValue('--font'), fontD = css.getPropertyValue('--font-d');
    /* one line of text in a box `lh` tall whose top is `top` (all in em) */
    const line = (t, x, top, size, lh, weight, fam, ls, col, right) => {
      g.font = `${weight} ${size * E}px ${fam}`; if ('letterSpacing' in g) g.letterSpacing = ls * size * E + 'px';
      const m = g.measureText(t), A = m.fontBoundingBoxAscent || .97 * size * E, D = m.fontBoundingBoxDescent || .24 * size * E;
      g.fillStyle = col; g.fillText(t, right ? x * E - m.width : x * E, top * E + (lh * E - A - D) / 2 + A);
    };
    const X = .875, bottom = 14.5 - .8, nm = compact ? 1.4 : 1.1875, gs = compact ? 3.2 : 3.125, meta = compact ? 0 : .5 + .975;
    line(d.no, X, X, .75, .75, 650, font, .06, '#fff');
    if (!compact) line(d.marks, 10.25 - X, X, .75, .75, 500, font, 0, '#fff', true);
    /* the name, broken where it has to be (a soft hyphen shows only at a break) */
    g.font = `700 ${nm * E}px ${fontD}`; if ('letterSpacing' in g) g.letterSpacing = -.02 * nm * E + 'px';
    const room = (10.25 - 2 * X) * E, whole = d.name.replace(/\u00ad/g, ''), lines = [];
    if (g.measureText(whole).width <= room) lines.push(whole);
    else for (const w of d.name.replace(/\u00ad/g, '\u00ad ').split(' ')) {
      const last = lines.length - 1, glue = last >= 0 && lines[last].endsWith('\u00ad') ? '' : ' ', next = last < 0 ? w : (lines[last] + glue + w);
      if (last >= 0 && g.measureText(next.replace(/\u00ad/g, '')).width <= room) lines[last] = next; else lines.push(w);
    }
    const lh = nm * 1.1, nameTop = bottom - meta - lines.length * lh;
    lines.forEach((t, i) => line(t.replace(/\u00ad$/, '-').replace(/\u00ad/g, ''), X, nameTop + i * lh, nm, lh, 700, fontD, -.02, '#fff'));
    if (!compact) line(d.meta, X, bottom - .975, .75, .975, 500, font, 0, 'rgb(255 255 255 / .86)');
    line(d.glyph, X, (X + .75 + nameTop - gs) / 2, gs, gs, 600, fontD, -.03, 'rgb(255 255 255 / .92)');
    return c;
  }
  function texture(img) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const x = gl.getExtension('EXT_texture_filter_anisotropic');
    if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }
  function upload(i) {
    if (tex[i]) gl.deleteTexture(tex[i]);
    tex[i] = texture(paint(home.posters[i], Math.min(1100, Math.max(480, Math.round(home.size.h * 1.5 * Math.min(2, devicePixelRatio || 1)))), home.narrow));
  }

  /* ---------- layout: read only when something changes size ---------- */
  let home = null, res = 0;   /* res: drawing pixels per CSS pixel; drops once if the device can't keep up */
  const ro = new ResizeObserver(() => { if (home && !op) { measure(); wake(); } });
  function measure() {
    const h = home, cr = canvas.getBoundingClientRect(), pr = h.pin.getBoundingClientRect();
    if (!cr.width || !gl || !ready) return;
    h.narrow = innerWidth <= 720;
    h.size = SIZES[h.narrow ? 'narrow' : innerWidth <= 1060 ? 'mid' : 'wide'];
    h.W = cr.width; h.H = cr.height;
    h.pw = h.flat ? cr.width : pr.width; h.ph = h.flat ? cr.height : pr.height;
    h.ax = h.flat ? h.W / 2 : pr.left - cr.left + h.pw / 2; h.ay = h.flat ? h.H * .5 : pr.top - cr.top + h.ph * h.size.y;
    if (!res) res = Math.min(2, devicePixelRatio || 1);
    const bw = Math.round(h.W * res), bh = Math.round(h.H * res);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    /* phones: the ring ends up below the list, sized to fit the space above the tab bar (84 px) */
    const ix = h.index, top = ix.offsetTop + ix.offsetHeight, bot = h.ph - 84, need = h.size.h * 1.35 + h.size.R * .5;
    h.side = h.narrow ? { x: .12 * h.pw, y: (top + bot) / 2 - h.ph * h.size.y, sc: Math.min(.9, (bot - top) / need) } : { x: .27 * h.pw, y: .02 * h.ph, sc: .9 };
    /* waiting places: if a poster would cover the headline (small screens), push it straight out until it clears */
    const S = h.size, it = h.intro, cw = S.w / 2 + 36, ch = S.h / 2 + 34;
    const L = it.offsetLeft - h.pw / 2, Rt = L + it.offsetWidth, T = it.offsetTop - h.ph * S.y, B = T + it.offsetHeight;
    h.wait = SCATTER[h.narrow ? 'narrow' : 'wide'].map(([sx, sy, sz, turn, lean]) => {
      let x = sx * h.pw, y = sy * h.ph; const f = S.P / (S.P - sz);
      const clear = (x > 0 ? x - cw >= Rt / f : x + cw <= L / f) || (y > 0 ? y - ch >= B / f : y + ch <= T / f);
      if (!clear) { const t = Math.min(x ? (x > 0 ? Rt / f + cw : L / f - cw) / x : Infinity, y ? (y > 0 ? B / f + ch : T / f - ch) / y : Infinity); x *= t; y *= t; }
      return { x, y, z: sz, turn, lean };
    });
    const key = `${h.narrow} ${S.h} ${Math.min(2, devicePixelRatio || 1)}`;
    if (key !== artKey) { artKey = key; queue = h.posters.map((_, i) => i); }
  }
  function readGround() {
    const m = /#([0-9a-f]{6})/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--ground'));
    if (m) ground = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
  }

  /* ---------- where every poster is, for a scroll position p and a ring angle ---------- */
  const flight = p => clamp01((p - .05) / .29), swirl = p => -130 * soft(clamp01((p - .05) / .45)), aside = p => soft(clamp01((p - .42) / .12));
  /* rotate a vector by the ring's lean (z, then x) */
  const lean = (k, x, y, z) => { const a = -(12 + 2 * k) * RAD, b = -7 * k * RAD, y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a); return [x * Math.cos(b) - y1 * Math.sin(b), x * Math.sin(b) + y1 * Math.cos(b), z1]; };
  function view(p) { const k = aside(p), h = home; return { k, x: h.ax + h.side.x * k, y: h.ay + h.side.y * k, sc: 1 + (h.side.sc - 1) * k }; }
  function pose(i, p, spin, v) {
    const S = home.size, w = home.wait[i % home.wait.length], al = flight(p), t = soft(clamp01((al - i * .032) / .712));
    const ang = i * 36 + spin * soft(al) + swirl(p);
    /* a poster bound for the back of the ring waits showing its back, so none has to spin right round on the way */
    const face = 180 * Math.round((i * 36 + swirl(.05 + .29 * (.4 + i * .032))) / 180) + w.turn, yaw = face + (ang - face) * t;
    /* path: one curve from the waiting place, round the outside of the ring, and in to its seat */
    const sn = Math.sin(ang * RAD), cs = Math.cos(ang * RAD), P2 = lean(v.k, sn * S.R, 0, cs * S.R), P1 = lean(v.k, sn * S.R * 1.9, w.y * .35, cs * S.R * 1.9);
    const c0 = (1 - t) * (1 - t), c1 = 2 * t * (1 - t), c2 = t * t, W = [w.x, w.y, w.z];
    const pos = W.map((q, j) => c0 * q + (c1 * P1[j] + c2 * P2[j]) * v.sc);
    /* in the air a sheet tips, rolls and curls, and settles flat */
    const air = Math.sin(Math.PI * t) ** 2, dir = i % 2 ? 1 : -1, tip = dir * (16 + i * 13 % 17) * air, roll = w.lean * (1 - t) - dir * 11 * air;
    return seat({ x: pos[0], y: pos[1], z: pos[2], sc: v.sc, rz: -7 * v.k, rx: -(12 + 2 * v.k) * t, yaw, tip, roll, curl: .11 - .065 * t + .17 * air * (dir > 0 ? 1 : -.7), loose: 1 - t * t * t });
  }
  /* a sheet's place and turns → its matrix */
  function seat(o) {
    o.m = new DOMMatrix().translateSelf(o.x, o.y, o.z).scaleSelf(o.sc, o.sc, o.sc).rotateSelf(0, 0, o.rz).rotateSelf(o.rx, 0, 0).rotateSelf(0, o.yaw, 0).rotateSelf(o.tip, 0, 0).rotateSelf(0, 0, o.roll);
    return o;
  }
  const axis = i => { const a = (i % 2 ? 1 : -1) * (.22 + i * 7 % 5 * .07); return [Math.sin(a), Math.cos(a)]; };
  /* a point on a curled poster, in canvas px (the same sums as the vertex shader) */
  function project(c, i, v, x, y) {
    const H = home.size.h / 2, [ux, uy] = axis(i), s = Math.max(-1, Math.min(1, (x * ux + y * uy) / H)), a = Math.abs(s), d = Math.sign(s) * H * .9 * c.curl ** 2 * a ** 5;
    const q = c.m.transformPoint({ x: x - ux * d, y: y - uy * d, z: H * c.curl * a ** 3 }), f = home.size.P / (home.size.P - q.z);
    return [v.x + q.x * f, v.y + q.y * f];
  }

  /* ---------- the loop: runs only while something is moving ---------- */
  let raf = 0, last = 0, slow = 0, steady = 0, mouse = null;
  function wake() { if (!raf && (home || op)) raf = requestAnimationFrame(frame); }
  /* a critically damped spring: follows its target smoothly and never overshoots or jolts, at any frame rate */
  const spring = (x, vel, to, w, dt) => { const d = x - to, c = vel + w * d, e = Math.exp(-w * dt); return [to + (d + c * dt) * e, (vel - w * c * dt) * e]; };
  function frame(now) {
    raf = 0;
    if (op) return openFrame(now);
    const h = home;
    if (!h || !h.stage.isConnected || !gl) { last = 0; return; }
    if (!ready) { finish(); if (gl) wake(); return; }
    if (!h.wait) { last = 0; return; }
    const dt = last ? Math.min(.05, (now - last) / 1000) : SHUTTER;
    const sr = h.stage.getBoundingClientRect(), pr = h.pin.getBoundingClientRect(), on = sr.bottom > 0;
    const to = h.flat ? .4 : clamp01((pr.top - sr.top) / ((sr.height - pr.height) || 1));
    let more = false;
    if (h.p == null || !on || h.flat) { h.p = to; h.vp = 0; if (h.flat) h.spin = -swirl(to); }
    else {
      [h.p, h.vp] = spring(h.p, h.vp, to, 10, dt);
      if (Math.abs(to - h.p) < 4e-5 && Math.abs(h.vp) < 4e-4) { h.p = to; h.vp = 0; } else more = true;
    }
    const p = h.p, listing = !h.flat && p > .56;
    if (!h.flat && p > .46) {   /* turn the chosen subject to the front (the first one already on the way to the side) */
      const goal = h.spin + norm(-Math.max(h.cur, 0) * 36 - swirl(1) - h.spin);
      [h.spin, h.vs] = spring(h.spin, h.vs, goal, 6, dt);
      if (Math.abs(goal - h.spin) < .02 && Math.abs(h.vs) < .2) { h.spin = goal; h.vs = 0; } else more = true;
    } else if (!h.flat) {   /* once formed, the ring keeps turning: once every 32 s */
      const goal = flight(p) === 1 ? -360 / 32 : 0;
      h.vs += (goal - h.vs) * (1 - Math.exp(-dt * 3)); h.spin += h.vs * dt;
      if (goal) { h.spin = norm(h.spin); more = true; } else if (Math.abs(h.vs) > .05) more = true; else h.vs = 0;
    }
    if (queue.length && h.fonts) { upload(queue.shift()); }
    if (queue.length) more = true;
    const over = h.flat || !mouse ? -1 : hit(mouse[0], mouse[1]);
    document.documentElement.style.cursor = over >= 0 && h.free ? 'pointer' : '';
    const near = (v, goal, rate) => { const n = v + (goal - v) * (1 - Math.exp(-dt * rate)); if (Math.abs(goal - n) < .004) return goal; more = true; return n; };
    h.posters.forEach((_, i) => {
      h.hi[i] = near(h.hi[i], (listing && i === h.cur) || (i === over && h.free) ? 1 : 0, 12);
      h.alpha[i] = near(h.alpha[i], tex[i] && !queue.includes(i) ? 1 : 0, 7);
    });
    if (on) draw(p);
    h.onFrame(p);
    /* shortcut: one check of the frame rate, one step down in sharpness; revisit if some phones still stutter */
    if (more && last && res > 1) { slow = slow * .95 + dt * .05; if (++steady > 45 && slow > 1 / 42) { res = Math.max(1, res * .7); steady = 0; slow = 0; measure(); } }
    if (more && on) { last = now; wake(); } else { last = 0; steady = 0; }
  }
  function begin(W, H) {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uPx, canvas.width / W); gl.uniform3fv(U.uGround, ground); gl.uniform1f(U.uOpen, 0);
    gl.uniform4f(U.uRoll, 0, 0, 0, 0); gl.uniform4f(U.uRoll0, 0, 0, 0, 0);
    gl.bindVertexArray(mesh.vao);
  }
  const eye = (v, v0) => { const P = home.size.P; gl.uniform3f(U.uV, v.x, v.y, P); gl.uniform3f(U.uV0, v0.x, v0.y, P); };
  /* corners now and before → outline on screen and speed */
  function outline(c, v, v0) {
    const w = home.size.w / 2, h = home.size.h / 2, at = [[-w, -h], [w, -h], [w, h], [-w, h]];
    c.quad = at.map(([x, y]) => project(c, c.i, v, x, y));
    c.speed = Math.max(...at.map(([x, y], j) => { const q = project(c.before, c.i, v0, x, y); return Math.hypot(c.quad[j][0] - q[0], c.quad[j][1] - q[1]); }));
    return c;
  }
  function drawPoster(c, alpha, hi, loose) {
    const S = home.size, q = c.quad, i = c.i;
    if (alpha < .004 || !tex[i]) return;
    /* margin for the smear: wider on a sheet seen edge-on, where a little on screen is a lot along the paper */
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), sm = Math.min(MAX_SMEAR, c.speed * 1.15 + 30) / 2;
    const px = Math.min(S.w * .7, sm * S.w / Math.max(4, Math.min(len(q[0], q[1]), len(q[3], q[2]))) + 12), py = Math.min(S.h * .5, sm * S.h / Math.max(8, Math.min(len(q[0], q[3]), len(q[1], q[2]))) + 12);
    gl.uniformMatrix4fv(U.uM, false, c.m.toFloat32Array()); gl.uniformMatrix4fv(U.uM0, false, c.before.m.toFloat32Array());
    gl.uniform2f(U.uPad, px, py); gl.uniform2f(U.uCurl, c.curl, c.before.curl); gl.uniform2fv(U.uAxis, axis(i)); dirOf(i);
    gl.uniform1f(U.uHi, hi); gl.uniform1f(U.uAlpha, alpha); gl.uniform1f(U.uLoose, loose);
    gl.bindTexture(gl.TEXTURE_2D, tex[i]);
    gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
  }
  const dirOf = i => { const d = (i * 137.5 + 20) * RAD; gl.uniform2f(U.uDir, Math.cos(d), Math.sin(d)); };
  function sizes(hw, hh, hw0, hh0, rad) { gl.uniform2f(U.uHalf, hw, hh); gl.uniform2f(U.uHalf0, hw0, hh0); gl.uniform1f(U.uRad, rad); }
  function draw(p) {
    const h = home, S = h.size, v = view(p), p0 = p - h.vp * SHUTTER, s0 = h.spin - h.vs * SHUTTER, v0 = view(p0);
    begin(h.W, h.H); eye(v, v0); sizes(S.w / 2, S.h / 2, S.w / 2, S.h / 2, S.rad); gl.uniform1f(U.uWash, soft(clamp01((p - .24) / .1)));
    h.cards = h.posters.map((_, i) => {
      const c = pose(i, p, h.spin, v);
      c.i = i; c.before = pose(i, p0, s0, v0);
      c.z = Math.cos((i * 36 + swirl(Math.max(p, .34)) + h.spin) * RAD);   /* layered by seat in the ring, also in the air, so two posters never swap front and back mid-flight */
      return outline(c, v, v0);
    }).sort((a, b) => a.z - b.z);   /* far ones first */
    for (const c of h.cards) drawPoster(c, h.alpha[c.i], h.hi[c.i], h.flat ? 0 : c.loose);
  }

  /* ---------- opening a subject ---------- */
  const FLY = 820, COVER = .88 * FLY, ROLL = 920;   /* ms; from COVER on the sheet hides the whole window */
  let op = null;
  function open(i, onCover) {
    if (op) return true;   /* one at a time: more clicks while a poster opens are ignored */
    if (!gl || !ready || !home || !home.cards || !tex[i] || home.flat) return false;
    op = { i, h: home, onCover, T: 0, R: 0, wait: 0, covered: false, last: 0 };
    home.stage.classList.add('leaving'); document.documentElement.style.cursor = '';
    wake();
    return true;
  }
  function endOpen() {
    const o = op; op = null;
    if (!o) return;
    if (gl) [o.paper, o.text].forEach(t => t && gl.deleteTexture(t));
    if (gl && ready) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blank); gl.activeTexture(gl.TEXTURE0); }
    canvas.classList.remove('over'); canvas.remove();
    if (home === o.h) home = null;
  }
  /* the sheet at a moment of its flight: on from its place in the ring, to flat and square over the whole window */
  function flying(o, T) {
    const u = clamp01(T / FLY), S = o.h.size, a = o.from, e = soft(u), e1 = soft(clamp01(u / .85)), e2 = soft(clamp01((u - .22) / .78)), hump = Math.sin(Math.PI * u) ** 2;
    const mix = (x, y) => x + (y - x) * e, k = 1 + (o.fit - 1) * e1, v = { x: mix(o.v.x, o.W / 2), y: mix(o.v.y, o.H / 2) };
    const c = seat({ x: mix(o.v.x + a.x, o.W / 2) - v.x, y: mix(o.v.y + a.y, o.H / 2) - v.y, z: mix(a.z, 0) + 110 * hump, sc: mix(a.sc, 1), rz: a.rz * (1 - e), rx: a.rx * (1 - e), yaw: norm(a.yaw) * (1 - e),
      tip: a.tip * (1 - e) - 16 * hump, roll: a.roll * (1 - e) + 6 * hump, curl: a.curl * (1 - e) + .1 * hump });
    c.v = v; c.k = k; c.e = e;
    c.hw = S.w / 2 * k + (o.W * .53 - S.w / 2 * o.fit) * e2; c.hh = S.h / 2 * k + (o.H * .53 - S.h / 2 * o.fit) * e2;   /* a little past the window's edges */
    c.rad = S.rad * k * (1 - e2); c.loose = .7 * hump;
    return c;
  }
  /* the roll: from past the bottom right corner to past the top left one */
  function rolling(o, R) {
    const w = clamp01(R / ROLL), e = w * w * (3 - 2 * w), d = [.36, .933], far = o.W * .53 * d[0] + o.H * .53 * d[1], r = Math.max(56, Math.min(130, o.H * .13));
    return [d[0], d[1], far - (2 * far + r * 1.6) * e, r];
  }
  function openFrame(now) {
    const o = op, h = o.h, S = h.size, dt = o.last ? Math.min(34, now - o.last) : 0;   /* a slow frame delays the film a little instead of skipping part of it */
    if (!o.last) {
      /* carry on from exactly what is on screen, now drawn over the whole window */
      const r = canvas.getBoundingClientRect(), v = view(h.p);
      o.others = h.cards.filter(c => c.i !== o.i); o.from = h.cards.find(c => c.i === o.i); o.v = { x: v.x + r.left, y: v.y + r.top };
      canvas.classList.add('over'); document.body.append(canvas);
      const b = canvas.getBoundingClientRect(); o.W = b.width; o.H = b.height; canvas.width = Math.round(o.W * res); canvas.height = Math.round(o.H * res);
      o.fit = Math.min(o.W / S.w, o.H / S.h);
      const d = h.posters[o.i]; o.paper = texture(paint(d, 512, h.narrow, 'paper')); o.text = texture(paint(d, Math.min(2048, Math.round(S.h * o.fit * res)), h.narrow, 'text'));
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, o.text); gl.activeTexture(gl.TEXTURE0);
    }
    o.last = now;
    o.T = Math.min(FLY, o.T + dt);
    if (o.T >= COVER && !o.covered) { o.covered = true; o.onCover(); }   /* change the page underneath */
    else if (o.covered && o.wait < 3) o.wait++;                          /* give it a moment to draw */
    else if (o.covered) o.R += dt;                                       /* the roll starts as the sheet settles, so nothing ever stands still */
    if (o.R >= ROLL) return endOpen();
    const c = flying(o, o.T), b = flying(o, o.T - 1000 * SHUTTER), roll = o.R > 0;
    begin(o.W, o.H);
    if (!roll && c.e < .97) {   /* the others scatter back to the screen's edges */
      eye(o.v, o.v); sizes(S.w / 2, S.h / 2, S.w / 2, S.h / 2, S.rad); gl.uniform1f(U.uWash, 1);
      const off = (q, T) => { const e = soft(clamp01(T / FLY / .9)), w = h.wait[q.i], f = q.i % 2 ? 1 : -1; return seat({ ...q, x: q.x + (w.x * 1.9 - q.x) * e, y: q.y + (w.y * 1.9 - q.y) * e, z: q.z + (w.z - q.z) * e, yaw: q.yaw + 50 * f * e, tip: q.tip + 24 * f * e, curl: q.curl + .12 * e }); };
      for (const q of o.others) { const n = off(q, o.T); n.before = off(q, o.T - 1000 * SHUTTER); outline(n, o.v, o.v); drawPoster(n, h.alpha[q.i] * (1 - soft(clamp01((c.e - .45) / .5))), h.hi[q.i] * (1 - c.e), c.e); }
    }
    gl.bindVertexArray(fine.vao); gl.uniform1f(U.uAlpha, 1); eye(c.v, b.v); sizes(c.hw, c.hh, b.hw, b.hh, c.rad);
    gl.uniformMatrix4fv(U.uM, false, c.m.toFloat32Array()); gl.uniformMatrix4fv(U.uM0, false, b.m.toFloat32Array());
    gl.uniform2f(U.uPad, roll ? 30 : 90, roll ? 30 : 90); gl.uniform2f(U.uCurl, c.curl, b.curl); gl.uniform2fv(U.uAxis, axis(o.i)); dirOf(o.i);
    if (roll) {
      const r1 = rolling(o, o.R), r0 = rolling(o, o.R - 1000 * SHUTTER);
      gl.uniform1f(U.uOpen, 2); gl.uniform4fv(U.uShade, r1); gl.drawElements(gl.TRIANGLES, fine.n, gl.UNSIGNED_SHORT, 0);
      gl.uniform4fv(U.uRoll, r1); gl.uniform4fv(U.uRoll0, r0); gl.enable(gl.DEPTH_TEST);
    }
    gl.uniform1f(U.uOpen, 1); gl.uniform2f(U.uArt, S.w / 2 * c.k, S.h / 2 * c.k); gl.uniform1f(U.uHi, h.hi[o.i] * (1 - c.e)); gl.uniform1f(U.uLoose, c.loose);
    gl.bindTexture(gl.TEXTURE_2D, o.paper); gl.drawElements(gl.TRIANGLES, fine.n, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.DEPTH_TEST);
    raf = requestAnimationFrame(frame);
  }

  /* ---------- pointing at posters ---------- */
  function hit(x, y) {   /* client px → poster number, nearest first; -1 if none */
    if (!home || !home.cards) return -1;
    const r = canvas.getBoundingClientRect(); x -= r.left; y -= r.top;
    for (let n = home.cards.length; n--;) {
      const q = home.cards[n].quad; let a = 0, b = 0;
      q.forEach((s, j) => { const e = q[(j + 1) % 4]; (e[0] - s[0]) * (y - s[1]) - (e[1] - s[1]) * (x - s[0]) > 0 ? a++ : b++; });
      if ((!a || !b) && home.alpha[home.cards[n].i] > .5) return home.cards[n].i;
    }
    return -1;
  }
  const onPage = e => home && home.stage.isConnected && gl && !e.target.closest?.('a, button, input, select, textarea, dialog, .topbar, .tabs, .glass');
  addEventListener('pointermove', e => {
    if (!home || !home.stage.isConnected || e.pointerType !== 'mouse') return;
    mouse = [e.clientX, e.clientY]; home.free = onPage(e); wake();
  }, { passive: true });
  addEventListener('click', e => { if (!onPage(e) || e.button) return; const i = hit(e.clientX, e.clientY); if (i >= 0) home.onPick(i, e); });
  addEventListener('gatehub-look', () => { readGround(); wake(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readGround(); wake(); });

  window.GateRing = {
    /* put the ring into a freshly drawn home page; false if this browser can't draw it */
    attach(o) {
      if (op) endOpen();
      if (!gl && !setup()) return false;
      const n = o.posters.length, zero = () => Array(n).fill(0), old = home;
      home = { ...o, p: null, vp: 0, spin: 0, vs: 0, cur: 0, hi: zero(), alpha: zero(), free: false, fonts: !!(old && old.fonts) };
      o.orbit.append(canvas);
      ro.disconnect(); [o.orbit, o.pin, o.intro, o.index].forEach(el => ro.observe(el));
      readGround(); measure(); wake();
      if (!home.fonts) {   /* paint only once the lettering has arrived */
        const css = getComputedStyle(document.documentElement).getPropertyValue('--font-d'), all = o.posters.map(d => d.glyph + d.name + d.meta + d.marks + d.no).join('');
        const go = () => { if (home && !home.fonts) { home.fonts = true; wake(); } };
        Promise.all([500, 600, 700].map(w => document.fonts.load(`${w} 20px ${css}`, all))).then(go, go); setTimeout(go, 2500);
      }
      return true;
    },
    detach() { if (!op) home = null; document.documentElement.style.cursor = ''; },
    wake,
    /* opening a subject: false if it can't be animated; onCover is called once the sheet hides the page */
    open,
    select(i) { if (home) { home.cur = i; wake(); } },
    /* a poster's outline on screen (client px): corners from the top left, clockwise */
    quad(i) { const c = home && home.cards && home.cards.find(c => c.i === i), r = canvas.getBoundingClientRect(); return c ? c.quad.map(q => [q[0] + r.left, q[1] + r.top]) : null; }
  };
})();
