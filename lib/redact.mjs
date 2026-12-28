// Takes common personal data out of a text before it is written to disk. A net, not a guarantee.
const luhn = s => { let t = 0; [...s].reverse().forEach((c, i) => { let d = +c; if (i % 2 && (d *= 2) > 9) d -= 9; t += d; }); return t % 10 === 0; };
export function redact(text, extra = []) {
  let t = String(text)
    .replace(/[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,5}/gu, '[email]')
    .replace(/\b(?:sk|pk|ghp|gho|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}/g, '[key]')
    .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, '[iban]')
    .replace(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g, m => luhn(m.replace(/\D/g, '')) ? '[card]' : m)
    .replace(/(?<![\p{L}\p{N}])(?:\+|00)\d(?:[ ().-]{0,2}\d){7,13}(?!\d)/gu, '[phone]')
    .replace(/(?<![\p{L}\p{N}.,-])0\d(?:[ .-]?\d){7,9}(?!\d)/gu, '[phone]');
  for (const p of extra) t = t.replace(new RegExp(p, 'gu'), '[removed]');
  return t;
}
