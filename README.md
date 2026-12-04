# RandomChatMe

Anonymous 1:1 text chat with strangers (text-only MVP), with moderation
built in from the start: age gate, content filter, rate limiting, a report
button, and an admin review page.

## What's here

- `index.html`, `chat.html`, `admin.html`, `css/`, `js/` — the frontend. This
  is pure static HTML/JS, meant for **GitHub Pages**.
- `server/` — the realtime backend (Node.js + Socket.io). This needs to run
  somewhere that keeps a process alive, so it goes on **Render**, not Pages.

## 1. Deploy the backend on Render

1. Go to [render.com](https://render.com) → New → Web Service
2. Connect this GitHub repo (`randomchatme`)
3. Set:
   - **Root directory:** `server`
   - **Build command:** `npm install`
   - **Start command:** `node index.js`
   - **Instance type:** Free
4. Add environment variables (Render → your service → Environment):
   - `ADMIN_KEY` = something long and random (protects the report-review API)
   - `BANNED_WORDS` = (optional) comma-separated extra words, kept private —
     never put your real moderation word list in this public repo
5. Deploy. Copy the service URL, e.g. `https://randomchatme-backend.onrender.com`

The free Render tier sleeps after ~15 minutes idle; the first visitor after
a quiet period waits ~15–30 seconds to connect. That's fine for testing;
upgrade to the $7/mo plan once there's real traffic.

## 2. Point the frontend at the backend

Edit `js/config.js` and replace the placeholder URL with your real Render
URL from step 1.

## 3. Enable GitHub Pages

Repo → Settings → Pages → Deploy from branch → `main` → `/ (root)` → Save.
Your site goes live at `https://newslive365.github.io/randomchatme/`.

## 4. Review reports

Open `admin.html` (locally, or once it's live on Pages), enter your backend
URL and the `ADMIN_KEY` you set in Render, and load reports. You can mark a
report reviewed, or ban the reported user (banned by a hashed identifier,
checked again at their next connection).

## Before opening this to real strangers

- Test with a few trusted people first (two browser tabs, or friends) —
  confirm matching, filtering and reporting all work.
- Check the admin page regularly; moderation is an ongoing job, not a
  one-time setup.
- If you ever see content indicating child exploitation, that must be
  reported to the relevant authority (in the US, NCMEC) — this is a legal
  duty in most places, not optional.
- Get a real Terms of Service / Privacy Policy in place before public launch.

## Roadmap (not in this MVP)

- Video/voice chat
- Accounts with saved interests
- Persistent database for reports/bans (currently in-memory — resets on
  backend restart; fine for testing, not for production scale)
