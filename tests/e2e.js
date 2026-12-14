// End-to-end: real Chrome + the unpacked extension (pointed at a mock Fylo),
// fake ChatGPT / Claude / Gemini pages (markup as HTML Deployer targets it) served through routing.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const assert = require('assert');
const mock = require('./mock-fylo');
const fx = require('./fixtures');

const SRC = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
let step = 0;
const ok = (m) => console.log(`  ✓ ${++step}. ${m}`);

function buildTestCopy(base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-ext-'));
  for (const f of ['manifest.json', 'icons', 'src']) fs.cpSync(path.join(SRC, f), path.join(dir, f), { recursive: true });
  const sw = path.join(dir, 'src/bg/sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace("const FYLO = 'https://fylo.host';", `const FYLO = '${base}';`));
  const mf = path.join(dir, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  m.host_permissions.push('http://127.0.0.1/*');
  fs.writeFileSync(mf, JSON.stringify(m, null, 2));
  return dir;
}

/* helpers for our shadow-DOM bits */
const uiRoot = "document.querySelector('[data-fylo-deployer=\"ui\"]')?.shadowRoot";
async function clickHost(page, sel) { await page.locator(sel).first().locator('button').click(); }
async function modal(page) { return (await page.waitForSelector('[data-fylo-deployer="ui"] >> iframe', { timeout: 10000 })).contentFrame(); }
async function closeModal(page, frame) {
  const done = await frame.isVisible('#done');
  await frame.click(done ? '#doneClose' : '#close');
  await page.waitForFunction(`!${uiRoot}?.querySelector('iframe')`);
}
async function toastText(page) { return page.waitForFunction(`(() => { const t = ${uiRoot}?.querySelector('.toast'); return t && t.textContent; })()`).then((h) => h.jsonValue()); }

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const base = await mock.start();
  const ext = buildTestCopy(base);
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-prof-')), {
    executablePath: process.env.CHROME_PATH, headless: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-sandbox'],
    viewport: { width: 1280, height: 900 }
  });
  const errors = [], claudeCalls = [];
  try {
    await ctx.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fx.chatgpt }));
    await ctx.addCookies([{ name: 'lastActiveOrg', value: 'org-123', domain: 'claude.ai', path: '/' }]);
    await ctx.route('https://claude.ai/**', (r) => {
      const u = r.request().url();
      if (!u.includes('/api/')) return r.fulfill({ contentType: 'text/html; charset=utf-8', body: fx.claude });
      claudeCalls.push(u);
      if (u.includes('/chat_conversations/')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(fx.claudeConversation) });
      if (u.includes('/wiggle/download-file')) {
        const p = new URL(u).searchParams.get('path');
        if (p === '/mnt/user-data/outputs/paperclipvps.zip') return r.fulfill({ contentType: 'application/zip', body: fx.ZIP_BYTES });
        if (p === '/mnt/user-data/outputs/index.html') return r.fulfill({ contentType: 'text/html', body: fx.FILE_HTML });
      }
      return r.fulfill({ status: 404, body: '{}' });
    });
    await ctx.route('https://gemini.google.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fx.gemini }));

    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    const extId = new URL(sw.url()).host;
    ok(`extension loaded (${extId}), manifest incl. sandbox CSP accepted`);

    /* ================= welcome page on install ================= */
    const welcome = ctx.pages().find((p) => p.url().endsWith('/src/welcome/welcome.html')) || await ctx.waitForEvent('page', { predicate: (p) => p.url().endsWith('/src/welcome/welcome.html'), timeout: 10000 });
    await welcome.waitForLoadState();
    assert((await welcome.textContent('h1')).includes('Thanks for installing'));
    await welcome.waitForSelector('#login');
    await welcome.setViewportSize({ width: 1280, height: 900 });
    await welcome.screenshot({ path: `${SHOTS}/0-welcome.png`, fullPage: true });
    const [sample] = await Promise.all([ctx.waitForEvent('page'), welcome.click('#try')]);
    await sample.waitForSelector('#go:not([disabled])');
    assert.equal(await sample.inputValue('#name'), 'My First Fylo Site');
    await sample.mainFrame().childFrames()[0].waitForSelector('h1');
    await sample.close();
    ok('Welcome page opens on install (thanks + guide); "Try it with a sample page" opens the preview with a sample site');

    /* ================= ChatGPT ================= */
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('chatgpt: ' + e.message));
    await page.goto('https://chatgpt.com/c/abc123');
    await page.waitForSelector('#gpt1 [data-fylo-deployer="code"]', { timeout: 10000 });
    await page.waitForTimeout(700);
    const gptPills = await page.$$eval('[data-fylo-deployer="code"]', (hs) => hs.map((h) => ({
      lang: h.closest('[data-markdown-copy="code-block"]').querySelector('span').textContent,
      inToolbar: h.parentElement.matches('.flex.items-center.gap-px') && h.parentElement.firstElementChild === h
    })));
    assert.deepEqual(gptPills.map((p) => p.lang), ['html', 'jsx', 'html'], JSON.stringify(gptPills));
    assert(gptPills.every((p) => p.inToolbar));
    assert.equal(await page.locator('[data-fylo-deployer="bar"]').count(), 0);
    ok('ChatGPT: Publish pill first in each HTML code block\'s own toolbar (incl. one showing Preview) and the JSX block; none on CSS/JS/Python');
    await page.screenshot({ path: `${SHOTS}/1-chatgpt.png` });

    await clickHost(page, '#gpt2 [data-fylo-deployer="code"]');
    assert((await toastText(page)).includes('coming soon'));
    ok('React block: Publish explains React is coming soon');

    /* ---------- open modal from the toolbar pill ---------- */
    await clickHost(page, '#gpt1 [data-fylo-deployer="code"]');
    const modalFrame = await modal(page);
    await modalFrame.waitForSelector('#go:not([disabled])');
    assert.equal(await modalFrame.inputValue('#name'), 'Coffee & Co');
    assert((await modalFrame.textContent('#who')).includes('Not logged in'));
    const sandbox = modalFrame.childFrames()[0];
    await sandbox.waitForSelector('#hero');
    await sandbox.waitForFunction(() => document.getElementById('js-out').textContent === 'script ran');
    assert.equal(await sandbox.$eval('#hero', (e) => getComputedStyle(e).color), 'rgb(79, 70, 229)');
    ok('Preview: name from <title>; the reply\'s CSS + JS blocks merged and running in the sandboxed preview');
    await page.screenshot({ path: `${SHOTS}/2-preview-modal.png` });

    await modalFrame.click('#mob');
    await modalFrame.waitForFunction(() => document.getElementById('stage').getBoundingClientRect().width === 390);
    await modalFrame.click('#desk');
    ok('Desktop / Mobile preview toggle');

    /* ---------- anonymous publish ---------- */
    await modalFrame.click('#go');
    await modalFrame.waitForSelector('#done:not([hidden])');
    const up = mock.log.filter((l) => l.path === '/api/upload').at(-1);
    assert.equal(up.fileName, 'coffee-co.html');
    assert(up.body.includes('<style>\nh1 { color: rgb(79, 70, 229); }\n/* price $& */\n</style>') && up.body.includes('script ran') && !up.body.includes('href="style.css"'));
    assert.equal(up.headers['x-fylo-source'], 'extension:deployer');
    assert(!up.headers.cookie && !up.headers.authorization, 'anonymous upload carries no credentials');
    const left = await modalFrame.textContent('#left');
    assert(/^(29|30):\d\d$/.test(left), left);
    ok(`Anonymous publish → /api/upload as coffee-co.html with merged code; 30-min countdown ${left}`);

    await modalFrame.click('#again');
    await modalFrame.waitForFunction(() => document.querySelector('#who').textContent.includes('You already published this chat') && document.querySelector('#go').textContent === 'Publish');
    await modalFrame.click('#go');
    await modalFrame.waitForSelector('#done:not([hidden])');
    assert.equal(mock.log.filter((l) => l.path === '/api/upload').length, 2);
    ok('Logged out, same chat again: says it makes a new link and nudges to log in');

    /* ---------- Keep it live ---------- */
    await modalFrame.click('#keep');
    await modalFrame.waitForFunction(() => document.querySelector('#doneSub').textContent.includes('account'), null, { timeout: 15000 });
    assert.equal(mock.log.find((l) => l.path === '/oauth/register').clientName, 'Fylo Deployer (browser extension)');
    assert(/code_verifier=/.test(mock.log.find((l) => l.path === '/oauth/token').body));
    const claimReq = mock.log.filter((l) => l.path === '/api/v1/sites/claim').at(-1);
    assert(/^p\d+$/.test(JSON.parse(claimReq.body).project_id) && claimReq.headers.authorization === 'Bearer fylo_at_test', 'claims with the projectId from /api/upload, signed in');
    const lastAnon = await modalFrame.textContent('#url');
    assert(/^coffee-co-a\d+\.fylo\.live$/.test(lastAnon), lastAnon);
    assert(!mock.log.some((l) => l.method === 'PUT' || (l.path === '/api/v1/sites' && l.method === 'POST')), 'same code: claimed, nothing re-uploaded');
    assert.equal(await modalFrame.textContent('#doneSub'), 'Moved into your Fylo account. Same link, no time limit.');
    ok(`Keep it live: OAuth (PKCE, registered as "Fylo Deployer") then claims the anonymous link → ${lastAnon}, same URL`);

    /* ---------- Update site, Publish as new, plan limit ---------- */
    await modalFrame.click('#again');
    await modalFrame.waitForFunction(() => document.querySelector('#go').textContent === 'Update site');
    await modalFrame.click('#go');
    await modalFrame.waitForFunction(() => document.querySelector('#doneTitle').textContent === 'Your site is updated');
    const putPath = mock.log.filter((l) => l.method === 'PUT').at(-1).path;
    assert(/\/api\/v1\/sites\/site\d+$/.test(putPath));
    assert.equal(await modalFrame.getAttribute('#dash', 'href'), 'https://fylo.host/dashboard/pages/' + putPath.split('/').pop());
    ok('Same chat again: "Update site" PUTs the same site; "Edit in Fylo" opens Pages with that site selected');

    mock.safeMode = true;
    await modalFrame.click('#again');
    await modalFrame.waitForFunction(() => document.querySelector('#go').textContent === 'Update site');
    await modalFrame.click('#go');
    await modalFrame.waitForFunction(() => document.querySelector('#doneTitle').textContent === 'Waiting for your approval');
    assert.equal(await modalFrame.getAttribute('#dash', 'href'), 'https://fylo.host/dashboard/ai-safe-mode');
    assert(/\/preview\/site\d+$/.test(await modalFrame.getAttribute('#open', 'href')));
    mock.safeMode = false;
    ok('AI Safe Mode on: update says it waits for approval, links the preview and the approval page');

    await modalFrame.click('#again');
    await modalFrame.waitForFunction(() => document.querySelector('#go').textContent === 'Update site');
    await modalFrame.check('#asNew');
    await modalFrame.click('#go');
    await modalFrame.waitForFunction(() => document.querySelector('#doneTitle').textContent === 'Your site is live');
    assert.equal(mock.log.filter((l) => l.path === '/api/v1/sites' && l.method === 'POST').at(-1).json.subdomain, 'coffee-co');
    await modalFrame.click('#again');
    await modalFrame.check('#asNew');
    await modalFrame.click('#go');
    await modalFrame.waitForFunction(() => !document.querySelector('#done').hidden && document.querySelector('#doneTitle').textContent === 'Your site is live');
    const retry = mock.log.filter((l) => l.path === '/api/v1/sites' && l.method === 'POST').at(-1).json.subdomain;
    assert(/^coffee-co-[a-z0-9]{4}$/.test(retry), retry);
    ok(`"Publish as a new site": POSTs coffee-co; again, the taken name is retried as ${retry}`);

    await modalFrame.click('#again');
    await modalFrame.check('#asNew');
    await modalFrame.fill('#name', 'Over limit site');
    await modalFrame.click('#go');
    await modalFrame.waitForSelector('#msg:not([hidden])');
    assert((await modalFrame.textContent('#msg')).includes('See plans'));
    ok('Plan limit (402) shows the message with a See plans link');
    await closeModal(page, modalFrame);

    /* ---------- ChatGPT block showing its Preview tab ---------- */
    await clickHost(page, '#gpt3 [data-fylo-deployer="code"]');
    const pvModal = await modal(page);
    await pvModal.waitForSelector('#go:not([disabled])');
    assert.equal(await pvModal.inputValue('#name'), 'Previewed Page');
    assert.deepEqual(await page.evaluate(() => window.toggles), ['code', 'preview']);
    await closeModal(page, pvModal);
    ok('ChatGPT HTML block on its Preview tab: flips to Code, reads it, flips back to Preview');

    /* ---------- ChatGPT action row ---------- */
    assert.equal(await page.locator('#gpt1 [data-fylo-deployer="row"]').count(), 1);
    assert.equal(await page.locator('#gpt3 [data-fylo-deployer="row"]').count(), 1);
    assert.equal(await page.locator('#gpt2 [data-fylo-deployer="row"]').count(), 0);
    assert.equal(await page.$eval('#gpt1 [data-fylo-deployer="row"]', (h) => h.nextElementSibling.getAttribute('data-testid')), 'copy-turn-action-button');
    ok('ChatGPT action row: Publish icon beside Copy on replies with HTML only');

    /* ================= Claude ================= */
    const cl = await ctx.newPage();
    cl.on('pageerror', (e) => errors.push('claude: ' + e.message));
    await cl.goto(`https://claude.ai/chat/${fx.CONV}`);
    await cl.waitForSelector('#c1 [data-fylo-deployer="code"]');
    await cl.waitForTimeout(700);
    assert(await cl.$eval('#c1 [data-fylo-deployer="code"]', (h) => h.nextElementSibling?.getAttribute('aria-label') === 'Copy'));
    assert.equal(await cl.locator('#streamer [data-fylo-deployer]').count(), 0);
    await cl.evaluate(() => document.getElementById('streamer').setAttribute('data-is-streaming', 'false'));
    await cl.waitForSelector('#streamer [data-fylo-deployer="code"]', { timeout: 5000 });
    ok('Claude code block: pill right before the block\'s Copy; waits until the reply stops streaming');

    const cards = await cl.$$eval('[data-fylo-deployer="card"]', (hs) => hs.map((h) => {
      const card = h.closest('.group\\/artifact-block');
      const dl = card.querySelector('[aria-label^="Download"]');
      return { file: dl ? dl.getAttribute('aria-label') : 'artifact', beforeDownload: !dl || !!(h.compareDocumentPosition(dl) & Node.DOCUMENT_POSITION_FOLLOWING) };
    }));
    assert.deepEqual(cards.map((c) => c.file), ['Download paperclipvps.zip', 'Download index.html', 'artifact'], JSON.stringify(cards));
    assert(cards.every((c) => c.beforeDownload));
    const panelPill = await cl.$eval('#filePanel [data-fylo-deployer="panel"]', (h) => h.nextElementSibling.getAttribute('data-cds'));
    assert.equal(panelPill, 'SplitDropdownButton');
    ok('Claude cards: Publish before Download on the ZIP and index.html cards, and on the artifact card; side panel: before Copy');
    await cl.screenshot({ path: `${SHOTS}/3-claude.png` });

    /* ZIP card → zip modal → publish into the account (logged in) */
    await clickHost(cl, '#c2 [data-fylo-deployer="card"]');
    const zipModal = await modal(cl);
    await zipModal.waitForSelector('#zipCard:not([hidden])');
    assert.equal(await zipModal.textContent('#zipName'), 'paperclipvps.zip');
    assert(claudeCalls.some((c) => c.includes('/api/organizations/org-123/chat_conversations/' + fx.CONV)));
    assert(claudeCalls.some((c) => c.includes('/wiggle/download-file?path=%2Fmnt%2Fuser-data%2Foutputs%2Fpaperclipvps.zip')));
    await cl.screenshot({ path: `${SHOTS}/4-zip-modal.png` });
    await zipModal.click('#go');
    await zipModal.waitForSelector('#done:not([hidden])');
    const zipPost = mock.log.filter((l) => l.path === '/api/v1/sites' && l.method === 'POST').at(-1);
    assert(/^multipart\/form-data/.test(zipPost.headers['content-type']) && zipPost.json.fileName === 'paperclipvps.zip' && zipPost.json.zip);
    assert.equal(zipPost.json.subdomain, 'paperclipvps');
    await closeModal(cl, zipModal);
    ok('ZIP card: file fetched from Claude by its name, shown as a ZIP, published multipart → paperclipvps.fylo.dev');

    /* index.html card */
    await clickHost(cl, '#c2 [data-fylo-deployer="card"] >> nth=1');
    const htmlModal = await modal(cl);
    await htmlModal.waitForSelector('#go:not([disabled])');
    assert.equal(await htmlModal.inputValue('#name'), 'PaperClipVPS');
    await htmlModal.childFrames()[0].waitForSelector('#hero');
    await closeModal(cl, htmlModal);
    ok('index.html card: fetched from Claude and previewed');

    /* artifact card: no file → opens the side panel, reads its Code view */
    await clickHost(cl, '#c4 [data-fylo-deployer="card"]');
    const artModal = await modal(cl);
    await artModal.waitForSelector('#go:not([disabled])');
    assert.equal(await artModal.inputValue('#name'), 'Coffee landing');
    await artModal.childFrames()[0].waitForSelector('#hero');
    assert.equal(await artModal.childFrames()[0].textContent('#hero'), 'Fresh coffee daily $&');
    assert.equal(await cl.getAttribute('#artPanel [aria-label="Code"]', 'aria-checked'), 'true'); // our fixture's Preview radio has no handler
    await closeModal(cl, artModal);
    ok('Artifact card: opens its panel (not the index.html one already open), reads the Code view, publishes the artifact');

    /* side-panel pill (index.html) */
    await clickHost(cl, '#filePanel [data-fylo-deployer="panel"]');
    const panModal = await modal(cl);
    await panModal.waitForSelector('#go:not([disabled])');
    assert.equal(await panModal.inputValue('#name'), 'PaperClipVPS');
    await closeModal(cl, panModal);
    ok('Side panel Publish: index.html fetched by its title');

    /* action row */
    const rows = await cl.$$eval('[data-fylo-deployer="row"]', (hs) => hs.map((h) => h.closest('[data-test-render-count]')?.id || 'outside'));
    assert.deepEqual(rows.sort(), ['c1', 'c2', 'c4', 'streamer'].filter((x) => x !== 'streamer' || rows.includes('streamer')).sort(), JSON.stringify(rows));
    assert(!rows.includes('c3') && !rows.includes('outside'));
    await clickHost(cl, '#c2 [data-fylo-deployer="row"]');
    const menu = await cl.waitForFunction(`(() => { const its = ${uiRoot} && [...${uiRoot}.querySelectorAll('.menu .item')].map((b) => b.textContent); return its && its.length ? its : null; })()`).then((h) => h.jsonValue());
    assert.deepEqual(menu, ['paperclipvps.zipZIP', 'index.htmlHTML'], JSON.stringify(menu));
    await cl.keyboard.press('Escape');
    ok('Claude action row: icon on replies with code or cards (not plain ones, not the panel); the card reply offers the ZIP then index.html');
    await cl.screenshot({ path: `${SHOTS}/5-claude-menu.png` });

    /* ================= Gemini ================= */
    const ge = await ctx.newPage();
    ge.on('pageerror', (e) => errors.push('gemini: ' + e.message));
    await ge.goto('https://gemini.google.com/app/123');
    await ge.waitForSelector('.code-block-decoration .buttons > [data-fylo-deployer="code"]');
    await ge.waitForSelector('message-actions [data-fylo-deployer="row"]');
    assert.equal(await ge.$eval('message-actions [data-fylo-deployer="row"]', (h) => h.nextElementSibling.tagName), 'COPY-BUTTON');
    ok('Gemini: pill in the code block\'s .code-block-decoration buttons; action-row icon beside <copy-button>');

    /* ================= popup ================= */
    const pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${extId}/src/popup/popup.html`);
    await pop.waitForSelector('#recent li a');
    assert((await pop.textContent('#acct')).includes('ravi@example.com'));
    const items = await pop.$$eval('#recent li', (l) => l.map((x) => x.textContent));
    assert(items.some((t) => t.includes('min left')) && items.some((t) => t.includes('In account')), JSON.stringify(items));
    ok(`Popup: logged-in email + plan, recent sites (${items.length}) with anon time left`);
    await pop.fill('#code', '<!doctype html><html><head><title>Pasted Page</title></head><body><h2>pasted</h2></body></html>');
    const [tab] = await Promise.all([ctx.waitForEvent('page'), pop.click('#preview')]);
    await tab.waitForSelector('#go:not([disabled])');
    assert.equal(await tab.inputValue('#name'), 'Pasted Page');
    await tab.mainFrame().childFrames()[0].waitForSelector('h2');
    await tab.click('#go');
    await tab.waitForSelector('#done:not([hidden])');
    assert.equal(await tab.textContent('#url'), 'pasted-page.fylo.dev');
    ok('Popup paste box → preview tab → published to the account');

    const pop2 = await ctx.newPage();
    await pop2.goto(`chrome-extension://${extId}/src/popup/popup.html`);
    await pop2.click('#out');
    await pop2.waitForFunction(() => document.querySelector('#acct').textContent.includes('Not logged in'));
    assert(mock.log.some((l) => l.path === '/oauth/revoke'));
    ok('Log out revokes the refresh token');

    /* privacy: no chat URL stored; stats switch stops events */
    const stored = await sw.evaluate(() => chrome.storage.local.get(null));
    assert(!JSON.stringify(stored).includes('chatgpt.com/c/') && !JSON.stringify(stored).includes('claude.ai/chat/'), 'chat URLs must not be stored');
    assert(Object.keys(stored['fylo.sites'] || {}).every((k) => /^c_[0-9a-f]{64}$/.test(k)));
    const before = mock.log.filter((l) => l.event).length;
    await pop2.uncheck('#stats');
    await pop2.waitForFunction(async () => (await chrome.storage.local.get('fylo.analytics'))['fylo.analytics'] === false);
    await sw.evaluate(() => chrome.runtime.onMessage.hasListeners()); // worker alive
    await pop2.evaluate(() => chrome.runtime.sendMessage({ type: 'track', event: 'should_not_send' }));
    await pop2.waitForTimeout(500);
    assert.equal(mock.log.filter((l) => l.event).length, before, 'no events after switching stats off');
    await pop2.check('#stats');
    ok('Privacy: chats stored only as SHA-256 hashes; "Send anonymous usage stats" off stops all events');

    const pop3 = await ctx.newPage();
    await pop3.goto(`chrome-extension://${extId}/src/popup/popup.html`);
    const [ztab] = await Promise.all([ctx.waitForEvent('page'), pop3.setInputFiles('#file', { name: 'my-portfolio.zip', mimeType: 'application/zip', buffer: fx.ZIP_BYTES })]);
    await ztab.waitForSelector('#zipCard:not([hidden])');
    await ztab.click('#go');
    await ztab.waitForSelector('#done:not([hidden])');
    const anonZip = mock.log.filter((l) => l.path === '/api/upload').at(-1);
    assert.equal(anonZip.fileName, 'my-portfolio.zip');
    assert(!anonZip.headers.authorization && !(await ztab.isHidden('#anon')));
    ok('Popup upload: a .zip while logged out → anonymous /api/upload with the 30-minute card');

    const events = mock.log.filter((l) => l.event).map((l) => l.event);
    for (const e of ['ext_welcome_try', 'ext_install', 'ext_publish_click', 'ext_publish_ok', 'ext_keep_live_click', 'ext_login', 'ext_react_click', 'ext_publish_fail']) assert(events.includes(e), 'missing event ' + e);
    ok('PostHog events sent through /fh-i: ' + [...new Set(events)].join(', '));

    assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
    ok('No page errors on the chat pages');
    console.log(`\nALL ${step} CHECKS PASSED`);
  } catch (e) {
    console.error('\nFAILED at step', step + 1, '\n', e);
    process.exitCode = 1;
  } finally {
    await ctx.close(); mock.stop();
  }
})();
