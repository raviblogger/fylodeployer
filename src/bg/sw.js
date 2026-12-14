/* Fylo Deployer — background service worker.
 * Owns the privileged parts: the Fylo OAuth flow (same OAuth 2.1 server as the
 * MCP connector, same code as ChatSave), every call to fylo.host, the code stash
 * the preview reads from, publish history, the right-click menu and analytics.
 * All fetches live here: host_permissions let the worker skip CORS, which a
 * content-script fetch would not.
 */

const FYLO = 'https://fylo.host';
const SOURCE = 'extension:deployer';
const VERSION = chrome.runtime.getManifest().version;
const REDIRECT = chrome.identity.getRedirectURL(); // https://<ext-id>.chromiumapp.org/
const CLIENT_NAME = 'Fylo Deployer (browser extension)';
const PH_KEY = 'phc_qAJBibNq6g9G2hmv3qcbov8RY6cWXUhmYPYf5GJUs6jh';

/* ---------- storage ---------- */
const store = {
  async get(k, d) { const v = (await chrome.storage.local.get(k))[k]; return v === undefined ? d : v; },
  set(obj) { return chrome.storage.local.set(obj); },
  remove(k) { return chrome.storage.local.remove(k); }
};

/* ---------- analytics (PostHog via Fylo's first-party proxy; no SDK, no remote code) ---------- */
async function installId() {
  let id = await store.get('installId');
  if (!id) { id = 'ext_' + crypto.randomUUID(); await store.set({ installId: id }); }
  return id;
}
async function track(event, props = {}) {
  if ((await store.get('fylo.analytics', true)) === false) return; // switched off in the popup
  try {
    await fetch(`${FYLO}/fh-i/i/v0/e/`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: PH_KEY, event, distinct_id: await installId(), properties: { ...props, $lib: 'fylo-deployer', ext_version: VERSION } })
    });
  } catch (_) { /* analytics never breaks a publish */ }
}

/* ---------- OAuth 2.1 against Fylo (from ChatSave) ---------- */
async function metadata() {
  const cached = await store.get('fylo.meta');
  if (cached && cached.fetchedAt > Date.now() - 86_400_000) return cached;
  let meta;
  try { const r = await fetch(`${FYLO}/.well-known/oauth-authorization-server`); if (r.ok) meta = await r.json(); } catch (_) {}
  meta = meta || {};
  meta.authorization_endpoint ||= `${FYLO}/oauth/authorize`;
  meta.token_endpoint ||= `${FYLO}/oauth/token`;
  meta.registration_endpoint ||= `${FYLO}/oauth/register`;
  meta.revocation_endpoint ||= `${FYLO}/oauth/revoke`;
  meta.fetchedAt = Date.now();
  await store.set({ 'fylo.meta': meta });
  return meta;
}

async function clientId(meta) {
  const existing = await store.get('fylo.client');
  if (existing?.client_id && existing.redirect === REDIRECT) return existing.client_id;
  const r = await fetch(meta.registration_endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: CLIENT_NAME, redirect_uris: [REDIRECT],
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      token_endpoint_auth_method: 'none', client_uri: 'https://fylo.host', software_id: 'fylo-deployer'
    })
  });
  if (!r.ok) throw new Error(`Fylo did not accept the app registration (${r.status})`);
  const j = await r.json();
  await store.set({ 'fylo.client': { client_id: j.client_id, redirect: REDIRECT } });
  return j.client_id;
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge };
}

async function connect() {
  const meta = await metadata();
  const cid = await clientId(meta);
  const { verifier, challenge } = await pkce();
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const u = new URL(meta.authorization_endpoint);
  u.search = new URLSearchParams({
    response_type: 'code', client_id: cid, redirect_uri: REDIRECT, state,
    code_challenge: challenge, code_challenge_method: 'S256', scope: 'sites:write'
  }).toString();
  const back = await chrome.identity.launchWebAuthFlow({ url: u.toString(), interactive: true });
  const q = new URL(back).searchParams;
  if (q.get('state') !== state) throw new Error('Sign-in was interrupted. Try again.');
  if (q.get('error')) throw new Error(q.get('error_description') || q.get('error'));
  const r = await fetch(meta.token_endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, client_id: cid, code_verifier: verifier })
  });
  if (!r.ok) throw new Error(`Could not finish sign-in (${r.status})`);
  await saveTokens(await r.json());
  const me = await api('GET', '/api/v1/me').catch(() => null);
  await store.set({ 'fylo.me': me });
  track('ext_login', { plan: me?.plan || null });
  return me;
}

