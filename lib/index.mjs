import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { Store, config, sha } from './store.mjs';
import { redact } from './redact.mjs';
import { tail, limit, rate, kappa } from './stats.mjs';

const ALPHA = 0.00135; // the classic three-sigma risk, one side
const RUN = 8;         // points in a row on the wrong side of the centre
const chance = p => randomInt(2 ** 32) / 2 ** 32 < p;

/** The stop rules, apart from storage. items: [{ bad, risk }] in the order they were checked. */
export function judge(items, { baseline: B, lot: L, maxDefectRate: M, sample }, { from = 0, base = 0 } = {}) {
  // What is normal: the first B checked items, by risk. Half a defect is added so that "none so far" is not "never".
  const first = items.slice(base, base + B), ready = first.length === B, est = l => (l.filter(i => i.bad).length + 0.5) / (l.length + 1);
  const p0 = {}; if (ready) for (const r of Object.keys(sample)) { const l = first.filter(i => i.risk === r); p0[r] = est(l.length >= 30 ? l : first); }
  const lots = []; let signal = null;
  const cut = (start, end, live) => {
    for (let i = start; i < end; i += L) {
      const l = items.slice(i, Math.min(i + L, end)), full = l.length === L, ps = l.map(x => p0[x.risk] ?? est(first)), rest = Array(L - l.length).fill(Math.max(...Object.values(p0)));
      const x = l.filter(i => i.bad).length, max = limit([...ps, ...rest], ALPHA); // an unfinished lot is held to the limit of a full one
      lots.push({ n: l.length, x, full, centre: ps.reduce((a, b) => a + b, 0) / l.length, share: x / L, limit: (max - 0.5) / L, out: x >= max, live, at: l.at(-1).at });
    }
  };
  if (ready) { cut(base + B, from, false); cut(Math.max(from, base + B), items.length, true); } // a restart begins a new lot
  const live = lots.filter(l => l.live), lastFull = live.filter(l => l.full);
  if (live.some(l => l.out)) signal = { rule: 'jump', reason: `${live.find(l => l.out).x} defects in one lot of ${L}: more than chance explains` };
  else if (lastFull.length >= RUN && lastFull.slice(-RUN).every(l => l.x / l.n > l.centre)) signal = { rule: 'drift', reason: `${RUN} lots in a row are worse than normal` };
  const recent = items.slice(from).slice(-2 * L), bad = recent.filter(i => i.bad).length;
  if (!signal && recent.length && tail(Array(recent.length).fill(M), bad) < ALPHA / 4) signal = { rule: 'maximum', reason: `${bad} defects in ${recent.length} checks: above the maximum of ${+(M * 100).toFixed(2)}%` };
  return { signal, lots, first, ready, normal: ready ? est(first) : null };
}

export class Linestop {
  constructor(root = process.cwd()) { this.root = path.resolve(root); this.config = config(this.root); this.store = new Store(this.root); }

  /** Call for every piece of work an agent finishes. Returns { id, open, check }. */
  record({ agent, input = '', output, risk = 'normal', id = randomUUID() }) {
    if (!agent || typeof agent !== 'string') throw new Error('record needs the name of the agent');
    if (output === undefined || output === null) throw new Error('record needs the output of the agent');
    if (!(risk in this.config.sample)) throw new Error(`unknown risk "${risk}": use ${Object.keys(this.config.sample).join(', ')}`);
    const str = v => typeof v === 'string' ? v : JSON.stringify(v), raw = str(output);
    const failed = this.config.checks.filter(c => c.mustMatch && !new RegExp(c.mustMatch, 'iu').test(raw) || c.mustNotMatch && new RegExp(c.mustNotMatch, 'iu').test(raw));
    const clean = v => this.config.redact ? redact(str(v), this.config.redactAlso) : str(v), i = clean(input), o = clean(output);
    return this.store.lock(() => {
      this.store.read();
      if (this.store.events.some(e => e.type === 'work' && e.id === id)) throw new Error(`"${id}" is already recorded`);
      const sampled = chance(this.config.sample[risk]); // drawn before looking at the checks, so the rate stays honest
      if (sampled || failed.length) this.store.keepText(id, i, o);
      this.store.append('work', { id, agent, risk, sampled, ...(failed.length && { failed: failed.map(c => c.name) }), text: sha(i + '\0' + o) });
      const critical = failed.find(c => c.critical);
      if (critical) this.#stop(agent, 'critical', `the automatic check "${critical.name}" failed`, id);
      return { id, check: sampled || failed.length > 0, open: !this.#state(agent).stopped };
    });
  }
  #stop(agent, rule, reason, id) { if (!this.#state(agent).stopped) this.store.append('stop', { agent, rule, reason, ...(id && { id }) }); }

