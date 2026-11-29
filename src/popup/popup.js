(function () {
  const $ = (id) => document.getElementById(id);
  const send = (m) => chrome.runtime.sendMessage(m);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function acct() {
    const s = await send({ type: 'status' });
    const el = $('acct');
    if (s?.connected) {
      el.innerHTML = `<div class="who">${esc(s.email || 'Logged in')}${s.plan ? `<span class="plan">${esc(s.plan)}</span>` : ''}</div><button type="button" class="ghost" id="out">Log out</button>`;
      $('out').onclick = async () => { await send({ type: 'disconnect' }); acct(); };
    } else {
      el.innerHTML = '<div class="who">Not logged in: sites stay live 30 min.</div><button type="button" class="ghost" id="in">Log in</button>';
      $('in').onclick = async () => {
        $('in').textContent = 'Opening…';
        const r = await send({ type: 'connect' });
        if (!r?.ok) { $('in').textContent = 'Log in'; }
        acct();
      };
    }
  }

  async function recent() {
    const r = await send({ type: 'history' });
    const list = r?.history || [];
    const ul = $('recent');
    if (!list.length) { ul.innerHTML = '<li class="empty">Nothing published yet.</li>'; return; }
    ul.innerHTML = list.map((h) => {
      let badge = '<span class="badge">In account</span>';
      if (h.mode === 'anon') {
        const left = h.expiresAt ? Math.round((Date.parse(h.expiresAt) - Date.now()) / 60000) : 0;
        badge = left > 0 ? `<span class="badge">${left} min left</span>` : '<span class="badge gone">Expired</span>';
      }
      return `<li><a href="${esc(h.url)}" target="_blank" rel="noopener" title="${esc(h.title || '')}">${esc(h.url.replace(/^https?:\/\//, ''))}</a>${badge}</li>`;
    }).join('');
  }

  $('preview').onclick = async () => {
    const html = $('code').value;
    if (!html.trim()) { $('code').focus(); return; }
    const title = ((html.match(/<title[^>]*>([^<]{1,120})<\/title>/i) || [])[1] || '').trim();
    send({ type: 'track', event: 'ext_publish_click', props: { from: 'paste' } });
    const r = await send({ type: 'stash', item: { kind: 'html', html, title, chatKey: null, from: 'paste' } });
    if (r?.ok) { await send({ type: 'openPreview', id: r.id }); window.close(); }
  };

  /* Upload a .html or .zip (e.g. one downloaded from a chat). ZIPs ride as base64 through session storage. */
  $('file').onchange = async () => {
    const f = $('file').files[0];
    if (!f) return;
    const zip = /\.zip$/i.test(f.name);
    if (!zip && !/\.html?$/i.test(f.name)) return fail('Pick a .html or .zip file.');
    if (zip && f.size > 7 * 1024 * 1024) return fail('ZIPs over 7 MB: upload them from the Fylo dashboard.');
    send({ type: 'track', event: 'ext_publish_click', props: { from: 'upload', what: zip ? 'zip' : 'html' } });
    let item;
    if (zip) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      item = { kind: 'zip', name: f.name, b64: btoa(s), size: f.size, title: f.name.replace(/\.zip$/i, ''), chatKey: null, from: 'upload' };
    } else {
      const html = await f.text();
      item = { kind: 'html', html, title: ((html.match(/<title[^>]*>([^<]{1,120})<\/title>/i) || [])[1] || f.name.replace(/\.html?$/i, '')).trim(), chatKey: null, from: 'upload' };
    }
    const r = await send({ type: 'stash', item });
    if (r?.ok) { await send({ type: 'openPreview', id: r.id }); window.close(); }
  };
  function fail(m) { let e = document.querySelector('.err'); if (!e) { e = document.createElement('p'); e.className = 'err'; $('file').closest('section').appendChild(e); } e.textContent = m; }

  /* Anonymous usage stats: on by default, off here stops every event. */
  send({ type: 'analytics.get' }).then((r) => { $('stats').checked = !!r?.on; });
  $('stats').onchange = () => send({ type: 'analytics.set', on: $('stats').checked });

  $('guide').onclick = async (e) => { e.preventDefault(); await send({ type: 'openWelcome' }); window.close(); };

  acct();
  recent();
})();
