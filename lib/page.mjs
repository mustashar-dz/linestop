// The two pages: the review desk and the printable report. No outside file is loaded.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const pct = v => v === null || v === undefined ? '–' : (v * 100).toFixed(1).replace(/\.0$/, '') + '%';
const day = d => esc(String(d).slice(0, 16).replace('T', ' '));

export const css = `*{box-sizing:border-box;margin:0}:root{--ink:#14150f;--ivory:#f4f2ec;--violet:#6b3fd4;--lime:#c9f24d;--line:#e2e0da;--soft:#b9b4ab;--dim:#3f3e3c}
body{background:var(--ivory);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}h1,h2,h3{letter-spacing:-.02em;line-height:1.15}
main{max-width:1080px;margin:0 auto;padding:32px 24px 80px}section{background:#fff;border-radius:14px;padding:28px;margin-top:20px}h2{font-size:26px}h3{font-size:18px;margin:26px 0 8px}
.top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}.state{font-weight:650;padding:8px 16px;border-radius:99px;background:var(--lime)}.state.off{background:var(--violet);color:#fff}
.nums{display:flex;gap:40px;flex-wrap:wrap;margin:22px 0 6px}.nums b{display:block;font-size:34px;line-height:1.1;letter-spacing:-.02em}.nums span,.note{color:var(--dim);font-size:14px}
svg{width:100%;height:auto;display:block;margin-top:14px}table{border-collapse:collapse;width:100%;font-size:14.5px}td:last-child:not(:nth-child(3)){width:30%}td,th{text-align:start;padding:8px 14px 8px 0;border-bottom:1px solid var(--line);vertical-align:top}
.why{border-inline-start:5px solid var(--violet);padding:4px 16px;margin-top:18px}code{font-family:ui-monospace,Menlo,monospace;font-size:13px;overflow-wrap:anywhere}
button{font:inherit;font-weight:600;border:0;border-radius:10px;padding:12px 20px;background:var(--ink);color:#fff;cursor:pointer}button.ok{background:var(--lime);color:var(--ink)}button.plain{background:var(--line);color:var(--ink)}button:focus-visible,input:focus-visible{outline:3px solid var(--violet);outline-offset:2px}
input[type=text]{font:inherit;padding:10px 12px;border:1px solid var(--soft);border-radius:9px;width:100%;background:#fff;color:inherit}@media print{body{background:#fff}section{break-inside:avoid;padding:12px 0}}`;

export function chart(s) {
  const lots = s.lots.slice(-40); if (!lots.length) return `<p class="note">The chart starts after ${s.baseline.need} checks. ${s.baseline.have} done.</p>`;
  const W = 1000, H = 300, top = Math.max(0.05, ...lots.map(l => Math.max(l.limit, l.share))) * 1.15, x = i => 60 + (i + .5) * (W - 80) / Math.max(lots.length, 8), y = v => H - 34 - v / top * (H - 60), half = (W - 80) / Math.max(lots.length, 8) / 2;
  const step = k => lots.map((l, i) => `M${(x(i) - half).toFixed(1)} ${y(l[k]).toFixed(1)}h${(2 * half).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Defect rate of each lot, with the normal level and the limit"><path d="M60 ${y(0)}H${W - 20}" stroke="#b9b4ab"/>
<path d="${step('limit')}" stroke="#6b3fd4" stroke-width="2.5" stroke-dasharray="7 5" fill="none"/><path d="${step('centre')}" stroke="#b9b4ab" stroke-width="2" fill="none"/>
<polyline points="${lots.map((l, i) => `${x(i).toFixed(1)},${y(l.share).toFixed(1)}`).join(' ')}" fill="none" stroke="#14150f" stroke-width="2.5"/>
${lots.map((l, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(l.share).toFixed(1)}" r="${l.out ? 9 : 6}" fill="${l.out ? '#6b3fd4' : l.full ? '#14150f' : '#fff'}" stroke="${l.out ? '#6b3fd4' : '#14150f'}" stroke-width="2"><title>${l.x} defects in ${l.n} checks${l.full ? '' : ', lot not full'}</title></circle>`).join('')}
<g font-size="14" fill="#3f3e3c"><text x="60" y="${H - 8}">defects per lot of checks, oldest first. An open circle is a lot that is not full</text><text x="0" y="${y(lots.at(-1).limit) + 5}">limit</text><text x="0" y="${y(lots.at(-1).centre) + 5}">normal</text></g></svg>`;
}
const history = s => s.stops.length ? `<h3>Stops and restarts</h3><table>${s.stops.map(e => `<tr><td>${day(e.at)}</td><td><b>${e.type === 'stop' ? 'Stopped' : 'Restarted'}</b></td><td>${e.type === 'stop' ? esc(e.reason) : `${esc(e.by)}. Cause: ${esc(e.cause)}. Change: ${esc(e.action)}${e.newBaseline ? '. New baseline' : ''}`}</td></tr>`).join('')}</table>` : '';
export function agentHtml(s) {
  const q = s.quality;
  return `<section data-agent="${esc(s.agent)}"><div class="top"><h2>${esc(s.agent)}</h2><span class="state${s.open ? '' : ' off'}">${s.open ? 'Working' : 'Stopped'}</span></div>
