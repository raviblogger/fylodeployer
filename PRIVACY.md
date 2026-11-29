# Fylo Deployer — Privacy Policy

_Last updated: 29 November 2026_

Fylo Deployer is a Chrome extension that publishes HTML pages and ZIP files from AI chats (ChatGPT, Claude, Gemini) as websites on [Fylo.Host](https://fylo.host). It is made by Ravi Kumar, Fylo.Host, Road No-17, VKI Area, Jaipur, Rajasthan, India ("we", "us").

**In short:** the extension sends the code or file you choose to publish, and nothing else from your chats, to Fylo.Host. It keeps your Fylo login on your device. It sends anonymous usage events, which you can switch off. We never sell your data or use it for ads.

## What the extension handles, and why

### 1. The code or file you publish (website content)
When you click **Publish**, the extension reads that one item: an HTML code block, the CSS/JS blocks from the same reply that the page links to, a file Claude made (an HTML page or a ZIP), or a Claude artifact. You see it in a preview first. When you confirm, it is sent over HTTPS to fylo.host to create or update your website.

On claude.ai, to find the file or artifact you clicked, the extension reads the current conversation through claude.ai's own interface, in your browser, using the claude.ai session you're already signed in with. Only the file you chose leaves your browser, and it goes only to Fylo.Host. Your conversations are never sent anywhere.

On chatgpt.com, claude.ai and gemini.google.com, the extension looks at the page only to find code blocks and file cards so it can show the Publish button. It does not send page content anywhere unless you publish.

### 2. Your Fylo login (authentication information)
If you log in to Fylo from the extension, it receives OAuth access and refresh tokens from fylo.host. They are stored in Chrome's local extension storage on your device and sent only to fylo.host. **Log out** revokes them, and uninstalling the extension deletes them.

### 3. Your Fylo account details (personal information)
After you log in, the extension gets your Fylo account email and plan from fylo.host and shows them in the popup. They are stored locally on your device and are not sent anywhere else.

### 4. Data kept on your device
- The last 10 sites you published (URL, title and, for 30-minute sites, when they expire), shown in the popup.
- For each chat you published from while logged in, the site it created. The chat is stored as a SHA-256 hash of its address, so the address itself is not stored. This is what lets publishing again from the same chat update the same site.
- The item you are previewing, in session storage. Chrome clears it when you close the browser.

### 5. Anonymous usage statistics (user activity)
To see whether the extension works and where it fails, it sends a few events: installed, Publish clicked, publish succeeded or failed (with an error code), logged in, "Keep it live" clicked, the React "coming soon" notice clicked, and the welcome page's "Try it with a sample page" and "Log in" buttons clicked. Each event carries a random install ID created by the extension, the extension version, which AI site it happened on (for example `chatgpt.com`), and details of the publish (anonymous or account, HTML or ZIP, new or update).

Events never include your code, files, chat content, chat addresses or anything typed on the page. They go through fylo.host to PostHog, our analytics provider. You can switch them off at any time with **Send anonymous usage stats** in the extension popup.

## What the extension does not do
- It does not collect your browsing history or read any site other than the three AI chat sites above, plus fylo.host.
- It does not read your clipboard.
- It does not show ads, and does not sell, rent or share your data for advertising or credit decisions.
- It does not let anyone read your data, except where you ask us for support or the law requires it.

## Who receives data
- **Fylo.Host** receives what you publish and your login. Published sites and your Fylo account are covered by the [Fylo.Host Privacy Policy](https://fylo.host/privacy) and [Terms](https://fylo.host/terms). Sites published without logging in are deleted after 30 minutes.
- **PostHog** processes the anonymous usage events on our behalf.

We share data with no one else, except to comply with the law, to protect against fraud or abuse, or as part of a merger or sale of Fylo.Host, and in that last case only with your prior consent.

## Limited Use
The use of information received through the extension adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. Data is used only to publish your sites and to keep the extension working.

## Security
All data is sent over HTTPS. Tokens stay in Chrome's extension storage on your device. Previews run in a sandboxed frame with no access to the extension or your other tabs.

## Your choices
- Switch off usage stats in the popup.
- Log out in the popup to revoke the extension's access. You can also disconnect it in the Fylo dashboard under Settings → API & connected apps.
- Uninstall the extension to delete everything it stored on your device.
- Delete published sites, or your whole account, in the Fylo dashboard.
- Usage events aren't linked to your name or account. Uninstalling deletes the install ID, so later events can't be tied to earlier ones.

## Children
Fylo Deployer is not directed at children under 13.

## Changes
If this policy changes, we'll update the date above. If a change is material, we'll also say so in the extension's release notes.

## Contact
Email [legal@fylo.host](mailto:legal@fylo.host) or use the [Fylo.Host contact page](https://fylo.host/contact).
