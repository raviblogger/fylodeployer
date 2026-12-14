// Minimal stand-in for fylo.host: OAuth 2.1 (auto-approve), /api/upload (anonymous),
// /api/v1/me|sites, PostHog proxy. Records every request for assertions.
const http = require('http');
const log = [];
const sites = {};
const anon = {}; // projectId → anonymous site, claimable once
let n = 0;

function readBody(req) { return new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); }); }
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const body = await readBody(req);
  const entry = { method: req.method, path: u.pathname, headers: req.headers, body: body.toString('utf8') };
  log.push(entry);
  const auth = req.headers.authorization || '';
  if (u.pathname === '/.well-known/oauth-authorization-server') return json(res, 200, { issuer: BASE, authorization_endpoint: BASE + '/oauth/authorize', token_endpoint: BASE + '/oauth/token', registration_endpoint: BASE + '/oauth/register', revocation_endpoint: BASE + '/oauth/revoke' });
  if (u.pathname === '/oauth/register') { const b = JSON.parse(body); entry.clientName = b.client_name; return json(res, 201, { client_id: 'fc_test', redirect_uris: b.redirect_uris }); }
  if (u.pathname === '/oauth/authorize') {
    const to = new URL(u.searchParams.get('redirect_uri'));
    to.searchParams.set('code', 'code123'); to.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: to.toString() }); return res.end();
  }
  if (u.pathname === '/oauth/token') return json(res, 200, { access_token: 'fylo_at_test', refresh_token: 'rt', expires_in: 3600, token_type: 'Bearer' });
  if (u.pathname === '/oauth/revoke') return json(res, 200, {});
  if (u.pathname.startsWith('/fh-i/')) { entry.event = JSON.parse(body).event; return json(res, 200, { status: 1 }); }
  if (u.pathname === '/api/upload' && req.method === 'POST') {
    const name = (entry.body.match(/filename="([^"]+)"/) || [])[1];
    entry.fileName = name;
    if (auth) return json(res, 500, { error: 'test: upload must be anonymous' });
    const sub = name.replace(/\.html$/, '') + '-a' + (++n);
    anon['p' + n] = { subdomain: sub, url: `https://${sub}.fylo.live` };
    return json(res, 200, { success: true, subdomain: sub, url: `https://${sub}.fylo.live`, expiresAt: new Date(Date.now() + 30 * 60000).toISOString(), projectId: 'p' + n });
  }
  if (u.pathname.startsWith('/api/v1/')) {
    if (auth !== 'Bearer fylo_at_test') return json(res, 401, { error: { code: 'unauthorized', message: 'bad token' } });
    if (u.pathname === '/api/v1/me') return json(res, 200, { id: 'u1', email: 'ravi@example.com', plan: 'starter', domain: 'fylo.dev' });
    const multipart = /^multipart\/form-data/.test(req.headers['content-type'] || '');
    const form = () => ({ subdomain: (entry.body.match(/name="subdomain"\r\n\r\n([^\r]+)/) || [])[1], fileName: (entry.body.match(/filename="([^"]+)"/) || [])[1], zip: entry.body.includes('PK\u0003\u0004') });
    if (u.pathname === '/api/v1/sites/claim' && req.method === 'POST') {
      const a = anon[JSON.parse(body).project_id];
      if (!a) return json(res, 404, { error: { code: 'not_claimable', message: 'That site can no longer be moved into your account' } });
      delete anon[JSON.parse(body).project_id];
      const id = 'site' + (++n); sites[id] = { id, ...a };
      return json(res, 200, sites[id]);
    }
    if (u.pathname === '/api/v1/sites' && req.method === 'POST') {
      const b = multipart ? form() : JSON.parse(body);
      entry.json = b;
      if (b.subdomain === 'over-limit-site') return json(res, 402, { error: { code: 'plan_limit', message: 'Project limit reached. Upgrade your plan' } });
      if (Object.values(sites).some((s) => s.subdomain === b.subdomain)) return json(res, 409, { error: { code: 'subdomain_taken', message: 'That subdomain is already taken. Try another.' } });
      const id = 'site' + (++n);
      sites[id] = { id, subdomain: b.subdomain, url: `https://${b.subdomain}.fylo.dev`, html: b.html };
      return json(res, 201, sites[id]);
    }
    const m = u.pathname.match(/^\/api\/v1\/sites\/([\w-]+)$/);
    if (m && req.method === 'PUT') {
      const s = sites[m[1]]; if (!s) return json(res, 404, { error: { code: 'not_found', message: 'No such site' } });
      entry.json = multipart ? form() : JSON.parse(body);
      if (module.exports.safeMode) return json(res, 202, { ...s, pending: true, ai_safe_mode: true, preview_url: `https://fylo.host/preview/${s.id}` }); // staged, not live
      s.html = entry.json.html;
      return json(res, 200, s);
    }
  }
  json(res, 404, { error: 'not found' });
});
let BASE = '';
module.exports = {
  log, sites,
  start: () => new Promise((r) => server.listen(0, '127.0.0.1', () => { BASE = `http://127.0.0.1:${server.address().port}`; r(BASE); })),
  stop: () => server.close()
};