async function saveTokens(t) {
  await store.set({ 'fylo.tokens': { access: t.access_token, refresh: t.refresh_token || null, exp: Date.now() + ((t.expires_in || 3600) - 60) * 1000 } });
}

async function accessToken() {
  const t = await store.get('fylo.tokens');
  if (!t) return null;
  if (t.exp > Date.now()) return t.access;
  if (!t.refresh) return null;
  const meta = await metadata();
  const cid = (await store.get('fylo.client'))?.client_id;
  const r = await fetch(meta.token_endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: cid })
  });
  if (!r.ok) { await disconnect(false); return null; }
  const j = await r.json();
  await saveTokens(j);
  return j.access_token;
}

async function disconnect(revoke = true) {
  if (revoke) {
    try {
      const t = await store.get('fylo.tokens'); const meta = await metadata(); const cid = (await store.get('fylo.client'))?.client_id;
      if (t?.refresh) await fetch(meta.revocation_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh, client_id: cid }) });
    } catch (_) {}
  }
  await store.remove(['fylo.tokens', 'fylo.me']);
}

/* ---------- Fylo API ---------- */
class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

function apiError(r, j) {
  /* /api/v1 returns {error:{code,message}}; the classic routes return {error:"..."} */
  const e = j.error && typeof j.error === 'object' ? j.error : j;
  const code = e.code || (r.status === 402 || j.upgrade ? 'plan_limit' : r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_connected' : 'error');
  let msg = (typeof j.error === 'string' && j.error) || e.message || '';
  if (!msg) msg = code === 'plan_limit' ? 'Your Fylo plan limit was reached.' : code === 'rate_limited' ? 'Too many publishes. Try again in a few minutes.' : `Fylo returned ${r.status}`;
  return new ApiError(msg, r.status, code);
}

async function api(method, path, body) {
  const token = await accessToken();
  if (!token) throw new ApiError('Not connected to Fylo', 401, 'not_connected');
  const form = body instanceof FormData; // ZIP uploads go multipart; the browser sets the boundary
  const headers = { Authorization: `Bearer ${token}`, 'X-Fylo-Source': SOURCE };
  if (!form) headers['Content-Type'] = 'application/json';
  const r = await fetch(FYLO + path, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = JSON.parse(await r.text()); } catch (_) {}
  if (r.status === 401) { await disconnect(false); }
  if (!r.ok) throw apiError(r, j);
  return j;
}

/* Chats are remembered as a SHA-256 of their URL, so no browsing history is stored. */
async function chatId(chatKey) {
  if (!chatKey) return null;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chatKey));
  return 'c_' + Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- publishing ---------- */
const RESERVED = ['www', 'mail', 'ftp', 'admin', 'api', 'fylo', 'app', 'dev', 'test', 'staging', 'support', 'help', 'blog'];
function slugify(s) {
  let v = String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  if (v.length < 3 || RESERVED.includes(v)) v = 'my-ai-site';
  return v;
}
const suffix = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

/* What gets uploaded: one HTML page, or a ZIP the server unzips (same as the dashboard's ZIP upload). */
function b64ToBytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function fileOf(item, slug) {
  return item.kind === 'zip'
    ? new File([b64ToBytes(item.b64)], `${slug}.zip`, { type: 'application/zip' })
    : new File([item.html], `${slug}.html`, { type: 'text/html' });
}
const bodyFor = (item, extra) => {
  if (item.kind !== 'zip') return { html: item.html, ...extra };
  const fd = new FormData();
  fd.append('file', fileOf(item, extra.subdomain || 'site'));
  if (extra.subdomain) fd.append('subdomain', extra.subdomain);
  return fd;
};

/* Logged out: the same anonymous /api/upload the homepage widget uses. Live 30 min.
   The file name becomes the subdomain (the server adds a suffix when it is taken). */
