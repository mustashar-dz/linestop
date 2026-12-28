// Invented data with a fixed seed: two agents, one of them gets worse after an update.
import fs from 'node:fs';
import path from 'node:path';
import { Linestop } from './index.mjs';
export function demo(dir) {
  fs.writeFileSync(path.join(dir, 'linestop.json'), JSON.stringify({ sample: { low: 1, normal: 1, high: 1 }, baseline: 100, lot: 50, secondReview: 0 }));
  const l = new Linestop(dir); let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const Q = [['Where is order 4417?', 'It left our warehouse on Monday and arrives on Thursday.'], ['Can I return a lamp I opened?', 'Yes, within 30 days, with the box.'], ['Do you ship to Norway?', 'Yes. It takes 5 to 7 days.']];
  const run = (agent, n, p) => { for (let i = 0; i < n; i++) { const [input, output] = Q[i % 3], { id } = l.record({ agent, input, output }), bad = rnd() < p; if (!l.review({ id, by: i % 2 ? 'Mara' : 'Jonas', defect: bad ? l.config.defects[Math.floor(rnd() * 3)] : null }).open) return; } };
  run('invoice-reader', 420, 0.02); run('support-replies', 380, 0.03); run('support-replies', 300, 0.16);
  for (let i = 0; i < 6; i++) l.record({ agent: 'invoice-reader', input: Q[i % 3][0], output: Q[i % 3][1] });
  return l;
}
