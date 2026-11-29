/* Fylo Deployer — pure helpers: which code blocks are publishable pages, and how
 * to fold sibling CSS/JS blocks into one self-contained HTML file.
 * No DOM access beyond what's passed in, so it runs under Node for tests too.
 */
(function (g) {
  const LANGS = ['html', 'htm', 'xml', 'css', 'scss', 'js', 'javascript', 'jsx', 'ts', 'tsx', 'typescript', 'react', 'json', 'python', 'bash', 'sh', 'svg'];

  /* Language of a code block: class="language-x" on <code>/<pre>, else a short
     label in the block's header (Claude, Gemini, ChatGPT all print one). */
  function langOf(pre) {
    const code = pre.querySelector && pre.querySelector('code');
    const cls = `${(code && code.className) || ''} ${pre.className || ''}`;
    const m = cls.match(/(?:language|lang)-([\w+#-]+)/i);
    if (m) return norm(m[1]);
    let box = pre;
    for (let i = 0; i < 3 && box; i++, box = box.parentElement) {
      if (i > 0 && box.querySelectorAll('pre').length > 1) break; // that far up, labels may belong to another block
      const els = box.querySelectorAll ? box.querySelectorAll('span,div,p') : [];
      for (const el of els) {
        if (el.children.length || (code && code.contains(el))) continue;
        const t = (el.textContent || '').trim().toLowerCase();
        if (t && t.length <= 12 && LANGS.includes(t)) return norm(t);
      }
    }
    return '';
  }
  function norm(l) {
    l = String(l).toLowerCase();
    if (l === 'javascript' || l === 'js' || l === 'mjs') return 'js';
    if (l === 'htm' || l === 'xhtml') return 'html';
    return l;
  }

  const DOC = /<!doctype\s+html|<html[\s>]/i;
  const DOC_END = /<\/html\s*>|<\/body\s*>/i;
  const REACT = /from\s+['"]react['"]|import\s+React\b|\buse(State|Effect|Ref|Memo)\s*\(|export\s+default\s+function\s+[A-Z]/;

  /* 'html' = a page we can publish; 'react' = needs a build step (v1.1);
     'css' / 'js' = assets that may belong to an html block in the same reply. */
  function classify(text, lang) {
    const t = String(text || '');
    if (t.trim().length < 20) return null;
    if (DOC.test(t)) return DOC_END.test(t) ? 'html' : null; // no closing tag yet = still streaming
    if (lang === 'html' && /<\/[a-z][\w-]*\s*>\s*$/i.test(t.trim())) return 'html'; // a fragment ending in a closing tag
    if (['jsx', 'tsx', 'react'].includes(lang)) return 'react';
    if (['js', 'ts', 'typescript', ''].includes(lang) && REACT.test(t)) return 'react';
    if (lang === 'css' || lang === 'scss') return 'css';
    if (lang === 'js') return 'js';
    return null;
  }

  const LOCAL = (u) => u && !/^(?:[a-z]+:)?\/\//i.test(u) && !/^data:/i.test(u);

  /* Inline sibling CSS/JS blocks, but only when the page links local files
     (<link href="style.css">, <script src="app.js">): that is the "here are your
     three files" answer. Unrelated snippets in the same reply are left out. */
  function mergeAssets(html, siblings) {
    const linkRe = /<link\b[^>]*\bhref\s*=\s*["']([^"']+\.css)(?:\?[^"']*)?["'][^>]*>/gi;
    const scriptRe = /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+\.m?js)(?:\?[^"']*)?["']([^>]*)>\s*<\/script\s*>/gi;
    const cssRefs = [...html.matchAll(linkRe)].filter((m) => LOCAL(m[1]) && /stylesheet/i.test(m[0]));
    const jsRefs = [...html.matchAll(scriptRe)].filter((m) => LOCAL(m[2]));
    const css = siblings.filter((s) => s.kind === 'css').map((s) => s.code);
    const js = siblings.filter((s) => s.kind === 'js').map((s) => s.code);
    let out = html, used = 0;
    if (cssRefs.length && css.length) {
      cssRefs.forEach((m, i) => { if (css[i] !== undefined) { out = out.replace(m[0], () => `<style>\n${css[i]}\n</style>`); used++; } });
      const extra = css.slice(cssRefs.length).map((c) => `<style>\n${c}\n</style>`).join('\n');
      if (extra) out = /<\/head\s*>/i.test(out) ? out.replace(/<\/head\s*>/i, () => `${extra}\n</head>`) : extra + '\n' + out;
    }
    if (jsRefs.length && js.length) {
      jsRefs.forEach((m, i) => {
        if (js[i] === undefined) return;
        const attrs = `${m[1]} ${m[3]}`.replace(/\s+/g, ' ').trim();
        out = out.replace(m[0], () => `<script${attrs ? ' ' + attrs : ''}>\n${js[i].replace(/<\/script/gi, '<\\/script')}\n</script>`);
        used++;
      });
      const extra = js.slice(jsRefs.length).map((c) => `<script>\n${c.replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
      if (extra) out = /<\/body\s*>/i.test(out) ? out.replace(/<\/body\s*>/i, () => `${extra}\n</body>`) : out + '\n' + extra;
    }
    return { html: out, merged: used };
  }

  function titleOf(html) {
    const t = String(html).match(/<title[^>]*>([^<]{1,120})<\/title>/i) || String(html).match(/<h1[^>]*>([^<]{1,120})<\/h1>/i);
    return t ? t[1].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : '';
  }

  const api = { langOf, classify, mergeAssets, titleOf };
  g.FyloDetect = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
