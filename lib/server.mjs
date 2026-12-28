// The review desk and the door for other languages. Listens on this computer only.
import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { desk, agentHtml } from './page.mjs';

export function serve(ls, { port = 4747, token = process.env.LINESTOP_TOKEN || randomBytes(18).toString('hex') } = {}) {
  const same = t => { const a = Buffer.from(String(t ?? '')), b = Buffer.from(token); return a.length === b.length && timingSafeEqual(a, b); };
  const srv = http.createServer(async (q, r) => {
    const send = (code, body, type = 'application/json') => { r.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" }); r.end(type.endsWith('json') ? JSON.stringify(body) : body); };
    try {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(q.headers.host ?? '')) return send(403, { error: 'wrong host' });
      const u = new URL(q.url, 'http://localhost');
      if (u.pathname === '/' && q.method === 'GET') return same(u.searchParams.get('key')) ? send(200, desk(token), 'text/html') : send(403, 'Open the address that "linestop review" printed.', 'text/plain');
      if (!same((q.headers.authorization ?? '').replace(/^Bearer /, ''))) return send(401, { error: 'missing or wrong key' });
      if (q.method === 'GET') {
        if (u.pathname === '/v1/queue') return send(200, ls.queue(u.searchParams.get('by') ?? ''));
        if (u.pathname === '/v1/defects') return send(200, ls.config.defects);
        if (u.pathname === '/v1/gate') return send(200, ls.gate(u.searchParams.get('agent')));
        if (u.pathname === '/v1/quality') return send(200, { html: ls.agents().map(a => agentHtml(ls.status(a))).join('') || '<section><h2>No work recorded yet</h2></section>' });
      } else if (q.method === 'POST') {
        const parts = []; let n = 0;
        for await (const c of q) { if ((n += c.length) > 5e6) { send(413, { error: 'too large' }); return q.destroy(); } parts.push(c); }
        let b; try { b = JSON.parse(Buffer.concat(parts)); } catch { return send(400, { error: 'not JSON' }); }
        const f = { '/v1/record': 'record', '/v1/review': 'review', '/v1/resume': 'resume', '/v1/stop': 'stop' }[u.pathname];
        if (f) return send(200, ls[f](b ?? {}));
      }
      send(404, { error: 'not found' });
    } catch (e) { send(400, { error: e.message }); }
  });
  return new Promise((ok, no) => srv.once('error', no).listen(port, '127.0.0.1', () => ok({ srv, token, url: `http://127.0.0.1:${srv.address().port}/?key=${token}` })));
}
