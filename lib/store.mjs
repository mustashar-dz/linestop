// Two files in .linestop/: events.jsonl (append only, each line carries the hash of the one before)
// and texts.jsonl (what the agent received and wrote). Texts can be deleted without breaking the record.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const sha = s => createHash('sha256').update(s).digest('hex');
const nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const DEFAULTS = {
  sample: { low: 0.05, normal: 0.2, high: 1 }, // share of the work a person checks, by risk
  baseline: 100,      // checked items that set what is normal for an agent
  lot: 50,            // checked items per point on the chart
  maxDefectRate: 0.1, // never acceptable, whatever the baseline says
  secondReview: 0.1,  // share of checks a second person repeats without seeing the first answer
  defects: ['wrong fact', 'wrong action', 'missing step', 'broke a rule', 'tone'],
  checks: [],         // [{ name, mustMatch | mustNotMatch, critical }] run on every item
  redact: true, redactAlso: [], keepTextDays: 90,
};
export function config(root) {
  const f = path.join(root, 'linestop.json');
  const c = { ...DEFAULTS, ...(fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}) };
  c.sample = { ...DEFAULTS.sample, ...c.sample };
  const bad = m => { throw new Error('linestop.json: ' + m); };
  for (const [k, v] of Object.entries(c.sample)) if (!(v > 0 && v <= 1)) bad(`sample.${k} must be above 0 and at most 1`);
  for (const k of ['baseline', 'lot']) if (!Number.isInteger(c[k]) || c[k] < 10) bad(`${k} must be a whole number, 10 or more`);
  if (!(c.maxDefectRate > 0 && c.maxDefectRate < 1)) bad('maxDefectRate must be between 0 and 1');
  if (!(c.secondReview >= 0 && c.secondReview <= 1)) bad('secondReview must be between 0 and 1');
  if (!(c.keepTextDays > 0)) bad('keepTextDays must be above 0');
  if (!Array.isArray(c.defects) || !c.defects.length) bad('defects needs at least one name');
  for (const k of c.checks) {
    if (!k.name || !(k.mustMatch || k.mustNotMatch)) bad('each check needs a name and mustMatch or mustNotMatch');
    for (const r of [k.mustMatch, k.mustNotMatch]) if (r) try { new RegExp(r, 'iu'); } catch (e) { bad(`check "${k.name}": ${e.message}`); }
  }
  for (const r of c.redactAlso) try { new RegExp(r, 'gu'); } catch (e) { bad(`redactAlso: ${e.message}`); }
  return c;
}

export class Store {
  constructor(root) {
    this.dir = path.join(root, '.linestop'); this.file = path.join(this.dir, 'events.jsonl'); this.textFile = path.join(this.dir, 'texts.jsonl');
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(path.join(this.dir, '.gitignore'))) fs.writeFileSync(path.join(this.dir, '.gitignore'), '*\n');
    this.events = []; this.pos = 0; this.last = '0'.repeat(64);
  }
  lock(fn) {
    const l = path.join(this.dir, 'lock');
    for (let i = 0; ; i++) {
      try { fs.mkdirSync(l); break; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try { if (Date.now() - fs.statSync(l).mtimeMs > 30000) { fs.rmdirSync(l); continue; } } catch { continue; }
        if (i > 2000) throw new Error('the record is busy: another process holds ' + l);
        nap(5);
      }
    }
    try { return fn(); } finally { fs.rmdirSync(l); }
  }
  // Reads what other processes added since last time, checking every hash on the way.
  read() {
    if (!fs.existsSync(this.file)) { if (this.pos) throw new Error('the record was deleted while in use'); return this.events; }
    const size = fs.statSync(this.file).size;
    if (size < this.pos) throw new Error('the record became shorter: lines were removed');
    if (size === this.pos) return this.events;
    const fd = fs.openSync(this.file, 'r'), b = Buffer.alloc(size - this.pos);
    try { fs.readSync(fd, b, 0, b.length, this.pos); } finally { fs.closeSync(fd); }
    const end = b.lastIndexOf(10) + 1; // a line still being written is left for next time
    for (const line of b.subarray(0, end).toString().split('\n')) {
      if (!line) continue;
      const n = this.events.length + 1; let e;
      try { e = JSON.parse(line); } catch { throw new Error(`the record is damaged at line ${n}`); }
      const { hash, ...body } = e;
      if (body.prev !== this.last || sha(JSON.stringify(body)) !== hash) throw new Error(`the record was changed at line ${n}`);
      this.events.push(e); this.last = hash;
    }
    this.pos += end;
    return this.events;
  }
  // Call inside lock(), after read().
  append(type, data) {
    const body = { n: this.events.length + 1, at: new Date().toISOString(), type, ...data, prev: this.last }, hash = sha(JSON.stringify(body));
    const line = Buffer.from(JSON.stringify({ ...body, hash }) + '\n');
    if (fs.existsSync(this.file) && fs.statSync(this.file).size > this.pos) fs.truncateSync(this.file, this.pos); // half a line left by a crash
    fs.appendFileSync(this.file, line, { mode: 0o600 });
    const e = { ...body, hash }; this.events.push(e); this.last = hash; this.pos += line.length;
    return e;
  }
  keepText(id, input, output) { fs.appendFileSync(this.textFile, JSON.stringify({ id, at: Date.now(), input, output }) + '\n', { mode: 0o600 }); }
  texts() {
    if (!fs.existsSync(this.textFile)) return new Map();
    const m = new Map();
    for (const l of fs.readFileSync(this.textFile, 'utf8').split('\n')) if (l) try { const t = JSON.parse(l); m.set(t.id, t); } catch { /* half a line */ }
    return m;
  }
  dropTexts(test) {
    const all = [...this.texts().values()], keep = all.filter(t => !test(t));
    if (keep.length === all.length) return 0;
    const tmp = this.textFile + '.new';
    fs.writeFileSync(tmp, keep.map(t => JSON.stringify(t) + '\n').join(''), { mode: 0o600 }); fs.renameSync(tmp, this.textFile);
    return all.length - keep.length;
  }
}