  /** A person's verdict. defect: null for good work, or the name of the defect. */
  review({ id, by, defect = null, critical = false, note = '' }) {
    by = String(by ?? '').trim(); if (!by) throw new Error('a review needs the name of the person');
    if (defect !== null && !this.config.defects.includes(defect)) throw new Error(`unknown defect "${defect}": use ${this.config.defects.join(', ')}`);
    return this.store.lock(() => {
      const ev = this.store.read(), w = ev.find(e => e.type === 'work' && e.id === id), before = ev.filter(e => e.type === 'review' && e.id === id);
      if (!w) throw new Error(`nothing recorded with the id "${id}"`);
      if (before.length > 1 || before.length && !before[0].second) throw new Error('this item is already reviewed');
      if (before.some(r => r.by.toLowerCase() === by.toLowerCase())) throw new Error('the second review needs another person');
      this.store.append('review', { id, agent: w.agent, by, defect, critical: !!(defect && critical), ...(note && { note: this.config.redact ? redact(note, this.config.redactAlso) : String(note) }), ...(!before.length && { second: chance(this.config.secondReview) }) });
      if (defect && critical) this.#stop(w.agent, 'critical', `${by} found a critical defect: ${defect}`, id);
      else { const s = this.#state(w.agent); if (!s.stopped && s.signal) this.#stop(w.agent, s.signal.rule, s.signal.reason); }
      return { open: !this.#state(w.agent).stopped };
    });
  }

  /** Reopens the line. Who, why it happened and what was changed go into the record. */
  resume({ agent, by, cause, action, newBaseline = false }) {
    for (const [k, v] of Object.entries({ by, cause, action })) if (!String(v ?? '').trim()) throw new Error(`resume needs "${k}"`);
    return this.store.lock(() => {
      this.store.read(); if (!this.#state(agent).stopped) throw new Error(`"${agent}" is not stopped`);
      this.store.append('resume', { agent, by, cause, action, newBaseline: !!newBaseline }); return { open: true };
    });
  }
  stop({ agent, by, reason }) {
    if (!agent || !by || !reason) throw new Error('stop needs agent, by and reason');
    return this.store.lock(() => { this.store.read(); this.#stop(agent, 'person', `${by}: ${reason}`); return { open: false }; });
  }

  /** May this agent work on its own? A record that cannot be read counts as no. */
  gate(agent) {
    try { this.store.read(); const s = this.#state(agent).stopped; return s ? { open: false, rule: s.rule, reason: s.reason, since: s.at } : { open: true }; }
    catch (e) { return { open: false, rule: 'record', reason: e.message }; }
  }
  /** Runs work(input) while the line is open, otherwise handoff(input, gate). Records the result. */
  async guard(agent, input, work, handoff, { risk } = {}) {
    const g = this.gate(agent); if (!g.open) return handoff(input, g);
    const output = await work(input), r = this.record({ agent, input, output, ...(risk && { risk }) });
    return r.open ? output : handoff(input, this.gate(agent)); // stopped by this very answer: it does not go out
  }

  #state(agent) {
    const B = this.config.baseline, work = new Map(), totals = {}, items = [];
    let stopped = null, base = 0, from = 0, stops = 0; const seen = new Set();
    for (const e of this.store.events) {
      if (e.agent !== agent) continue;
      if (e.type === 'work') { work.set(e.id, e); (totals[e.risk] ??= { risk: e.risk, total: 0, n: 0, x: 0 }).total++; }
      else if (e.type === 'review' && !seen.has(e.id)) {
        seen.add(e.id); const w = work.get(e.id);
        if (w.sampled) { const t = totals[w.risk]; t.n++; if (e.defect) t.x++; items.push({ bad: !!e.defect, risk: w.risk, at: e.at }); }
      } else if (e.type === 'stop') { stopped = e; stops++; }
      else if (e.type === 'resume') { stopped = null; from = items.length; if (e.newBaseline) base = items.length; }
    }
    const { signal, lots, first, ready, normal } = judge(items, this.config, { from, base });
    return { stopped, signal, lots, totals: Object.values(totals), items, baseline: { have: first.length, need: B, ready, rate: normal }, stops };
  }

  agents() { this.store.read(); return [...new Set(this.store.events.filter(e => e.agent).map(e => e.agent))]; }
  status(agent) {
    const ev = this.store.read().filter(e => e.agent === agent), s = this.#state(agent), rv = new Map(), kinds = {};
    for (const e of ev) if (e.type === 'review') rv.set(e.id, [...(rv.get(e.id) ?? []), e]);
    for (const [r] of rv.values()) if (r.defect) kinds[r.defect] = (kinds[r.defect] ?? 0) + 1;
    const work = ev.filter(e => e.type === 'work');
    return { agent, open: !s.stopped, stop: s.stopped, work: work.length, checked: s.items.length, waiting: work.filter(w => (w.sampled || w.failed) && !rv.has(w.id)).length,
      quality: rate(s.totals), byRisk: s.totals, lots: s.lots, baseline: s.baseline, stops: ev.filter(e => e.type === 'stop' || e.type === 'resume'),
      defects: Object.entries(kinds).sort((a, b) => b[1] - a[1]), agreement: kappa([...rv.values()].filter(r => r.length > 1).map(([a, b]) => [!!a.defect, !!b.defect])) };
  }
  /** The next items for this person, oldest first. Nobody is told that a check is a second one. */
  queue(by, max = 20) {
    const ev = this.store.read(), rv = new Map(); for (const e of ev) if (e.type === 'review') rv.set(e.id, [...(rv.get(e.id) ?? []), e]);
    const me = String(by).trim().toLowerCase(), open = ev.filter(e => e.type === 'work' && (rv.has(e.id) ? rv.get(e.id).length === 1 && rv.get(e.id)[0].second && rv.get(e.id)[0].by.toLowerCase() !== me : e.sampled || e.failed));
    const t = this.store.texts();
    return { left: open.length, items: open.slice(0, max).map(w => ({ id: w.id, agent: w.agent, risk: w.risk, at: w.at, failed: w.failed ?? [], input: t.get(w.id)?.input ?? null, output: t.get(w.id)?.output ?? null })) };
  }
  verify() { const s = new Store(this.root), n = s.read().length; return { lines: n, last: s.last }; }
  forget({ id, olderThanDays }) { return this.store.lock(() => this.store.dropTexts(t => id ? t.id === id : Date.now() - t.at > olderThanDays * 864e5)); }
}
export default Linestop;
