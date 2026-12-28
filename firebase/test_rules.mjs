/* Checks firestore.rules: reads the real file, turns its conditions into JavaScript and tries normal use and
   attacks against them. Run: node firebase/test_rules.mjs
   shortcut: this models only the parts of the rules language the file uses; Firebase's own emulator is the final word */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');

/* ---- the few built-in functions the rules use ---- */
const def = (o, n, f) => Object.defineProperty(o, n, { value: f, enumerable: false, configurable: true, writable: true });
class RMap { constructor(o) { for (const k in o) this[k] = o[k]; } }
const wrap = v => v && typeof v === 'object' && !Array.isArray(v) ? new RMap(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wrap(x)]))) : v;
def(RMap.prototype, 'keys', function () { return Object.keys(this); }); def(RMap.prototype, 'values', function () { return Object.values(this); });
def(RMap.prototype, 'size', function () { return Object.keys(this).length; }); def(RMap.prototype, 'get', function (k, d) { return k in this ? this[k] : d; });
def(RMap.prototype, 'diff', function (o) { return { affectedKeys: () => [...new Set([...Object.keys(this), ...Object.keys(o)])].filter(k => JSON.stringify(this[k]) !== JSON.stringify(o[k])) }; });
def(Array.prototype, 'hasOnly', function (l) { return this.every(x => l.includes(x)); }); def(Array.prototype, 'size', function () { return this.length; });
def(String.prototype, 'size', function () { return this.length; }); def(String.prototype, 'matches', function (r) { return new RegExp('^(?:' + r + ')$').test(this); });
const isA = (v, t) => t === 'map' ? v instanceof RMap : t === 'list' ? Array.isArray(v) : t === 'bool' ? typeof v === 'boolean' : typeof v === t;
/* reading a field that isn't there is an error in the rules language, and an error means "no" */
const strict = o => o instanceof RMap ? new Proxy(o, { get(t, k) { if (typeof k === 'string' && !(k in t)) throw new Error('missing ' + k); return t[k] instanceof RMap ? strict(t[k]) : t[k]; } }) : o;

/* ---- rules file → JavaScript ---- */
const js = e => e.replace(/\/databases\/\$\(database\)\/documents((?:\/[\w-]+|\/\$\([^)]*\))+)/g, (_, p) => '`' + p.slice(1).replace(/\$\(([^)]*)\)/g, '${$1}') + '`')
  .replace(/((?:[\w.]+)(?:\([^()]*(?:\[\])?\))?) is (map|list|string|number|bool)\b/g, "isA($1, '$2')").replace(/([\w.]+)\s+in\s+(\[[^\]]*\])/g, '$2.includes($1)').replace(/([^=!<>])==([^=])/g, '$1===$2');
const funcs = [...src.matchAll(/function (\w+)\(([^)]*)\)\s*\{\s*return([\s\S]*?);\s*\}/g)].map(m => `const ${m[1]} = (${m[2]}) => (${js(m[3])});`).join('\n');
const table = {};
for (const m of src.matchAll(/match \/(\w+)\/\{(\w+)\} \{([\s\S]*?)\n    \}/g)) { if (m[1] === 'databases') continue; table[m[1]] = { v: m[2], allow: [...m[3].matchAll(/allow ([\w, ]+): if ([\s\S]*?);/g)].map(a => [a[1].split(',').map(x => x.trim()), js(a[2])]) }; }

const NOW = 1e12;
function may(op, path, { auth = null, data, db = {}, after = {}, limit }) {
  const [col, id] = path.split('/'), rule = table[col]; if (!rule) return false;
  const doc = p => { if (!(p in { ...db, ...after })) throw new Error('no such document'); return strict(wrap({ data: { ...db, ...after }[p] })); };
  const env = { request: strict(wrap({ auth: auth || undefined, time: NOW, resource: { data: data || {} }, query: { limit: limit ?? 1e9 } })), resource: strict(wrap({ data: db[path] || {} })), exists: p => p in db, getAfter: doc, isA, duration: { value: n => n * 1000 } };
  if (!auth) env.request = { auth: null, time: NOW, resource: { data: wrap(data || {}) }, query: { limit: limit ?? 1e9 } };
  const ops = op === 'read' ? ['get'] : [op];
  return rule.allow.some(([list, cond]) => list.some(x => ops.includes(x)) && (() => { try { return new Function(...Object.keys(env), rule.v, `${funcs}\nreturn !!(${cond});`)(...Object.values(env), id); } catch (e) { if (e instanceof SyntaxError) throw e; return false; } })());
}