async function publishAnon(item, slug) {
  const fd = new FormData();
  fd.append('file', fileOf(item, slug));
  const r = await fetch(`${FYLO}/api/upload`, { method: 'POST', headers: { 'X-Fylo-Source': SOURCE }, body: fd });
  let j = {}; try { j = JSON.parse(await r.text()); } catch (_) {}
  if (!r.ok || j.error || !j.url) throw apiError(r, j);
  /* Remember it per chat: a second logged-out publish nudges to log in, and logging in claims this link (projectId is the claim secret). */
  const k = await chatId(item.chatKey);
  if (k) { const m = await store.get('fylo.anonSites', {}); m[k] = { url: j.url, expiresAt: j.expiresAt || null, projectId: j.projectId || null, at: item.at }; await store.set({ 'fylo.anonSites': m }); }
  return { url: j.url, expiresAt: j.expiresAt || null, id: null };
}

/* Logged in: /api/v1/sites (JSON html, or multipart ZIP). Same chat → PUT the same site, unless asNew. */
async function publishAccount(item, slug, asNew) {
  const chatKey = await chatId(item.chatKey);
  const map = await store.get('fylo.sites', {});
  let existing = chatKey && !asNew ? map[chatKey] : null;
  /* First logged-in publish from a chat that has a live anonymous link: move that link into the account. */
  const anons = await store.get('fylo.anonSites', {});
  const anon = chatKey && !asNew && !existing ? anons[chatKey] : null;
  if (anon?.projectId) {
    let c = null;
    try { c = await api('POST', '/api/v1/sites/claim', { project_id: anon.projectId }); }
    catch (e) { if (e.code === 'not_connected') throw e; } // expired, plan limit full, older server → a new site below
    delete anons[chatKey]; await store.set({ 'fylo.anonSites': anons });
    if (c?.id) {
      existing = map[chatKey] = { id: c.id, url: c.url || anon.url };
      await store.set({ 'fylo.sites': map });
      if (anon.at === item.at) return { url: existing.url, id: c.id, updated: false, claimed: true }; // Keep it live: same code, nothing to upload
    }
  }
  if (existing?.id) {
    try {
      const s = await api('PUT', `/api/v1/sites/${existing.id}`, bodyFor(item, {}));
      if (s.url && s.url !== existing.url) { map[chatKey] = { ...existing, url: s.url }; await store.set({ 'fylo.sites': map }); } // e.g. moved fylo.live → fylo.dev
      /* AI Safe Mode (website part on): the server stages the change (202) until the owner approves it in the dashboard. */
      return { url: s.url || existing.url, id: existing.id, updated: true, pending: !!s.pending, previewUrl: s.preview_url || null };
    } catch (e) { if (e.status !== 404) throw e; } // site deleted on Fylo → create a fresh one
  }
  let sub = slug, s;
  for (let i = 0; i < 3; i++) {
    try { s = await api('POST', '/api/v1/sites', bodyFor(item, { subdomain: sub })); break; }
    catch (e) { if (e.code !== 'subdomain_taken' || i === 2) throw e; sub = `${slug.slice(0, 25)}-${suffix()}`; }
  }
  const url = s.url || (s.subdomain ? `https://${s.subdomain}.fylo.dev` : null);
  if (!url) throw new ApiError('Published, but Fylo did not return a URL', 500, 'no_url');
  if (chatKey) { map[chatKey] = { id: s.id, url }; await store.set({ 'fylo.sites': map }); }
  return { url, id: s.id, updated: false };
}

async function publish({ id, title, asNew, from }) {
  const item = (await chrome.storage.session.get(id))[id];
  if (!item) throw new ApiError('This preview has expired. Click Publish again.', 400, 'expired');
  if (item.kind === 'zip' ? !item.b64 : !(item.html || '').trim()) throw new ApiError('There is nothing to publish.', 400, 'empty');
  const slug = slugify(title || item.title);
  const signedIn = !!(await store.get('fylo.tokens'));
  const mode = signedIn ? 'account' : 'anon';
  const what = item.kind === 'zip' ? 'zip' : 'html';
  let res;
  try {
    res = signedIn ? await publishAccount(item, slug, asNew) : await publishAnon(item, slug);
  } catch (e) {
    track('ext_publish_fail', { code: e.code || 'error', mode, what, from: from || item.from });
    throw e;
  }
  const hist = await store.get('fylo.history', []);
  const i = hist.findIndex((h) => h.url === res.url);
  if (i >= 0) hist.splice(i, 1);
  hist.unshift({ url: res.url, title: title || item.title || slug, mode, expiresAt: res.expiresAt || null, at: Date.now() });
  await store.set({ 'fylo.history': hist.slice(0, 10) });
  track('ext_publish_ok', { mode, what, updated: !!res.updated, pending: !!res.pending, claimed: !!res.claimed, from: from || item.from });
  return { ok: true, mode, ...res };
}

