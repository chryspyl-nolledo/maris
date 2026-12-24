# MARIS Extension (Manifest V3)

Side-panel assistant for Microsoft Edge and Google Chrome that inspects active job/form pages, drafts tailored cover letters for Chief Pyl, and safely previews + fills form fields without ever auto-submitting.

## Files
- `manifest.json` — Manifest V3 configuration with `sidePanel`, `activeTab`, `tabs`, `scripting`, and `storage`.
- `background.js` — Opens the side panel when clicking the extension toolbar icon.
- `sidepanel.html` / `sidepanel.css` / `sidepanel.js` — Side panel UI, Settings modal (MARIS Backend / n8n Webhook / Local Mock fallback), cover letter drafting, field preview, and chat.
- `content.js` — On-demand page text + visible form field extractor (`<input>`, `<textarea>`, `<select>`, skipping password/hidden fields) and safe auto-fill/clear (`input` + `change` events, no auto-submit).

## Load as Unpacked Extension (Microsoft Edge / Google Chrome)
1. Open **Microsoft Edge** and go to `edge://extensions` (or in **Google Chrome**, go to `chrome://extensions`).
2. Turn **ON** **Developer mode** (toggle in the left sidebar on Edge, or top-right on Chrome).
3. Click **Load unpacked**.
4. Select the folder:
   `C:\Users\pyl\docker-apps\maris-assistant\browser-extension`
5. Pin **MARIS Extension** to your toolbar and click its icon on any job post or form page to open the side panel.
6. *(Optional)* Click **⚙️ Settings** in the side panel to switch between **MARIS Backend** (`http://localhost:8090`), **n8n Webhook**, or **Local / Mock Mode**.
