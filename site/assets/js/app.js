/* GATE EC Hub — single-page app: subject library, planner, resource directory. */
(() => {
  'use strict';
  const M = window.GATE_MANIFEST || [];
  const SITE = window.SITE || {};
  const app = document.getElementById('app');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }

  /* ---------- subject index ---------- */
  const HUE = {   /* warm family to match the burgundy and ivory tint */
    aptitude: ['#e0a458', '#b86e1e'], maths: ['#9b4d7a', '#6b2350'], networks: ['#b3303c', '#790b13'],
    signals: ['#d0704a', '#9c4022'], edc: ['#e07a86', '#b0404f'], analog: ['#a8705a', '#764534'],
    digital: ['#8c2f4a', '#5a1529'], control: ['#c8865a', '#955530'], comm: ['#d9b35a', '#a8801f'], emft: ['#d9453f', '#a3121d']
  };
  const SUB = {};
  M.forEach((s, si) => {
    SUB[s.id] = s; s.topics = []; s.idx = si;
    s.chapters.forEach((ch, ci) => ch.topics.forEach(t => { t.ch = ch.title; t.ci = ci; t.sid = s.id; s.topics.push(t); }));
  });
  const study = s => s.topics.filter(t => !t.ref);
  const glyph = (s, cls = '') => { const h = HUE[s.id] || ['#8aa', '#577']; return `<span class="glyph ${cls}" style="background:linear-gradient(145deg,${h[0]},${h[1]})" aria-hidden="true">${esc(s.glyph)}</span>`; };
  const linkCount = s => Object.values(s.links || {}).reduce((a, b) => a + b, 0);
  const nLinks = (n, w = 'link') => `${n} ${w}${n === 1 ? '' : 's'}`;
  const chars = (t, start = 0) => { let n = start; return t.split(' ').map(w => `<span class="w">${[...w].map(c => `<span class="ch" style="--n:${n++}">${esc(c)}</span>`).join('')}</span>`).join(' '); };
  const fmtH = h => h < 1 ? `${Math.round(h * 60)} min` : `${Math.round(h * 10) / 10} h`;
  const tHref = (sid, tid) => `#t-${sid}--${tid}`;

  /* ---------- storage (one viewer, one browser) ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };
  let done = store.get('gatehub.done.v1', {});
  const isDone = (s, t) => !!done[s + '/' + t];
  function setDone(s, t, v) { if (v) done[s + '/' + t] = 1; else delete done[s + '/' + t]; store.set('gatehub.done.v1', done); localChanged(); }
  function savePlan(p) { store.set('gatehub.plan.v1', p); store.set('gatehub.planAt', Date.now()); localChanged(); }
  const subjectProgress = s => { const ts = study(s); const d = ts.filter(t => isDone(s.id, t.id)).length; return { d, n: ts.length, p: ts.length ? d / ts.length : 0 }; };

  /* ---------- dates ---------- */
  const parseDay = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const dayStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const fmtD = (d, y) => d.toLocaleDateString('en-IN', y ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  const daysTo = s => Math.ceil((parseDay(s) - today()) / 864e5);

  /* ---------- lazy data ---------- */
  const loading = {};
  /* every deploy stamps a version on the files (see pages.yml), so browsers never mix old and new ones */
  const AV = ((document.querySelector('meta[name=asset-version]') || {}).content || '').replace('__V__', '');
  const ver = src => AV ? `${src}${src.includes('?') ? '&' : '?'}v=${AV}` : src;
  const loadScript = src => new Promise((res, rej) => { const el = document.createElement('script'); el.src = ver(src); el.onload = res; el.onerror = rej; document.head.appendChild(el); });
  function loadContent(sid) {
    if (window.GATE_CONTENT && window.GATE_CONTENT[sid]) return Promise.resolve(window.GATE_CONTENT[sid]);
    return loading[sid] || (loading[sid] = loadScript(`assets/data/content-${sid}.js`).then(() => window.GATE_CONTENT[sid]));
  }
  function loadResources() {
    if (window.GATE_RESOURCES) return Promise.resolve(window.GATE_RESOURCES);
    return loading._r || (loading._r = loadScript('assets/data/resources.js').then(() => window.GATE_RESOURCES));
  }

  /* ======================================================================
     Planner model
     ====================================================================== */
  const LEVELS = [
    { label: 'New', f: 1, hint: 'Not studied yet' }, { label: 'Basics', f: 0.7, hint: 'Seen it once' },
    { label: 'Good', f: 0.45, hint: 'Can solve standard problems' }, { label: 'Strong', f: 0.25, hint: 'Only needs revision' }
  ];
  const CORE_ORDER = ['networks', 'signals', 'edc', 'analog', 'digital', 'control', 'comm', 'emft'];
  const LANES = [['core', 'Core subject'], ['maths', 'Maths'], ['ga', 'Aptitude']];

  function defaults() {
    const levels = {}, include = {};
    M.forEach(s => { levels[s.id] = 1; include[s.id] = true; });
    return { start: dayStr(today()), exam: SITE.examStart || '2027-02-06', hpw: 20, rev: 'auto', order: 'recommended', skipDone: true, optional: false, levels, include };
  }
  function loadInputs() {
    const saved = store.get('gatehub.plan.v1', null);
    if (!saved) return null;
    const d = defaults();
    return Object.assign(d, saved, { levels: Object.assign(d.levels, saved.levels || {}), include: Object.assign(d.include, saved.include || {}) });
  }

  function computePlan(inp) {
    const start = parseDay(inp.start), exam = parseDay(inp.exam);
    const days = Math.round((exam - start) / 864e5);
    if (!(days >= 7)) return { error: 'Pick an exam date at least one week after your start date.' };
    const totalWeeks = Math.max(1, Math.floor(days / 7));
    let rev = inp.rev === 'auto' ? Math.min(4, Math.max(1, Math.round(totalWeeks * 0.15))) : Number(inp.rev);
    rev = Math.max(0, Math.min(rev, totalWeeks - 1));
    const studyWeeks = Math.max(1, totalWeeks - rev);
    const hpw = Math.max(1, Number(inp.hpw));
    const cap = studyWeeks * hpw;
    const subs = M.filter(s => inp.include[s.id] !== false);
    const excl = new Set(inp.excl || []);   /* topics already ticked when the plan was made */
    const items = {}, needBy = {};
    subs.forEach(s => {
      const f = (LEVELS[inp.levels[s.id]] || LEVELS[1]).f;
      const skipped = k => inp.excl ? excl.has(k) : isDone(s.id, k.split('/')[1]);
      const list = s.topics.filter(t => !t.ref && t.hours > 0 && (inp.optional || !t.opt) && !(inp.skipDone && skipped(s.id + '/' + t.id)));
      items[s.id] = list.map(t => ({ sid: s.id, tid: t.id, title: t.title, need: t.hours * f, week: t.week || 0, ci: t.ci }));
      needBy[s.id] = items[s.id].reduce((a, x) => a + x.need, 0);
    });
    const need = Object.values(needBy).reduce((a, b) => a + b, 0);
    const r = {};
    subs.forEach(s => { r[s.id] = 1; });
    const live = subs.filter(s => needBy[s.id] > 0);
    if (need > cap && live.length) {
      const ratio = cap / need;
      const mph = s => s.marks / Math.max(needBy[s.id], 1);
      const avg = live.reduce((a, s) => a + mph(s), 0) / live.length;
      live.forEach(s => { r[s.id] = Math.min(1, Math.max(0.3, ratio * Math.pow(mph(s) / avg, 0.35))); });
      for (let k = 0; k < 10; k++) {
        const tot = live.reduce((a, s) => a + r[s.id] * needBy[s.id], 0);
        const g = cap / tot;
        live.forEach(s => { r[s.id] = Math.min(1, Math.max(0.25, r[s.id] * g)); });
      }
    }
    const alloc = {};
    let planned = 0;
    subs.forEach(s => {
      items[s.id].forEach(x => { x.h = Math.max(0.25, Math.round(x.need * r[s.id] * 4) / 4); x.fast = r[s.id] < 0.75; });
      alloc[s.id] = items[s.id].reduce((a, x) => a + x.h, 0);
      planned += alloc[s.id];
    });
    const effWeeks = studyWeeks;   /* spread the syllabus over all study weeks; spare hours become practice time */

    const lvl = s => inp.levels[s.id] == null ? 1 : inp.levels[s.id];
    let core = subs.filter(s => s.stream === 'core');
    if (inp.order === 'marks') core.sort((a, b) => b.marks - a.marks || CORE_ORDER.indexOf(a.id) - CORE_ORDER.indexOf(b.id));
    else if (inp.order === 'weak') core.sort((a, b) => lvl(a) - lvl(b) || b.marks - a.marks);
    else core.sort((a, b) => CORE_ORDER.indexOf(a.id) - CORE_ORDER.indexOf(b.id));
    const ga = (items.aptitude || []).slice().sort((a, b) => (a.week - b.week) || (a.ci - b.ci));
    const lanes = { core: core.flatMap(s => items[s.id]), maths: items.maths || [], ga };

    const weeks = [];
    for (let w = 0; w < totalWeeks; w++) {
      const ws = addDays(start, 7 * w);
      weeks.push({ n: w + 1, start: ws, end: w === totalWeeks - 1 ? addDays(exam, -1) : addDays(ws, 6), lanes: { core: [], maths: [], ga: [] }, hours: 0, revision: w >= effWeeks });
    }
    Object.keys(lanes).forEach(lane => {
      const list = lanes[lane];
      const total = list.reduce((a, x) => a + x.h, 0);
      if (!total) return;
      const rate = total / effWeeks;
      let w = 0, room = rate;
      list.forEach(x => {
        let left = x.h;
        const chunks = [];
        while (left > 1e-6) {
          if (w >= effWeeks - 1) { chunks.push([effWeeks - 1, left]); left = 0; break; }
          if (room < 0.25) { w++; room = rate; continue; }
          if (left <= room + 0.25) { chunks.push([w, left]); room -= left; left = 0; }
          else { chunks.push([w, room]); left -= room; w++; room = rate; }
        }
        chunks.forEach(([wi, h], i) => weeks[wi].lanes[lane].push(Object.assign({}, x, { h, part: chunks.length > 1 ? `part ${i + 1} of ${chunks.length}` : '' })));
      });
    });
    weeks.forEach(wk => { wk.hours = LANES.reduce((a, [k]) => a + wk.lanes[k].reduce((b, x) => b + x.h, 0), 0); });
    const topicsInPlan = subs.reduce((a, s) => a + items[s.id].length, 0);
    const weakest = subs.filter(s => needBy[s.id] > 0).sort((a, b) => lvl(a) - lvl(b) || b.marks - a.marks).slice(0, 3);
    return { start, exam, totalWeeks, studyWeeks, effWeeks, revWeeks: totalWeeks - effWeeks, hpw, cap, need, planned, alloc, needBy, ratio: need ? Math.min(1, cap / need) : 1, weeks, subs, topicsInPlan, weakest, finish: weeks[effWeeks - 1] ? weeks[effWeeks - 1].end : exam };
  }

  /* ======================================================================
     Views
     ====================================================================== */
  function tile(s) {
    const p = subjectProgress(s);
    return `<a class="tile glass" href="#s-${s.id}">
      <div class="row" style="justify-content:space-between">${glyph(s)}<span class="chip">≈ ${s.marks} marks</span></div>
      <h3>${esc(s.name)}</h3>
      <div class="meta">${study(s).length} topics · ${nLinks(linkCount(s))} · ~${s.hours} h</div>
      <div class="bar" title="${p.d} of ${p.n} topics done"><i style="width:${Math.round(p.p * 100)}%"></i></div>
    </a>`;
  }

  function weekPeek() {
    const inp = loadInputs();
    if (!inp) {
      return `<div class="week-peek"><h3>Your week, planned</h3>
        <p class="muted" style="margin:0 0 12px">Tell the planner how many hours you have and how well you know each subject. It lays out every week until GATE, topic by topic.</p>
        <a class="btn primary small" href="#planner">${ic('cal')} Build my plan</a></div>`;
    }
    const plan = computePlan(inp);
    if (plan.error) return '';
    const t = today();
    const wk = plan.weeks.find(w => t >= w.start && t <= w.end) || plan.weeks[0];
    const list = LANES.flatMap(([k]) => wk.lanes[k]).slice(0, 5);
    const rows = wk.revision
      ? `<div class="peek-item"><span class="dot"></span>Revision week: previous-year papers and mocks</div>`
      : list.map(x => `<div class="peek-item"><span class="dot" style="background:${(HUE[x.sid] || [])[1] || ''}"></span><a href="${tHref(x.sid, x.tid)}">${esc(x.title)}</a><span class="muted" style="margin-left:auto;font-size:13px">${fmtH(x.h)}</span></div>`).join('');
    return `<div class="week-peek"><h3><span>Week ${wk.n} of ${plan.totalWeeks}</span><a href="#planner" style="font-size:14px">Open plan</a></h3>${rows}</div>`;
  }

  function vHome() {
    const days = daysTo(SITE.examStart || '2027-02-06');
    const topics = M.reduce((a, s) => a + study(s).length, 0);
    const links = M.reduce((a, s) => a + linkCount(s), 0);
    const nptel = M.reduce((a, s) => a + ((s.links || {}).nptel || 0), 0);
    const doneN = M.reduce((a, s) => a + subjectProgress(s).d, 0);
    const frac = topics ? doneN / topics : 0;
    const C = 2 * Math.PI * 76;
    /* shortcut: soft hyphens for the two names too long for a poster line; add any new long subject name here */
    const shy = { Electromagnetics: 'Electro\u00admagnetics', Communications: 'Communi\u00adcations' };
    /* a poster face is six rows hinged from its middle, each showing its slice of the poster, so the
       ends can curl like paper (the script sets --curl) */
    const sheet = face => {
      const chain = (side, ks) => ks.reduceRight((inner, k) => `<span class="strip ${side}"><span class="slice"><span class="poster" style="top:calc(var(--h) * ${-k} / 6)">${face}</span></span>${inner}</span>`, '');
      return chain('d', [3, 4, 5]) + chain('u', [2, 1, 0]);
    };
    const poster = (s, i) => `<span class="pn">${String(i + 1).padStart(2, '0')}</span><span class="pm">≈ ${s.marks} marks</span>
      <span class="pg">${esc(s.glyph)}</span><b>${esc(shy[s.name] || s.name)}</b><span class="pt">${study(s).length} topics · ~${s.hours} h</span>`;
    return `
    <section class="stage">
      <div class="stage-pin">
        <div class="orbit" aria-hidden="true"><div class="orbit-move"><div class="orbit-tilt"><div class="orbit-spin">${M.map((s, i) => {
          const h = HUE[s.id] || ['#8aa', '#577'], face = poster(s, i);
          return `<a class="orb" href="#s-${s.id}" tabindex="-1" style="--i:${i};--a:${h[0]};--b:${h[1]}"><span class="face">${sheet(face)}</span><span class="face back">${sheet(face)}</span></a>`; }).join('')}</div></div></div></div>
        <div class="stage-intro">
          <h1 class="stage-title" aria-label="Every GATE EC resource, one click away"><span aria-hidden="true">${chars('Every GATE EC resource,')} <em>${chars('(one click)', 20)}</em> ${chars('away', 30)}</span></h1>
          <p class="lede">Topic-by-topic guides written by TAs, each linking straight to the NPTEL lectures, textbook chapters and practice sets worth your time.</p>
          <div class="row">
            <a class="btn primary" href="#planner">${ic('cal')} Build my plan</a>
            <a class="btn" href="#subjects">${ic('book')} Browse subjects</a>
          </div>
        </div>
        <nav class="stage-index" aria-label="Subjects">
          <ol class="sindex-list">${M.map((s, i) => `<li style="--k:${i}"><a href="#s-${s.id}" data-i="${i}"><span class="arr" aria-hidden="true">→</span>${esc(s.name)}</a></li>`).join('')}</ol>
        </nav>
      </div>
    </section>

    <section class="hero">
      <div class="hero-copy glass">
        <h2 class="glance">GATE EC, at a glance</h2>
        <div class="stats">
          <div class="stat"><b>${M.length}</b><span>subjects</span></div>
          <div class="stat"><b>${topics}</b><span>topics</span></div>
          <div class="stat"><b>${links}</b><span>direct links</span></div>
          <div class="stat"><b>${nptel}</b><span>NPTEL links</span></div>
        </div>
      </div>
      <aside class="count glass">
        <div class="count-top">
          <div class="ring" role="img" aria-label="${days} days to GATE 2027; ${Math.round(frac * 100)}% of topics ticked off">
            <svg viewBox="0 0 168 168"><defs><linearGradient id="ringGrad" x1="0" x2="1"><stop offset="0" stop-color="#3ddbd0"/><stop offset="1" stop-color="#0a66f0"/></linearGradient></defs>
              <circle class="track" cx="84" cy="84" r="76"/><circle class="val" cx="84" cy="84" r="76" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" ${frac ? '' : 'opacity="0"'}/></svg>
            <div class="num"><b>${Math.max(days, 0)}</b><span>days to GATE</span></div>
          </div>
          <div>
            <h2>GATE 2027 starts ${fmtD(parseDay(SITE.examStart || '2027-02-06'))}</h2>
            <p class="dates">Exam days: ${esc(SITE.examDates || '')}. Results: ${esc(SITE.resultDate || '')}. Your EC paper's date is in the official schedule.</p>
            <p class="dates"><a href="${esc(SITE.officialSite)}" target="_blank" rel="noopener">Official GATE 2027 site ${ic('ext')}</a></p>
            <p class="dates">The ring shows how many topics you have ticked off: ${doneN} of ${topics}.</p>
          </div>
        </div>
        ${weekPeek()}
      </aside>
    </section>

    <section class="section">
      <div class="section-head"><div><h2 class="split" aria-label="How it works"><span aria-hidden="true">${chars('How it works')}</span></h2></div></div>
      <div class="steps4">${[
        ['Pick your subjects', 'Start with the ones worth the most marks, or the ones you know least.'],
        ['Get a plan', 'Tell the planner your hours per week. It lays out every week until the exam, with revision at the end.'],
        ['Study each topic', 'Every topic lists what to watch, read and practise, with a note on why it is worth your time.'],
        ['Tick it off', 'Mark topics done as you go. Progress saves in this browser, and in your account if you <a href="#account">sign in</a>.']]
        .map(([t, d], i) => `<div class="step glass"><span class="num">0${i + 1}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head"><div><h2>Official and practice sites</h2></div></div>
      <div class="links-strip">
        ${[[SITE.officialSite, 'GATE 2027 official site', 'Schedule, admit card, mock tests'],
          ['https://gate.nptel.ac.in', 'NPTEL-GATE portal', 'Free PYQ video solutions'],
          ['https://questions.examside.com/past-years/year-wise/gate/gate-ece', 'ExamSIDE: GATE ECE papers', 'Past papers, year by year'],
          ['https://aptitude.gateoverflow.in', 'GATE Overflow: aptitude', 'Discussed aptitude questions']]
          .map(([u, t, d]) => `<a class="ext glass" href="${esc(u)}" target="_blank" rel="noopener"><div><b>${t}</b><span>${d}</span></div>${ic('ext')}</a>`).join('')}
      </div>
    </section>`;
  }

  function vSubjects() {
    const rows = M.map(s => {
      const p = subjectProgress(s);
      return `<tr><td><a href="#s-${s.id}" style="display:flex;gap:10px;align-items:center;color:var(--ink);font-weight:600">${glyph(s, 'sm')}${esc(s.name)}</a></td>
        <td>≈ ${s.marks}</td><td>${study(s).length}</td><td>~${s.hours} h</td><td>${linkCount(s)}</td>
        <td style="min-width:120px"><div class="bar"><i style="width:${Math.round(p.p * 100)}%"></i></div><small class="muted">${p.d}/${p.n}</small></td></tr>`;
    }).join('');
    return `
    <section class="head-card glass"><h1>Subjects</h1><p class="muted" style="margin:8px 0 0">The GATE EC syllabus: General Aptitude, Engineering Mathematics and the eight core subjects. Marks are approximate, taken from recent papers.</p></section>
    <section class="section"><div class="grid-subjects">${M.map(tile).join('')}</div></section>
    <section class="section">
      <div class="section-head"><div><h2>At a glance</h2></div></div>
      <div class="prose glass"><div class="table-wrap" style="margin:0"><table class="glance"><thead><tr><th>Subject</th><th>Marks</th><th>Topics</th><th>Study time</th><th>Links</th><th>Your progress</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    </section>`;
  }

  function sidebar(s, tid) {
    const p = subjectProgress(s);
    const chapters = s.chapters.map(ch => {
      const single = ch.topics.length === 1 && ch.topics[0].title === ch.title;
      return `${single ? '' : `<h4>${esc(ch.title)}</h4>`}` + ch.topics.map(t =>
        `<a href="${tHref(s.id, t.id)}" class="${t.id === tid ? 'on' : ''}" data-k="${s.id}/${t.id}"><span class="tick ${isDone(s.id, t.id) ? 'done' : ''}">${isDone(s.id, t.id) ? ic('check') : ''}</span><span>${esc(t.title)}</span></a>`).join('');
    }).join('');
    return `<aside class="side glass ${tid ? '' : 'open'}" aria-label="${esc(s.name)} topics">
      <label class="sr" for="subjSel">Subject</label>
      <select id="subjSel">${M.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <div class="prog">${p.d} of ${p.n} topics done<div class="bar"><i style="width:${Math.round(p.p * 100)}%"></i></div></div>
      <button class="btn small toc-toggle" type="button" id="tocToggle">${ic('list')} Topics in ${esc(s.short)}</button>
      <nav class="toc" aria-label="Topics in this subject">${chapters}</nav>
    </aside>`;
  }

  function vSubject(sid) {
    const s = SUB[sid];
    if (!s) return vNotFound();
    const first = study(s)[0] || s.topics[0];
    const credits = (s.credits || []).filter(c => !/coverage period|^team:/i.test(c));
    const chapters = s.chapters.map(ch => {
      const hrs = ch.topics.reduce((a, t) => a + (t.hours || 0), 0);
      return `<div class="chapter-card glass"><h3>${esc(ch.title)}<span>${ch.topics.length} topic${ch.topics.length > 1 ? 's' : ''}${hrs ? ' · ~' + fmtH(hrs) : ''}</span></h3>
        ${ch.topics.map(t => `<a class="topic-row" href="${tHref(s.id, t.id)}"><span class="tick-inline">${isDone(s.id, t.id) ? '✓' : '○'}</span>${esc(t.title)}${t.ref ? ' <span class="chip">reference</span>' : ''}${t.opt ? ' <span class="chip">optional</span>' : ''}<span class="h">${t.hours ? fmtH(t.hours) : ''}</span></a>`).join('')}
      </div>`;
    }).join('');
    return `<div class="lib">${sidebar(s, null)}
      <div class="pane">
        <section class="head-card glass">
          <div class="crumbs"><a href="#subjects">Subjects</a><span>›</span><span>${esc(s.name)}</span></div>
          <div class="head-row">${glyph(s)}<div><h1>${esc(s.name)}</h1></div></div>
          <div class="tagline"><span class="chip">≈ ${s.marks} marks in GATE</span><span class="chip">${ic('clock')} ~${s.hours} h from scratch</span><span class="chip">${study(s).length} topics</span><span class="chip">${ic('ext')} ${nLinks(linkCount(s), 'direct link')}</span></div>
          <div class="row">
            ${first ? `<a class="btn primary wrap" href="${tHref(s.id, first.id)}">Start with ${esc(first.title.length > 34 ? first.title.slice(0, 32) + '…' : first.title)} ${ic('right')}</a>` : ''}
            ${s.pqs ? `<a class="btn" href="${esc(s.pqs)}" target="_blank" rel="noopener">${ic('target')} Past GATE questions</a>` : ''}
            ${SITE.guides ? `<a class="btn" href="${esc(s.guide)}" target="_blank" rel="noopener">${ic('down')} Full guide (PDF)</a>` : ''}
          </div>
          ${credits.length ? `<p class="credit">Prepared by the ${esc(s.short)} TA team. ${credits.map(c => esc(c.replace(/^members:\s*/i, ''))).join(' · ')}</p>` : ''}
        </section>
        ${s.intro ? `<section class="prose glass">${s.intro}</section>` : ''}
        ${chapters}
      </div></div>`;
  }

  function vTopic(sid, tid) {
    const s = SUB[sid];
    if (!s) return vNotFound();
    const i = s.topics.findIndex(t => t.id === tid);
    if (i < 0) return vSubject(sid);
    const t = s.topics[i], prev = s.topics[i - 1], next = s.topics[i + 1];
    const d = isDone(sid, tid);
    return `<div class="lib">${sidebar(s, tid)}
      <div class="pane">
        <section class="head-card glass">
          <div class="crumbs"><a href="#subjects">Subjects</a><span>›</span><a href="#s-${s.id}">${esc(s.name)}</a><span>›</span><span>${esc(t.ch)}</span></div>
          <h1>${esc(t.title)}</h1>
          <div class="tagline">
            ${t.hours ? `<span class="chip">${ic('clock')} about ${fmtH(t.hours)}</span>` : ''}
            ${t.week ? `<span class="chip">TA programme week ${t.week}</span>` : ''}
            ${t.ref ? '<span class="chip">reference</span>' : ''}${t.opt ? '<span class="chip">optional</span>' : ''}
            <span class="chip" id="linkCount">${ic('ext')} counting links…</span>
          </div>
          <div class="row">
            <button class="btn done-btn" type="button" id="doneBtn" aria-pressed="${d}">${ic('check')} <span>${d ? 'Done' : 'Mark as done'}</span></button>
            ${t.pq ? `<a class="btn" href="${esc(t.pq)}" target="_blank" rel="noopener">${ic('target')} Past GATE questions</a>` : ''}
          </div>
          <div class="row tools">
            <button class="btn ghost small" type="button" id="shareBtn">${ic('link')} Share this topic</button>
            <a class="btn ghost small" href="#feedback" id="reportBtn">${ic('flag')} Report a problem</a>
            ${SITE.guides ? `<a class="btn ghost small" href="${esc(s.guide)}" target="_blank" rel="noopener">${ic('down')} Full ${esc(s.short)} guide</a>` : ''}
          </div>
        </section>
        <article class="prose glass" id="topicBody"><p class="muted">Loading resources…</p></article>
        <nav class="pager" id="pager" hidden>
          ${prev ? `<a class="glass" href="${tHref(sid, prev.id)}"><small>${ic('left')} Previous</small>${esc(prev.title)}</a>` : '<span></span>'}
          ${next ? `<a class="glass next" href="${tHref(sid, next.id)}"><small>Next ${ic('right')}</small>${esc(next.title)}</a>` : `<a class="glass next" href="#s-${sid}"><small>Back to ${esc(s.short)} ${ic('right')}</small>All topics</a>`}
        </nav>
      </div></div>`;
  }

  function afterTopic(sid, tid) {
    loadContent(sid).then(c => {
      const body = $('#topicBody');
      if (!body) return;
      body.innerHTML = (c && c[tid]) || '<p class="muted">No resources were listed for this topic in the guide.</p>';
      const pg = $('#pager'); if (pg) pg.hidden = false;
      const direct = $$('a[href^="http"]:not(.find)', body).length, searches = $$('a.find', body).length;
      const lc = $('#linkCount');
      if (lc) { lc.innerHTML = `${ic('ext')} ${nLinks(direct, 'direct link')}${searches ? ` · ${searches} search` : ''}`; lc.hidden = !direct && !searches; }
    }).catch(() => { const b = $('#topicBody'); if (b) b.innerHTML = '<p>Could not load this subject. Check your connection and reload.</p>'; });
    const s = SUB[sid], t = s.topics.find(x => x.id === tid);
    const rep = $('#reportBtn');
    if (rep) rep.addEventListener('click', () => { try { sessionStorage.setItem('gatehub.reportPage', `${s.name} › ${t.title} (#t-${sid}--${tid})`); } catch (e) { /* ignore */ } });
    const sh = $('#shareBtn');
    if (sh) sh.addEventListener('click', async () => {
      const url = (SITE.url || location.href.split('#')[0]) + `topics/${sid}/${tid}.html`;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: `${t.title}: GATE EC resources`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(url); toast('Link copied. It opens a page with this topic\u2019s resources.'); }
      catch (e) { toast(url, 8000); }
    });
    const btn = $('#doneBtn');
    if (btn) btn.addEventListener('click', () => {
      const v = !isDone(sid, tid);
      setDone(sid, tid, v);
      btn.setAttribute('aria-pressed', v);
      btn.querySelector('span:not(.sheen)').textContent = v ? 'Done' : 'Mark as done';
      if (v) { btn.classList.remove('pulse'); void btn.offsetWidth; btn.classList.add('pulse'); }
      const a = $(`.toc a[data-k="${sid}/${tid}"] .tick`);
      if (a) { a.classList.toggle('done', v); a.innerHTML = v ? ic('check') : ''; }
      const p = subjectProgress(SUB[sid]);
      const pr = $('.side .prog');
      if (pr) pr.innerHTML = `${p.d} of ${p.n} topics done<div class="bar"><i style="width:${Math.round(p.p * 100)}%"></i></div>`;
    });
  }

  function wireSidebar() {
    const sel = $('#subjSel');
    if (sel) sel.addEventListener('change', () => { location.hash = 's-' + sel.value; });
    const tg = $('#tocToggle');
    if (tg) tg.addEventListener('click', () => $('.side').classList.toggle('open'));
    const on = $('.toc a.on');
    if (on && window.innerWidth > 860) on.scrollIntoView({ block: 'center' });
  }

  /* ---------- planner views ---------- */
  let editing = false;
  let draft = null;

  function vPlanner() {
    const inp = loadInputs();
    if (inp && !editing) return vPlan(inp);
    draft = inp || defaults();
    delete draft.excl;
    const segL = s => `<div class="seg" role="group" aria-label="${esc(s.name)} knowledge">${LEVELS.map((l, i) => `<button type="button" data-lvl="${s.id}" data-v="${i}" aria-pressed="${draft.levels[s.id] === i}" title="${l.hint}">${l.label}</button>`).join('')}<button type="button" data-skip="${s.id}" aria-pressed="${draft.include[s.id] === false}" title="Leave this subject out">Skip</button></div>`;
    return `<div class="plan-grid">
      <div class="pane">
        <section class="head-card glass">
          <div class="crumbs"><span>Planner</span></div>
          <h1>Plan your weeks to GATE</h1>
          <p class="muted" style="margin:10px 0 0;max-width:62ch">Three quick inputs: your dates, your weekly hours, and how well you know each subject. The plan gives more time to weak and high-weightage subjects, runs Maths and Aptitude alongside the core subjects, and keeps the last weeks for revision.</p>
        </section>
        <section class="card glass">
          <h2>1. Dates</h2><p class="sub">Your EC paper's exact date will be in the official schedule; the window starts ${fmtD(parseDay(SITE.examStart || '2027-02-06'), true)}.</p>
          <div class="two">
            <label class="field"><span>Start date</span><input type="date" id="pStart" value="${esc(draft.start)}"></label>
            <label class="field"><span>Exam date</span><input type="date" id="pExam" value="${esc(draft.exam)}"></label>
          </div>
        </section>
        <section class="card glass">
          <h2>2. Time</h2><p class="sub">Count real study hours: lectures, reading and problem solving.</p>
          <label class="field"><span>Hours per week</span>
            <div class="range-row"><input type="range" id="pHpw" min="4" max="70" step="1" value="${draft.hpw}"><output id="oHpw">${draft.hpw} h</output></div>
            <small id="oHpd">about ${Math.round(draft.hpw / 7 * 10) / 10} h a day</small></label>
          <label class="field"><span>Revision weeks at the end</span>
            <div class="seg" role="group" aria-label="Revision weeks">${['auto', 0, 1, 2, 3, 4, 6].map(v => `<button type="button" data-rev="${v}" aria-pressed="${String(draft.rev) === String(v)}">${v === 'auto' ? 'Auto' : v}</button>`).join('')}</div>
            <small>Auto keeps about 15% of the time, between one and four weeks.</small></label>
        </section>
        <section class="card glass">
          <h2>3. What you already know</h2><p class="sub">New means you haven't studied it; Strong means it only needs revision. Skip leaves a subject out.</p>
          <div class="know">${M.map(s => `<div class="know-row ${draft.include[s.id] === false ? 'off' : ''}" data-row="${s.id}">${glyph(s)}<div><b>${esc(s.name)}</b><small>≈ ${s.marks} marks · ~${s.hours} h from scratch</small></div>${segL(s)}</div>`).join('')}</div>
        </section>
        <section class="card glass">
          <h2>4. Order of core subjects</h2><p class="sub">Maths and Aptitude always run alongside, a little each week.</p>
          <div class="seg" role="group" aria-label="Order">${[['recommended', 'Recommended'], ['marks', 'Highest marks first'], ['weak', 'Weakest first']].map(([v, l]) => `<button type="button" data-order="${v}" aria-pressed="${draft.order === v}">${l}</button>`).join('')}</div>
          <div class="row" style="margin-top:16px">
            <label class="chip" style="cursor:pointer;padding:8px 12px"><input type="checkbox" id="pSkipDone" ${draft.skipDone ? 'checked' : ''}> Leave out topics I've ticked</label>
            <label class="chip" style="cursor:pointer;padding:8px 12px"><input type="checkbox" id="pOpt" ${draft.optional ? 'checked' : ''}> Include optional topics</label>
          </div>
        </section>
      </div>
      <aside class="summary" id="planSummary"></aside>
    </div>`;
  }

  function summaryHTML(plan) {
    if (plan.error) return `<div class="fit glass"><h3>Check your dates</h3><div class="verdict bad">${esc(plan.error)}</div></div>`;
    const pct = plan.need ? plan.cap / plan.need : 1;
    let v;
    if (pct >= 1.15) v = ['ok', `Fits comfortably: the plan needs about ${Math.round(plan.planned / plan.studyWeeks)} h a week of your ${plan.hpw}. Spend the spare hours on extra problems, then ${plan.revWeeks} week${plan.revWeeks === 1 ? '' : 's'} of revision.`];
    else if (pct >= 1) v = ['ok', `Fits, with a full schedule. Syllabus done by ${fmtD(plan.finish)}.`];
    else if (pct >= 0.7) v = ['warn', `Tight: you have about ${Math.round(pct * 100)}% of the ideal time. Some topics become a quick pass; high-weightage subjects keep more time.`];
    else v = ['bad', `Very tight: about ${Math.round(pct * 100)}% of the ideal time. Add hours per week, or mark subjects you know well as Good or Strong.`];
    const max = Math.max(1, ...plan.subs.map(s => plan.alloc[s.id] || 0));
    return `<div class="fit glass">
        <h3>Your time</h3>
        <div class="row" style="align-items:baseline;gap:6px"><span class="big">${plan.totalWeeks}</span><span class="muted">weeks to the exam</span></div>
        <div class="cmp">
          <div>Ideal study time: <b>${Math.round(plan.need)} h</b><div class="bar need"><i style="width:${Math.min(100, plan.need / Math.max(plan.need, plan.cap) * 100)}%"></i></div></div>
          <div>Time you have before revision: <b>${Math.round(plan.cap)} h</b><div class="bar"><i style="width:${Math.min(100, plan.cap / Math.max(plan.need, plan.cap) * 100)}%"></i></div></div>
        </div>
        <div class="verdict ${v[0]}">${v[1]}</div>
      </div>
      <div class="fit glass"><h3>Hours per subject</h3><div class="alloc">${plan.subs.map(s => `<div class="alloc-row"><span>${esc(s.short)}</span><div class="bar"><i style="width:${(plan.alloc[s.id] || 0) / max * 100}%;background:linear-gradient(90deg,${(HUE[s.id] || [])[0]},${(HUE[s.id] || [])[1]})"></i></div><span>${Math.round(plan.alloc[s.id] || 0)} h</span></div>`).join('')}</div></div>
      <button class="btn primary" type="button" id="makePlan">${ic('spark')} Make my plan</button>
      ${loadInputs() ? '<button class="btn ghost" type="button" id="cancelEdit">Cancel</button>' : ''}`;
  }

  function wirePlannerForm() {
    const refresh = () => {
      const plan = computePlan(draft);
      $('#planSummary').innerHTML = summaryHTML(plan);
      const mk = $('#makePlan');
      if (mk) mk.addEventListener('click', () => { if (plan.error) return; draft.excl = draft.skipDone ? Object.keys(done) : []; savePlan(draft); editing = false; render(); window.scrollTo(0, 0); });
      const cc = $('#cancelEdit');
      if (cc) cc.addEventListener('click', () => { editing = false; render(); });
    };
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on('#pStart', 'change', e => { draft.start = e.target.value; refresh(); });
    on('#pExam', 'change', e => { draft.exam = e.target.value; refresh(); });
    on('#pHpw', 'input', e => { draft.hpw = Number(e.target.value); $('#oHpw').textContent = draft.hpw + ' h'; $('#oHpd').textContent = `about ${Math.round(draft.hpw / 7 * 10) / 10} h a day`; refresh(); });
    on('#pSkipDone', 'change', e => { draft.skipDone = e.target.checked; refresh(); });
    on('#pOpt', 'change', e => { draft.optional = e.target.checked; refresh(); });
    refreshSummary = refresh;
    refresh();
  }
  let refreshSummary = null;
  function planFormClick(e) {
    const b = e.target.closest('button');
    if (!b || !$('#planSummary') || !draft) return;
    const group = b.parentElement;
    const press = () => $$('button', group).forEach(x => x.setAttribute('aria-pressed', x === b));
    if (b.dataset.lvl) { draft.levels[b.dataset.lvl] = Number(b.dataset.v); draft.include[b.dataset.lvl] = true; press(); $(`[data-row="${b.dataset.lvl}"]`).classList.remove('off'); }
    else if (b.dataset.skip) { draft.include[b.dataset.skip] = false; press(); $(`[data-row="${b.dataset.skip}"]`).classList.add('off'); }
    else if (b.dataset.rev) { draft.rev = b.dataset.rev === 'auto' ? 'auto' : Number(b.dataset.rev); press(); }
    else if (b.dataset.order) { draft.order = b.dataset.order; press(); }
    else return;
    if (refreshSummary) refreshSummary();
  }
  app.addEventListener('click', planFormClick);

  function itemHTML(x) {
    const s = SUB[x.sid];
    const d = isDone(x.sid, x.tid);
    return `<label class="item ${d ? 'done' : ''}"><input type="checkbox" data-k="${x.sid}/${x.tid}" ${d ? 'checked' : ''} aria-label="Done: ${esc(x.title)}">
      <span><a href="${tHref(x.sid, x.tid)}">${esc(x.title)}</a><small>${esc(s.short)} · ${fmtH(x.h)}${x.part ? ' · ' + x.part : ''}${x.fast ? ' · <span class="fast">quick pass</span>' : ''}</small></span></label>`;
  }

  function revisionHTML(plan, wk, k) {
    const weak = plan.weakest.map(s => s.short).join(', ') || 'your weakest subjects';
    const last = wk.n === plan.totalWeeks;
    const tasks = last
      ? [['target', 'Light revision only: formula sheets and your error log. Sleep well.'],
         ['info', `Check your admit card, exam centre and reporting time on the <a href="${esc(SITE.officialSite)}" target="_blank" rel="noopener">official GATE site</a>.`]]
      : k === 0
        ? [['list', `Subject-wise previous-year questions for ${esc(weak)} on <a href="https://questions.examside.com/past-years/year-wise/gate/gate-ece" target="_blank" rel="noopener">ExamSIDE</a>.`],
           ['play', `Watch PYQ video solutions on the <a href="https://gate.nptel.ac.in" target="_blank" rel="noopener">NPTEL-GATE portal</a> for the questions you miss.`],
           ['spark', 'Write a one-page formula sheet for every subject.']]
        : [['clock', `Take a full-length 3-hour mock test. The <a href="${esc(SITE.officialSite)}" target="_blank" rel="noopener">official GATE site</a> has the real exam interface.`],
           ['target', 'Solve two full GATE EC papers from previous years under exam timing.'],
           ['list', 'Redo every question in your error log; revisit the topic pages for anything still shaky.']];
    return `<ul class="rev-list">${tasks.map(([i, t]) => `<li>${ic(i)}<span>${t}</span></li>`).join('')}</ul>`;
  }

  function vPlan(inp) {
    const plan = computePlan(inp);
    if (plan.error) { editing = true; return vPlanner(); }
    const t = today();
    const keys = new Set();
    plan.weeks.forEach(w => LANES.forEach(([k]) => w.lanes[k].forEach(x => keys.add(x.sid + '/' + x.tid))));
    const doneN = [...keys].filter(k => done[k]).length;
    let revK = 0;
    const weeks = plan.weeks.map(w => {
      const now = t >= w.start && t <= w.end, past = t > w.end;
      const body = w.revision
        ? revisionHTML(plan, w, revK++)
        : `<div class="lanes">${LANES.map(([k, label]) => {
            const list = w.lanes[k];
            const h = list.reduce((a, x) => a + x.h, 0);
            return `<div class="lane"><h4><span>${label}</span><span>${h ? fmtH(h) : ''}</span></h4>${list.length ? list.map(itemHTML).join('') : '<div class="empty-lane">Nothing this week</div>'}</div>`;
          }).join('')}</div>`;
      return `<section class="week glass ${now ? 'now' : ''} ${past ? 'past' : ''}" id="week-${w.n}">
        <div class="week-top"><h3>Week ${w.n}</h3><span class="when">${fmtD(w.start)} – ${fmtD(w.end)}</span>
          ${w.revision ? '<span class="chip">Revision</span>' : ''}${now ? '<span class="chip" style="background:var(--accent);color:#fff">This week</span>' : ''}
          <span class="right">${w.revision ? '' : `<span class="chip">${ic('clock')} ${fmtH(w.hours)}</span>`}</span></div>${body}</section>`;
    }).join('');
    const nowWeek = plan.weeks.find(w => t >= w.start && t <= w.end);
    const behind = plan.weeks.filter(w => w.end < t).reduce((a, w) => a + LANES.reduce((b, [k]) => b + w.lanes[k].filter(x => !isDone(x.sid, x.tid)).length, 0), 0);
    const canCatch = behind > 0 && daysTo(dayStr(plan.exam)) >= 7;
    return `
      <section class="head-card glass">
        <div class="plan-head">
          <div><div class="crumbs"><span>Planner</span></div><h1>Your plan to GATE</h1>
            <p class="muted" style="margin:8px 0 0;max-width:64ch">${fmtD(plan.start, true)} to ${fmtD(plan.exam, true)}. Tick topics as you finish them; ticks also show up in the subject library.</p></div>
          <div class="row no-print">
            ${nowWeek ? `<a class="btn small" href="#planner" id="jumpNow">${ic('target')} This week</a>` : ''}
            <button class="btn small" type="button" id="editPlan">${ic('edit')} Edit inputs</button>
            ${inFrame ? '' : `<button class="btn small" type="button" id="icsPlan">${ic('cal')} Add to calendar</button>
            <button class="btn small" type="button" id="printPlan">${ic('down')} Print or save as PDF</button>`}
          </div>
        </div>
        <div class="kpis">
          <div class="stat"><b>${plan.totalWeeks}</b><span>weeks in plan</span></div>
          <div class="stat"><b>${Math.min(plan.hpw, Math.round(plan.planned / plan.studyWeeks))} h</b><span>per week (of ${plan.hpw} h you have)</span></div>
          <div class="stat"><b>${Math.round(plan.planned)} h</b><span>of study planned</span></div>
          <div class="stat"><b>${fmtD(plan.finish)}</b><span>syllabus finished</span></div>
        </div>
        <div style="margin-top:16px"><div class="row" style="justify-content:space-between;font-size:14px"><span id="planCount">${doneN} of ${keys.size} planned topics done</span><span class="muted">${plan.ratio < 1 ? `Some topics are a quick pass (${Math.round(plan.ratio * 100)}% of the ideal time)` : 'Every topic gets its full time'}</span></div>
          <div class="bar" style="margin-top:6px;height:10px"><i id="planBar" style="width:${keys.size ? doneN / keys.size * 100 : 0}%"></i></div></div>
        ${canCatch ? `<div class="catch no-print"><div><b>${behind} topic${behind === 1 ? '' : 's'} from past weeks ${behind === 1 ? 'isn\u2019t' : 'aren\u2019t'} ticked yet.</b> Catch up spreads everything you haven\u2019t ticked across the weeks from today to the exam, with the same settings.</div><button class="btn small primary" type="button" id="catchUp">${ic('spark')} Catch up</button></div>` : ''}
      </section>
      <div class="weeks">${weeks}</div>`;
  }

  function icsText(plan) {
    const ex = v => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const d8 = d => dayStr(d).replace(/-/g, '');
    const fold = line => { const out = []; let rest = line; while (rest.length > 73) { out.push(rest.slice(0, 73)); rest = ' ' + rest.slice(73); } out.push(rest); return out.join('\r\n'); };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const id = d8(plan.start);
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GATE EC Hub//Study plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:GATE study plan'];
    const ev = (uid, from, to, title, desc) => L.push('BEGIN:VEVENT', `UID:${uid}@gate-ec-hub`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(from)}`, `DTEND;VALUE=DATE:${d8(to)}`, `SUMMARY:${ex(title)}`, `DESCRIPTION:${ex(desc)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    const link = (SITE.url || '') + '#planner';
    plan.weeks.forEach(w => {
      const lines = w.revision ? ['Revision: previous-year papers, full mock tests, formula sheets and your error log.']
        : LANES.flatMap(([k, label]) => w.lanes[k].length ? [label.toUpperCase()].concat(w.lanes[k].map(x => `- ${x.title} (${fmtH(x.h)}${x.part ? ', ' + x.part : ''})`)) : []);
      ev(`plan-${id}-w${w.n}`, w.start, addDays(w.end, 1), `GATE week ${w.n}${w.revision ? ': revision' : `: ${fmtH(w.hours)} of study`}`, lines.join('\n') + `\n\nTick topics off at ${link}`);
    });
    ev(`plan-${id}-exam`, plan.exam, addDays(plan.exam, 1), 'GATE exam window starts', `Check your paper's exact date, centre and reporting time on ${SITE.officialSite || 'the official GATE site'}.`);
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  function wirePlan() {
    const ics = $('#icsPlan');
    if (ics) ics.addEventListener('click', () => {
      const inp = loadInputs(), plan = inp && computePlan(inp);
      if (!plan || plan.error) return;
      download('gate-study-plan.ics', icsText(plan), 'text/calendar');
      toast('Saved gate-study-plan.ics. Open it to add one event per week to your calendar.', 5000);
    });
    const cu = $('#catchUp');
    if (cu) cu.addEventListener('click', () => {
      const inp = loadInputs();
      if (!inp) return;
      Object.assign(inp, { start: dayStr(today()), skipDone: true, excl: Object.keys(done) });
      savePlan(inp);
      render(); window.scrollTo(0, 0);
      toast('Re-planned from today. Everything you haven\u2019t ticked is spread over the weeks left.', 5000);
    });
    const e = $('#editPlan');
    if (e) e.addEventListener('click', () => { editing = true; render(); window.scrollTo(0, 0); });
    const p = $('#printPlan');
    if (p) p.addEventListener('click', () => window.print());
    const j = $('#jumpNow');
    if (j) j.addEventListener('click', ev => { ev.preventDefault(); const w = $('.week.now'); if (w) w.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    const now = $('.week.now');
    if (now && now.id !== 'week-1') setTimeout(() => now.scrollIntoView({ block: 'start' }), 60);
  }

  function planTick(ev) {
    const cb = ev.target;
    if (!cb.matches || !cb.matches('.item input[data-k]')) return;
    const [sid, tid] = cb.dataset.k.split('/');
    setDone(sid, tid, cb.checked);
    $$(`.item input[data-k="${cb.dataset.k}"]`).forEach(x => { x.checked = cb.checked; x.closest('.item').classList.toggle('done', cb.checked); });
    const all = new Set($$('.item input[data-k]').map(x => x.dataset.k));
    const d = [...all].filter(k => done[k]).length;
    const bar = $('#planBar');
    if (bar) bar.style.width = (all.size ? d / all.size * 100 : 0) + '%';
    const lab = $('#planCount');
    if (lab) lab.textContent = `${d} of ${all.size} planned topics done`;
  }
  app.addEventListener('change', planTick);

  /* ---------- resources directory ---------- */
  const KINDS = [['all', 'All'], ['nptel', 'NPTEL'], ['video', 'Video'], ['notes', 'Notes'], ['practice', 'Practice'], ['book', 'Book'], ['link', 'Other']];
  const KLABEL = { nptel: 'NPTEL', video: 'Video', notes: 'Notes', practice: 'Practice', book: 'Book', link: 'Link' };
  let rf = { q: '', s: 'all', k: 'all', n: 120 };

  function vResources() {
    return `
      <section class="head-card glass"><div class="crumbs"><span>Resources</span></div><h1>All resources</h1>
        <p class="muted" style="margin:8px 0 0;max-width:64ch">Every direct link from the ten TA guides in one list: NPTEL courses, lecture videos, MIT OCW and other notes, practice sets and books. Each one shows the topics that use it.</p></section>
      <section class="filters glass">
        <div class="row">
          <input type="search" id="rq" placeholder="Search, e.g. Smith chart, Oppenheim, matched filter…" value="${esc(rf.q)}" aria-label="Search resources">
          <select id="rs" aria-label="Subject"><option value="all">All subjects</option>${M.map(s => `<option value="${s.id}" ${rf.s === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        </div>
        <div class="seg" role="group" aria-label="Type">${KINDS.map(([v, l]) => `<button type="button" data-k="${v}" aria-pressed="${rf.k === v}">${l}</button>`).join('')}</div>
      </section>
      <section class="section" style="margin-top:22px"><div class="section-head"><div><h2>NPTEL courses in the guides</h2><p>Every NPTEL course page the TAs point to, with the topics that use it.</p></div><button class="btn small" type="button" id="allCourses" hidden>Show all</button></div><div class="courses" id="courses"><p class="muted">Loading resources…</p></div></section>
      <section class="section" id="rsec" hidden><div class="section-head"><div><h2>Every link</h2></div></div><div class="res-list glass" id="rlist"></div></section>`;
  }

  function wireResources() {
    loadResources().then(R => {
      const sec = $('#rsec'); if (sec) sec.hidden = false;
      const draw = () => {
        const toks = rf.q.toLowerCase().split(/\s+/).filter(Boolean);
        const list = R.filter(r => (rf.s === 'all' || r.s === rf.s) && (rf.k === 'all' || r.k === rf.k) &&
          toks.every(tk => (r.n + ' ' + r.d + ' ' + r.u + ' ' + (SUB[r.s] || {}).name).toLowerCase().includes(tk)));
        const shown = list.slice(0, rf.n);
        const el = $('#rlist');
        if (!el) return;
        el.innerHTML = (list.length ? `<p class="muted" style="margin:12px 0 4px;font-size:14px">${list.length} link${list.length === 1 ? '' : 's'}</p>` : '<p class="muted" style="padding:16px 0">Nothing matches. Try fewer words or another type.</p>') +
          shown.map(r => {
            const s = SUB[r.s] || {};
            const host = (r.u.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [])[1] || '';
            const tps = (r.t || []).map(tid => (s.topics || []).find(t => t.id === tid)).filter(Boolean);
            return `<div class="res-item"><div><span class="badge b-${r.k}">${KLABEL[r.k] || 'Link'}</span></div><div>
              <a class="name" href="${esc(r.u)}" target="_blank" rel="noopener">${esc(r.n)}</a>
              ${r.d ? `<div class="d">${esc(r.d)}</div>` : ''}
              <div class="where"><a class="chip" href="#s-${esc(r.s)}">${esc(s.short || r.s)}</a>${tps.slice(0, 3).map(t => `<a href="${tHref(r.s, t.id)}">${esc(t.title)}</a>`).join(' · ')}${tps.length > 3 ? ` +${tps.length - 3} more` : ''}<span>· ${esc(host)}</span></div>
            </div></div>`;
          }).join('') + (list.length > shown.length ? `<div style="padding:14px 0;text-align:center"><button class="btn small" type="button" id="more">Show ${Math.min(120, list.length - shown.length)} more</button></div>` : '');
        const more = $('#more');
        if (more) more.addEventListener('click', () => { rf.n += 120; draw(); });
      };
      draw();
      $('#rq').addEventListener('input', e => { rf.q = e.target.value; rf.n = 120; draw(); });
      $('#rs').addEventListener('change', e => { rf.s = e.target.value; rf.n = 120; draw(); });
      $$('.filters .seg button').forEach(b => b.addEventListener('click', () => { rf.k = b.dataset.k; rf.n = 120; $$('.filters .seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); }));
      // NPTEL course groups
      const groups = {};
      R.forEach(r => {
        const m = r.u.match(/nptel\.ac\.in\/(?:courses|content\/syllabus_pdf|content\/storage2\/courses|noc\/courses\/noc\d+\/SEM\d\/noc\d+-\w+)\/(\d{9})/) || r.u.match(/nptel\.ac\.in\/courses\/(\d{9})/) || r.u.match(/onlinecourses\.nptel\.ac\.in\/(noc\d+_[a-z]+\d+)/i);
        if (!m) return;
        const id = m[1];
        const g = groups[id] || (groups[id] = { id, names: [], subs: new Set(), topics: [], n: 0 });
        g.names.push(r.n); g.subs.add(r.s); g.n++;
        (r.t || []).forEach(tid => { const t = (SUB[r.s] || { topics: [] }).topics.find(x => x.id === tid); if (t && !g.topics.some(x => x.id === tid)) g.topics.push(Object.assign({ sid: r.s }, t)); });
      });
      const KNOWN = { '108105159': 'Network Analysis, IIT Kharagpur', '108106098': 'Introduction to Systems and Control' };
      const titleOf = g => {
        if (KNOWN[g.id]) return KNOWN[g.id];
        for (const n of g.names) { const q = n.match(/[“"]([^”"]{6,70})[”"]/); if (q && !/^(lecture|week|module|lec)\b/i.test(q[1])) return q[1]; }
        for (const n of g.names) { const p = n.match(/^(?:NPTEL\s*[,:—–-]?\s*)?(?:IIT [A-Za-z]+\s*[,:—–-]\s*)?([A-Z][^,(—–]{6,70}?)\s*(?:,\s*Prof|\(Prof|\s[—–-]\s*Prof|,\s*IIT|\(IIT)/); if (p && !/^(lecture|week|module|lec|nptel)\b/i.test(p[1])) return p[1].trim(); }
        return '';
      };
      const groupsArr = Object.values(groups).sort((a, b) => b.topics.length - a.topics.length || b.n - a.n);
      const card = g => {
        const name = titleOf(g);
        const href = /^\d{9}$/.test(g.id) ? `https://nptel.ac.in/courses/${g.id}` : `https://onlinecourses.nptel.ac.in/${g.id}/preview`;
        const tps = g.topics.slice(0, 3).map(t => esc(t.title)).join(', ') + (g.topics.length > 3 ? ` +${g.topics.length - 3} more` : '');
        return `<a class="course glass" href="${href}" target="_blank" rel="noopener"><span class="badge b-nptel" style="align-self:flex-start">NPTEL ${esc(g.id)}</span><b>${esc(name || 'NPTEL course ' + g.id)}</b><span>${[...g.subs].map(s => (SUB[s] || {}).short || s).join(', ')}${tps ? ' · used for ' + tps : ''}</span></a>`;
      };
      const c = $('#courses'), allBtn = $('#allCourses');
      if (c) {
        c.innerHTML = groupsArr.slice(0, 8).map(card).join('') || '<p class="muted">No NPTEL course pages found.</p>';
        if (groupsArr.length > 8 && allBtn) {
          allBtn.hidden = false; allBtn.textContent = `Show all ${groupsArr.length}`;
          allBtn.addEventListener('click', () => { c.innerHTML = groupsArr.map(card).join(''); allBtn.hidden = true; });
        }
      }
    }).catch(() => { const el = $('#courses'); if (el) el.innerHTML = '<p>Could not load the resource list. Reload the page to try again.</p>'; });
  }

  /* ---------- about ---------- */
  function vAbout() {
    return `
      <section class="head-card glass"><div class="crumbs"><span>About</span></div><h1>About GATE EC Hub</h1>
        <p class="muted" style="margin:8px 0 0;max-width:66ch">A free, all-in-one resource site for GATE Electronics and Communication. The content comes from topic-wise self-preparation guides written by teaching assistants. Each guide maps the syllabus to the best lectures, book chapters, notes and practice, with a note on why each one is worth your time.</p></section>
      <div class="about section" style="margin-top:16px">
        <section class="card glass"><h2>How to use it</h2>
          <ul><li>Open <a href="#subjects">Subjects</a>, pick a topic, and work through its resources in order: watch, read, then practise.</li>
          <li>Most rows link straight to the source. <span class="find-demo">Find book</span> opens the book on Google Books; <span class="find-demo">Search</span> appears where the guide named a resource without a link.</li>
          <li>Use the <a href="#planner">Planner</a> to spread topics across your weeks; tick topics as you finish them.</li>
          <li>Progress and your plan are saved in this browser. <a href="#account">Sign in</a> to keep them in your account and use them on any device.</li>
          <li>Each topic has a <b>Past GATE questions</b> button that opens the matching chapter of previous papers on ExamSIDE.</li>
          <li>Found a problem? Use <a href="#feedback">Feedback</a>, or the <b>Report a problem</b> button on any topic.</li></ul></section>
        <section class="card glass"><h2>Marks and study time</h2><p class="sub">Approximate GATE EC marks from recent papers, and our estimate of study hours from scratch.</p>
          <table class="wtable"><tbody>${M.map(s => `<tr><td>${esc(s.name)}</td><td>≈ ${s.marks} marks · ~${s.hours} h</td></tr>`).join('')}</tbody></table></section>
        <section class="card glass"><h2>Teams</h2><ul>${M.map(s => {
          const c = (s.credits || []).filter(x => !/coverage period|^team:/i.test(x)).map(x => x.replace(/^members:\s*/i, ''));
          return `<li><b>${esc(s.name)}</b>${c.length ? ': ' + esc(c.join('; ')) : ''}</li>`;
        }).join('')}</ul></section>
        <section class="card glass"><h2>Good to know</h2>
          <ul><li>This is not an official GATE website. Dates come from the <a href="${esc(SITE.officialSite)}" target="_blank" rel="noopener">official GATE 2027 site</a> and can change.</li>
          <li>All links go to the original publishers. Course pages and videos can move; if one breaks, the topic's other resources cover the same ground.</li>
          <li>Hours per topic are estimates based on how much material the guide lists.</li>
          <li>For maintainers: the site lives in a GitHub repository. Upload an updated guide to <code>guides-src</code> and the topic pages rebuild and republish on their own.</li></ul></section>
      </div>`;
  }

  /* ======================================================================
     Beyond GATE
     ====================================================================== */
  function vBeyond() {
    const card = (icon, title, body, links) => `<section class="card glass beyond-card"><div class="bc-head">${ic(icon)}<h2>${title}</h2></div>${body}
      ${links && links.length ? `<div class="row bc-links">${links.map(([u, l]) => `<a class="btn small" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)} ${ic('ext')}</a>`).join('')}</div>` : ''}</section>`;
    return `
      <section class="head-card glass"><div class="crumbs"><span>Beyond GATE</span></div><h1>Where a GATE EC score takes you</h1>
        <p class="muted" style="margin:8px 0 0;max-width:68ch">Admissions, PSU jobs and the other exams EC graduates often take alongside GATE, with the official sites. Every organisation changes its rules and dates each year, so read its current notice before you act. Checked on 12 December 2026.</p>
        <div class="tagline"><span class="chip">${ic('clock')} A GATE score stays valid for three years</span><span class="chip">${ic('info')} Not an official website</span></div></section>
      <div class="beyond section" style="margin-top:16px">
        ${card('book', 'M.Tech, MS and PhD at IISc and the IITs',
          `<p>Apply on each institute's own admission portal, usually between March and April once GATE results are out. Many departments add a written test or interview.</p>
           <p>Offers then arrive on <b>COAP</b>, the Common Offer Acceptance Portal, in rounds from about May to July. In each round you accept, keep or reject the offer you have. COAP is not an application form: you register there and still apply to every institute separately. The coordinating IIT, and so the COAP web address, changes every year.</p>`,
          [['https://iisc.ac.in/admissions/m-tech-m-des/', 'IISc M.Tech admissions']])}
        ${card('layers', 'M.Tech at NITs, IIITs and other central institutes',
          `<p><b>CCMT</b> runs one common registration and choice-filling for M.Tech seats at NITs, IIITs and other centrally funded technical institutes, based on your GATE score. Registration usually opens in spring, a little after GATE results.</p>`,
          [['https://ccmt.admissions.nic.in', 'CCMT portal']])}
        ${card('target', 'PSU jobs through GATE',
          `<p>Several public sector companies hire graduate engineers on their GATE score, then interview a shortlist. NTPC, NPCIL and POWERGRID have done this in recent years.</p>
           <p>Which companies take Electronics candidates, and when they apply, changes every year. Watch the careers pages of the companies you want from about December, because some ask you to apply before GATE results come out.</p>`, [])}
        ${card('cal', 'UPSC Engineering Services (ESE) 2027',
          `<p>A separate UPSC exam for Group A engineering posts. Electronics and Telecommunication is one of its four streams. It doesn't use GATE scores, but the syllabus overlaps heavily.</p>
           <ul><li>Notified on 16 September 2026</li><li>Preliminary exam: 31 January 2027</li><li>Main exam: 18 June 2027</li></ul>`,
          [['https://upsc.gov.in', 'UPSC website']])}
        ${card('spark', 'BARC scientific officers (OCES/DGFS) 2027',
          `<p>BARC trains Scientific Officers through its OCES and DGFS programmes. You get to the interview in one of two ways: BARC's own online test, or a valid GATE 2025, 2026 or 2027 score.</p>
           <ul><li>Apply by 12 January 2027</li><li>BARC online test: 13 and 14 March 2027</li><li>GATE score upload: 26 to 31 March 2027</li><li>Interviews: 11 May to 11 June 2027. The interview decides the final selection.</li></ul>`,
          [['https://barc.gov.in', 'BARC website']])}
        ${card('play', 'ISRO Scientist/Engineer ‘SC’ (Electronics)',
          `<p>ISRO's Centralised Recruitment Board hires Scientist/Engineer 'SC' in Electronics. Its July 2026 advertisement shortlisted candidates on their GATE score; other cycles have used ISRO's own written test. Each advertisement says which route it uses.</p>`,
          [['https://www.isro.gov.in/CurrentOpportunities.html', 'ISRO current opportunities']])}
      </div>
      <section class="quick glass section"><span>Keep in mind</span>Dates on this page come from each organisation's notice as of 12 December 2026. If something has changed, <a href="#feedback">tell us</a> and we'll update it.</section>`;
  }

  /* ======================================================================
     Accounts, sync and reports (Firebase; optional)
     ====================================================================== */
  let cloud = null;
  let cst = { ready: false, user: null, admin: false };
  let cloudStatus = 'off';            // off | idle (not loaded yet) | loading | ready | failed
  let sync = { state: 'idle', at: 0, err: '' };
  let pushTimer = null, lastUid;
  const cloudWanted = () => !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey) && !inFrame && /^https?:$/.test(location.protocol);

  function localChanged() {
    store.set('gatehub.dirty', 1);
    if (cloud && cst.user) { clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 1200); }
  }
  async function pushNow() {
    clearTimeout(pushTimer); pushTimer = null;
    if (!cloud || !cst.user) return;
    setSync('syncing');
    try {
      await cloud.save(done, store.get('gatehub.plan.v1', null));
      store.set('gatehub.dirty', 0);
      setSync('saved');
    } catch (e) { setSync('error', cloud.friendly(e)); }
  }
  const cleanDone = o => { const d = {}; Object.keys(o || {}).forEach(k => { if (/^[a-z]+\/[a-z0-9-]+$/.test(k)) d[k] = 1; }); return d; };
  const PLAN_KEYS = ['start', 'exam', 'hpw', 'rev', 'order', 'skipDone', 'optional', 'levels', 'include', 'excl'];
  function cleanPlan(p) {
    if (!p || typeof p !== 'object') return null;
    const o = {};
    PLAN_KEYS.forEach(k => { if (p[k] !== undefined) o[k] = p[k]; });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(o.exam || '')) return null;
    o.hpw = Math.min(80, Math.max(1, Number(o.hpw) || 20));
    o.levels = typeof o.levels === 'object' && o.levels ? Object.fromEntries(Object.entries(o.levels).filter(([k, v]) => SUB[k] && [0, 1, 2, 3].includes(v))) : {};
    o.include = typeof o.include === 'object' && o.include ? Object.fromEntries(Object.entries(o.include).filter(([k]) => SUB[k]).map(([k, v]) => [k, v !== false])) : {};
    o.excl = Array.isArray(o.excl) ? o.excl.filter(k => typeof k === 'string' && /^[a-z]+\/[a-z0-9-]+$/.test(k)).slice(0, 1500) : undefined;
    if (!o.excl) delete o.excl;
    return o;
  }
  /* First sync after sign-in. If this browser last synced with the same account and has no unsaved
     changes, the account's copy wins. If it holds progress made before signing in, both are combined.
     If it was last used with a different account, that progress stays out of this one. */
  async function pullMerge(uid) {
    setSync('syncing');
    try {
      const remote = await cloud.load();
      const owner = store.get('gatehub.syncedUid', '');
      const dirty = !!store.get('gatehub.dirty', 0);
      const before = JSON.stringify([Object.keys(done).sort(), store.get('gatehub.plan.v1', null)]);
      const rDone = cleanDone(remote && remote.done), rPlan = cleanPlan(remote && remote.plan);
      let upload = !remote;
      if (owner && owner !== uid) {
        done = rDone;
        if (rPlan) store.set('gatehub.plan.v1', rPlan); else { try { localStorage.removeItem('gatehub.plan.v1'); } catch (e) { /* ignore */ } }
        store.set('gatehub.planAt', remote ? remote.updatedAt : 0);
      } else if (owner === uid && !dirty) {
        if (remote) { done = rDone; if (rPlan) { store.set('gatehub.plan.v1', rPlan); store.set('gatehub.planAt', remote.updatedAt); } }
      } else {
        Object.keys(rDone).forEach(k => { done[k] = 1; });
        const localPlan = store.get('gatehub.plan.v1', null);
        if (rPlan && (!localPlan || remote.updatedAt > store.get('gatehub.planAt', 0))) { store.set('gatehub.plan.v1', rPlan); store.set('gatehub.planAt', remote.updatedAt); }
        upload = true;
      }
      store.set('gatehub.done.v1', done);
      store.set('gatehub.syncedUid', uid);
      if (upload) await cloud.save(done, store.get('gatehub.plan.v1', null));
      store.set('gatehub.dirty', 0);
      setSync('saved');
      if (JSON.stringify([Object.keys(done).sort(), store.get('gatehub.plan.v1', null)]) !== before && !['feedback', 'account'].includes(route().v)) { editing = false; render(); }
      else if (route().v === 'account') drawAccount();
    } catch (e) { console.warn(e); setSync('error', cloud.friendly(e)); }
  }
  function setSync(state, err) {
    sync = { state, at: state === 'saved' ? Date.now() : sync.at, err: err || '' };
    const el = $('#syncLine');
    if (el) el.innerHTML = syncText();
    paintAccountBtn();
  }
  function syncText() {
    if (sync.state === 'syncing') return `${ic('clock')} Saving to your account…`;
    if (sync.state === 'error') return `<span class="t-bad">${ic('info')} Not saved: ${esc(sync.err)}</span> <button class="btn ghost small" type="button" data-act="sync">Try again</button>`;
    if (sync.state === 'saved') return `<span class="t-ok">${ic('check')} Saved to your account at ${new Date(sync.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>`;
    return `${ic('check')} Saves to your account as you go`;
  }
  /* sign-in code (~110 KB) loads only when it's needed: signed in on this browser before, or opening Account or Feedback */
  function startCloudIfUsed() {
    if (!cloudWanted()) return;
    let seen = null;
    try { seen = localStorage.getItem('gatehub.cloud'); } catch (e) { /* storage unavailable */ }
    if (seen === '1' || ['account', 'feedback'].includes(route().v)) return initCloud();
    cloudStatus = 'idle';
    /* shortcut: people signed in before this check existed have no flag yet; Firebase's own database tells us. Remove after 2027 */
    if (seen === null && indexedDB.databases) indexedDB.databases().then(l => { if (l.some(d => d.name === 'firebaseLocalStorageDb')) initCloud(); }).catch(() => {});
  }
  function initCloud() {
    if (!cloudWanted()) { cloudStatus = 'off'; return; }
    if (cloudStatus === 'loading' || cloudStatus === 'ready') return;
    cloudStatus = 'loading';
    const fail = () => { if (cloudStatus === 'loading') { cloudStatus = 'failed'; refreshCloudViews(); } };
    window.addEventListener('gatecloud', () => {
      cloud = window.GateCloud; cloudStatus = 'ready';
      cloud.onChange(onAuth);
    }, { once: true });
    const s = document.createElement('script');
    s.type = 'module'; s.src = ver('assets/js/cloud.js'); s.onerror = fail;
    document.head.appendChild(s);
    setTimeout(fail, 20000);
  }
  function onAuth(st) {
    cst = st;
    const uid = st.user ? st.user.uid : null;
    if (st.ready) try { localStorage.setItem('gatehub.cloud', uid ? '1' : '0'); } catch (e) { /* storage unavailable */ }
    if (st.ready && uid !== lastUid) { lastUid = uid; if (uid) pullMerge(uid); }
    paintAccountBtn();
    refreshCloudViews();
  }
  function refreshCloudViews() { const v = route().v; if (v === 'account') drawAccount(); if (v === 'feedback') drawFeedback(); }
  function paintAccountBtn() {
    const b = $('#accountBtn');
    if (!b) return;
    const u = cst.user;
    b.classList.toggle('signed', !!u);
    b.classList.toggle('warn', sync.state === 'error');
    b.setAttribute('aria-label', u ? `Your account: ${u.name || u.email}` : 'Sign in or manage your progress');
    const want = u && u.photo ? `<img src="${esc(u.photo)}" alt="" width="32" height="32" referrerpolicy="no-referrer">` : u ? `<span class="initial">${esc((u.name || u.email || '?').trim().charAt(0).toUpperCase())}</span>` : ic('user');
    if (b.dataset.k !== want) { b.innerHTML = want; b.dataset.k = want; }
  }
  async function signIn(btn) {
    if (!cloud) return;
    if (btn) btn.disabled = true;
    try { await cloud.signIn(); } catch (e) { toast(cloud.friendly(e)); }
    if (btn) btn.disabled = false;
  }
  async function signOutNow() {
    if (!cloud) return;
    if (pushTimer) await pushNow();
    await cloud.signOut();
    setSync('idle');
    toast('Signed out. Your progress stays in this browser too.');
  }
  const download = (name, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  /* two-step buttons: first press arms, second press within 5 s confirms */
  function armed(btn, label) {
    if (btn.dataset.armed) return true;
    const orig = btn.innerHTML;
    btn.dataset.armed = 1; btn.classList.add('danger'); btn.innerHTML = label;
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove('danger'); btn.innerHTML = orig; } }, 5000);
    return false;
  }

  /* ---------- progress code (works without an account) ---------- */
  const b64e = s => btoa(unescape(encodeURIComponent(s)));
  const b64d = s => decodeURIComponent(escape(atob(s)));
  const progressCode = () => 'GATEHUB1:' + b64e(JSON.stringify({ d: Object.keys(done), p: store.get('gatehub.plan.v1', null) }));
  function readCode(text) {
    const m = String(text || '').trim().match(/^GATEHUB1:([A-Za-z0-9+/=\s]+)$/);
    if (!m) throw new Error('That doesn’t look like a progress code. It should start with GATEHUB1:');
    const o = JSON.parse(b64d(m[1].replace(/\s+/g, '')));
    const d = {}; (Array.isArray(o.d) ? o.d : []).forEach(k => { if (typeof k === 'string') d[k] = 1; });
    return { done: cleanDone(d), plan: cleanPlan(o.p) };
  }

  function vAccount() {
    return `
      <section class="head-card glass"><div class="crumbs"><span>Account</span></div><h1>Your progress, everywhere</h1>
        <p class="muted" style="margin:8px 0 0;max-width:66ch">Ticks and your study plan are always saved in this browser. Sign in with Google to keep them in your account too, so you can pick up on your phone, laptop or a lab computer.</p></section>
      <div class="acct section" style="margin-top:16px">
        <section class="card glass" id="acctCard"></section>
        <section class="card glass">
          <h2>Move progress without an account</h2>
          <p class="sub">Copy a progress code here, then paste it on another device. Ticks from both devices are kept, and the plan in the code replaces the plan there.</p>
          <div class="row"><button class="btn small" type="button" data-act="code">${ic('link')} Show my progress code</button></div>
          <textarea id="codeOut" class="code" rows="3" readonly hidden aria-label="Your progress code"></textarea>
          <label class="field" style="margin:16px 0 8px"><span>Paste a code</span><textarea id="codeIn" class="code" rows="3" placeholder="GATEHUB1:…" spellcheck="false"></textarea></label>
          <div class="row"><button class="btn small" type="button" data-act="load">${ic('down')} Load progress</button><button class="btn ghost small" type="button" data-act="clear">Clear this browser’s progress</button></div>
        </section>
        <section class="card glass">
          <h2>${ic('shield')} What is stored, and who can see it</h2>
          <ul class="plain-list">
            <li><b>In this browser:</b> your ticks and planner settings. Nothing leaves the browser unless you sign in.</li>
            <li><b>In your account (if you sign in):</b> your Google name, email and photo, your ticks, your planner settings, and any reports you send.</li>
            <li><b>Who can read it:</b> only you. The database rules block everyone else, including other signed-in users. Site admins can read reports you send, and nothing else of yours.</li>
            <li><b>Passwords:</b> never seen or stored. Google handles the sign-in.</li>
            <li><b>Leaving:</b> download everything as a file, or delete it all, from this page.</li>
          </ul>
        </section>
      </div>`;
  }
  function drawAccount() {
    const el = $('#acctCard');
    if (!el) return;
    const u = cst.user;
    if (cloudStatus === 'off' || cloudStatus === 'failed') {
      el.innerHTML = `<h2>Sign-in</h2><p class="sub">${cloudStatus === 'failed' ? 'Sign-in couldn’t load. Check your connection, or a content blocker, and reload the page.' : inFrame ? 'Sign-in works on the published site, not inside this preview.' : 'Sign-in isn’t set up for this copy of the site.'} Your progress is still saved in this browser, and you can move it with a progress code.</p>`;
      return;
    }
    if (!cst.ready) { el.innerHTML = `<h2>Sign-in</h2><p class="sub">Checking whether you’re signed in…</p>`; return; }
    if (!u) {
      el.innerHTML = `<h2>Sign in</h2><p class="sub">Use your Google account. Your ticks and plan from this browser are added to your account the first time you sign in.</p>
        <button class="btn primary" type="button" data-act="signin">${ic('user')} Sign in with Google</button>
        <p class="muted small" style="margin-top:12px">On a shared computer, sign out when you’re done.</p>`;
      return;
    }
    const n = Object.keys(done).length;
    el.innerHTML = `<div class="who">${u.photo ? `<img src="${esc(u.photo)}" alt="" width="32" height="32" referrerpolicy="no-referrer">` : `<span class="initial">${esc((u.name || u.email).charAt(0).toUpperCase())}</span>`}
        <div><b>${esc(u.name || 'Signed in')}</b><span>${esc(u.email)}</span>${cst.admin ? '<span class="chip" style="margin-top:4px">Admin</span>' : ''}</div></div>
      <p class="sync" id="syncLine">${syncText()}</p>
      <p class="sub">${n} topic${n === 1 ? '' : 's'} ticked${store.get('gatehub.plan.v1', null) ? ' and a study plan' : ''} in your account.</p>
      <div class="row">
        <button class="btn small" type="button" data-act="sync">${ic('check')} Sync now</button>
        <button class="btn small" type="button" data-act="signout">Sign out</button>
        ${cst.admin ? `<a class="btn small" href="#feedback">${ic('chat')} Tester reports</a>` : ''}
      </div>
      <div class="row" style="margin-top:12px">
        <button class="btn ghost small" type="button" data-act="export">${ic('down')} Download my data</button>
        <button class="btn ghost small" type="button" data-act="wipe">Delete my account data</button>
      </div>`;
  }
  async function accountClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !$('#acctCard')) return;
    const act = b.dataset.act;
    try {
      if (act === 'signin') await signIn(b);
      else if (act === 'signout') await signOutNow();
      else if (act === 'sync') { if (cst.user) await pushNow(); }
      else if (act === 'export') {
        const data = await cloud.exportMine();
        download('gate-ec-hub-my-data.json', JSON.stringify(data, null, 2), 'application/json');
      } else if (act === 'wipe') {
        if (!armed(b, 'Press again to delete everything')) return;
        b.disabled = true;
        await cloud.deleteMine();
        store.set('gatehub.syncedUid', '');
        store.set('gatehub.dirty', 1);
        await cloud.signOut();
        toast('Your account data is deleted and you’re signed out. This browser still has its own copy.');
      } else if (act === 'code') {
        const out = $('#codeOut');
        out.hidden = false; out.value = progressCode(); out.focus(); out.select();
        try { await navigator.clipboard.writeText(out.value); toast('Progress code copied.'); } catch (err) { toast('Select the code and copy it.'); }
      } else if (act === 'load') {
        const r = readCode($('#codeIn').value);
        const before = Object.keys(done).length;
        Object.assign(done, r.done);
        store.set('gatehub.done.v1', done);
        if (r.plan) savePlan(r.plan); else localChanged();
        toast(`Loaded. ${Object.keys(done).length - before} new tick${Object.keys(done).length - before === 1 ? '' : 's'}${r.plan ? ', and the plan from the code' : ''}.`);
        $('#codeIn').value = '';
        drawAccount();
      } else if (act === 'clear') {
        if (!armed(b, 'Press again to clear this browser')) return;
        done = {}; store.set('gatehub.done.v1', done);
        try { localStorage.removeItem('gatehub.plan.v1'); } catch (err) { /* ignore */ }
        if (cst.user) await pushNow(); else store.set('gatehub.dirty', 0);
        toast(cst.user ? 'Cleared here and in your account.' : 'Cleared this browser’s progress.');
        drawAccount();
      }
    } catch (err) { toast(err && err.message && !err.code ? err.message : cloud ? cloud.friendly(err) : 'That didn’t work.'); }
  }
  app.addEventListener('click', accountClick);

  /* ---------- feedback ---------- */
  const CATS = [['bug', 'Something is broken'], ['broken-link', 'A link doesn’t work'], ['content', 'Wrong or missing content'], ['design', 'Layout or display problem'], ['suggestion', 'Suggestion'], ['other', 'Other']];
  const CAT = Object.fromEntries(CATS);
  const STATUS = { open: 'Open', 'in-progress': 'In progress', resolved: 'Resolved', 'wont-fix': 'Won’t fix' };
  let adminFilter = 'open';
  const deviceInfo = () => {
    const ua = navigator.userAgent;
    const os = /Android [\d.]+/.exec(ua) || /iPhone OS [\d_]+/.exec(ua) || /iPad/.exec(ua) || /Windows NT [\d.]+/.exec(ua) || /Mac OS X [\d_]+/.exec(ua) || /CrOS|Linux/.exec(ua) || ['Other'];
    const br = /Edg\/\d+/.exec(ua) || /OPR\/\d+/.exec(ua) || /SamsungBrowser\/\d+/.exec(ua) || /Firefox\/\d+/.exec(ua) || /CriOS\/\d+/.exec(ua) || /Chrome\/\d+/.exec(ua) || /Version\/[\d.]+ .*Safari/.exec(ua) || ['Browser'];
    return `${os[0].replace(/_/g, '.')} · ${br[0].replace(/ .*Safari/, ' Safari')} · ${window.innerWidth}×${window.innerHeight}`.slice(0, 200);
  };
  const ghIssue = () => `https://github.com/${SITE.repo || ''}/issues/new?title=${encodeURIComponent('Report: ')}&body=${encodeURIComponent('Page:\n\nWhat happened:\n\nDevice: ' + deviceInfo())}`;

  function vFeedback() {
    return `
      <section class="head-card glass"><div class="crumbs"><span>Feedback</span></div><h1>Feedback and reports</h1>
        <p class="muted" style="margin:8px 0 0;max-width:66ch">Found a broken link, a wrong formula, or something that looks off on your phone? Tell the team here. Reports go only to the site admins, and you can follow their replies on this page.</p></section>
      <div class="fb section" style="margin-top:16px">
        <section class="card glass" id="fbForm"></section>
        <section class="card glass" id="fbMine"><h2>Your reports</h2><p class="sub">Sign in to see reports you’ve sent and any replies.</p></section>
      </div>
      <section class="card glass section" id="fbAdmin" hidden></section>`;
  }
  function drawFeedback() {
    const f = $('#fbForm');
    if (!f) return;
    const alt = SITE.repo ? `<p class="muted small" style="margin-top:14px">No Google account? <a href="${esc(ghIssue())}" target="_blank" rel="noopener">Open an issue on GitHub</a> instead.</p>` : '';
    if (cloudStatus === 'off' || cloudStatus === 'failed' || !cst.ready || !cst.user) {
      const why = cloudStatus === 'failed' ? 'Sign-in couldn’t load. Check your connection and reload.'
        : cloudStatus === 'off' ? (inFrame ? 'Reports work on the published site, not inside this preview.' : 'Reports aren’t set up for this copy of the site.')
        : !cst.ready ? 'Checking whether you’re signed in…' : 'Sign in with Google to send a report. It lets us reply to you and keeps out spam. Only your name and email are attached.';
      f.innerHTML = `<h2>Send a report</h2><p class="sub">${why}</p>${cloudStatus === 'ready' && cst.ready ? `<button class="btn primary" type="button" data-fb="signin">${ic('user')} Sign in with Google</button>` : ''}${alt}`;
      const m = $('#fbMine'); if (m) m.innerHTML = '<h2>Your reports</h2><p class="sub">Sign in to see reports you’ve sent and any replies.</p>';
      const a = $('#fbAdmin'); if (a) a.hidden = true;
      return;
    }
    let ctx = '';
    try { ctx = sessionStorage.getItem('gatehub.reportPage') || ''; } catch (e) { /* ignore */ }
    f.innerHTML = `<h2>Send a report</h2>
      <form id="fbF" novalidate>
        <label class="field"><span>What kind of problem?</span><select id="fbCat">${CATS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label class="field"><span>Where is it?</span><input type="text" id="fbPage" maxlength="300" value="${esc(ctx)}" placeholder="Page or topic, e.g. Signals › Fourier series…"></label>
        <label class="field"><span>What happened?</span><textarea id="fbMsg" rows="6" maxlength="2000" placeholder="What you saw, and what you expected. For a broken link, say which row."></textarea>
          <small id="fbCount">0 / 2000</small></label>
        <p class="muted small">Your device and screen size are added to help fix layout problems: <code>${esc(deviceInfo())}</code></p>
        <div class="row"><button class="btn primary" type="submit" id="fbSend">${ic('chat')} Send report</button><span class="muted small">Signed in as ${esc(cst.user.email)}</span></div>
      </form>${alt}`;
    const msg = $('#fbMsg');
    msg.addEventListener('input', () => { $('#fbCount').textContent = `${msg.value.length} / 2000`; });
    $('#fbF').addEventListener('submit', sendReport);
    drawMine();
    drawAdmin();
  }
  async function sendReport(e) {
    e.preventDefault();
    const msg = $('#fbMsg').value.trim();
    if (msg.length < 5) { toast('Write a little more about the problem.'); $('#fbMsg').focus(); return; }
    const btn = $('#fbSend');
    btn.disabled = true;
    try {
      await cloud.report({ category: $('#fbCat').value, page: $('#fbPage').value.trim(), message: msg.slice(0, 2000), device: deviceInfo() });
      try { sessionStorage.removeItem('gatehub.reportPage'); } catch (err) { /* ignore */ }
      $('#fbMsg').value = ''; $('#fbPage').value = ''; $('#fbCount').textContent = '0 / 2000';
      toast('Thanks! Your report was sent to the admins.');
      drawMine(); drawAdmin();
    } catch (err) {
      toast(/permission/.test((err && err.code) || '') ? 'You can send one report a minute. Wait a moment, then try again.' : cloud.friendly(err), 5000);
    }
    btn.disabled = false;
  }
  const when = ms => ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'just now';
  const statusChip = s => `<span class="st st-${esc(s)}">${esc(STATUS[s] || s)}</span>`;
  async function drawMine() {
    const m = $('#fbMine');
    if (!m || !cst.user) return;
    m.innerHTML = '<h2>Your reports</h2><p class="sub">Loading…</p>';
    try {
      const list = await cloud.myReports();
      m.innerHTML = `<h2>Your reports</h2>${list.length ? list.map(r => `<div class="rep">
          <div class="rep-top">${statusChip(r.status)}<span class="badge">${esc(CAT[r.category] || r.category)}</span><span class="muted small">${when(r.createdAt)}</span></div>
          ${r.page ? `<div class="muted small">${esc(r.page)}</div>` : ''}<p class="rep-msg">${esc(r.message)}</p>
          ${r.reply ? `<div class="reply"><b>Reply from the team</b><p>${esc(r.reply)}</p></div>` : ''}
          <button class="btn ghost small" type="button" data-fb="withdraw" data-id="${esc(r.id)}">Withdraw</button></div>`).join('') : '<p class="sub">You haven’t sent any reports yet.</p>'}`;
    } catch (e) { m.innerHTML = `<h2>Your reports</h2><p class="sub">${esc(cloud.friendly(e))}</p>`; }
  }
  async function drawAdmin() {
    const a = $('#fbAdmin');
    if (!a) return;
    if (!cst.admin) { a.hidden = true; return; }
    a.hidden = false;
    a.innerHTML = '<h2>All tester reports</h2><p class="sub">Loading…</p>';
    let list;
    try { list = await cloud.allReports(); } catch (e) { a.innerHTML = `<h2>All tester reports</h2><p class="sub">${esc(cloud.friendly(e))}</p>`; return; }
    const count = s => list.filter(r => s === 'all' || r.status === s).length;
    const shown = list.filter(r => adminFilter === 'all' || r.status === adminFilter);
    a.innerHTML = `<div class="section-head" style="margin:0 0 12px"><div><h2>All tester reports</h2><p>Only admins see this. Testers see your reply under their report.</p></div>
        <button class="btn small" type="button" data-fb="csv">${ic('down')} Download CSV</button></div>
      <div class="seg" role="group" aria-label="Filter by status">${[['open', 'Open'], ['in-progress', 'In progress'], ['resolved', 'Resolved'], ['wont-fix', 'Won’t fix'], ['all', 'All']].map(([v, l]) => `<button type="button" data-fb="filter" data-v="${v}" aria-pressed="${adminFilter === v}">${l} (${count(v)})</button>`).join('')}</div>
      <div class="admin-list">${shown.length ? shown.map(r => `<div class="rep" data-id="${esc(r.id)}">
          <div class="rep-top">${statusChip(r.status)}<span class="badge">${esc(CAT[r.category] || r.category)}</span><span class="muted small">${when(r.createdAt)} · ${esc(r.name || '')} &lt;${esc(r.email)}&gt;</span></div>
          ${r.page ? `<div class="small"><b>Where:</b> ${esc(r.page)}</div>` : ''}
          <p class="rep-msg">${esc(r.message)}</p>
          <div class="muted small">${esc(r.device)}</div>
          <div class="admin-act">
            <select aria-label="Status">${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${r.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <textarea rows="2" maxlength="2000" placeholder="Reply to the tester (optional)" aria-label="Reply">${esc(r.reply)}</textarea>
            <div class="row"><button class="btn small primary" type="button" data-fb="save">Save</button><button class="btn ghost small" type="button" data-fb="del">Delete</button></div>
          </div></div>`).join('') : '<p class="sub" style="margin-top:12px">Nothing here.</p>'}</div>`;
    a._list = list;
  }
  async function feedbackClick(e) {
    const b = e.target.closest('[data-fb]');
    if (!b) return;
    const act = b.dataset.fb;
    try {
      if (act === 'signin') await signIn(b);
      else if (act === 'withdraw') {
        if (!armed(b, 'Press again to withdraw')) return;
        await cloud.deleteReport(b.dataset.id); toast('Report withdrawn.'); drawMine(); drawAdmin();
      } else if (act === 'filter') { adminFilter = b.dataset.v; drawAdmin(); }
      else if (act === 'save') {
        const box = b.closest('.rep');
        b.disabled = true;
        await cloud.answer(box.dataset.id, $('select', box).value, $('textarea', box).value.trim().slice(0, 2000));
        toast('Saved. The tester sees your reply on their Feedback page.'); drawAdmin();
      } else if (act === 'del') {
        if (!armed(b, 'Press again to delete')) return;
        await cloud.deleteReport(b.closest('.rep').dataset.id); toast('Report deleted.'); drawAdmin();
      } else if (act === 'csv') {
        const list = ($('#fbAdmin') || {})._list || [];
        const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
        const rows = [['created', 'status', 'category', 'name', 'email', 'page', 'message', 'device', 'reply']].concat(list.map(r => [new Date(r.createdAt).toISOString(), r.status, r.category, r.name, r.email, r.page, r.message, r.device, r.reply]));
        download('gate-ec-hub-reports.csv', rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
      }
    } catch (err) { b.disabled = false; toast(cloud ? cloud.friendly(err) : 'That didn’t work.'); }
  }
  app.addEventListener('click', feedbackClick);

  /* ---------- small helpers ---------- */
  let toastT;
  function toast(msg, ms = 3600) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  function vNotFound() {
    return `<section class="head-card glass"><h1>Page not found</h1><p class="muted">That page doesn't exist. <a href="#home">Go to the home page</a>.</p></section>`;
  }

  /* ======================================================================
     Router
     ====================================================================== */
  function route() {
    const h = decodeURIComponent(location.hash.slice(1)) || 'home';
    if (h.startsWith('t-')) { const k = h.slice(2), i = k.indexOf('--'); return { v: 'topic', tab: 'subjects', sid: k.slice(0, i), tid: k.slice(i + 2) }; }
    if (h.startsWith('s-')) return { v: 'subject', tab: 'subjects', sid: h.slice(2) };
    if (h.startsWith('week-')) return { v: 'planner', tab: 'planner' };
    if (['home', 'subjects', 'planner', 'resources', 'about', 'beyond', 'feedback', 'account'].includes(h)) return { v: h, tab: h };
    return { v: 'home', tab: 'home' };
  }
  let last = '', prevHash = '#home';
  function render() {
    if (location.hash === '#look') {   /* footer anchor, not a page: keep the current page and scroll down */
      history.replaceState(null, '', prevHash);
      toggleMore(false);
      if (app.firstElementChild && !app.querySelector('.boot')) { const lk = $('#look'); if (lk) lk.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    }
    prevHash = location.hash || '#home';
    const r = route();
    const key = r.v + (r.sid || '') + (r.tid || '');
    const html = r.v === 'home' ? vHome() : r.v === 'subjects' ? vSubjects() : r.v === 'subject' ? vSubject(r.sid)
      : r.v === 'topic' ? vTopic(r.sid, r.tid) : r.v === 'planner' ? vPlanner() : r.v === 'resources' ? vResources() : r.v === 'about' ? vAbout()
      : r.v === 'beyond' ? vBeyond() : r.v === 'feedback' ? vFeedback() : r.v === 'account' ? vAccount() : vNotFound();
    if (cloudStatus === 'idle' && (r.v === 'account' || r.v === 'feedback')) initCloud();
    app.innerHTML = html;
    if (r.v === 'subject') wireSidebar();
    if (r.v === 'topic') { wireSidebar(); afterTopic(r.sid, r.tid); }
    if (r.v === 'planner') { if ($('#planSummary')) wirePlannerForm(); else wirePlan(); }
    if (r.v === 'resources') wireResources();
    if (r.v === 'home') wireHome();
    if (r.v === 'account') drawAccount();
    if (r.v === 'feedback') drawFeedback();
    const fresh = key !== last;
    if (fresh) { window.scrollTo(0, 0); last = key; if (document.activeElement && document.activeElement !== document.body && !app.contains(document.activeElement) && !pal.contains(document.activeElement)) app.focus({ preventScroll: true }); }
    const titles = { home: '', subjects: 'Subjects', planner: 'Planner', resources: 'All resources', about: 'About', beyond: 'Beyond GATE', feedback: 'Feedback', account: 'Account' };
    const s = SUB[r.sid];
    const t = s && r.tid ? s.topics.find(x => x.id === r.tid) : null;
    document.title = [t ? t.title : s ? s.name : titles[r.v], SITE.name || 'GATE EC Hub'].filter(Boolean).join(' · ');
    setTab(r.tab);
    toggleMore(false);
    if (fresh) enter();
    count();
    requestAnimationFrame(onScrollFrame);
  }
  /* moving between pages: the old page fades away (a snapshot, so its glass stays intact), and the new
     page's cards rise and frost in one after another, numbers counting up and bars filling */
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let quiet = false;   /* set when a poster zoom already covers the page change */
  function go() {
    if (!quiet && document.startViewTransition && !calmMotion.matches && last && location.hash !== '#look') document.startViewTransition(render);
    else render();
    quiet = false;
  }
  function enter() {
    if (calmMotion.matches) return;
    const vh = innerHeight;
    let n = 0;
    $$('.glass, .section-head', app).forEach(el => {
      if (el.parentElement.closest('.glass') || el.getBoundingClientRect().top > vh) return;   /* only top-level cards on screen */
      const d = Math.min(n++, 10) * 60;
      el.style.setProperty('--d', d + 'ms');
      el.classList.add('in');
      setTimeout(() => el.classList.remove('in'), d + 1100);   /* so content redrawn later doesn't replay it */
      $$('.stat b, .ring .num b', el).forEach(b => countUp(b, d + 120));
    });
  }
  function countUp(b, delay) {
    const txt = b.textContent, m = txt.match(/^(\D*)([\d,]+)(\D*)$/);
    if (!m) return;
    const to = +m[2].replace(/,/g, ''), fmt = v => m[1] + (m[2].includes(',') ? v.toLocaleString('en-IN') : v) + m[3];
    if (!to) return;
    const t0 = performance.now() + delay, dur = 900;
    b.textContent = fmt(0);
    const step = t => {
      const k = Math.min(1, Math.max(0, (t - t0) / dur));
      b.textContent = k < 1 ? fmt(Math.round(to * (1 - Math.pow(1 - k, 3)))) : txt;
      if (k < 1 && b.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  /* home: the subject list beside the ring. The current subject (under your pointer, or reached by
     scrolling) gets the arrow, and the ring stops and turns its poster to the front */
  let homeCur = -1;
  function setCur(i) {
    if (i === homeCur) return;
    homeCur = i;
    $$('.stage-index li').forEach((li, j) => { li.classList.toggle('on', j === i); li.style.setProperty('--dist', Math.abs(j - i)); });
    $$('.orb').forEach((o, j) => o.classList.toggle('cur', j === i));
    kickSpin();
  }
  function wireHome() {
    homeCur = -1; setCur(0);
    hs.spin = 0; hs.cards = ''; hs.p = -1; hs.vel = 0;
    const plain = e => calmMotion.matches || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
    const list = $('.stage-index'), pick = e => { const a = e.target.closest('a[data-i]'); if (a) setCur(+a.dataset.i); };
    list.addEventListener('pointerover', pick);
    list.addEventListener('focusin', pick);
    list.addEventListener('click', e => {
      const l = e.target.closest('a[data-i]');
      if (!l || plain(e)) return;
      e.preventDefault(); setCur(+l.dataset.i);
      const o = $$('.orb')[+l.dataset.i];
      openPoster(o.firstElementChild, o);
    });
    $('.orbit').addEventListener('click', e => {
      const o = e.target.closest('.orb');
      if (!o || plain(e)) return;
      e.preventDefault(); openPoster(e.target.closest('.face'), o);
    });
    $$('.split', app).forEach(h => splitIO.observe(h));
  }
  /* opening a subject: its A4 poster grows to fill the screen, the subject page is drawn underneath,
     and the poster slides up like a page to reveal it */
  function openPoster(face, o) {
    if ($('.zoom')) return;
    const r = face.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const h0 = r.height, w0 = h0 / 1.414, x0 = r.left + (r.width - w0) / 2;   /* the ring tilts the card, so take its height and keep A4 */
    const k0 = h0 / 232, k1 = Math.min(vh / 232, vw / 164, 3);   /* 232 px is the poster's height at font-size 16px */
    const z = document.createElement('div');
    z.className = 'zoom poster';
    for (const v of ['--a', '--b']) z.style.setProperty(v, o.style.getPropertyValue(v));   /* the subject's colours (not the ring position) */
    z.innerHTML = face.querySelector('.poster').innerHTML;
    document.body.append(z); o.style.visibility = 'hidden';
    z.animate([{ left: x0 + 'px', top: r.top + 'px', width: w0 + 'px', height: h0 + 'px', fontSize: 16 * k0 + 'px', borderRadius: 14 * k0 + 'px' },
      { left: '0px', top: '0px', width: vw + 'px', height: vh + 'px', fontSize: 16 * k1 + 'px', borderRadius: '0px' }],
      { duration: 750, easing: 'cubic-bezier(.6, 0, .15, 1)', fill: 'forwards' })
      .onfinish = () => {
        quiet = true; location.hash = o.getAttribute('href');
        z.animate([{ transform: 'none' }, { transform: 'translateY(-104%)' }], { duration: 750, delay: 150, easing: 'cubic-bezier(.7, 0, .2, 1)', fill: 'forwards' })
          .onfinish = () => z.remove();
      };
  }
  /* section titles spell themselves in when they first come into view */
  const splitIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); splitIO.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });

  /* scrolling: the ticks on the page edge follow along. The home stage stays pinned and everything in it
     moves only as you scroll:
       0 – .05  the headline fades; the posters wait round the edges of the screen, clear of it
     .05 – .26  one after another, the posters fly in, line up with their place, and slide in to stand like
                pages round a spine (a library), which then turns on its own. Each moves only within its own
                page, so none crosses another; in flight they curl like paper and blur with speed
     .34 – .46  the pages move out, then swing round to face outwards, opening the library into a ring
     .52 – .62  the ring slides to the side and leans over, and the subject list comes out
     .64 – 1    the arrow steps down the list; the ring stops and turns each subject to the front
     Only transforms and opacity change, so the browser never has to lay the page out again. */
  /* paper grain for the posters: a small tile of faint light and dark specks, painted once */
  try {
    const c = document.createElement('canvas'); c.width = c.height = 180;
    const g = c.getContext('2d'), img = g.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.random() < .5 ? 0 : 255; img.data[i + 3] = Math.random() * 26; }
    g.putImageData(img, 0, 0);
    /* its own rule with no style variables in it: a rule that mixes this long image with var() is re-read for
       every poster on every frame */
    const st = document.createElement('style');
    st.textContent = `.poster::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: url(${c.toDataURL()}) 0 0 / 180px; }`;
    document.head.append(st);
  } catch (e) { /* no canvas: the posters simply stay smooth */ }
  const ticks = $('#ticks'), narrow = matchMedia('(max-width: 720px)');
  const clamp01 = v => Math.min(1, Math.max(0, v)), ease = t => t * t * (3 - 2 * t), norm = d => ((d + 180) % 360 + 360) % 360 - 180;
  /* where each poster waits before you scroll: round the edges of the screen, clear of the headline.
     x and y are fractions of the stage from its middle, then depth (px), turn and lean (deg) */
  const SCATTER = {
    wide: [[-.3, -.5, 60, 14, -10], [-.05, -.55, -120, -20, 8], [.22, -.5, 100, 18, -6], [.46, -.25, 40, -16, 10], [.46, .22, 140, 24, -8],
      [.34, .52, -80, -12, 6], [.08, .55, 120, 20, -10], [-.22, .52, -40, -26, 12], [-.46, .18, 160, 16, -4], [-.46, -.3, -60, -10, 9]],
    narrow: [[-.5, -.38, 40, 16, -10], [-.24, -.35, 0, -20, 8], [.02, -.41, 60, 22, -6], [.27, -.36, 20, -14, 12], [.52, -.4, 80, 26, -8],
      [-.52, .34, 30, -18, 6], [-.26, .36, 0, 24, -12], [0, .33, 50, -22, 10], [.25, .35, 10, 18, -6], [.5, .34, 60, -26, 8]]
  };
  const hs = { r: 0, sel: false, on: false, spin: 0, t: 0, raf: 0, cards: '', p: 0, vel: 0 };   /* home stage: how gathered the posters are, selecting, visible, spin angle */
  function spinTick(t) {
    hs.raf = 0;
    const el = $('.orbit-spin');
    if (!el) return;
    const dt = hs.t ? Math.min(.05, (t - hs.t) / 1000) : 0;
    hs.t = t;
    let more = false;
    if (hs.sel) {   /* turn the chosen subject to the front */
      const gap = norm(-Math.max(homeCur, 0) * 36 - hs.spin);
      hs.spin += gap * (1 - Math.exp(-dt * 6));
      more = Math.abs(gap) > .05;
    } else if (hs.r === 1) { hs.spin -= dt * 360 / 32; more = true; }   /* one turn every 32 s */
    if (hs.r === 1) hs.spin = norm(hs.spin);
    el.style.transform = `rotateY(${(hs.spin * hs.r).toFixed(2)}deg)`;   /* unwinds as the posters scatter again */
    if (more && hs.on) hs.raf = requestAnimationFrame(spinTick); else hs.t = 0;
  }
  function kickSpin() { if (!hs.raf) hs.raf = requestAnimationFrame(spinTick); }
  let sraf = 0;
  function onScrollFrame() {
    sraf = 0;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (ticks) { ticks.style.setProperty('--sp', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0); ticks.hidden = max < 200; }
    const stage = $('.stage');
    if (!stage || calmMotion.matches) return;
    const pin = stage.firstElementChild, r = stage.getBoundingClientRect(), pr = pin.getBoundingClientRect();
    const p = clamp01((pr.top - r.top) / ((r.height - pr.height) || 1)), n = narrow.matches;
    const al = clamp01((p - .05) / .21), a = ease(al), b = ease(clamp01((p - .34) / .12)), k = ease(clamp01((p - .52) / .1));
    hs.vel = hs.p < 0 ? 0 : Math.max(Math.abs(p - hs.p), hs.vel * .82); hs.p = p;   /* scroll speed, easing off after you stop */
    const orbit = pin.firstElementChild, move = orbit.firstElementChild, tilt = move.firstElementChild, orbs = tilt.firstElementChild.children;
    hs.on = r.bottom > 0; hs.r = a; hs.sel = p > .63;
    stage.classList.toggle('ringed', b > .5);
    orbit.classList.toggle('away', !hs.on);
    /* 1. posters: from the edges, into the library, out into the ring (only rewritten while that is happening) */
    const key = `${al.toFixed(4)} ${b.toFixed(4)} ${pr.width} ${pr.height}`, blurNow = hs.vel > .0004;
    if (key !== hs.cards || blurNow || hs.blurred) {
      const fresh = key !== hs.cards;
      hs.cards = key; hs.blurred = blurNow;
      const S = SCATTER[n ? 'narrow' : 'wide'], cs = getComputedStyle(orbs[0]), R = parseFloat(cs.getPropertyValue('--R'));
      const cw = parseFloat(cs.width) / 2 + 14, ch = parseFloat(cs.height) / 2 + 14, P = parseFloat(getComputedStyle(orbit).perspective);
      const intro = $('.stage-intro', pin), ax = orbit.clientWidth / 2, ay = orbit.clientHeight * (n ? .45 : .48);   /* the ring's anchor in the stage */
      const L = intro.offsetLeft - ax, Rt = L + intro.offsetWidth, T = intro.offsetTop - ay, B = T + intro.offsetHeight;
      const b1 = clamp01(b * 2), b2 = clamp01(b * 2 - 1);   /* library to ring: first move out, then swing round */
      [...orbs].forEach((o, i) => {
        const [sx, sy, sz, sr, sq] = S[i % S.length], ring = norm(i * 36), f = P / (P - sz), dir = i % 2 ? 1 : -1;
        const ai = ease(clamp01((al - i * .03) / .73)), u = clamp01(ai / .6), v = clamp01((ai - .6) / .4);   /* this poster's own flight */
        const fly = Math.sin(Math.PI * u) + .7 * Math.sin(Math.PI * b);   /* 1 mid-flight, 0 at rest */
        if (fresh) {
          let x = sx * pr.width, y = sy * pr.height;
          /* if a waiting poster would cover the headline (small screens), push it straight out until it clears */
          const clear = (x > 0 ? x - cw >= Rt / f : x + cw <= L / f) || (y > 0 ? y - ch >= B / f : y + ch <= T / f);
          if (!clear) { const t = Math.min(x ? (x > 0 ? Rt / f + cw : L / f - cw) / x : Infinity, y ? (y > 0 ? B / f + ch : T / f - ch) / y : Infinity); x *= t; y *= t; }
          /* fly to a spot well outside the spine, already turned side-on like a page (u), then slide in along
             that page (v); for the ring, move out to R (b1) and swing round to face outwards (b2) */
          const D = R * 1.25 * u + (cw - R * 1.25) * v + (R - cw) * b1;
          o.style.transform = `translate3d(${(x * (1 - u)).toFixed(1)}px, ${(y * (1 - u)).toFixed(1)}px, ${(sz * (1 - u)).toFixed(1)}px) `
            + `rotateY(${(sr + (ring - sr) * u).toFixed(2)}deg) translateZ(${D.toFixed(1)}px) `
            + `rotateY(${(90 * u * (1 - b2)).toFixed(2)}deg) rotateZ(${(sq * (1 - u)).toFixed(2)}deg)`;
          /* the ends curl: some at rest, most in flight (some sheets flick the other way), least in the ring so posters read well */
          const curl = 10 - 3 * ai - 3 * b + 14 * Math.sin(Math.PI * u) * (dir > 0 ? 1 : -.4) + 8 * Math.sin(Math.PI * b);
          const c = Math.round(curl * 2) / 2;
          if (c !== o.$curl) {
            o.$curl = c;
            /* each hinge is turned directly (a shared style variable would make the browser recheck every element in the poster);
               the second hinge out turns 0.35 of the curl, the outermost the full curl; the back's turn the other way */
            o.$hinges ??= [...o.querySelectorAll('.strip')].map(e => { const lvl = e.parentElement.classList.contains('strip') ? (e.parentElement.parentElement.classList.contains('strip') ? 1 : .35) : 0;
              return [e, lvl * (e.classList.contains('d') ? 1 : -1) * (e.closest('.back') ? -1 : 1)]; }).filter(h => h[1]);
            for (const [e, f] of o.$hinges) e.style.transform = `rotateX(${(c * f).toFixed(1)}deg)`;
          }
        }
        /* motion blur with faint red and blue fringes: grows with scroll speed while this poster is moving;
           steps of 0.5 px, so it repaints rarely */
        const mb = blurNow ? Math.min(4, Math.round(hs.vel * 900 * fly * 2) / 2) : 0;
        if (mb !== o.$mb) {
          o.$mb = mb;
          const fx = mb ? `blur(${mb}px) drop-shadow(${mb * 1.5}px 0 0 rgb(255 40 90 / .3)) drop-shadow(${-mb * 1.5}px 0 0 rgb(40 160 255 / .3))` : '';
          for (const face of o.children) face.style.filter = fx;
        }
      });
    }
    if (hs.vel > .0004) { cancelAnimationFrame(sraf); sraf = requestAnimationFrame(onScrollFrame); } else hs.vel = 0;   /* let the blur fade after you stop */
    /* 2. the ring: leans back as it forms, then slides to the side */
    const y0 = n ? 45 : 48;   /* % of the stage */
    let x = 27 * k, y = 2 * k, sc = 1 - .1 * k;
    if (n) {   /* phones: the ring goes below the list, sized to fit the space above the tab bar (84 px) */
      const idx = $('.stage-index', pin), top = idx.offsetTop + idx.offsetHeight, bot = orbit.clientHeight - 84;
      const need = orbs[0].offsetHeight * 1.35 + parseFloat(getComputedStyle(orbs[0]).getPropertyValue('--R')) * .5;
      x = 12 * k; y = ((top + bot) / 2 / orbit.clientHeight * 100 - y0) * k; sc = 1 - (1 - Math.min(.9, (bot - top) / need)) * k;
    }
    orbit.style.perspectiveOrigin = `${(50 + x).toFixed(2)}% ${(y0 + y).toFixed(2)}%`;
    sc *= 1 + .35 * a * (1 - b);   /* the library stands a little larger than the ring */
    move.style.transform = `translate(${(pr.width * x / 100).toFixed(1)}px, ${(pr.height * y / 100).toFixed(1)}px) scale(${sc.toFixed(3)})`;
    tilt.style.transform = `rotateZ(${(-7 * k).toFixed(2)}deg) rotateX(${(-20 * a + 8 * b - 2 * k).toFixed(2)}deg)`;   /* the library seen from above */
    /* 3. the headline fades before the posters move */
    const intro = $('.stage-intro', pin), o = clamp01(1 - p / .05);
    intro.style.opacity = o.toFixed(3); intro.style.visibility = o ? '' : 'hidden';
    /* 4. the list, and the arrow stepping down it */
    stage.classList.toggle('listing', p > .6);
    if (hs.sel) setCur(Math.min(M.length - 1, Math.floor(clamp01((p - .65) / .34) * M.length)));
    kickSpin();
  }
  addEventListener('scroll', () => { if (!sraf) sraf = requestAnimationFrame(onScrollFrame); }, { passive: true });

  const themeBtn = $('#themeBtn');
  if (themeBtn && window.GateLook) {
    const label = () => themeBtn.setAttribute('aria-label', GateLook.isDark() ? 'Switch to light mode' : 'Switch to dark mode');
    themeBtn.addEventListener('click', () => {
      const r = themeBtn.getBoundingClientRect();
      GateLook.set('mode', GateLook.isDark() ? 'light' : 'dark', r.left + r.width / 2, r.top + r.height / 2);
    });
    window.addEventListener('gatehub-look', label);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', label);
    label();
  }
  const moreBtn = $('#moreBtn'), sheet = $('#moreSheet');
  function setTab(tab) {
    const shown = el => el && el.getClientRects().length > 0;
    let el = $$('.tabs a').find(a => a.dataset.tab === tab && shown(a));
    if (!el && ['beyond', 'feedback', 'about', 'account'].includes(tab) && shown(moreBtn) && !(tab === 'account' && shown($('#accountBtn')))) el = moreBtn;
    $$('.tabs a, .tabs .more-btn').forEach(a => { const on = a === el; a.classList.toggle('on', on); if (on && a.tagName === 'A') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $$('a', sheet).forEach(a => { if (a.getAttribute('href') === '#' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const ab = $('#accountBtn');
    if (ab) ab.classList.toggle('on', tab === 'account');
    const lens = $('.lens');
    if (el && lens) {
      lens.style.left = el.offsetLeft + 'px'; lens.style.width = el.offsetWidth + 'px'; lens.style.opacity = 1;
      if (lastTab && lastTab !== el && !matchMedia('(prefers-reduced-motion: reduce)').matches) { lens.classList.remove('jelly'); void lens.offsetWidth; lens.classList.add('jelly'); }
    } else if (lens) lens.style.opacity = 0;
    lastTab = el;
  }
  let lastTab = null;
  function toggleMore(open) {
    if (!sheet || !moreBtn) return;
    const o = open == null ? sheet.hidden : open;
    sheet.hidden = !o;
    moreBtn.setAttribute('aria-expanded', String(o));
    if (o && window.innerWidth > 720) {
      const r = moreBtn.getBoundingClientRect();
      sheet.style.top = (r.bottom + 10) + 'px';
      sheet.style.left = Math.max(12, Math.min(window.innerWidth - sheet.offsetWidth - 12, r.left + r.width / 2 - sheet.offsetWidth / 2)) + 'px';
    } else { sheet.style.top = ''; sheet.style.left = ''; }
    if (o) { const f = $('a', sheet); if (f) f.focus({ preventScroll: true }); }
  }
  if (moreBtn) moreBtn.addEventListener('click', e => { e.stopPropagation(); toggleMore(); });
  document.addEventListener('click', e => { if (sheet && !sheet.hidden && !sheet.contains(e.target) && !moreBtn.contains(e.target)) toggleMore(false); });
  window.addEventListener('hashchange', go);
  window.addEventListener('resize', () => { setTab(route().tab); if (sheet && !sheet.hidden) toggleMore(true); });

  /* ======================================================================
     Search palette
     ====================================================================== */
  const pal = $('#palette'), q = $('#q'), qres = $('#qres');
  let sel = 0;
  function openSearch() { pal.hidden = false; q.value = ''; doSearch(); setTimeout(() => q.focus(), 10); loadResources().then(doSearch).catch(() => {}); }
  function closeSearch() { pal.hidden = true; }
  function doSearch() {
    const toks = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) { qres.innerHTML = '<p>Type a topic, book or lecturer. Press Enter to open the first result.</p>'; return; }
    const hits = [];
    M.forEach(s => s.topics.forEach(t => {
      const hay = (t.title + ' ' + t.ch + ' ' + s.name + ' ' + s.short).toLowerCase();
      if (toks.every(k => hay.includes(k))) hits.push({ href: tHref(s.id, t.id), title: t.title, sub: `${s.name} · ${t.ch}`, kind: 'Topic', score: t.title.toLowerCase().includes(toks[0]) ? 0 : 1 });
    }));
    hits.sort((a, b) => a.score - b.score);
    const R = window.GATE_RESOURCES || [];
    const rh = R.filter(r => toks.every(k => (r.n + ' ' + r.d).toLowerCase().includes(k))).slice(0, 8)
      .map(r => ({ href: r.u, ext: true, title: r.n, sub: (SUB[r.s] || {}).name || '', kind: KLABEL[r.k] || 'Link' }));
    const all = hits.slice(0, 10).concat(rh);
    sel = 0;
    qres.innerHTML = all.length ? all.map((h, i) => `<a href="${esc(h.href)}" ${h.ext ? 'target="_blank" rel="noopener"' : ''} class="${i === 0 ? 'sel' : ''}" role="option">${ic(h.ext ? 'ext' : 'book')}<span><span>${esc(h.title)}</span><small>${esc(h.sub)}</small></span><span class="badge kind">${esc(h.kind)}</span></a>`).join('')
      : '<p>No matches. Try a shorter word.</p>';
  }
  $('#openSearch').addEventListener('click', openSearch);
  $('#closeSearch').addEventListener('click', closeSearch);
  pal.addEventListener('click', e => { if (e.target === pal) closeSearch(); if (e.target.closest('a[href^="#"]')) closeSearch(); });
  q.addEventListener('input', doSearch);
  q.addEventListener('keydown', e => {
    const items = $$('a', qres);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((a, i) => a.classList.toggle('sel', i === sel));
      items[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); items[sel].click(); closeSearch(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !pal.hidden) closeSearch();
    if (e.key === 'Escape' && sheet && !sheet.hidden) { toggleMore(false); moreBtn.focus(); }
    const typing = /input|textarea|select/i.test((document.activeElement || {}).tagName || '');
    if (!typing && (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'))) { e.preventDefault(); openSearch(); }
  });

  /* ---------- privacy-friendly visit counts (optional: set SITE.goatcounter) ---------- */
  let counterReady = false;
  function count() {
    if (!counterReady || !window.goatcounter || !window.goatcounter.count) return;
    window.goatcounter.count({ path: location.pathname + (location.hash || '#home'), title: document.title });
  }
  function initCounter() {
    if (!SITE.goatcounter || inFrame || !/^https:$/.test(location.protocol)) return;
    window.goatcounter = { no_onload: true };
    const sc = document.createElement('script');
    sc.async = true; sc.src = 'https://gc.zgo.at/count.js';
    sc.dataset.goatcounter = `https://${SITE.goatcounter}.goatcounter.com/count`;
    sc.onload = () => { counterReady = true; count(); };
    document.head.appendChild(sc);
  }

  if (!M.length) { app.innerHTML = '<section class="head-card glass"><h1>Content missing</h1><p>The subject data did not load. Check that assets/data/manifest.js is uploaded.</p></section>'; return; }
  render();
  startCloudIfUsed();
  initCounter();
  paintAccountBtn();
  /* offline support: same-origin pages and data you have opened keep working without a connection */
  if ('serviceWorker' in navigator && !inFrame && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
