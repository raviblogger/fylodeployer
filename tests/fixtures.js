// Fake chat pages shaped like the markup HTML Deployer 1.0.3 targets on the live
// sites (Nov 2026), plus ChatSave's action rows and a fake Claude API.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BASE_CSS = '<style>.flex{display:flex;gap:4px;align-items:center}.sticky{position:sticky;top:0}</style>';

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Coffee &amp; Co</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1 id="hero">Fresh coffee daily</h1>
  <p id="js-out"></p>
  <script src="script.js"></script>
</body>
</html>`;
const CSS = 'h1 { color: rgb(79, 70, 229); }\n/* price $& */';
const JS = '// greet\ndocument.getElementById("js-out").textContent = "script ran";';
const REACT = "import React, { useState } from 'react';\n\nexport default function App() {\n  const [n, setN] = useState(0);\n  return <button onClick={() => setN(n + 1)}>{n}</button>;\n}";
const PY = 'print("this is python, not a page")';
const LANDING = PAGE.replace('Coffee &amp; Co', 'Tea Room').replace('<link rel="stylesheet" href="style.css">', '<style>h1{color:green}</style>').replace('<script src="script.js"></script>', '<script>document.getElementById("js-out").textContent = "inline ran";</script>');
const PREVIEWED = LANDING.replace('Tea Room', 'Previewed Page');

/* ---------- ChatGPT: [data-markdown-copy="code-block"] with its own toolbar ---------- */
const gptBlock = (lang, code) => `<div data-markdown-copy="code-block" class="rounded-3xl"><div data-markdown-copy="exclude" class="sticky"><div class="flex justify-between"><span>${lang}</span><div class="flex items-center gap-px"><button aria-label="Copy">Copy</button></div></div></div><pre class="ViewerContent"><code class="language-${lang}">${esc(code)}</code></pre></div>`;
/* An HTML block showing its Preview tab: the code only appears after clicking Code. */
const gptPreviewBlock = `<div data-markdown-copy="code-block" id="gptPreview"><div data-markdown-copy="exclude"><div class="flex"><span>html</span><div class="flex items-center gap-px"><button aria-label="Code" onclick="showCode()">Code</button><button aria-label="Preview" onclick="showPreview()">Preview</button><button aria-label="Copy">Copy</button></div></div></div><div class="body"><div data-code-block-preview-pane="html"><iframe title="preview"></iframe></div></div></div>
<script>
  const SRC = ${JSON.stringify(PREVIEWED).replace(/<\//g, '<\\/')};
  function showCode(){ const b=document.querySelector('#gptPreview .body'); b.innerHTML='<pre class="ViewerContent"><code class="language-html"></code></pre>'; setTimeout(()=>{ b.querySelector('code').textContent=SRC; }, 300); window.toggles=(window.toggles||[]).concat('code'); }
  function showPreview(){ document.querySelector('#gptPreview .body').innerHTML='<div data-code-block-preview-pane="html"><iframe title="preview"></iframe></div>'; window.toggles=(window.toggles||[]).concat('preview'); }
</script>`;
const gptActions = `<div class="turn-action-controls flex"><button data-testid="copy-turn-action-button" aria-label="Copy">c</button><button aria-label="Good response">+</button></div>`;
const chatgpt = `<!DOCTYPE html><html><head><title>ChatGPT</title>${BASE_CSS}</head><body><main>
<article data-turn="user"><div data-message-author-role="user">make me a coffee site</div></article>
<article data-turn="assistant" id="gpt1"><div data-message-author-role="assistant"><div class="markdown prose">
<p>Here are your three files.</p>
${gptBlock('html', PAGE)}
${gptBlock('css', CSS)}
${gptBlock('javascript', JS)}
</div></div>${gptActions}</article>
<article data-turn="assistant" id="gpt2"><div data-message-author-role="assistant"><div class="markdown prose">
<p>React version:</p>${gptBlock('jsx', REACT)}
<p>And python:</p>${gptBlock('python', PY)}
</div></div>${gptActions}</article>
<article data-turn="assistant" id="gpt3"><div data-message-author-role="assistant"><div class="markdown prose"><p>Live preview:</p>${gptPreviewBlock}</div></div>${gptActions}</article>
</main></body></html>`;

/* ---------- Claude ---------- */
const CONV = '11111111-2222-3333-4444-555555555555';
const claudeBlock = (lang, code) => `<div data-testid="code-block" class="relative"><div class="flex sticky"><span class="text-text-500">${lang}</span><div class="flex"><button aria-label="Copy">Copy</button></div></div><pre class="code-block__code"><code class="language-${lang}">${esc(code)}</code></pre></div>`;
const claudeActions = `<div data-cds="MessageActions" class="flex"><button aria-label="Copy">c</button><button aria-label="Retry">r</button></div>`;
/* File cards (files Claude made): data-sheet-kind + open button + Download "<file name>" */
const fileCard = (kind, title, sub, file) => `<div class="group/artifact-block relative" data-sheet-kind="${kind}"><div data-testid="file-card-open" role="button"><div class="font-medium">${title}</div><div class="sub">${sub}</div></div><div class="flex"><div><button aria-label="Download ${file}">Download</button></div></div></div>`;
/* A classic artifact card: no Download; opens the side panel */
const artifactCard = `<div class="group/artifact-block relative"><button data-testid="artifact-card-open" onclick="openArtifact()"><div class="font-medium">Coffee landing</div><div>Code · HTML</div></button></div>`;
const ART = '<!DOCTYPE html><html><head><title>Coffee landing</title></head><body><h1 id="hero">Fresh coffee daily $&amp;</h1></body></html>';
const panel = (title, id) => `<div class="flex h-full flex-col relative" id="${id}"><div data-pane-header class="flex"><h2 title="${title}">${title}</h2><div class="flex"><div role="radio" aria-label="Preview" aria-checked="true">P</div><div role="radio" aria-label="Code" aria-checked="false" onclick="panelCode('${id}')">C</div><div data-cds="SplitDropdownButton" class="flex"><button>Copy</button><button data-cds-icon-only aria-label="Copy options">v</button></div></div></div><div class="pane-body"><iframe title="Artifact Preview"></iframe></div></div>`;
const claude = `<!DOCTYPE html><html><head><title>Claude</title>${BASE_CSS}</head><body>
<div data-test-render-count="1"><div data-testid="user-message">landing page please</div></div>
<div data-test-render-count="2" id="c1"><div class="font-claude-response"><div class="standard-markdown"><p>Here is a single file landing page.</p>${claudeBlock('html', LANDING)}</div></div>${claudeActions}</div>
<div data-test-render-count="3"><div data-testid="user-message">now a full site as a zip</div></div>
<div data-test-render-count="4" id="c2"><div class="font-claude-response"><div class="standard-markdown"><p>I built the PaperClipVPS site.</p></div></div>${fileCard('file', 'Paperclipvps', 'ZIP', 'paperclipvps.zip')}${fileCard('html', 'Index', 'Code · HTML', 'index.html')}<button>Download all</button>${claudeActions}</div>
<div data-test-render-count="5" id="c3"><div class="font-claude-response"><div class="standard-markdown"><p>Happy to help with anything else.</p></div></div>${claudeActions}</div>
<div data-test-render-count="6" id="c4"><div class="font-claude-response"><div class="standard-markdown"><p>I made the coffee landing page as an artifact.</p></div></div>${artifactCard}${claudeActions}</div>
<div data-test-render-count="7" data-is-streaming="true" id="streamer"><div class="font-claude-response"><div class="standard-markdown">${claudeBlock('html', LANDING.replace('Tea Room', 'Streaming Page'))}</div></div></div>
<aside id="side">${panel('index.html', 'filePanel')}</aside>
<script>
  const ART = ${JSON.stringify(ART)};
  function panelCode(id){ const p=document.getElementById(id); p.querySelector('[aria-label="Code"]').setAttribute('aria-checked','true'); p.querySelector('[aria-label="Preview"]').setAttribute('aria-checked','false'); setTimeout(()=>{ p.querySelector('.pane-body').innerHTML='<div id="wiggle-file-content"><pre><code></code></pre></div>'; p.querySelector('#wiggle-file-content code').textContent=ART; }, 250); }
  function openArtifact(){ if (document.getElementById('artPanel')) return; setTimeout(()=>{ document.getElementById('side').insertAdjacentHTML('beforeend', ${JSON.stringify(panel('Coffee landing', 'artPanel'))}); }, 200); }
</script>
</body></html>`;

const ZIP_BYTES = Buffer.from('PK\u0003\u0004 fake zip for tests: index.html + logo.png', 'latin1');
const FILE_HTML = PAGE.replace('Coffee &amp; Co', 'PaperClipVPS').replace('<link rel="stylesheet" href="style.css">', '').replace('<script src="script.js"></script>', '');
const claudeConversation = {
  uuid: CONV,
  current_leaf_message_uuid: 'm4',
  chat_messages: [
    { uuid: 'm1', sender: 'human', content: [{ type: 'text', text: 'landing page please' }] },
    { uuid: 'm2', parent_message_uuid: 'm1', sender: 'assistant', content: [{ type: 'text', text: 'here' }] },
    { uuid: 'm3', parent_message_uuid: 'm2', sender: 'human', content: [{ type: 'text', text: 'zip' }] },
    { uuid: 'm4', parent_message_uuid: 'm3', sender: 'assistant', content: [
      { type: 'text', text: 'I built the PaperClipVPS site.' },
      { type: 'tool_use', name: 'present_files', input: { filepaths: ['/mnt/user-data/outputs/paperclipvps.zip', '/mnt/user-data/outputs/index.html'] } }
    ] }
  ]
};

/* ---------- Gemini: .code-block-decoration .buttons ---------- */
const gemini = `<!DOCTYPE html><html><head><title>Gemini</title>${BASE_CSS}</head><body>
<model-response><message-content><div class="markdown"><code-block><div class="code-block"><div class="code-block-decoration"><span>HTML</span><div class="buttons"><button aria-label="Copy code">Copy</button></div></div><pre><code data-test-id="code-content">${esc(LANDING.replace('Tea Room', 'Gemini Bakery'))}</code></pre></div></code-block></div></message-content>
<message-actions><div class="buttons"><copy-button><button data-test-id="copy-button" aria-label="Copy">c</button></copy-button><button aria-label="Share">s</button></div></message-actions></model-response>
</body></html>`;

module.exports = { chatgpt, claude, gemini, PAGE, CSS, JS, CONV, claudeConversation, ZIP_BYTES, FILE_HTML, PREVIEWED };
