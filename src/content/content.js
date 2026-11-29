/* Fylo Deployer — content script for ChatGPT, Claude and Gemini.
 * Puts a Publish button wherever publishable code shows up, the way HTML
 * Deployer does, plus ZIPs:
 *  - ChatGPT code blocks: in the block's own toolbar ([data-markdown-copy]);
 *  - Claude / Gemini code blocks: next to the block's Copy button;
 *  - Claude file + artifact cards: before the card's Download button (HTML and ZIP);
 *  - Claude side panel (a file or artifact open on the right): before its Copy;
 *  - the reply's action row, beside Copy (like ChatSave's Export);
 *  - fallback: a bar under the code block when no toolbar is found.
 */
(function () {
  if (window.__fyloDeployer) return;
  window.__fyloDeployer = true;
  const D = window.FyloDetect, S = window.FyloSites;
  const SITE = S.current();
  if (!SITE) return;

  const MAX_ZIP = 7 * 1024 * 1024; // the stash travels through chrome.storage.session (10 MB) as base64
  const codeText = (pre) => ((pre.querySelector('code') || pre).textContent || '').replace(/\n$/, '');
  const streaming = (el) => !!el.closest('[data-is-streaming="true"]');
  const chatKey = () => location.origin + location.pathname;
  const track = (event, props) => chrome.runtime.sendMessage({ type: 'track', event, props: { site: location.hostname, ...props } });
  const looksHtml = (t) => /<[a-z!][\s\S]*>/i.test(String(t || '')) && String(t).trim().length > 20;
  const mine = (root, ctx) => root.querySelector(`[data-fylo-deployer="${ctx}"]`);

  const UP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6"/><path d="M4 20h16"/></svg>';
  const ZIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M10 9h1M10 12h1M10 15h1"/></svg>';
  const CODE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/></svg>';

  /* ---------- the button ---------- */
  /* variant: 'pill' (labelled, for toolbars and cards) | 'icon' (action row) */
  function button(ctx, variant, onClick) {
    const host = document.createElement('span');
    host.setAttribute('data-fylo-deployer', ctx);
    host.style.cssText = 'display:inline-flex;align-items:center;vertical-align:middle;flex-shrink:0' + (variant === 'pill' ? ';margin:0 4px' : '');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;cursor:pointer;white-space:nowrap;font:500 12.5px/1 system-ui,-apple-system,"Segoe UI",sans-serif;transition:background .12s,opacity .12s}
      .pill{height:28px;padding:0 11px;border-radius:999px;color:#fff;border:0;background:#4f46e5}
      .pill:hover{background:#4338ca}
      .icon{width:32px;height:32px;border-radius:8px;color:inherit;opacity:.72}
      .icon:hover{opacity:1;background:rgba(127,127,127,.14)}
      button:focus-visible{box-shadow:0 0 0 2px #a5b4fc}
      button[aria-busy="true"]{opacity:.5;cursor:progress}
      .icon svg{width:16px;height:16px}
    </style><button type="button" class="${variant}" aria-label="Publish to Fylo" title="Publish to Fylo">${UP}${variant === 'pill' ? '<span>Publish</span>' : ''}</button>`;
    const btn = root.querySelector('button');
    btn.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (btn.getAttribute('aria-busy') === 'true') return;
      btn.setAttribute('aria-busy', 'true');
      try { await onClick(btn); } catch (err) { ui.toast(err.message || 'Could not publish that.', 'error'); }
      finally { btn.removeAttribute('aria-busy'); }
    });
    return host;
  }
  /* Insert beside a reference element, skipping single-child wrappers (Gemini, Claude's SplitDropdown). */
  function placeBefore(host, ref) {
    let sib = ref;
    while (sib.parentElement && sib.parentElement.childElementCount === 1 && sib.parentElement !== document.body) sib = sib.parentElement;
    sib.parentElement.insertBefore(host, sib);
  }

  /* ---------- items: something publishable, resolved on click ---------- */
  const reactNotice = () => { track('ext_react_click'); ui.toast('React apps need a build step. Publishing them is coming soon. Ask the AI for "a single HTML file" to publish now.'); };

  function mergedFrom(pre, text) {
    const msg = pre.closest(SITE.turn) || pre.parentElement?.parentElement || document.body;
    const siblings = [];
    for (const p of msg.querySelectorAll('pre')) {
      if (p === pre) continue;
      const kind = D.classify(codeText(p), D.langOf(p));
      if (kind === 'css' || kind === 'js') siblings.push({ kind, code: codeText(p) });
    }
    return D.mergeAssets(text, siblings);
  }
  const preItem = (pre) => ({ kind: 'html', label: 'Code', name: D.titleOf(codeText(pre)) || 'HTML code', get: async () => ({ kind: 'html', text: mergedFrom(pre, codeText(pre)).html }) });
  const gptItem = (block) => {
    const pre = block.querySelector('pre');
    return { kind: 'html', label: 'Code', name: D.titleOf(S.gptText(block)) || 'HTML code', get: async () => { const t = await S.gptRead(block); return { kind: 'html', text: pre ? mergedFrom(pre, t).html : t }; } };
  };
  function claudeItem(info, where) {
    return {
      kind: info.kind, name: info.name || `${info.title}${info.kind === 'zip' ? '.zip' : ''}`,
      get: async () => {
        ui.toast(`Getting ${info.name || info.title} from Claude…`);
        const file = await S.claudeFile(info).catch(() => null);
        if (file) return info.kind === 'zip' ? { kind: 'zip', name: file.name, bytes: file.bytes } : { kind: 'html', name: file.name, text: new TextDecoder().decode(file.bytes) };
        if (info.kind === 'zip') throw new Error(`Claude didn't hand over ${info.name || 'the ZIP'}. Click Download on the card, then upload it from the Fylo Deployer popup.`);
        const panel = where.panel || (where.card && await S.openCardPanel(where.card, info.title));
        const text = panel ? await S.readPanel(panel) : '';
        if (!looksHtml(text)) throw new Error('Could not read the HTML. Open it in Claude\'s side panel and click Publish there.');
        return { kind: 'html', name: info.title, text };
      }
    };
  }

  /* ---------- 1. ChatGPT code blocks ---------- */
  function gptKind(block) {
    if (block.querySelector(S.GPT.previewPane)) return 'html';
    const pre = block.querySelector('pre');
    return D.classify(S.gptText(block), pre ? D.langOf(pre) : '') || D.classify(S.gptText(block), D.langOf(block));
  }
  function scanGpt() {
    if (SITE.key !== 'chatgpt') return;
    for (const block of document.querySelectorAll(S.GPT.block)) {
      if (streaming(block)) continue;
      if (mine(block, 'code')) continue; // keep it: switching Code/Preview re-renders the block for a moment
      const kind = gptKind(block);
      if (kind !== 'html' && kind !== 'react') continue;
      const host = button('code', 'pill', async () => {
        if (kind === 'react') return reactNotice();
        track('ext_publish_click', { from: 'code_toolbar' });
        await open(gptItem(block), 'code_toolbar');
      });
      const bar = block.querySelector(S.GPT.toolbar);
      if (bar) bar.insertBefore(host, bar.firstChild);
      else block.after(host);
    }
  }

  /* ---------- 2. code blocks everywhere else ---------- */
  const handled = new WeakMap(); // pre → host
  function inPanel(el) { return !!el.closest('#wiggle-file-content, [data-pane-header] ~ *, [role="region"][aria-label*="Artifact panel" i]'); }
  function scanPres() {
    for (const pre of document.querySelectorAll('pre')) {
      if (pre.closest('[data-fylo-deployer]') || pre.closest(S.GPT.block) || streaming(pre) || inPanel(pre)) continue;
      const kind = D.classify(codeText(pre), D.langOf(pre));
      const host = handled.get(pre);
      if (kind !== 'html' && kind !== 'react') { if (host) { host.remove(); handled.delete(pre); } continue; }
      if (host && host.isConnected) continue;
      const onClick = async () => {
        if (kind === 'react') return reactNotice();
        track('ext_publish_click', { from: 'code_toolbar' });
        await open(preItem(pre), 'code_toolbar');
      };
      const tb = S.codeToolbar(pre);
      let h;
      if (tb) { h = button('code', 'pill', onClick); tb.before ? tb.row.insertBefore(h, tb.before) : tb.row.appendChild(h); }
      else h = blockBar(pre, kind, onClick);
      handled.set(pre, h);
    }
  }
  /* Fallback when a code block has no toolbar we recognise: a labelled bar under it. */
  function blockBar(pre, kind, onClick) {
    const host = document.createElement('div');
    host.setAttribute('data-fylo-deployer', 'bar');
    host.dataset.kind = kind;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{all:initial}
      .bar{display:flex;align-items:center;gap:8px;margin:6px 0 10px;font:500 13px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif}
      button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;background:#4f46e5;color:#fff;padding:7px 12px;border-radius:999px;font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif}
      button:hover{background:#4338ca}
      button:focus-visible{outline:2px solid #a5b4fc;outline-offset:2px}
      button.soon{background:#eef2ff;color:#4338ca}
      .note{color:#6b7280;font-size:12px}
    </style><div class="bar">${kind === 'html'
      ? `<button type="button">${UP}Publish to Fylo</button><span class="note">Live website in one click</span>`
      : `<button type="button" class="soon">${UP}Publish React app</button>`}</div>`;
    root.querySelector('button').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      onClick().catch((err) => ui.toast(err.message || 'Could not open the preview.', 'error'));
    });
    pre.after(host);
    return host;
  }

  /* ---------- 3. Claude file + artifact cards ---------- */
  function claudeCards(scope = document) {
    const out = new Map();
    for (const el of scope.querySelectorAll(S.CARD)) {
      const card = S.cardOf(el);
      if (!card || out.has(card)) continue;
      const info = S.cardInfo(card);
      if (info) out.set(card, info);
    }
    return out;
  }
  function scanCards() {
    if (SITE.key !== 'claude') return;
    for (const [card, info] of claudeCards()) {
      if (mine(card, 'card') || streaming(card)) continue;
      const host = button('card', 'pill', async () => {
        track('ext_publish_click', { from: 'claude_card', what: info.kind });
        await open(claudeItem(info, { card }), 'claude_card');
      });
      if (info.dl && info.dl.parentElement) placeBefore(host, info.dl);
      else card.appendChild(host);
    }
  }

  /* ---------- 4. Claude side panel ---------- */
  function scanPanels() {
    if (SITE.key !== 'claude') return;
    for (const head of S.panelHeaders()) {
      if (mine(head, 'panel')) continue;
      const info = S.panelInfo(head);
      if (!info) continue;
      const host = button('panel', 'pill', async () => {
        track('ext_publish_click', { from: 'claude_panel', what: info.kind });
        await open(claudeItem(info, { panel: info.panel }), 'claude_panel');
      });
      const ref = info.copy && head.contains(info.copy) ? (info.copy.closest('[data-cds="SplitDropdownButton"]') || info.copy) : null;
      if (ref) placeBefore(host, ref);
      else head.appendChild(host);
    }
  }

  /* ---------- 5. reply action row ---------- */
  function replyItems(reply) {
    const items = [];
    if (SITE.key === 'claude') for (const [card, info] of claudeCards(reply)) items.push(claudeItem(info, { card }));
    if (SITE.key === 'chatgpt') for (const b of reply.querySelectorAll(S.GPT.block)) if (gptKind(b) === 'html') items.push(gptItem(b));
    for (const pre of reply.querySelectorAll('pre')) {
      if (pre.closest(S.GPT.block) || pre.closest('[data-fylo-deployer]')) continue;
      if (D.classify(codeText(pre), D.langOf(pre)) === 'html') items.push(preItem(pre));
    }
    return items;
  }
  /* A Copy button that sits within a few levels of a <pre> (and not of a whole reply) belongs to that code block. */
  function codeCopy(btn) {
    let n = btn.parentElement;
    for (let i = 0; i < 4 && n; i++, n = n.parentElement) {
      if (n.querySelector('pre')) return !SITE.assistantMessage.some((sel) => { try { return n.matches(sel) || n.querySelector(sel); } catch (_) { return false; } });
    }
    return false;
  }
  function scanRows() {
    for (const copy of document.querySelectorAll(SITE.actionCopyButton.join(','))) {
      if (copy.closest('pre, [data-fylo-deployer], [class*="code-block" i], [class*="codeblock" i], [data-testid="code-block"], code-block, [data-pane-header], [data-sheet-kind], ' + S.GPT.block)) continue;
      if (codeCopy(copy)) continue; // a code block's own Copy, not the reply's
      const reply = S.replyOf(copy, SITE);
      if (!reply) continue;
      let sib = copy;
      while (sib.parentElement && sib.parentElement.childElementCount === 1 && sib.parentElement !== document.body) sib = sib.parentElement;
      const row = sib.parentElement;
      if (!row) continue;
      const have = row.querySelector(':scope > [data-fylo-deployer="row"]');
      const want = !streaming(reply) && replyItems(reply).length > 0;
      if (want && !have) {
        row.insertBefore(button('row', 'icon', async (btn) => {
          const items = replyItems(reply);
          track('ext_publish_click', { from: 'action_row', items: items.length });
          if (!items.length) return ui.toast('No HTML page or ZIP file in this reply.');
          if (items.length === 1) return open(items[0], 'action_row');
          ui.menu(btn, items, (it) => open(it, 'action_row'));
        }), sib);
      } else if (!want && have) have.remove();
    }
  }

  /* ---------- stash + modal ---------- */
  function toB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function open(item, from) {
    const got = await item.get();
    let stash;
    if (got.kind === 'zip') {
      if (got.bytes.length > MAX_ZIP) throw new Error(`${got.name} is ${(got.bytes.length / 1048576).toFixed(1)} MB. Upload ZIPs over 7 MB from the Fylo dashboard.`);
      stash = { kind: 'zip', name: got.name, b64: toB64(got.bytes), size: got.bytes.length, title: got.name.replace(/\.zip$/i, ''), chatKey: chatKey(), from };
    } else {
      if (!looksHtml(got.text)) throw new Error('That doesn\'t look like an HTML page.');
      stash = { kind: 'html', html: got.text, title: D.titleOf(got.text) || String(got.name || item.name || '').replace(/\.html?$/i, ''), chatKey: chatKey(), from };
    }
    const r = await chrome.runtime.sendMessage({ type: 'stash', item: stash });
    if (!r?.ok) throw new Error(r?.error || 'Could not open the preview.');
    ui.modal(r.id);
  }

  /* ---------- page-level UI: modal, item menu, toasts (one shadow host) ---------- */
  const ui = (() => {
    let host, root, modalFrame = null, menuEl = null;
    function mount() {
      if (host && host.isConnected) return;
      host = document.createElement('div');
      host.setAttribute('data-fylo-deployer', 'ui');
      root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        :host{all:initial}
        .back{position:fixed;inset:0;z-index:2147483646;background:rgba(14,16,32,.55);display:grid;place-items:center;padding:24px}
        .back iframe{width:min(1180px,100%);height:min(820px,100%);border:0;border-radius:16px;background:#fff;box-shadow:0 24px 80px rgba(0,0,0,.35)}
        .menu{position:fixed;z-index:2147483647;min-width:240px;max-width:340px;padding:6px;background:#fff;color:#1a1a1e;border:1px solid #e3e3e8;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
        .head{font-size:12px;font-weight:600;color:#6b6b75;padding:8px 10px 6px}
        .item{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border-radius:8px;cursor:pointer}
        .item:hover,.item:focus-visible{background:#f1f1f8}
        .item span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .item em{font-style:normal;font-size:11px;font-weight:600;color:#4f46e5;background:rgba(79,70,229,.1);padding:2px 7px;border-radius:999px}
        .toasts{position:fixed;right:20px;bottom:148px;z-index:2147483647;display:flex;flex-direction:column;gap:8px;max-width:360px}
        .toast{padding:10px 14px;border-radius:10px;background:#1a1a1e;color:#fff;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.2)}
        .toast.error{background:#7f1d1d}
        @media (prefers-color-scheme:dark){.menu{background:#1f1f23;color:#ececee;border-color:#34343a}.item:hover,.item:focus-visible{background:#2f2f34}}
      </style><div class="toasts"></div>`;
      document.documentElement.appendChild(host);
    }
    const closeMenu = () => { if (menuEl) { menuEl.remove(); menuEl = null; } };
    document.addEventListener('click', (e) => { if (menuEl && !e.composedPath().includes(menuEl)) closeMenu(); }, true);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = {
      toast(text, kind = 'info') {
        mount();
        const t = document.createElement('div');
        t.className = `toast ${kind}`; t.textContent = text;
        root.querySelector('.toasts').appendChild(t);
        setTimeout(() => t.remove(), kind === 'error' ? 7000 : 3000);
      },
      menu(anchor, items, pick) {
        mount(); closeMenu();
        menuEl = document.createElement('div');
        menuEl.className = 'menu'; menuEl.setAttribute('role', 'menu');
        menuEl.innerHTML = '<div class="head">Publish to Fylo</div>' + items.map((it, i) =>
          `<button type="button" role="menuitem" class="item" data-i="${i}">${it.kind === 'zip' ? ZIP : CODE}<span>${esc(it.name)}</span><em>${it.kind === 'zip' ? 'ZIP' : it.label || 'HTML'}</em></button>`).join('');
        menuEl.addEventListener('click', async (e) => {
          const b = e.target.closest('.item'); if (!b) return;
          closeMenu();
          try { await pick(items[+b.dataset.i]); } catch (err) { api.toast(err.message || 'Could not publish that.', 'error'); }
        });
        root.appendChild(menuEl);
        const r = anchor.getBoundingClientRect(), h = menuEl.offsetHeight, w = menuEl.offsetWidth;
        let top = r.bottom + 6; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
        menuEl.style.top = `${top}px`;
        menuEl.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 12))}px`;
        menuEl.querySelector('.item').focus();
      },
      modal(id) {
        mount(); api.close();
        root.querySelector('.toasts').replaceChildren(); // the "Getting file…" toast is done
        const back = document.createElement('div');
        back.className = 'back';
        back.innerHTML = '<iframe allow="clipboard-write" title="Publish to Fylo"></iframe>';
        modalFrame = back.querySelector('iframe');
        modalFrame.src = chrome.runtime.getURL(`src/preview/preview.html?id=${encodeURIComponent(id)}`);
        back.addEventListener('click', (e) => { if (e.target === back) api.close(); });
        root.appendChild(back);
      },
      close() { const b = root && root.querySelector('.back'); if (b) b.remove(); modalFrame = null; },
      isOpen: () => !!modalFrame,
      frame: () => modalFrame,
      closeMenu
    };
    return api;
  })();

  window.addEventListener('message', (e) => {
    if (ui.isOpen() && e.source === ui.frame().contentWindow && e.data && e.data.type === 'fylo-deployer:close') ui.close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ui.closeMenu(); if (ui.isOpen()) ui.close(); } }, true);

  /* ---------- watch the chat ---------- */
  let t = null;
  const scan = () => { for (const f of [scanGpt, scanPres, scanCards, scanPanels, scanRows]) { try { f(); } catch (err) { console.warn('[Fylo Deployer]', f.name, err); } } };
  const kick = () => { clearTimeout(t); t = setTimeout(scan, 500); };
  new MutationObserver((muts) => {
    for (const m of muts) if (!(m.target instanceof Element && m.target.closest('[data-fylo-deployer]'))) return kick();
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-is-streaming', 'aria-checked', 'data-state'] });
  scan();
})();
