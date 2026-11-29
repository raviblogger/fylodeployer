// Builds the Chrome Web Store images with the real extension running in Chrome:
// 5 screenshots (1280x800), small promo tile (440x280), marquee (1400x560).
// Chat layouts are neutral (no third-party branding); the Publish buttons, preview,
// success screen and popup are the extension's own UI, captured live.
//   NODE_PATH=... CHROME_PATH=... node store/make-images.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const mock = require('../tests/mock-fylo');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'images');
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'icons/icon128.png')).toString('base64');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- the sample site the AI "made" ---------- */
const SITE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bloom &amp; Brew</title>
<style>
  *{box-sizing:border-box;margin:0}
  body{font-family:Inter,system-ui,sans-serif;color:#2b1d14;background:#fdf8f3}
  nav{display:flex;justify-content:space-between;align-items:center;padding:22px 48px}
  .logo{font-weight:800;font-size:20px;letter-spacing:-.02em}
  .logo span{color:#c2410c}
  nav a{color:#7c5a43;text-decoration:none;margin-left:24px;font-size:14px}
  .hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:40px 48px 56px}
  h1{font-size:54px;line-height:1.02;letter-spacing:-.035em}
  h1 em{font-style:normal;color:#c2410c}
  p.lead{margin:18px 0 26px;font-size:17px;line-height:1.55;color:#6b4f3a;max-width:440px}
  .btn{display:inline-block;background:#c2410c;color:#fff;padding:13px 22px;border-radius:999px;font-weight:600;text-decoration:none;font-size:15px}
  .btn.ghost{background:transparent;color:#2b1d14;border:1.5px solid #e7d5c4;margin-left:8px}
  .cup{aspect-ratio:1.1;border-radius:32px;background:radial-gradient(circle at 50% 50%,#4a2512 0 21%,#7c3f1d 22% 24%,#fffaf3 25% 31%,#f3e2cf 32% 33%,transparent 34%),linear-gradient(145deg,#fdba74 0%,#ea580c 55%,#9a3412 100%);box-shadow:0 30px 60px -20px rgba(124,45,18,.45)}
  .row{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:0 48px 48px}
  .card{background:#fff;border:1px solid #f0e2d4;border-radius:18px;padding:20px}
  .card b{display:block;font-size:16px;margin-bottom:6px}
  .card span{font-size:14px;color:#7c5a43}
</style>
</head>
<body>
  <nav><div class="logo">Bloom <span>&amp;</span> Brew</div><div><a href="#">Menu</a><a href="#">Visit</a><a href="#">Order</a></div></nav>
  <section class="hero">
    <div>
      <h1>Small-batch coffee, <em>roasted</em> every morning.</h1>
      <p class="lead">A neighbourhood café with single-origin beans, slow pastries and a garden out back. Open 7am to 7pm.</p>
      <a class="btn" href="#">Order ahead</a><a class="btn ghost" href="#">See the menu</a>
    </div>
    <div class="cup"></div>
  </section>
  <section class="row">
    <div class="card"><b>Single origin</b><span>Ethiopia, Colombia and Guatemala, rotating weekly.</span></div>
    <div class="card"><b>Baked in-house</b><span>Croissants and cardamom buns from 6am.</span></div>
    <div class="card"><b>Garden seating</b><span>Thirty seats under the old neem tree.</span></div>
  </section>
</body>
</html>`;

/* ---------- shared look ---------- */
const BASE = `<style>
  *{box-sizing:border-box;margin:0}
  html,body{width:1280px;height:800px;overflow:hidden}
  body{font-family:Inter,system-ui,sans-serif;display:grid;grid-template-columns:430px 1fr;background:#f6f6f9}
  .cap{background:linear-gradient(160deg,#5b52f0 0%,#4f46e5 45%,#3730a3 100%);color:#fff;padding:64px 48px;display:flex;flex-direction:column;justify-content:center;gap:22px}
  .brand{display:flex;align-items:center;gap:12px;font:700 18px Inter;opacity:.95}
  .brand img{width:44px;height:44px;border-radius:12px;background:#fff;padding:5px;box-shadow:0 6px 16px rgba(0,0,0,.18)}
  .cap h1{font:800 44px/1.06 "Inter Display",Inter;letter-spacing:-.03em}
  .cap p{font:400 18px/1.5 Inter;color:#e0e7ff;max-width:330px}
  .chat{padding:36px 44px;overflow:hidden;display:flex;flex-direction:column;gap:18px}
  .top{font:600 14px Inter;color:#6b7280;padding-bottom:6px;border-bottom:1px solid #e9e9f0}
  .user{align-self:flex-end;background:#e9e9f3;color:#1f2030;padding:12px 16px;border-radius:18px 18px 4px 18px;font-size:15px;max-width:70%}
  .ai{color:#1f2030;font-size:15px;line-height:1.55}
  .flex{display:flex;align-items:center;gap:6px}
  .acts{display:flex;gap:2px;color:#6b7280;margin-top:4px}
  .acts button{all:unset;width:32px;height:32px;display:grid;place-items:center;border-radius:8px}
</style>`;
const COPY_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const THUMB = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 10v11M15 5l-1 5h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7V10l5-8a2 2 0 0 1 3 2z"/></svg>';
const caption = (title, text) => `<aside class="cap"><div class="brand"><img src="${ICON}" alt="">Fylo Deployer</div><h1>${title}</h1><p>${text}</p></aside>`;

/* Screenshot 1: a code block (laid out the way ChatGPT marks up code blocks; neutral styling) */
const codeScene = `<!DOCTYPE html><html><head><meta charset="utf-8">${BASE}<style>
  .cb{border-radius:14px;overflow:hidden;background:#111827;color:#e5e7eb;box-shadow:0 10px 30px -12px rgba(17,24,39,.45)}
  .hdr{display:flex;justify-content:space-between;align-items:center;padding:8px 10px 8px 16px;background:#1f2937;font:500 13px Inter;color:#9ca3af}
  .hdr button{all:unset;color:#d1d5db;font:500 13px Inter;padding:6px 10px;border-radius:8px;display:inline-flex;gap:6px;align-items:center}
  pre{margin:0;padding:16px 18px;font:13px/1.6 "DejaVu Sans Mono",monospace;height:300px;overflow:hidden;white-space:pre}
</style></head><body>
${caption('Publish AI code as a live website', 'A Publish button appears on every HTML code block. One click, a preview, and you get a real link.')}
<main class="chat">
  <div class="top">Landing page for a coffee shop</div>
  <div class="user">Make me a landing page for my café, Bloom &amp; Brew. One HTML file please.</div>
  <article data-turn="assistant"><div data-message-author-role="assistant" class="ai">
    <p style="margin-bottom:14px">Here's a single-file landing page with a hero, call-to-action buttons and three feature cards.</p>
    <div data-markdown-copy="code-block" class="cb"><div data-markdown-copy="exclude"><div class="hdr"><span>html</span><div class="flex items-center gap-px"><button aria-label="Copy">${COPY_ICON}Copy</button></div></div></div><pre class="ViewerContent"><code class="language-html">${esc(SITE)}</code></pre></div>
  </div>
  <div class="turn-action-controls acts"><button data-testid="copy-turn-action-button" aria-label="Copy">${COPY_ICON}</button><button aria-label="Good response">${THUMB}</button></div>
  </article>
</main></body></html>`;

/* Screenshot 4: file cards (laid out the way Claude marks up file cards; neutral styling) */
const fileCard = (kind, title, sub, file, glyph) => `<div class="group/artifact-block fcard" data-sheet-kind="${kind}"><div class="ic">${glyph}</div><div data-testid="file-card-open" role="button" class="txt"><div class="font-medium">${title}</div><div class="sub">${sub}</div></div><button class="dl" aria-label="Download ${file}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4v12M6 10l6 6 6-6M4 20h16"/></svg></button></div>`;
const filesScene = `<!DOCTYPE html><html><head><meta charset="utf-8">${BASE}<style>
  .fcard{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid #e6e6ee;border-radius:14px;padding:14px 14px 14px 16px;margin-top:12px;max-width:620px}
  .ic{width:44px;height:44px;border-radius:10px;display:grid;place-items:center;background:#eef2ff;color:#4f46e5;font:700 12px Inter}
  .txt{flex:1}
  .font-medium{font:600 15px Inter;color:#1f2030}
  .sub{font:13px Inter;color:#6b7280;margin-top:2px}
  .dl{all:unset;width:36px;height:36px;display:grid;place-items:center;border-radius:9px;color:#4b5563;border:1px solid #e6e6ee}
  .dlall{margin-top:12px;font:500 13px Inter;color:#4b5563;border:1px solid #e6e6ee;background:#fff;border-radius:9px;padding:8px 12px;display:inline-block}
</style></head><body>
${caption('Publish the files your AI makes', 'HTML pages and whole-site ZIPs get a Publish button right on the file card.')}
<main class="chat">
  <div class="top">VPS hosting website</div>
  <div class="user">Build the full PaperClipVPS site with all pages and zip it up.</div>
  <div data-test-render-count="2"><div class="font-claude-response ai"><p>Done. The whole site is in the ZIP, and the home page is also here on its own so you can check it first.</p></div>
    ${fileCard('file', 'Paperclipvps', 'ZIP · 6 pages, images and styles', 'paperclipvps.zip', 'ZIP')}
    ${fileCard('html', 'Index', 'Code · HTML', 'index.html', '&lt;/&gt;')}
    <span class="dlall">Download all</span>
    <div data-cds="MessageActions" class="acts"><button aria-label="Copy">${COPY_ICON}</button><button aria-label="Retry">↻</button></div>
  </div>
</main></body></html>`;

/* Screenshot 5: the popup, on a branded canvas */
const popupScene = (img) => `<!DOCTYPE html><html><head><meta charset="utf-8">${BASE}<style>
  .stage{display:grid;place-items:center;background:radial-gradient(circle at 60% 40%,#eef0ff,#f6f6f9 60%)}
  .stage img{width:432px;border-radius:16px;box-shadow:0 30px 70px -20px rgba(55,48,163,.35),0 0 0 1px #e6e6ee}
</style></head><body>
${caption('Paste code or upload a ZIP', 'Works with code from anywhere: paste HTML, upload a .html or .zip file, or right-click selected code on any site.')}
<div class="stage"><img src="${img}" alt=""></div></body></html>`;

/* Promo tiles: brand first, little text */
const promo = (w, h, big) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0}
  html,body{width:${w}px;height:${h}px;overflow:hidden}
  body{font-family:Inter,sans-serif;background:linear-gradient(135deg,#6366f1 0%,#4f46e5 40%,#312e81 100%);color:#fff;display:flex;align-items:center;${big ? 'justify-content:space-between;padding:0 84px' : 'justify-content:center'}}
  .t{display:flex;flex-direction:column;gap:${big ? 22 : 14}px;${big ? '' : 'align-items:center;text-align:center'}}
  .brand{display:flex;align-items:center;gap:${big ? 18 : 12}px}
  .brand img{width:${big ? 80 : 54}px;height:${big ? 80 : 54}px;border-radius:${big ? 20 : 14}px;background:#fff;padding:${big ? 8 : 6}px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
  .brand b{font:800 ${big ? 50 : 30}px/1 "Inter Display",Inter;letter-spacing:-.03em}
  .sub{font:500 ${big ? 23 : 16}px Inter;color:#e0e7ff}
  .ill{display:flex;align-items:center;gap:22px}
  .code{width:300px;background:#111827;border-radius:16px;overflow:hidden;box-shadow:0 30px 60px -20px rgba(0,0,0,.5)}
  .code .h{display:flex;justify-content:space-between;align-items:center;background:#1f2937;padding:10px 12px 10px 16px;font:500 14px Inter;color:#9ca3af}
  .pill{background:#4f46e5;color:#fff;border-radius:999px;padding:7px 13px;font:600 14px Inter;display:inline-flex;gap:6px;align-items:center;box-shadow:0 0 0 3px rgba(165,180,252,.35)}
  .lines{padding:16px;display:flex;flex-direction:column;gap:9px}
  .lines i{display:block;height:9px;border-radius:5px;background:#374151}
  .arrow{font:700 40px Inter;color:#c7d2fe}
  .live{background:#fff;color:#1f2030;border-radius:16px;padding:20px 22px;width:270px;box-shadow:0 30px 60px -20px rgba(0,0,0,.45)}
  .live .k{font:600 13px Inter;color:#16a34a;display:flex;gap:6px;align-items:center}
  .live .u{font:700 19px Inter;color:#4f46e5;margin-top:8px}
  .live .s{font:13px Inter;color:#6b7280;margin-top:4px}
</style></head><body>
<div class="t"><div class="brand"><img src="${ICON}" alt=""><b>Fylo Deployer</b></div><div class="sub">AI code to a live website in one click</div></div>
${big ? `<div class="ill"><div class="code"><div class="h"><span>html</span><span class="pill"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>Publish</span></div><div class="lines"><i style="width:70%"></i><i style="width:88%"></i><i style="width:56%"></i><i style="width:80%"></i><i style="width:64%"></i><i style="width:74%"></i></div></div><div class="arrow">→</div><div class="live"><div class="k">● Live</div><div class="u">bloom-brew.fylo.dev</div><div class="s">Published from your AI chat</div></div></div>` : ''}
</body></html>`;

function buildExt(base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-store-'));
  for (const f of ['manifest.json', 'icons', 'src']) fs.cpSync(path.join(ROOT, f), path.join(dir, f), { recursive: true });
  const sw = path.join(dir, 'src/bg/sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace("const FYLO = 'https://fylo.host';", `const FYLO = '${base}';`));
  const mf = path.join(dir, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.host_permissions.push('http://127.0.0.1/*');
  fs.writeFileSync(mf, JSON.stringify(m, null, 2));
  return dir;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const base = await mock.start();
  const ext = buildExt(base);
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-sp-')), {
    executablePath: process.env.CHROME_PATH, headless: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-sandbox', '--hide-scrollbars'],
    viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1
  });
  try {
    await ctx.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: codeScene }));
    await ctx.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: filesScene }));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const extId = new URL(sw.url()).host;

    /* 1 — code block with the Publish button */
    const p1 = await ctx.newPage();
    await p1.goto('https://chatgpt.com/c/demo');
    await p1.waitForSelector('[data-fylo-deployer="code"]');
    await p1.waitForSelector('[data-fylo-deployer="row"]');
    await p1.waitForTimeout(400);
    await p1.screenshot({ path: path.join(OUT, 'screenshot-1-code-block.png') });

    /* 2 — preview (real preview page, full size) */
    await p1.locator('[data-fylo-deployer="code"] >> button').click();
    const frame = await (await p1.waitForSelector('[data-fylo-deployer="ui"] >> iframe')).contentFrame();
    await frame.waitForSelector('#go:not([disabled])');
    await frame.childFrames()[0].waitForSelector('.hero');
    const id = new URL(frame.url()).searchParams.get('id');
    const p2 = await ctx.newPage();
    await p2.goto(`chrome-extension://${extId}/src/preview/preview.html?id=${id}&tab=1`);
    await p2.waitForSelector('#go:not([disabled])');
    await p2.mainFrame().childFrames()[0].waitForSelector('.hero');
    await p2.waitForTimeout(500);
    await p2.screenshot({ path: path.join(OUT, 'screenshot-2-preview.png') });

    /* 3 — published (anonymous, 30-minute link) */
    await p2.click('#go');
    await p2.waitForSelector('#done:not([hidden])');
    await p2.evaluate(() => { document.getElementById('url').textContent = 'bloom-brew.fylo.live'; });
    await p2.waitForTimeout(1200);
    await p2.screenshot({ path: path.join(OUT, 'screenshot-3-live.png') });

    /* 4 — file cards */
    const p4 = await ctx.newPage();
    await p4.goto('https://claude.ai/chat/11111111-2222-3333-4444-555555555555');
    await p4.waitForSelector('[data-fylo-deployer="card"]');
    await p4.waitForTimeout(400);
    await p4.screenshot({ path: path.join(OUT, 'screenshot-4-files.png') });

    /* 5 — popup on a canvas */
    const pp = await ctx.newPage();
    await pp.setViewportSize({ width: 360, height: 800 });
    await pp.goto(`chrome-extension://${extId}/src/popup/popup.html`);
    await pp.waitForSelector('#recent li a');
    await pp.fill('#code', '<!DOCTYPE html>\n<html>\n<head><title>My portfolio</title></head>\n<body>…</body>\n</html>');
    await pp.evaluate(() => { const a = document.querySelector('#recent li a'); if (a) a.textContent = 'bloom-brew.fylo.live'; });
    const h = await pp.evaluate(() => document.body.scrollHeight);
    await pp.setViewportSize({ width: 360, height: h });
    const shot = await pp.screenshot({ type: 'png', scale: 'device', clip: { x: 0, y: 0, width: 360, height: h } });
    const p5 = await ctx.newPage();
    await p5.setContent(popupScene('data:image/png;base64,' + shot.toString('base64')));
    await p5.waitForTimeout(300);
    await p5.screenshot({ path: path.join(OUT, 'screenshot-5-popup.png') });

    /* promo tiles */
    const t = await ctx.newPage();
    await t.setViewportSize({ width: 440, height: 280 });
    await t.setContent(promo(440, 280, false)); await t.waitForTimeout(200);
    await t.screenshot({ path: path.join(OUT, 'promo-small-440x280.png') });
    await t.setViewportSize({ width: 1400, height: 560 });
    await t.setContent(promo(1400, 560, true)); await t.waitForTimeout(200);
    await t.screenshot({ path: path.join(OUT, 'promo-marquee-1400x560.png') });
    console.log('images written to', OUT);
  } finally { await ctx.close(); mock.stop(); }
})();
