// The arithmetic. No dependency, no randomness.
const Z = 1.959964;

// Chance of x or more defects when item i is defective with chance ps[i] (exact, items may differ).
export function tail(ps, x) {
  if (x <= 0) return 1;
  if (x > ps.length) return 0;
  let d = new Float64Array(x + 1); d[0] = 1; // d[x] collects "x or more"
  for (const p of ps) {
    d[x] += d[x - 1] * p;
    for (let k = x - 1; k > 0; k--) d[k] = d[k] * (1 - p) + d[k - 1] * p;
    d[0] *= 1 - p;
  }
  return Math.min(1, d[x]);
}
// Smallest number of defects that is too many for these items.
export function limit(ps, alpha) {
  let x = 1;
  while (x <= ps.length && tail(ps, x) >= alpha) x++;
  return x;
}
export function wilson(x, n) {
  if (!n) return [0, 1];
  const p = x / n, d = 1 + Z * Z / n, c = p + Z * Z / (2 * n), h = Z * Math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
// strata: [{ total, n, x }]. Each class counts by how much of the work it is, not by how often it was checked.
export function rate(strata) {
  const all = strata.reduce((a, s) => a + s.total, 0), seen = strata.filter(s => s.n);
  const missing = strata.filter(s => s.total && !s.n).length;
  if (!seen.length) return { rate: null, low: 0, high: 1, missing };
  const known = seen.reduce((a, s) => a + s.total, 0);
  if (seen.length === 1) { const s = seen[0], [low, high] = wilson(s.x, s.n); return { rate: s.x / s.n, low, high, missing, covers: known / all }; }
  let p = 0, mid = 0, v = 0;
  for (const s of seen) {
    const w = s.total / known, q = (s.x + 2) / (s.n + 4);
    p += w * s.x / s.n; mid += w * q; v += w * w * q * (1 - q) / (s.n + 4);
  }
  const h = Z * Math.sqrt(v);
  return { rate: p, low: Math.max(0, Math.min(p, mid - h)), high: Math.min(1, Math.max(p, mid + h)), missing, covers: known / all };
}
// Agreement of two reviewers beyond chance. pairs: [[bool, bool]]
export function kappa(pairs) {
  const n = pairs.length; if (!n) return null;
  const same = pairs.filter(([a, b]) => a === b).length / n, a = pairs.filter(p => p[0]).length / n, b = pairs.filter(p => p[1]).length / n;
  const luck = a * b + (1 - a) * (1 - b);
  return { n, same, kappa: luck === 1 ? null : (same - luck) / (1 - luck) };
}
