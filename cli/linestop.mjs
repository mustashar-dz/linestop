#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseArgs } from 'node:util';
import { Linestop } from '../lib/index.mjs';
import { DEFAULTS } from '../lib/store.mjs';
import { pct, reportHtml } from '../lib/page.mjs';
import { serve } from '../lib/server.mjs';

const HELP = `linestop: quality control for AI agents

  linestop demo                    see it work on invented data
  linestop init                    write linestop.json with the settings
  linestop import work.jsonl       record finished work, one JSON object per line:
                                   {"agent","input","output","risk"}
  linestop review [--port 4747]    open the desk where people check the sample
  linestop status [agent]          defect rate and state
  linestop gate <agent>            exit code 0: may work, 1: stopped
  linestop stop <agent> --by you --reason "..."
  linestop resume <agent> --by you --cause "..." --action "..." [--new-baseline]
  linestop report [file.html]      a page for management and auditors
  linestop verify [--seal ...]     check that no line of the record was changed
  linestop forget <id> | --expired delete stored texts, keep the record

  --dir <folder>                   another project folder`;
let ls;
try {
  const { values: o, positionals: [cmd, arg] } = parseArgs({ allowPositionals: true, options: Object.fromEntries([...['dir', 'by', 'reason', 'cause', 'action', 'port', 'seal'].map(k => [k, { type: 'string' }]), ...['new-baseline', 'expired', 'help', 'version'].map(k => [k, { type: 'boolean' }])]) });
  const root = path.resolve(o.dir ?? '.'), need = () => { if (!arg) throw new Error('which agent?'); return arg; };
  const open = () => { if (!fs.existsSync(root)) throw new Error('no such folder: ' + root); return ls = new Linestop(root); };
  const line = s => `${s.open ? 'working' : 'STOPPED'}  ${s.agent}\n         defects ${pct(s.quality.rate)}${s.quality.rate === null ? '' : ` (between ${pct(s.quality.low)} and ${pct(s.quality.high)})`}, ${s.checked} checked of ${s.work}, ${s.waiting} waiting${s.stop ? `\n         ${s.stop.reason}` : s.baseline.ready ? '' : `\n         learning what is normal: ${s.baseline.have} of ${s.baseline.need} checks`}`;
  const report = (l, f) => { fs.writeFileSync(f, reportHtml(l.agents().map(a => l.status(a)), l.verify(), new Date().toISOString(), l.config)); return f; };
  if (o.version) console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version);
  else if (o.help || !cmd || cmd === 'help') console.log(HELP);
  else if (cmd === 'demo') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linestop-demo-')), { demo } = await import('../lib/demo.mjs'), l = demo(dir);
    for (const a of l.agents()) console.log(line(l.status(a))); console.log(`\nInvented data. Report: ${report(l, path.join(dir, 'report.html'))}\nTry the desk:  linestop review --dir ${dir}`);
  } else if (cmd === 'init') {
    const f = path.join(root, 'linestop.json'); if (fs.existsSync(f)) throw new Error('linestop.json is already there');
    fs.writeFileSync(f, JSON.stringify(DEFAULTS, null, 2) + '\n'); console.log('Wrote ' + f);
  } else if (cmd === 'import') {
    if (!arg) throw new Error('which file?'); const l = open(); let n = 0, k = 0;
    for (const [i, t] of fs.readFileSync(arg, 'utf8').split('\n').entries()) if (t.trim()) { try { const r = l.record(JSON.parse(t)); n++; k += r.check; } catch (e) { throw new Error(`line ${i + 1}: ${e.message} (${n} recorded before it)`); } }
    console.log(`${n} recorded, ${k} drawn for a check`);
  } else if (cmd === 'review') { const port = Number(o.port ?? 4747); if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be a number'); const l = open(); l.forget({ olderThanDays: l.config.keepTextDays }); console.log(`Open ${(await serve(l, { port })).url}\nOnly this computer can reach it. Ctrl+C ends it.`); }
  else if (cmd === 'status') { const l = open(), a = arg ? [arg] : l.agents(); console.log(a.length ? a.map(x => line(l.status(x))).join('\n') : 'Nothing recorded yet'); }
  else if (cmd === 'gate') { const g = open().gate(need()); console.log(g.open ? 'open' : 'stopped: ' + g.reason); process.exitCode = g.open ? 0 : 1; }
  else if (cmd === 'stop') { open().stop({ agent: need(), by: o.by, reason: o.reason }); console.log('stopped'); }
  else if (cmd === 'resume') { open().resume({ agent: need(), by: o.by, cause: o.cause, action: o.action, newBaseline: o['new-baseline'] }); console.log('working again'); }
  else if (cmd === 'report') console.log('Wrote ' + report(open(), path.resolve(arg ?? 'linestop-report.html')));
  else if (cmd === 'verify') {
    const l = open(), v = l.verify(); if (o.seal && !l.store.read().some(e => e.hash === o.seal)) throw new Error('this seal is not in the record: lines were changed or removed');
    console.log(`${v.lines} lines, none changed\nseal ${v.last}`);
  } else if (cmd === 'forget') { if (!arg && !o.expired) throw new Error('give an id, or --expired'); const l = open(); console.log(`${l.forget(arg ? { id: arg } : { olderThanDays: l.config.keepTextDays })} texts deleted`); }
  else throw new Error(`unknown command "${cmd}". Try linestop help`);
} catch (e) { console.error('linestop: ' + e.message); process.exitCode = 2; }
