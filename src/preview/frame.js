/* Sandboxed preview frame (manifest "sandbox"): null origin, no extension APIs,
 * its own CSP so the page's inline scripts and CDN scripts run as they will live.
 * Renders once: the parent posts the HTML after it hears "ready". */
window.addEventListener('message', function (e) {
  if (e.source !== window.parent || !e.data || e.data.type !== 'fylo-render') return;
  document.open();
  document.write(String(e.data.html || ''));
  document.close();
});
window.parent.postMessage({ type: 'fylo-frame-ready' }, '*');
