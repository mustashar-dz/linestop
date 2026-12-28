// node tests/simulate.mjs [runs] [steady|small|large|range]: how often the stop rules are wrong, and how fast they are right.
import { judge } from '../lib/index.mjs';
import { DEFAULTS } from '../lib/store.mjs';
import { rate } from '../lib/stats.mjs';
const runs = +(process.argv[2] ?? 300); let s = 12345; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
// checks until the agent is stopped, looking after every check as the real thing does
function first(p, q, change, n, cfg) { const it = []; for (let i = 0; i < n; i++) { it.push({ bad: rnd() < (i < change ? p : q), risk: 'normal' }); const g = judge(it, cfg).signal; if (g) return { i: i + 1, rule: g.rule }; } return null; }
const med = a => a.sort((x, y) => x - y)[a.length >> 1];
export function falseAlarms(p, n = 1000, cfg = DEFAULTS) { let k = 0; for (let i = 0; i < runs; i++) if (first(p, p, 0, n, cfg)) k++; return k / runs; }
export function speed(p, q, cfg = DEFAULTS) { const d = []; let early = 0; for (let i = 0; i < runs; i++) { const r = first(p, q, 300, 1300, cfg); if (r && r.i <= 300) early++; else d.push(r ? r.i - 300 : Infinity); } return { median: med(d), found: d.filter(x => x < Infinity).length / d.length, in200: d.filter(x => x <= 200).length / d.length }; }
export function coverage(mix) { let ok = 0; const N = runs * 10; for (let i = 0; i < N; i++) { const st = mix.map(([w, n, p]) => { let x = 0; for (let j = 0; j < n; j++) x += rnd() < p; return { total: w, n, x }; }), W = mix.reduce((a, m) => a + m[0], 0), t = mix.reduce((a, m) => a + m[0] / W * m[2], 0), r = rate(st); ok += r.low <= t && t <= r.high; } return ok / N; }
if (process.argv[1]?.endsWith('simulate.mjs')) {
  const part = process.argv[3], on = x => !part || part === x, pc = v => (v * 100).toFixed(1) + '%';
  if (on('steady')) for (const p of [.01, .02, .03, .05]) console.log(`steady at ${pc(p)}: stopped without cause in 1000 checks ${pc(falseAlarms(p))}`);
  for (const [p, q] of [...(on('small') ? [[.02, .06], [.05, .1]] : []), ...(on('large') ? [[.02, .1], [.02, .2], [.05, .15], [.05, .25]] : [])]) { const r = speed(p, q); console.log(`${pc(p)} to ${pc(q)}: stopped after ${r.median} checks (median), within 200 checks ${pc(r.in200)}, within 1000 ${pc(r.found)}`); }
  if (on('range')) console.log('95% range holds the truth:', [[[1000, 100, .03]], [[5000, 60, .02], [1000, 80, .05], [100, 100, .1]], [[900, 40, .01], [100, 100, .2]]].map(m => pc(coverage(m))).join(', '));
}
