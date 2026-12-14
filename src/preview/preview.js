/* Fylo Deployer — preview + publish page. Runs as an extension page, either in
 * an iframe over the chat (from a code block) or as its own tab (popup paste box,
 * right-click). Talks to the service worker for everything privileged. */
(function () {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const ID = q.get('id');
  const IN_TAB = q.get('tab') === '1';
  const send = (m) => chrome.runtime.sendMessage(m);

  let item = null, status = { connected: false }, site = null, timer = null, busy = false;

  /* ---------- preview frame ---------- */
  const frame = $('frame');
  let frameReady = false, rendered = false;
  function render() {
    if (!frameReady || !item || item.kind === 'zip' || rendered) return;
    rendered = true;
    frame.contentWindow.postMessage({ type: 'fylo-render', html: item.html }, '*');
  }
  window.addEventListener('message', (e) => {
    if (e.source === frame.contentWindow && e.data && e.data.type === 'fylo-frame-ready') { frameReady = true; render(); }
  });
  $('desk').onclick = () => size(false);
  $('mob').onclick = () => size(true);
  function size(mobile) {
    $('stage').classList.toggle('mobile', mobile);
    $('desk').classList.toggle('on', !mobile); $('desk').setAttribute('aria-pressed', String(!mobile));
    $('mob').classList.toggle('on', mobile); $('mob').setAttribute('aria-pressed', String(mobile));
  }

  /* ---------- close ---------- */
  function close() {
    clearInterval(timer);
    if (IN_TAB) window.close();
    else window.parent.postMessage({ type: 'fylo-deployer:close' }, '*');
  }
  $('close').onclick = close;
  $('doneClose').onclick = close;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  /* ---------- state ---------- */
  function showMsg(html) { const m = $('msg'); if (!html) { m.hidden = true; return; } m.innerHTML = html; m.hidden = false; }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderWho() {
    const who = $('who');
    if (status.connected) {
      who.innerHTML = `Publishing to your Fylo account${status.email ? ` (<b>${esc(status.email)}</b>)` : ''}.`;
    } else {
      who.innerHTML = site?.anon
        ? `You already published this chat to <b>${esc(site.url.replace(/^https?:\/\//, ''))}</b>. Logged out, every publish makes a new link. <button type="button" class="link" id="login">Log in</button> to keep that link and update it from this chat.`
        : 'Not logged in: your site stays live for 30 minutes. <button type="button" class="link" id="login">Log in</button> to keep it.';
      $('login').onclick = async () => { await login(); };
    }
    const updating = status.connected && site && !$('asNew').checked;
    $('asNewWrap').hidden = !(status.connected && site);
    $('go').textContent = updating ? 'Update site' : 'Publish';
    $('go').title = updating ? `Updates ${site.url}` : '';
  }
  $('asNew').onchange = renderWho;

  async function refresh() {
    status = await send({ type: 'status' }).catch(() => ({ connected: false })) || { connected: false };
    site = null;
    if (item?.chatKey) site = (await send({ type: 'site.for', chatKey: item.chatKey }))?.site || null;
    renderWho();
  }

  async function login() {
    showMsg('');
    const r = await send({ type: 'connect' });
    if (!r?.ok) { showMsg(esc(r?.error || 'Sign-in did not finish.')); return false; }
    await refresh();
    return true;
  }

  /* ---------- publish ---------- */
  async function publish(from) {
    if (busy) return;
    busy = true; showMsg('');
    const go = $('go'), label = go.textContent;
    go.disabled = true; go.textContent = 'Publishing…';
    const r = await send({ type: 'publish', id: ID, title: $('name').value.trim() || item.title, asNew: $('asNew').checked, from: from || item.from });
    go.disabled = false; go.textContent = label; busy = false;
    if (r?.ok) return done(r);
    let m = esc(r?.error || 'Publishing failed. Try again.');
    if (r?.code === 'plan_limit') m += ' <a href="https://fylo.host/pricing" target="_blank" rel="noopener">See plans</a> or update one of your existing sites.';
    if (r?.code === 'not_connected') { m = 'Your Fylo login expired. Log in again to publish.'; await refresh(); }
    showMsg(m);
  }
  $('go').onclick = () => publish();

  function done(r) {
    $('done').hidden = false;
    $('url').href = r.url; $('url').textContent = r.url.replace(/^https?:\/\//, '');
    $('open').href = r.pending && r.previewUrl ? r.previewUrl : r.url;
    $('open').textContent = r.pending && r.previewUrl ? 'Open preview' : 'Open site';
    $('dash').hidden = r.mode !== 'account';
    $('dash').href = r.pending ? 'https://fylo.host/dashboard/ai-safe-mode' : r.id ? `https://fylo.host/dashboard/pages/${encodeURIComponent(r.id)}` : 'https://fylo.host/dashboard'; // Pages, with this site selected
    $('dash').textContent = r.pending ? 'Approve in Fylo' : 'Edit in Fylo';
    $('anon').hidden = r.mode !== 'anon';
    $('doneTitle').textContent = r.pending ? 'Waiting for your approval' : r.updated ? 'Your site is updated' : 'Your site is live';
    $('doneSub').textContent = r.pending ? 'AI Safe Mode is on, so this change is not live yet. Approve it in your Fylo dashboard and it goes live at this URL.'
      : r.claimed ? 'Moved into your Fylo account. Same link, no time limit.'
      : r.mode === 'anon' ? 'Anyone with the link can see it.' : r.updated ? 'Same URL, new version.' : 'Saved in your Fylo account.';
    clearInterval(timer);
    if (r.mode === 'anon' && r.expiresAt) {
      const end = Date.parse(r.expiresAt);
      const tick = () => {
        const s = Math.max(0, Math.round((end - Date.now()) / 1000));
        $('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        if (!s) clearInterval(timer);
      };
      tick(); timer = setInterval(tick, 1000);
    }
  }

  $('again').onclick = () => { $('done').hidden = true; clearInterval(timer); refresh(); };
  $('copy').onclick = async () => {
    const url = $('url').href;
    try { await navigator.clipboard.writeText(url); }
    catch (_) { const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500);
  };
  /* Keep it live: log in (or sign up → 7-day trial), then publish the same code into the account. */
  $('keep').onclick = async () => {
    send({ type: 'track', event: 'ext_keep_live_click' });
    $('keep').disabled = true;
    const ok = await login();
    $('keep').disabled = false;
    if (!ok) { $('done').hidden = true; return; }
    $('done').hidden = true;
    await publish('keep_live');
  };

  /* ---------- boot ---------- */
  (async () => {
    const r = await send({ type: 'stash.get', id: ID });
    if (!r?.ok) { showMsg(esc(r?.error || 'Nothing to preview.')); return; }
    item = r.item;
    $('name').value = item.title || '';
    if (item.kind === 'zip') {
      $('stage').hidden = true; document.querySelector('.seg').hidden = true; $('zipCard').hidden = false;
      $('zipName').textContent = item.name;
      $('zipSize').textContent = item.size >= 1048576 ? `${(item.size / 1048576).toFixed(1)} MB ZIP` : `${Math.max(1, Math.round(item.size / 1024))} KB ZIP`;
    } else if (!/<[a-z!][\s\S]*>/i.test(item.html)) showMsg('This doesn\'t look like HTML. Fylo publishes HTML pages. Select the whole page code and try again.');
    render(); // no-op until the frame says it's ready
    await refresh();
    $('go').disabled = false;
    $('go').focus();
  })();
})();
