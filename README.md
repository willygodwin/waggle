# 🐾 Waggle

A "dog Tinder" for finding your dog a walking buddy. Owners swipe through nearby dogs,
match when the interest is mutual, chat, and plan a walk in a public park.

This is a runnable **MVP** — self-contained, no external services, no build step.

![Alt Text](./assets/waggle-swipe.png)

## Stack

- **Backend:** Node.js + Express
- **Storage:** a small JSON file (`data/db.json`) — zero native dependencies, so it runs
  anywhere Node does. Designed to be swapped for Postgres later (see `src/db.js`).
- **Auth:** bearer tokens + scrypt password hashing (built into Node).
- **Frontend:** buildless vanilla JS + CSS (`public/`). No bundler required.

## Run it

```bash
cd waggle
npm install
npm start
```

Then open **http://localhost:3000**.

The database is seeded automatically on first run with 10 demo dogs around London.

### Demo accounts

Any of these log in with password **`password123`**:

`maya@demo.waggle`, `tom@demo.waggle`, `priya@demo.waggle`, `leah@demo.waggle`,
`sam@demo.waggle`, `ava@demo.waggle`, `ines@demo.waggle` … (one per seed dog).

Or just **sign up** with your own email — add a dog, and start swiping. Several seed
owners are set to "like you back" automatically, so you'll get a match within a few swipes.

## Deploy

This is a Node server, so it needs a host that runs Node — **not** GitHub Pages
(Pages only serves static files and can't run the backend, API, auth, or datastore).

### Railway (recommended)

The repo is Railway-ready (`railway.json`, `/healthz` health check, `PORT` from env).

**Option A — from GitHub (easiest):**
1. Push this repo to GitHub.
2. In Railway: **New Project → Deploy from GitHub repo →** pick `waggle`.
3. Railway auto-detects Node, runs `npm install` + `npm start`, and assigns a public URL.

**Option B — Railway CLI:**
```bash
npm i -g @railway/cli
railway login
railway init
railway up
```

**Make data survive redeploys (important):** the JSON datastore writes to `./data`,
and Railway's filesystem is **ephemeral** — every redeploy/restart wipes accounts and
matches. To persist:
1. Add a **Volume** to the service, mounted at e.g. `/data`.
2. Set an env var `DATA_DIR=/data`.

The app reads `DATA_DIR` and stores `db.json` there. For anything beyond a demo, move
to PostgreSQL (see "shortcuts" below) — the JSON store is single-process only.

Other Node hosts (Render, Fly.io, a VPS) work the same way: `npm start`, set `PORT`
if required, mount durable storage for `./data` (or set `DATA_DIR`).

## What's implemented (the MVP core loop)

- Email/password **auth** (register, login, logout).
- **Owner profile** (name, city → approx location, bio, photo).
- **Dog profiles** — add / edit / delete, multiple dogs per owner.
- **Discovery deck** — swipe through nearby dogs (sorted by distance), like / pass.
  Keyboard: ← pass, → like.
- **Matching** — a mutual like creates a match (+ a celebration moment).
- **Chat** — in-app messaging per match (polls for new messages).
- **Walk scheduling** — propose a place + time, the other owner accepts / declines,
  mark completed / cancel. Proposals also drop into the chat.
- **Safety** — block & report from any chat; blocked users disappear from your deck
  and matches. Public-place guidance shown in the walk planner.

## Reset / reseed

```bash
npm run seed   # wipes seed users and re-adds the demo dogs
```

Delete `data/db.json` to wipe everything (accounts included).

## Project layout

```
waggle/
  server.js          Express app + all API routes
  src/
    db.js            JSON datastore
    auth.js          password hashing + token middleware
    seed.js          demo data
  public/
    index.html       app shell
    styles.css       styling
    app.js           the single-page frontend
  data/db.json        created at runtime
```

## Notable shortcuts (and how you'd productionise them)

This is a demo, so a few things are deliberately simple:

- **JSON file store** → move to PostgreSQL + PostGIS for real geo queries and concurrency.
- **Polling chat** → swap for WebSockets (Socket.IO) or a managed realtime service.
- **Photo URLs only** (no upload) → add S3/R2 upload + image moderation.
- **Self-declared location** via a city dropdown → real geolocation, coarsened for privacy.
- **"Auto like-back"** seed magic exists only to make the demo satisfying — remove it.
- No rate limiting, email verification, or push notifications yet.
