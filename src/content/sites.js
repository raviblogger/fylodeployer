/* Fylo Deployer — per-site knowledge.
 * Where code lives on each site and where a Publish button fits. Selectors
 * follow the ones HTML Deployer 1.0.3 ships for the live sites (Nov 2026) and
 * ChatSave v1.0.0's action-row selectors. Claude files are fetched through
 * claude.ai's own API by name; HTML that only lives in Claude's side panel is
 * read from the panel's Code view (no clipboard).
 */
(function (g) {
  const SITES = {
    claude: {
      hosts: ['claude.ai'],
      assistantMessage: ['div.font-claude-response', 'div.font-claude-message', 'div[class*="font-claude"]'],
      actionCopyButton: ['[data-cds="MessageActions"] button[aria-label*="Copy" i]', 'button[data-testid="action-bar-copy"]', 'button[aria-label="Copy"]', 'button[aria-label*="Copy" i]'],
      turn: '[data-test-render-count]'
    },
    chatgpt: {
      hosts: ['chatgpt.com', 'chat.openai.com'],
      assistantMessage: ['[data-message-author-role="assistant"]', 'article[data-turn="assistant"]', '[data-content-search-unit-key*="assistant"]'],
      actionCopyButton: ['.turn-action-controls button[data-testid*="copy"]', '[data-testid*="copy-turn-action-button"]', '.turn-action-controls button[aria-label*="Copy" i]'],
      turn: 'article, [data-turn-key]'
    },
    gemini: {
      hosts: ['gemini.google.com'],
      assistantMessage: ['model-response'],
      actionCopyButton: ['message-actions button[data-test-id="copy-button"]', 'message-actions copy-button button', 'message-actions button[aria-label*="Copy" i]'],
      turn: 'model-response'
    }
  };

  const qa = (list, root = document) => { for (const s of list) { try { const els = root.querySelectorAll(s); if (els.length) return [...els]; } catch (_) {} } return []; };
  const q1 = (list, root = document) => { for (const s of list) { try { const el = root.querySelector(s); if (el) return el; } catch (_) {} } return null; };
  const matches = (el, list) => list.some((s) => { try { return el.matches(s); } catch (_) { return false; } });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const squash = (s) => String(s).toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]/g, '');
  async function until(fn, ms) { const end = Date.now() + ms; let v = fn(); while (!v && Date.now() < end) { await wait(120); v = fn(); } return v || null; }

  function current() {
    const h = location.hostname;
    for (const k in SITES) if (SITES[k].hosts.some((x) => h === x || h.endsWith('.' + x))) return { key: k, ...SITES[k] };
    return null;
  }

  /* The reply a Copy button belongs to (closest turn, else an ancestor holding exactly one reply). */
  function replyOf(btn, site) {
    const turn = site.turn && btn.closest(site.turn);
    if (turn && qa(site.assistantMessage, turn).length) return turn;
    let n = btn.parentElement;
    for (let i = 0; i < 8 && n; i++, n = n.parentElement) {
      if (matches(n, site.assistantMessage)) return n;
      const found = qa(site.assistantMessage, n).length;
      if (found === 1) return n;
      if (found > 1) return null; // the whole chat (e.g. a side-panel Copy), not one reply
    }
    return null;
  }

  /* ---------- ChatGPT's current code block ---------- */
  const GPT = {
    block: '[data-markdown-copy="code-block"]',
    toolbar: '[data-markdown-copy="exclude"] .flex.items-center.gap-px',
    previewPane: '[data-code-block-preview-pane="html"]',
    code: 'pre.ViewerContent code, pre code',
    toCode: ['button[aria-label="Code"]'],
    toPreview: ['button[aria-label="Preview"]']
  };
  const gptText = (block) => { const c = block.querySelector(GPT.code); return c ? c.textContent || '' : ''; };
  /* An HTML block may be showing its Preview tab, so the code isn't in the page: flip to Code, read, flip back. */
  async function gptRead(block) {
    if (!block.querySelector(GPT.previewPane)) return gptText(block);
    const toCode = q1(GPT.toCode, block);
    if (toCode) toCode.click();
    const text = await until(() => { const t = gptText(block); return t.trim().length > 10 ? t : null; }, 4500);
    const back = q1(GPT.toPreview, block);
    if (back) back.click();
    return text || '';
  }

  /* Where a Publish button fits in a code block's own toolbar, next to its Copy. */
  function codeToolbar(pre) {
    if (location.hostname === 'gemini.google.com') {
      const box = pre.closest('code-block, .code-block, [class*="code-block"]');
      const deco = box && box.querySelector('.code-block-decoration');
      const row = deco && (deco.querySelector('.buttons') || deco.querySelector('[class*="toolbar"], [class*="actions"]'));
      return row ? { row, before: null } : null;
    }
    const box = pre.closest('[data-testid="code-block"]') || pre.parentElement;
    if (!box) return null;
    const copy = [...box.querySelectorAll('button')].find((b) => !pre.contains(b) && /copy/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`) && !b.closest('[data-fylo-deployer]'));
    if (!copy) return null;
    let branch = copy;
    for (let n = copy.parentElement, i = 0; n && n !== box.parentElement && i < 6; n = n.parentElement, i++) {
      const cs = getComputedStyle(n);
      if ((cs.display === 'flex' || cs.display === 'inline-flex') && !cs.flexDirection.startsWith('column')) return { row: n, before: branch };
      branch = n;
    }
    return null;
  }

  /* ---------- Claude: file / artifact cards ---------- */
  const CARD = '[data-sheet-kind], .group\\/artifact-block, [data-testid="file-card-open"], [data-testid="artifact-card-open"]';
  const CARD_OPEN = ['[data-testid="artifact-card-open"]', '[data-testid="file-card-open"]', 'button[aria-label*="open artifact" i]', 'button[aria-label^="View " i]'];
  const DOWNLOAD = ['button[aria-label^="Download "]', '[aria-label^="Download"]'];

  function cardOf(el) {
    return el.closest('.group\\/artifact-block') || el.closest('[data-sheet-kind]') || el.closest('[data-testid="file-card-open"], [data-testid="artifact-card-open"]')?.parentElement || null;
  }

  /* {kind:'html'|'zip', name, title} for a card worth publishing, else null. */
  function cardInfo(card) {
    const dl = q1(DOWNLOAD, card);
    const label = ((dl && dl.getAttribute('aria-label')) || '').replace(/^Download\s+/i, '').trim();
    const sheet = (card.getAttribute('data-sheet-kind') || card.querySelector('[data-sheet-kind]')?.getAttribute('data-sheet-kind') || '').toLowerCase();
    const text = (card.textContent || '').replace(/\s+/g, ' ').trim();
    const title = (card.querySelector('h2[title], [title]')?.getAttribute('title') || card.querySelector('.font-medium, .truncate, h3, h2')?.textContent || '').trim();
    const name = /\.[a-z0-9]{2,5}$/i.test(label) ? label : '';
    let kind = null;
    if (/\.zip$/i.test(name) || sheet === 'zip' || /\bzip\b/i.test(text)) kind = 'zip';
    else if (/\.html?$/i.test(name) || sheet === 'html' || /\bhtml\b|interactive artifact/i.test(text)) kind = 'html';
    if (!kind) return null;
    return { kind, name, title: title || name.replace(/\.[^.]+$/, '') || (kind === 'zip' ? 'site' : 'page'), dl };
  }

  /* ---------- Claude: side panel (files and artifacts) ---------- */
  const PANEL_HEAD = ['[data-pane-header]', '[role="region"][aria-label*="Artifact panel" i] > div.flex.items-center.justify-between'];
  function panelHeaders() { const s = new Set(); for (const sel of PANEL_HEAD) { try { document.querySelectorAll(sel).forEach((e) => s.add(e)); } catch (_) {} } return [...s]; }
  function panelOf(head) {
    return head.closest('[role="region"][aria-label*="Artifact panel" i]') || head.closest('.flex.h-full.flex-col.relative') || head.parentElement;
  }
  function panelCopy(root) {
    return [...root.querySelectorAll('button')].find((b) => {
      if (b.closest('[data-fylo-deployer]') || b.hasAttribute('data-cds-icon-only')) return false;
      const a = (b.getAttribute('aria-label') || '').toLowerCase();
      return !a.includes('option') && (a === 'copy' || /^copy$/i.test((b.innerText || b.textContent || '').trim()));
    }) || null;
  }
  function panelInfo(head) {
    const panel = panelOf(head);
    const copy = panelCopy(head) || panelCopy(panel);
    const hasView = !!q1(['[role="radio"][aria-label="Preview"]', '[role="radio"][aria-label="Code"]', 'button[aria-label="Preview"]', 'button[aria-label="Code"]'], panel);
    if (!copy && !hasView) return null;
    const title = (head.querySelector('h2[title]')?.getAttribute('title') || head.querySelector('h2')?.textContent || '').trim();
    const name = /\.[a-z0-9]{2,5}$/i.test(title) ? title : '';
    if (name && !/\.(html?|zip)$/i.test(name)) return null; // a .py or .md file: nothing to publish
    return { kind: /\.zip$/i.test(name) ? 'zip' : 'html', name, title: title.replace(/\.[^.]+$/, ''), panel, copy };
  }
  /* HTML from the panel's Code view (switches to Code if needed, then back). */
  async function readPanel(panel) {
    const read = () => {
      const c = q1(['#wiggle-file-content', '.artifact-view pre code', '[data-testid="artifact-view"] pre code', '[data-pane-header] ~ div pre code'], panel);
      const t = c ? ([...c.querySelectorAll('code')].map((x) => x.textContent).join('\n') || c.textContent || '') : '';
      if (t.trim().length > 20) return t;
      const f = q1(['iframe[srcdoc]'], panel);
      return f && f.srcdoc && f.srcdoc.length > 20 ? f.srcdoc : null;
    };
    let text = read();
    if (text) return text;
    const toCode = q1(['[role="radio"][aria-label="Code"][aria-checked="false"]', 'button[aria-label="Code"][aria-checked="false"]', 'button[aria-label="Code"][data-state="off"]'], panel);
    if (toCode) toCode.click();
    text = await until(read, 4000);
    const back = toCode && q1(['[role="radio"][aria-label="Preview"]', 'button[aria-label="Preview"]'], panel);
    if (back) back.click();
    return text || '';
  }
  /* Open the card's side panel and wait for THAT panel: a new header, or one titled like the card
     (Claude reuses the header when switching files). Another file's panel may already be open. */
  async function openCardPanel(card, title) {
    const before = new Set(panelHeaders());
    const titleOf = (h) => h.querySelector('h2[title]')?.getAttribute('title') || h.querySelector('h2')?.textContent || '';
    const open = q1(CARD_OPEN, card) || card;
    open.click();
    const head = await until(() => panelHeaders().find((h) => (squash(titleOf(h)) === squash(title) || (!before.has(h) && !title)) && panelInfo(h)) || null, 4000);
    return head ? panelOf(head) : null;
  }

  /* ---------- Claude: fetch a file Claude made, by name, through claude.ai's API ---------- */
  function ids() {
    const conv = (location.pathname.match(/\/chat\/([0-9a-f-]{36})/i) || [])[1];
    const org = decodeURIComponent((document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/) || [])[1] || '');
    return { conv, org };
  }
  async function orgId() {
    let { org } = ids();
    if (org) return org;
    const r = await fetch('/api/organizations', { credentials: 'include' });
    const j = r.ok ? await r.json() : [];
    org = (Array.isArray(j) && j[0] && j[0].uuid) || '';
    if (!org) throw new Error('Could not read your Claude workspace. Reload the page and try again.');
    return org;
  }
  /* Paths of files Claude made in this chat, read from the conversation JSON (any branch; newest last). */
  async function outputPaths() {
    const { conv } = ids();
    if (!conv) return { org: null, conv: null, paths: [] };
    const org = await orgId();
    const r = await fetch(`/api/organizations/${org}/chat_conversations/${conv}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: 'include' });
    if (!r.ok) return { org, conv, paths: [] };
    const raw = await r.text();
    const paths = [...new Set([...raw.matchAll(/\/mnt\/user-data\/outputs\/[^"'\s\\)<>]+?\.(?:zip|html?)(?=["'\s\\)<>]|$)/gi)].map((m) => m[0]))];
    return { org, conv, paths };
  }
  /* Bytes of the file a card/panel shows. name = real file name when known, else matched from the title. */
  async function claudeFile({ name, title, kind }) {
    const { org, conv, paths } = await outputPaths();
    if (!conv) return null;
    const ext = kind === 'zip' ? /\.zip$/i : /\.html?$/i;
    const want = name ? name.toLowerCase() : null;
    const path = [...paths].reverse().find((p) => { const b = p.split('/').pop(); return ext.test(b) && (want ? b.toLowerCase() === want : squash(b) === squash(title)); })
      || (name ? `/mnt/user-data/outputs/${name}` : null);
    if (!path) return null;
    const f = await fetch(`/api/organizations/${org}/conversations/${conv}/wiggle/download-file?path=${encodeURIComponent(path)}`, { credentials: 'include' });
    if (!f.ok) return null;
    return { name: path.split('/').pop(), bytes: new Uint8Array(await f.arrayBuffer()) };
  }

  g.FyloSites = { current, replyOf, GPT, gptText, gptRead, codeToolbar, CARD, cardOf, cardInfo, panelHeaders, panelInfo, readPanel, openCardPanel, claudeFile };
})(globalThis);
