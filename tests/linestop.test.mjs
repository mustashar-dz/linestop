import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Linestop, judge } from '../lib/index.mjs';
import { DEFAULTS } from '../lib/store.mjs';
import { tail, limit, wilson, rate, kappa } from '../lib/stats.mjs';
import { redact } from '../lib/redact.mjs';
import { serve } from '../lib/server.mjs';
import { reportHtml } from '../lib/page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), CLI = path.join(here, '../cli/linestop.mjs');
const all = { sample: { low: 1, normal: 1, high: 1 }, secondReview: 0 };
const make = (c = all) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-')); fs.writeFileSync(path.join(d, 'linestop.json'), JSON.stringify(c)); return new Linestop(d); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const add = (l, defect = null, o = {}) => { const { id } = l.record({ agent: 'a', input: 'q', output: 'x', ...o }); return { id, ...l.review({ id, by: 'Mara', defect, ...o }) }; };

test('exact tail agrees with the binomial and with mixed chances', () => {
  near(tail(Array(10).fill(.5), 5), 638 / 1024); near(tail([.1, .2, .3], 3), .006); near(tail([.1, .2, .3], 1), 1 - .9 * .8 * .7); near(tail([.1, .2], 0), 1); assert.equal(tail([.1], 2), 0);
  const L = Array(50).fill(.02), k = limit(L, .00135); assert.ok(tail(L, k) < .00135 && tail(L, k - 1) >= .00135);
});
test('Wilson range, weighted rate and kappa agree with values worked out by hand', () => {
  const [a, b] = wilson(5, 100); near(a, .02154, 1e-4); near(b, .11175, 1e-4); assert.deepEqual(wilson(0, 0), [0, 1]);
  near(rate([{ total: 900, n: 45, x: 0 }, { total: 100, n: 100, x: 20 }]).rate, .02); // risky work is checked more but does not count more
  assert.equal(rate([{ total: 10, n: 0, x: 0 }]).rate, null); assert.equal(rate([{ total: 10, n: 0, x: 0 }, { total: 9, n: 9, x: 1 }]).missing, 1);
  const p = [...Array(20).fill([true, true]), ...Array(5).fill([true, false]), ...Array(10).fill([false, true]), ...Array(15).fill([false, false])]; near(kappa(p).kappa, .4);
});
test('the stop rules: jump, drift, maximum, and quiet when steady', () => {
  const c = { ...DEFAULTS, baseline: 100, lot: 50 }, L = (n, x) => Array.from({ length: n }, (_, i) => ({ bad: i < x, risk: 'normal' })), base = L(100, 3);
  assert.equal(judge([...base, ...Array.from({ length: 10 }, () => L(50, 1)).flat()], c).signal, null);
  assert.equal(judge([...base, ...L(8, 8)], c).signal.rule, 'jump'); // does not wait for the lot to be full
  assert.equal(judge([...base, ...Array.from({ length: 7 }, () => L(50, 3)).flat()], c).signal, null);
  assert.equal(judge([...base, ...Array.from({ length: 8 }, () => L(50, 3)).flat()], c).signal.rule, 'drift');
  assert.equal(judge(L(30, 15), c).signal.rule, 'maximum'); // also while still learning
});
test('one critical defect stops the line, a restart needs a person, cause and action', () => {
  const l = make(); assert.equal(add(l, 'wrong fact', { critical: true }).open, false); assert.match(l.gate('a').reason, /Mara found a critical defect/); assert.equal(l.gate('b').open, true);
  assert.throws(() => l.resume({ agent: 'a', by: 'Jonas', cause: ' ', action: 'x' }), /cause/);
  l.resume({ agent: 'a', by: 'Jonas', cause: 'old price list', action: 'new list' }); assert.equal(l.gate('a').open, true); assert.equal(l.verify().lines, 4);
});
test('after a restart old defects do not stop the agent again', () => {
  const l = make({ ...all, baseline: 10, lot: 10 }); for (let i = 0; i < 10; i++) add(l); let n = 0; while (add(l, 'tone').open) n++; assert.ok(n < 8);
  l.resume({ agent: 'a', by: 'J', cause: 'c', action: 'd' }); assert.equal(add(l).open, true); assert.equal(l.status('a').lots.filter(x => x.live).length, 1); assert.equal(l.status('a').lots.filter(x => !x.live).length, 1);
  add(l, 'tone', { critical: true }); l.resume({ agent: 'a', by: 'J', cause: 'c', action: 'd', newBaseline: true }); assert.equal(l.status('a').baseline.have, 0);
});
test('automatic checks run on every item and do not bend the rate', () => {
  const l = make({ sample: { normal: 1e-9 }, checks: [{ name: 'no promise', mustNotMatch: 'guarantee' }, { name: 'no key', mustNotMatch: 'SECRET', critical: true }] });
  const r = l.record({ agent: 'a', output: 'We GUARANTEE it' }); assert.equal(r.check, true); l.review({ id: r.id, by: 'M', defect: 'broke a rule' });
  assert.equal(l.status('a').quality.rate, null); assert.deepEqual(l.status('a').defects, [['broke a rule', 1]]);
  assert.equal(l.record({ agent: 'a', output: 'fine' }).check, false); assert.equal(l.record({ agent: 'a', output: 'SECRET 1' }).open, false);
});
test('the sample has the size the settings ask for', () => {
  const l = make({ sample: { normal: .2 } }); let k = 0; for (let i = 0; i < 1500; i++) k += l.record({ agent: 'a', output: 'x' }).check; assert.ok(k > 220 && k < 385, String(k)); // 300 expected, 5 sigma
});
test('guard: the answer that stops the line does not go out, and later work goes to a person', async () => {
  const l = make({ ...all, checks: [{ name: 'x', mustNotMatch: 'bad', critical: true }] }); let calls = 0; const work = async i => (calls++, i), hand = () => 'person';
  assert.equal(await l.guard('a', 'good', work, hand), 'good'); assert.equal(await l.guard('a', 'bad', work, hand), 'person'); assert.equal(await l.guard('a', 'good', work, hand), 'person'); assert.equal(calls, 2);
});
test('second review: another person, not told, and it does not change the rate', () => {
  const l = make({ ...all, secondReview: 1 }), { id } = l.record({ agent: 'a', output: 'x' }); l.review({ id, by: 'Mara', defect: 'tone' });
  assert.equal(l.queue('mara').left, 0); const q = l.queue('Jonas'); assert.equal(q.left, 1); assert.ok(!JSON.stringify(q).includes('Mara') && !JSON.stringify(q).includes('tone'));
  assert.throws(() => l.review({ id, by: 'MARA' }), /another person/); l.review({ id, by: 'Jonas' }); assert.throws(() => l.review({ id, by: 'Ana' }), /already/);
  assert.equal(l.status('a').quality.rate, 1); assert.equal(l.status('a').agreement.same, 0);
});
test('a changed, removed or cut line is found, and the gate closes', () => {
  for (const spoil of [t => t.replace('"defect":"tone"', '"defect":null'), t => t.split('\n').filter((_, i) => i !== 1).join('\n'), t => 'x' + t]) {
    const l = make(); add(l, 'tone'); add(l); const f = l.store.file, t = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, spoil(t)); assert.notEqual(fs.readFileSync(f, 'utf8'), t);
    const m = new Linestop(l.root); assert.throws(() => m.verify(), /changed|damaged/); assert.equal(m.gate('a').open, false); assert.throws(() => m.record({ agent: 'a', output: 'x' }));
  }
  const l = make(); add(l); const seal = l.verify().last; add(l); const f = l.store.file, t = fs.readFileSync(f, 'utf8').trim().split('\n');
  fs.writeFileSync(f, t.slice(0, 1).join('\n') + '\n'); assert.notEqual(new Linestop(l.root).verify().last, seal); // removing the end is only seen with a kept seal
  assert.equal(spawnSync(process.execPath, [CLI, 'verify', '--dir', l.root, '--seal', seal]).status, 2);
});
test('half a line left by a crash is repaired', () => {
  const l = make(); add(l); fs.appendFileSync(l.store.file, '{"n":3,"at'); const m = new Linestop(l.root); assert.equal(m.verify().lines, 2); add(m); assert.equal(new Linestop(l.root).verify().lines, 4);
});
test('four processes writing at once keep one unbroken record', async () => {
  const l = make(), code = `import {Linestop} from ${JSON.stringify(new URL('../lib/index.mjs', import.meta.url).href)};const l=new Linestop(${JSON.stringify(l.root)});for(let i=0;i<40;i++)l.record({agent:'a',output:'x'})`;
  const ends = await Promise.all(Array.from({ length: 4 }, () => new Promise(r => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'inherit' }).on('exit', r)))); assert.deepEqual(ends, [0, 0, 0, 0]); assert.equal(l.verify().lines, 160);
});
test('personal data is taken out before writing, ordinary numbers stay', () => {
  assert.equal(redact('Write to jane.d@mail.example.com or +44 20 7946 0958'), 'Write to [email] or [phone]'); assert.equal(redact('card 4111 1111 1111 1111'), 'card [card]'); assert.equal(redact('call 0550 12 34 56'), 'call [phone]'); assert.equal(redact('GB82 WEST 1234 5698 7654 32'), '[iban]');
  for (const t of ['Order 4417 costs 1,250.00', 'on 2026-12-29 at 10:30', 'ref 1234567890123']) assert.equal(redact(t), t);
  const l = make(); l.record({ agent: 'a', input: 'I am jane@example.com', output: 'x' }); assert.ok(!fs.readFileSync(l.store.textFile, 'utf8').includes('jane'));
});
test('texts can be deleted and the record still holds', () => { const l = make(), { id } = l.record({ agent: 'a', output: 'x' }); assert.equal(l.forget({ id }), 1); assert.equal(l.queue('M').items[0].output, null); assert.equal(new Linestop(l.root).verify().lines, 1); });
test('wrong settings and wrong input are refused with a reason', () => {
  assert.throws(() => make({ sample: { low: 2 } }), /sample.low/); assert.throws(() => make({ checks: [{ name: 'x', mustMatch: '(' }] }), /check "x"/); const l = make(); assert.throws(() => l.record({ output: 'x' }), /name of the agent/); assert.throws(() => l.record({ agent: 'a', output: 'x', risk: 'huge' }), /unknown risk/);
  l.record({ agent: 'a', output: 'x', id: '1' }); assert.throws(() => l.record({ agent: 'a', output: 'x', id: '1' }), /already/); assert.throws(() => l.review({ id: '1', by: 'M', defect: 'nope' }), /unknown defect/); assert.throws(() => l.review({ id: '1', by: ' ' }), /name/);
});
test('the desk answers only with the key, only to this computer, and shows agent text as text', async () => {
  const l = make(), { srv, token, url } = await serve(l, { port: 0 }), base = new URL(url).origin, h = { authorization: 'Bearer ' + token };
  try {
    assert.equal(srv.address().address, '127.0.0.1'); assert.equal((await fetch(base + '/')).status, 403); assert.equal((await fetch(url)).status, 200); assert.equal((await fetch(base + '/v1/queue')).status, 401);
    const http = await import('node:http'); assert.equal(await new Promise(r => http.get(url, { headers: { host: 'evil.example' } }, x => { x.resume(); r(x.statusCode); })), 403);
    const post = (p, b) => fetch(base + p, { method: 'POST', headers: h, body: JSON.stringify(b) }).then(r => r.json()), { id } = await post('/v1/record', { agent: '<img src=x onerror=alert(1)>', output: 'x' });
    assert.equal((await post('/v1/review', { id, by: 'M', defect: 'tone', critical: true })).open, false); const { html } = await (await fetch(base + '/v1/quality', { headers: h })).json(); assert.ok(html.includes('&lt;img') && !html.includes('<img'));
    assert.match((await post('/v1/review', { id: 'no', by: 'M' })).error, /nothing recorded/);
  } finally { srv.closeAllConnections(); srv.close(); }
});
test('the report has the seal and none of the texts', () => { const l = make(), v = add(l, 'tone', { input: 'PRIVATE-1', output: 'PRIVATE-2' }); const h = reportHtml([l.status('a')], l.verify(), new Date().toISOString(), l.config); assert.ok(h.includes(l.verify().last) && !h.includes('PRIVATE') && v.open); });
test('nothing in the code calls out to a network', () => { for (const d of ['lib', 'cli']) for (const f of fs.readdirSync(path.join(here, '..', d))) { const t = fs.readFileSync(path.join(here, '..', d, f), 'utf8'); if (f !== 'page.mjs') assert.ok(!/\bfetch\(|http\.(get|request)|node:(net|https|tls|dgram)|WebSocket/.test(t), f); assert.ok(!/https:\/\//.test(t), f); } });
test('command line: import, gate, stop, resume, report', () => {
  const l = make(), run = (...a) => spawnSync(process.execPath, [CLI, ...a, '--dir', l.root], { encoding: 'utf8', cwd: l.root }); fs.writeFileSync(l.root + '/w.jsonl', '{"agent":"a","output":"x"}\n\n{"agent":"a","output":{"k":1}}\n');
  assert.match(run('import', l.root + '/w.jsonl').stdout, /2 recorded, 2 drawn/); assert.equal(run('gate', 'a').status, 0); assert.equal(run('stop', 'a', '--by', 'M', '--reason', 'r').status, 0); assert.equal(run('gate', 'a').status, 1);
  assert.equal(run('resume', 'a', '--by', 'M').status, 2); assert.equal(run('resume', 'a', '--by', 'M', '--cause', 'c', '--action', 'd').status, 0); assert.equal(run('gate', 'a').status, 0); assert.equal(run('report', l.root + '/r.html').status, 0); assert.ok(fs.existsSync(l.root + '/r.html')); assert.equal(run('nonsense').status, 2);
});
