/* Welcome page: opens once, right after install. Lets people try a sample
 * publish at once and log in / start the trial. */
(function () {
  const $ = (id) => document.getElementById(id);
  const send = (m) => chrome.runtime.sendMessage(m);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const SAMPLE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My First Fylo Site</title>
<style>
  *{box-sizing:border-box;margin:0}
  body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;min-height:100vh;display:grid;place-items:center;background:linear-gradient(140deg,#eef2ff,#fdf4ff);color:#1e1b4b;padding:24px}
  .card{max-width:560px;background:#fff;border-radius:24px;padding:40px;box-shadow:0 30px 60px -25px rgba(79,70,229,.35);text-align:center}
  h1{font-size:36px;letter-spacing:-.02em;margin-bottom:12px}
  p{color:#4b5563;line-height:1.6;margin-bottom:24px}
  a{display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600}
</style>
</head>
<body>
  <div class="card">
    <h1>Hello from my first site</h1>
    <p>This page was published from Chrome with Fylo Deployer. Next time, click Publish on any HTML your AI writes.</p>
    <a href="https://fylo.host">Made with Fylo.Host</a>
  </div>
</body>
</html>`;

  /* Try it: the sample goes through the normal preview → publish flow. */
  $('try').onclick = async () => {
    $('try').disabled = true;
    send({ type: 'track', event: 'ext_welcome_try' });
    const r = await send({ type: 'stash', item: { kind: 'html', html: SAMPLE, title: 'My First Fylo Site', chatKey: null, from: 'welcome' } });
    if (r?.ok) await send({ type: 'openPreview', id: r.id });
    $('try').disabled = false;
  };

  async function acct() {
    const s = await send({ type: 'status' }).catch(() => null);
    const el = $('acct');
    if (s?.connected) {
      el.innerHTML = `<span class="who">You're logged in${s.email ? ` as <b>${esc(s.email)}</b>` : ''}.</span><a class="primary" href="https://fylo.host/dashboard" target="_blank" rel="noopener" style="text-decoration:none">Open dashboard</a>`;
      return;
    }
    el.innerHTML = '<button type="button" id="login" class="primary">Log in or start free trial</button><span class="who">Opens a Fylo.Host window.</span>';
    $('login').onclick = async () => {
      $('login').disabled = true;
      send({ type: 'track', event: 'ext_welcome_login' });
      const r = await send({ type: 'connect' });
      if (!r?.ok) {
        $('login').disabled = false;
        if (!el.querySelector('.err')) el.insertAdjacentHTML('beforeend', '<span class="err"></span>');
        el.querySelector('.err').textContent = r?.error || 'Sign-in did not finish. Try again.';
        return;
      }
      acct();
    };
  }
  acct();
})();