/* ---------- code stash: content script / popup → preview page ---------- */
async function stash(item) {
  const id = 's' + Date.now().toString(36) + suffix();
  await chrome.storage.session.set({ [id]: { ...item, at: Date.now() } });
  return id;
}

function openPreviewTab(id) {
  return chrome.tabs.create({ url: chrome.runtime.getURL(`src/preview/preview.html?id=${id}&tab=1`) });
}

/* ---------- right-click menu ---------- */
chrome.runtime.onInstalled.addListener((d) => {
  chrome.contextMenus.create({ id: 'fylo-publish-selection', title: 'Publish selection to Fylo', contexts: ['selection'] });
  if (d.reason === 'install') {
    track('ext_install');
    chrome.tabs.create({ url: chrome.runtime.getURL('src/welcome/welcome.html') }); // thanks + guide, first install only
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'fylo-publish-selection') return;
  let text = info.selectionText || '';
  /* selectionText can flatten newlines, which breaks `//` comments in JS: read the real selection when we can. */
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [info.frameId || 0] }, func: () => String(getSelection()) });
    if (r?.result) text = r.result;
  } catch (_) {}
  const id = await stash({ kind: 'html', html: text, title: tab?.title || '', chatKey: null, from: 'selection' });
  track('ext_publish_click', { from: 'selection' });
  openPreviewTab(id);
});

/* ---------- messages ---------- */
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    try {
      switch (msg?.type) {
        case 'status': {
          const t = await store.get('fylo.tokens'); const me = await store.get('fylo.me');
          return reply({ ok: true, connected: !!t, email: me?.email || null, plan: me?.plan || null, domain: me?.domain || null });
        }
        case 'connect': { const me = await connect(); return reply({ ok: true, email: me?.email || null, plan: me?.plan || null }); }
        case 'disconnect': { await disconnect(); return reply({ ok: true }); }
        case 'stash': return reply({ ok: true, id: await stash(msg.item) });
        case 'stash.get': {
          const v = (await chrome.storage.session.get(msg.id))[msg.id];
          if (!v) return reply({ ok: false, error: 'This preview has expired. Click Publish again.' });
          const { b64, ...rest } = v; // the page only needs the name and size of a ZIP
          return reply({ ok: true, item: rest });
        }
        case 'site.for': {
          const signedIn = !!(await store.get('fylo.tokens')); const k = await chatId(msg.chatKey);
          if (!k) return reply({ ok: true, site: null });
          if (signedIn) return reply({ ok: true, site: (await store.get('fylo.sites', {}))[k] || null });
          const a = (await store.get('fylo.anonSites', {}))[k]; // logged out: the last anonymous link from this chat, while it's live
          return reply({ ok: true, site: a && (!a.expiresAt || Date.parse(a.expiresAt) > Date.now()) ? { ...a, anon: true } : null });
        }
        case 'analytics.get': return reply({ ok: true, on: (await store.get('fylo.analytics', true)) !== false });
        case 'analytics.set': { await store.set({ 'fylo.analytics': !!msg.on }); return reply({ ok: true }); }
        case 'openPreview': { await openPreviewTab(msg.id); return reply({ ok: true }); }
        case 'openWelcome': { await chrome.tabs.create({ url: chrome.runtime.getURL('src/welcome/welcome.html') }); return reply({ ok: true }); }
        case 'publish': return reply(await publish(msg));
        case 'history': return reply({ ok: true, history: await store.get('fylo.history', []) });
        case 'track': { track(msg.event, msg.props || {}); return reply({ ok: true }); }
        default: return reply({ ok: false, error: 'Unknown message' });
      }
    } catch (e) {
      reply({ ok: false, error: e.message, code: e.code || 'error' });
    }
  })();
  return true;
});