${s.stop ? `<p class="why">${esc(s.stop.reason)}<br><span class="note">since ${day(s.stop.at)} UTC</span></p>` : ''}
<div class="nums"><div><b>${pct(q.rate)}</b><span>${q.rate === null ? 'defect rate, nothing checked yet' : `estimated defect rate, between ${pct(q.low)} and ${pct(q.high)}`}</span></div><div><b>${s.work}</b><span>pieces of work</span></div><div><b>${s.checked}</b><span>sampled and checked</span></div><div><b>${s.waiting}</b><span>waiting for a person</span></div></div>
${q.missing ? `<p class="note">One or more risk levels have no check yet and are not part of the rate.</p>` : ''}${chart(s)}
${s.defects.length ? `<h3>What goes wrong</h3><table>${s.defects.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>` : ''}${history(s)}</section>`;
}
export function reportHtml(all, proof, now, cfg) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Agent quality report</title><style>${css}</style><main><h1>Agent quality report</h1><p class="note">Made ${day(now)} UTC with Linestop. It contains no text from the agents' work.</p>
${all.map(s => agentHtml(s) + (s.agreement ? `<section><h3 style="margin-top:0">Do the reviewers agree? ${esc(s.agent)}</h3><p>${s.agreement.n} items were checked by two people. They agreed on ${pct(s.agreement.same)}${s.agreement.kappa === null ? '' : ` (Cohen's kappa ${s.agreement.kappa.toFixed(2)})`}.</p></section>` : '')).join('')}
<section><h2>How this was measured</h2><p style="margin-top:12px">Work was drawn at random for a check by a person: ${Object.entries(cfg.sample).map(([k, v]) => `${pct(v)} of ${esc(k)} risk`).join(', ')}. The first ${cfg.baseline} checks set the normal level. Each later lot has ${cfg.lot} checks. The rate gives every risk level its real share of the work; ranges are 95%. An agent stops when a lot passes the limit, when 8 lots in a row are worse than normal, when the rate is clearly above ${pct(cfg.maxDefectRate)}, or at one critical defect.</p>
<h3>The record</h3><p>${proof.lines} lines, each one tied to the line before it. Last seal:<br><code>${proof.last}</code></p><p class="note" style="margin-top:10px">Keep this seal somewhere else. If a line is changed later, <code>linestop verify</code> no longer ends in it. This report is evidence of monitoring. It is not a certificate.</p></section></main></html>`;
}
export const desk = token => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Linestop</title><style>${css}
nav{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}nav h1{font-size:26px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.6 inherit;font-family:inherit;background:var(--ivory);border-radius:10px;padding:16px;max-height:44vh;overflow:auto}.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px;align-items:center}label{display:block;font-weight:600;margin:14px 0 6px}#msg{min-height:24px;margin-top:12px;font-weight:600}[hidden]{display:none!important}</style>
<main><nav><h1>Linestop</h1><div class="row" style="margin:0"><button class="plain" id="t1">Check work</button><button class="plain" id="t2">Quality</button></div></nav>
<section id="who"><h2>Who is checking?</h2><label for="name">Your name goes into the record</label><input type="text" id="name" autocomplete="name"><div class="row"><button id="start">Start</button></div></section>
<section id="work" hidden><div class="top"><h2 id="title"></h2><span class="note" id="left"></span></div><p class="why" id="failed" hidden></p><div id="item"><h3>It received</h3><pre dir="auto" id="in"></pre><h3>It answered</h3><pre dir="auto" id="out"></pre>
<div class="row"><button class="ok" id="ok">Good (G)</button><span id="kinds" class="row" style="margin:0"></span></div><div class="row"><label style="margin:0;font-weight:500"><input type="checkbox" id="crit"> Critical: stop this agent now</label></div><label for="note">Note, if useful</label><input type="text" id="note"></div><p id="msg" role="status"></p></section>
<div id="quality" hidden></div></main><script>
const T=${JSON.stringify(token)},$=i=>document.getElementById(i);let by='',cur=null,busy=false;
const api=async(u,b)=>{const r=await fetch(u,{method:b?'POST':'GET',headers:{authorization:'Bearer '+T,...(b&&{'content-type':'application/json'})},body:b&&JSON.stringify(b)}),j=await r.json();if(!r.ok)throw new Error(j.error);return j};
const show=v=>{$('who').hidden=v!=='work'||!!by;$('work').hidden=v!=='work'||!by;$('quality').hidden=v!=='quality'};
async function next(){const q=await api('/v1/queue?by='+encodeURIComponent(by));cur=q.items[0];$('item').hidden=!cur;$('left').textContent=q.left?q.left+' waiting':'';$('crit').checked=false;$('note').value='';$('failed').hidden=true;if(!cur){$('title').textContent='Nothing to check';return}
$('title').textContent=cur.agent+' · '+cur.risk+' risk';$('in').textContent=cur.input??'(text deleted)';$('out').textContent=cur.output??'(text deleted)';if(cur.failed.length){$('failed').hidden=false;$('failed').textContent='Automatic check failed: '+cur.failed.join(', ')}}
async function say(defect){if(!cur||busy)return;busy=true;try{const r=await api('/v1/review',{id:cur.id,by,defect,critical:!!defect&&$('crit').checked,note:$('note').value});$('msg').textContent=r.open?'':cur.agent+' is now stopped. See Quality.';await next()}catch(e){$('msg').textContent=e.message}busy=false}
async function quality(){show('quality');try{const r=await api('/v1/quality');$('quality').innerHTML=r.html;document.querySelectorAll('[data-agent]').forEach(s=>{if(!s.querySelector('.off'))return;const d=document.createElement('div');d.innerHTML='<h3>Restart</h3><label>What caused it?</label><input type="text" class="c"><label>What did you change?</label><input type="text" class="a"><label style="font-weight:500"><input type="checkbox" class="b"> The agent is a new version: learn its normal level again</label><div class="row"><button>Restart this agent</button></div><p class="m" role="status"></p>';
d.querySelector('button').onclick=async()=>{try{if(!by)throw new Error('Open "Check work" and give your name first');await api('/v1/resume',{agent:s.dataset.agent,by,cause:d.querySelector('.c').value,action:d.querySelector('.a').value,newBaseline:d.querySelector('.b').checked});quality()}catch(e){d.querySelector('.m').textContent=e.message}};s.append(d)})}catch(e){$('quality').textContent=e.message}}
$('start').onclick=()=>{by=$('name').value.trim();if(by){show('work');next().catch(e=>$('msg').textContent=e.message)}};$('name').onkeydown=e=>{if(e.key==='Enter')$('start').click()};$('ok').onclick=()=>say(null);$('t1').onclick=()=>{show('work');if(by)next().catch(e=>$('msg').textContent=e.message)};$('t2').onclick=quality;
api('/v1/defects').then(d=>d.forEach((k,i)=>{const b=document.createElement('button');b.className='plain';b.textContent=k+(i<9?' ('+(i+1)+')':'');b.onclick=()=>say(k);$('kinds').append(b)}));
onkeydown=e=>{if($('work').hidden||e.target.type==='text'||e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;if(e.key==='g')say(null);else if(/^[1-9]$/.test(e.key))$('kinds').children[e.key-1]?.click()};show('work');
</script></html>`;
