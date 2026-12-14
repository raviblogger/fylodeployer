# Fylo Deployer — AI code to a live website in one click

Chrome extension (MV3). It puts a **Publish** button wherever publishable code shows up, in the same places HTML Deployer puts its Deploy button (its live selectors are the reference), plus ZIPs:

| Where | Button goes |
| --- | --- |
| ChatGPT code block (`[data-markdown-copy="code-block"]`) | First in the block's own toolbar. HTML blocks showing their Preview tab are flipped to Code to read, then back |
| Claude / Gemini code block | Right before the block's Copy (Gemini: in `.code-block-decoration .buttons`) |
| Claude file card (`[data-sheet-kind]`, `file-card-open`), HTML or ZIP | Before the card's Download button. The file is fetched from Claude by the name in "Download <file>" |
| Claude artifact card (`artifact-card-open`) | On the card. It opens the artifact's side panel and reads its Code view |
| Claude side panel (`[data-pane-header]`) | Before its Copy |
| Any reply's action row | A Publish icon beside Copy (like ChatSave's Export); several items → a menu, ZIP first |
| No toolbar found | A "Publish to Fylo" bar under the code block |

On first install a **welcome page** opens (`src/welcome/`): thanks, a 3-step guide, "Try it with a sample page", and login / 7-day trial. The popup's **Guide** link reopens it.

The popup also has a paste box and a **.html / .zip upload**, and right-click "Publish selection to Fylo" works on any site.

- **Logged out:** publishes through the same anonymous `/api/upload` as the homepage widget. The site is live for 30 minutes. Publishing again from the same chat makes a new link, and the preview says so and nudges to log in. **Keep it live** (or any first logged-in publish from that chat) logs in and moves that same link into the account with `POST /api/v1/sites/claim {project_id}` (the `projectId` from `/api/upload`); if the claim is refused (expired, plan limit, older server) it creates a new site.
- **Logged in:** `POST /api/v1/sites` with an OAuth token from Fylo's existing OAuth 2.1 server (the MCP connector's server; same code as ChatSave). Publishing again from the same chat `PUT`s the same site. With AI Safe Mode's website part on, Fylo stages the change (202) and the preview says it is waiting for approval, linking the preview and the approval page. "Publish as a new site" makes a new one.
- **HTML only in v1.** React/JSX blocks get a "coming soon" button that counts clicks (`ext_react_click`).
- If a reply has separate CSS/JS blocks and the HTML links local files (`style.css`, `script.js`), they're inlined into one `index.html`. Unrelated snippets are left out.
- **Claude files and artifacts** are read through claude.ai's own API with the page's login: the chat (`/api/organizations/{org}/chat_conversations/{id}?tree=True…`, current branch only), then files Claude made under `/mnt/user-data/outputs/` (`…/wiggle/download-file?path=`). HTML artifacts are rebuilt from their create/rewrite/update steps. If Claude refuses a download, the message says to download the file and use the popup upload.
- **ZIPs** go up as the ZIP: anonymous `/api/upload`, or multipart `POST/PUT /api/v1/sites` when logged in. Fylo unzips them. The limit is 7 MB (it travels through `chrome.storage.session`).
- No server changes are needed on fylo.host.

## Try it

1. `chrome://extensions` → Developer mode → **Load unpacked** → this folder.
2. Ask ChatGPT, Claude or Gemini for "a single-file HTML landing page". When the reply finishes, **Publish to Fylo** appears under the code block.

### Check on the live sites before submitting
The selectors are tested on fixture pages, not the real sites, so check each one:
- [ ] ChatGPT: button under an HTML block, and not while it's still streaming
- [ ] Claude: button under an HTML block in a reply, **and** in the artifact panel's Code view
- [ ] Gemini: button under an HTML block
- [ ] Action row: the Publish icon sits beside Copy on replies with HTML, and **not** on plain replies or in the artifact panel
- [ ] Claude reply with file cards (e.g. a ZIP + index.html): the icon shows a menu, the ZIP publishes, and index.html previews. If Claude's download URL differs, the error names the file: tell me what DevTools → Network shows when you click Download on that card
- [ ] Claude HTML artifact (older chats): the icon publishes the latest version
- [ ] ChatGPT "three files" answer (HTML + CSS + JS): the preview shows the styles and the script runs
- [ ] Logged out → publish → open the link → **Keep it live** → log in (try a brand-new email too, for the signup + trial path)
- [ ] Publish twice from one chat → second time says **Update site**, URL unchanged
- [ ] Dashboard → Settings → API & connected apps lists "Fylo Deployer (browser extension)"

## Files

| Path | Job |
| --- | --- |
| `src/bg/sw.js` | OAuth, all fylo.host calls, publish history, right-click menu, analytics |
| `src/content/detect.js` | Which blocks are pages; CSS/JS merge; title. Pure, unit-tested |
| `src/content/sites.js` | Per-site action-row selectors (from ChatSave v1.0.0) + the Claude file/artifact reader |
| `src/content/content.js` | Adds the buttons, item menu and modal |
| `src/preview/preview.*` | Preview + publish UI (iframe over the chat, or a tab) |
| `src/preview/frame.*` | Sandboxed preview frame: inline + CDN scripts run as they will live |
| `src/popup/*` | Account, paste box, recent sites |
| `src/welcome/*` | Welcome + guide page, opened once on install |

## Privacy
See [PRIVACY.md](PRIVACY.md). Chats are remembered only as SHA-256 hashes, and usage stats can be switched off in the popup.

## Chrome Web Store
Submission kit (listing text, privacy-tab answers, reviewer notes): [store/LISTING.md](store/LISTING.md). Images are in `store/images/`; rebuild them with `node store/make-images.js`.

## Analytics (PostHog via `fylo.host/fh-i`)
`ext_install`, `ext_welcome_try`, `ext_welcome_login`, `ext_publish_click`, `ext_publish_ok` (`mode`: anon/account, `updated`), `ext_publish_fail` (`code`), `ext_login`, `ext_keep_live_click`, `ext_react_click`. `distinct_id` is a random install id. Users can switch events off in the popup. Fylo calls also send `X-Fylo-Source: extension:deployer`.

## Web Store listing
- **Name:** AI Code to Website: 1-Click Publish for ChatGPT, Claude & Gemini
- **Summary:** Turn HTML from ChatGPT, Claude or Gemini into a live website in one click. No hosting setup.
- **Single purpose:** publish web pages from AI chats to Fylo.Host.
- **Permission reasons:** `storage` (login + recent sites), `identity` (Fylo login), `contextMenus` + `activeTab` + `scripting` (read the selected code when you right-click → Publish), host `fylo.host` (publishing).
- **Data disclosure:** website content (only the code you choose to publish), authentication info (Fylo login token, stored locally), anonymous usage events.

## Not in v1
React/JSX builds, remote selector updates (a DOM change on a chat site needs a new release), and trial days left in the popup (`/api/v1/me` doesn't return trial dates yet).

## Tests
```
node tests/detect.test.js                    # detection + merge unit tests
npm i -D playwright && npx playwright install chromium
node tests/e2e.js                            # 28 checks: real Chromium, fake chat pages, mock fylo.host
```