/* ---- the cases ---- */
const who = (uid, x = {}) => ({ uid, token: { email: uid + '@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...x } });
const me = who('me'), eve = who('eve'), boss = who('boss');
const plan = { start: '2026-12-28', exam: '2027-02-06', hpw: 20, rev: 'auto', order: 'recommended', skipDone: true, optional: false, levels: { maths: 1 }, include: { maths: true }, excl: ['networks/kcl-kvl'] };
const mine = { done: { 'networks/network-theorems': 1, 'maths/rank-1': 1 }, plan, updatedAt: NOW };
const rep = (u, x) => ({ uid: u.uid, name: 'A', email: u.token.email, category: 'bug', page: '#home', message: 'Hello there', device: 'x', status: 'open', reply: '', createdAt: NOW, updatedAt: NOW, ...x });
const note = (id, t = NOW) => ({ lastReport: t, reportId: id });
const db = { 'users/me': mine, 'complaints/c1': rep(me), 'admins/boss@gmail.com': { role: 'admin' }, 'limits/me': note('c1', NOW - 5000) };
const T = [], ok = (want, what, got) => T.push([want === got, `${want ? 'allowed' : 'refused'}: ${what}`]);

ok(true, 'reading my own progress', may('get', 'users/me', { auth: me, db }));
ok(false, "reading someone else's progress", may('get', 'users/me', { auth: eve, db }));
ok(false, 'reading progress as an admin through the site', may('get', 'users/me', { auth: boss, db }));
ok(false, 'reading progress without signing in', may('get', 'users/me', { db }));
ok(false, 'listing all users', may('list', 'users/me', { auth: me, db }));
ok(true, 'saving my progress and plan', may('update', 'users/me', { auth: me, db, data: mine }));
ok(true, 'saving with no plan yet, nothing ticked', may('create', 'users/me', { auth: me, data: { done: {}, plan: null, updatedAt: NOW } }));
ok(true, 'saving a plan without the optional settings', may('update', 'users/me', { auth: me, db, data: { ...mine, plan: { start: plan.start, exam: plan.exam, hpw: 5, levels: {}, include: {} } } }));
ok(false, "changing someone else's progress", may('update', 'users/me', { auth: eve, db, data: mine }));
ok(false, "deleting someone else's progress", may('delete', 'users/me', { auth: eve, db }));
ok(false, 'hiding other data in the ticks', may('update', 'users/me', { auth: me, db, data: { ...mine, done: { 'a/b': 'x'.repeat(5000) } } }));
ok(false, 'odd topic names (scripts)', may('update', 'users/me', { auth: me, db, data: { ...mine, done: { '<img onerror=1>': 1 } } }));
ok(false, 'extra fields in the plan', may('update', 'users/me', { auth: me, db, data: { ...mine, plan: { ...plan, junk: 'x' } } }));
ok(false, 'extra fields in the record', may('update', 'users/me', { auth: me, db, data: { ...mine, admin: true } }));
ok(false, 'a made-up save time', may('update', 'users/me', { auth: me, db, data: { ...mine, updatedAt: NOW + 9 } }));
ok(false, 'an anonymous account', may('get', 'users/me', { auth: who('me', { firebase: { sign_in_provider: 'anonymous' } }), db }));
ok(false, 'an unconfirmed email', may('get', 'users/me', { auth: who('me', { email_verified: false }), db }));
ok(true, 'my first report', may('create', 'complaints/n1', { auth: eve, data: rep(eve), after: { 'limits/eve': note('n1') } }) && may('create', 'limits/eve', { auth: eve, data: note('n1') }));
ok(false, 'a second report in the same request', may('create', 'complaints/n2', { auth: eve, data: rep(eve), after: { 'limits/eve': note('n1') } }));
ok(false, 'a report with no spam note', may('create', 'complaints/n1', { auth: eve, data: rep(eve) }));
ok(false, 'another report within a minute', may('update', 'limits/me', { auth: me, db, data: note('n3') }));
ok(true, 'another report after a minute', may('update', 'limits/me', { auth: me, db: { 'limits/me': note('c1', NOW - 61000) }, data: note('n3') }));
ok(false, 'deleting the spam note to skip the wait', may('delete', 'limits/me', { auth: me, db }));
ok(true, 'deleting it later, with my account data', may('delete', 'limits/me', { auth: me, db: { 'limits/me': note('c1', NOW - 61000) } }));
ok(false, "a report in someone else's name", may('create', 'complaints/n1', { auth: eve, data: rep(me), after: { 'limits/eve': note('n1') } }));
ok(true, 'reading my own report', may('get', 'complaints/c1', { auth: me, db }));
ok(false, "reading someone else's report", may('get', 'complaints/c1', { auth: eve, db }));
ok(true, 'an admin listing reports', may('list', 'complaints/c1', { auth: boss, db, limit: 300 }));
ok(false, 'copying every report in one go', may('list', 'complaints/c1', { auth: boss, db }));
ok(true, 'an admin answering', may('update', 'complaints/c1', { auth: boss, db, data: rep(me, { status: 'resolved', reply: 'Fixed' }) }));
ok(false, 'answering my own report', may('update', 'complaints/c1', { auth: me, db, data: rep(me, { status: 'resolved' }) }));
ok(false, "an admin rewriting someone's words", may('update', 'complaints/c1', { auth: boss, db, data: rep(me, { message: 'changed it' }) }));
ok(false, 'making myself an admin', may('create', 'admins/eve@gmail.com', { auth: eve, data: { role: 'admin' } }));
ok(false, 'looking up who the admins are', may('get', 'admins/boss@gmail.com', { auth: eve, db }));
ok(false, 'any other collection', may('get', 'secrets/x', { auth: boss, db }));

const bad = T.filter(t => !t[0]);
T.forEach(([good, what]) => console.log((good ? '  ok   ' : '  WRONG ') + what));
console.log(bad.length ? `${bad.length} of ${T.length} WRONG` : `all ${T.length} as expected`);
process.exit(bad.length ? 1 : 0);
