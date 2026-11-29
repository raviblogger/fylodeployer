# Chrome Web Store submission kit — Fylo Deployer v1.3.0

Everything the [Developer Dashboard](https://chrome.google.com/webstore/devconsole) asks for, in form order. Copy the blocks as they are.

---

## 0. Before you start

- [ ] Developer account registered (one-time US$5 fee) with 2-step verification on.
- [ ] Contact email verified in **Account** settings.
- [ ] **Trader declaration** (Account → Trader status): Fylo.Host is a business, so declare **Trader**. It needs a verified email and phone number plus your address: Road No-17, VKI Area, Jaipur, Rajasthan, India. These are shown publicly to EU users.
- [ ] Reload v1.3.0 unpacked and check once on the live sites: a Publish button on an HTML code block in ChatGPT, Claude and Gemini, plus a Claude file card. The images below were made on test pages, and reviewers will try the real sites.

---

## 1. Package

Upload **`fylo-deployer-v1.3.0.zip`**. It holds only `manifest.json`, `icons/` and `src/`.

The name, summary and icon come from the manifest:
- **Name:** AI Code to Website: 1-Click Publish for ChatGPT, Claude & Gemini (64 of 75 characters)
- **Summary:** Turn HTML from ChatGPT, Claude or Gemini into a live website in one click. No hosting setup, no tokens. Powered by Fylo.Host. (124 of 132)

> If a reviewer objects to the brand names in the title, change `name` in `manifest.json` to **"Fylo Deployer: Publish AI Code as a Website"**, bump the version and re-upload. The description already says the extension isn't affiliated with those companies.

---

## 2. Store listing tab

**Description**
```
Fylo Deployer turns HTML from your AI chats into a live website in one click.

Ask ChatGPT, Claude or Gemini for a web page, then click Publish on the code block. You see a preview, then get a real link you can share. No hosting setup, no GitHub, no API keys.

WHAT IT DOES
• Adds a Publish button to HTML code blocks on ChatGPT, Claude and Gemini
• Publishes files Claude makes: single HTML pages and whole-site ZIP files
• Folds the CSS and JavaScript blocks from the same answer into one page
• Shows a desktop and mobile preview before anything goes live
• Publish again from the same chat to update the same site at the same address
• Paste code or upload a .html or .zip file from the toolbar popup, or right-click selected code on any page

HOW HOSTING WORKS
• No account needed to try it: a site published without logging in stays live for 30 minutes.
• Log in to Fylo.Host, or start a 7-day free trial with no card, to keep sites live, connect your own domain and manage them in the dashboard. Keeping sites live after the trial needs a paid Fylo.Host plan.
• Sites are served from Cloudflare's global network.

React apps that need a build step aren't supported yet. Ask the AI for "a single HTML file" instead.

PRIVACY
The extension sends only the code or file you choose to publish, and only to Fylo.Host. Your chats are never uploaded. Your login stays on your device. Anonymous usage stats can be switched off in the popup.
Privacy policy: https://github.com/raviblogger/fylodeployer/blob/main/PRIVACY.md

Fylo Deployer is made by Fylo.Host. It is not affiliated with or endorsed by OpenAI, Anthropic or Google.
```

| Field | Value |
| --- | --- |
| Category | Developer Tools |
| Language | English |
| Store icon | `store/images/store-icon-128.png` (96 px artwork, 16 px padding) |
| Screenshots (in this order) | `screenshot-1-code-block.png`, `screenshot-2-preview.png`, `screenshot-3-live.png`, `screenshot-4-files.png`, `screenshot-5-popup.png` (all 1280×800) |
| Small promo tile | `promo-small-440x280.png` |
| Marquee promo tile | `promo-marquee-1400x560.png` |
| Official URL | fylo.host (after verifying the domain in Search Console; optional) |
| Homepage URL | https://fylo.host |
| Support URL | https://fylo.host/contact |
| Mature content | No |

---

## 3. Privacy practices tab

**Single purpose description**
```
Publish web pages from AI chat answers as websites on Fylo.Host. The extension adds a Publish button to HTML code and HTML/ZIP files in ChatGPT, Claude and Gemini, shows a preview, and publishes the page to the user's Fylo.Host site.
```

**Permission justifications**

| Permission | Justification |
| --- | --- |
| `storage` | Saves the user's Fylo login (OAuth tokens), their account email, the last 10 sites they published, the analytics on/off setting, and a hashed chat-to-site link so publishing again from the same chat updates the same site. Session storage holds the page being previewed until the browser closes. |
| `identity` | Uses chrome.identity.launchWebAuthFlow to run the OAuth 2.1 (PKCE) login to Fylo.Host, so users can publish to their own account. |
| `contextMenus` | Adds one right-click item, "Publish selection to Fylo", for publishing selected code from any page. |
| `activeTab` | Only after the user clicks "Publish selection to Fylo": gives access to that tab so the extension can read the selected text. |
| `scripting` | With activeTab, runs one function in the clicked tab that returns window.getSelection() as text, keeping line breaks that the context-menu selectionText loses. No other script injection. |
| Host permissions | **fylo.host**: publishing sites and logging in to the user's Fylo.Host account. **chatgpt.com, chat.openai.com, claude.ai, gemini.google.com** (content scripts): find HTML code blocks and file cards and add the Publish button. On claude.ai, when the user clicks Publish on a file card, the extension reads the current conversation through claude.ai's own interface, in the page, to download the file they clicked. Nothing is sent anywhere until the user publishes. |

**Remote code:** **No, I am not using remote code.**
All extension logic ships in the package. The preview is a manifest `sandbox` page with a null origin and no extension APIs. It renders the user's own page, and if that page links CDN scripts they load inside the sandbox only, which the MV3 requirements exempt. If the form asks, paste:
```
All extension code is packaged. The preview frame is a manifest sandbox page (null origin, no extension APIs) that renders the user's own web page; scripts that page references load only inside that sandbox, as permitted for sandboxed pages under the Manifest V3 requirements.
```

**Data usage: tick these**
- [x] **Personally identifiable information**: the Fylo account email, shown in the popup and stored locally.
- [x] **Authentication information**: Fylo OAuth tokens, stored locally and sent only to fylo.host.
- [x] **User activity**: anonymous usage events (Publish clicked, publish succeeded or failed). The user can switch them off.
- [x] **Website content**: the code or file the user chooses to publish.

Leave unticked: health, financial and payment, personal communications, location, web history.

**Certifications:** tick all three. They're true for this extension: no selling or transfer outside the approved use, no use unrelated to the single purpose, no use for creditworthiness or lending.

**Privacy policy URL:** https://github.com/raviblogger/fylodeployer/blob/main/PRIVACY.md

---

## 4. Distribution tab
- Payments: **Free**
- Visibility: **Public**
- Regions: **All regions**

---

## 5. Test instructions (for reviewers)
```
No account is needed to test.

1. Open chatgpt.com (or claude.ai / gemini.google.com) and ask: "Write a single-file HTML landing page for a coffee shop."
2. When the answer finishes, click the indigo "Publish" button in the code block's toolbar (or the Publish icon next to the answer's Copy button).
3. Check the preview, then click Publish. A link that stays live for 30 minutes is created.

Without an AI chat: click the toolbar icon, paste any HTML into "Paste code", click "Preview & publish".
Logging in to Fylo.Host is optional. It lets sites stay live beyond 30 minutes (7-day free trial, no card).
```

---

## 6. After you submit
- Review usually takes a few days. The dashboard emails you if something is rejected, with the policy it hit.
- Once it's live, add the Web Store link to fylo.host (the AI-builder pages and the footer) and to ChatSave.
- Rebuild the images any time with `node store/make-images.js` (Playwright plus Chrome).
