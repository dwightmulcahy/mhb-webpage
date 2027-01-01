# Monkey Head Brewing website

Node 22 server with no dependencies, packaged as a Docker image.

| URL | What |
|---|---|
| `/` and `/es` | Public site, English and Spanish, rendered on the server for search engines. The toggle in the nav switches between them. |
| `/board` | Full-screen chalkboard taplist for the taproom TV. Refreshes every 30 s; `?lang=es` for Spanish. |
| `/admin` | Staff editor with **Taplist**, **Events**, **Announcements**, **Beer · Cider · Cocktails**, **Where to Find**, **Merch**, **New Release**, **Mobile Tap**, **Follow Us** and **Visit & Contact** tabs, plus **Staff** (accounts + activity log). See *Staff accounts* below. |
| `/sitemap.xml`, `/robots.txt` | Generated automatically; submit the sitemap in Google Search Console. |

## Data (in `./data`, survives rebuilds)
- `taplist.json`: TapListBuilder format. Import/Export it from `/admin`.
- `events.json`: events. Past events are hidden automatically (Costa Rica time). The next one shows in the top banner.
- `announcements.json`: notices in the Announcements section under the hero (closures, specials, news). Each can have up to 6 pictures, a location (with a map button), a date/time, an emoji and a button; the section headings are editable. Each can be scheduled with optional "Show from" / "Show until" dates (Costa Rica time) or hidden with "Show on site"; the section disappears when nothing is current. Editable by owners and editors.
- `more.json`: the "More than beer" section (heading plus cards; each card has EN/ES text and a photo, the logo or the cocktail drawing).
- `places.json`: the "Where to Find Us" list.
- `merch.json`: merchandise items.
- `releases.json`: the NEW BEER RELEASE highlight (the first one marked "Show on site").
- `mobiletap.json`: the Mobile Tap "van in the shop" popup (on/off, which message or random, WhatsApp number and pre-filled text, editable funny messages).
- `info.json`: opening hours (one row per day; split hours allowed), address, phone, WhatsApp, map link and coordinates. Feeds the Visit section, footer, hero and Google's business details.
- `social.json`: "Follow us" links in the footer (also sent to Google as the brewery's profiles).
- `uploads/`: images uploaded from `/admin`. Once a day, uploads no longer used anywhere and older than 7 days (`ORPHAN_GRACE_DAYS`) move to `uploads-trash/`, and files in the trash are deleted after 30 days (`TRASH_KEEP_DAYS`). To bring one back, move it back to `uploads/`.

To reset to the seed data, delete the matching file and restart the container.

Each save keeps the previous version as `<file>.bak`. If a file ever becomes unreadable, the server sets it aside as `<file>.corrupt-<time>`, restores the `.bak` (or the seed if there's no `.bak`), and logs an `ERROR`, so the site stays up.

## History, undo and backups
- **Undo a bad save**: in `/admin`, **⟲ History** (bottom bar) lists the last 50 saved versions of the current tab (`HISTORY_KEEP`). **Load** puts that version in the editor; **Save & publish** restores it, **Revert** cancels. Versions live in `data/history/<list>/`.
- **Download a backup**: **Backup** in the admin nav downloads every list as one JSON file (`/api/backup`).
- **Full backups** (including uploaded images): back up the whole `./data` folder, for example a nightly QNAP **Hybrid Backup Sync** job to another disk or the cloud. To restore, stop the container, put the folder back, and start it again.

## Staff accounts
- `ADMIN_PASSWORD` is the built-in **admin** owner account: leave **Name** blank (or type `admin`) when logging in.
- In `/admin` → **Staff**, owners add named accounts: **owner** (everything) or **editor** (lists only; can't manage accounts or see activity). Passwords are stored as scrypt hashes in `data/users.json`.
- Logging in gives a session token (the password isn't sent again). Sessions end after 12 h idle or 7 days (`SESSION_IDLE_HOURS`, `SESSION_MAX_DAYS`), on **Log out**, or when an owner changes that person's role or password or removes them.
- **Recent activity** (owners) lists logins, failed logins, saves (with what changed), uploads and account changes, with the user and IP. It's stored in `data/audit.log`, and each entry also goes to `docker logs`.

## Settings
- `ADMIN_PASSWORD`: password of the built-in `admin` owner. Needed until at least one owner account exists.
- `SECURITY_CONTACT`: contact URI in `/.well-known/security.txt` (`mailto:`, `https:` or `tel:`). Defaults to the brewery phone.
- `TRUSTED_PROXIES`: IPs/CIDRs allowed to set `CF-Connecting-IP` / `X-Forwarded-For` (default: loopback and private networks, i.e. cloudflared or the NAS proxy). `*` trusts everyone.
- `SITE_URL`: your public address, e.g. `https://monkeyheadbrewing.com`. Used for canonical links, the sitemap and social previews. If unset, the request's host is used.

## Run locally
No install step: Node 22+ and no dependencies.
```sh
ADMIN_PASSWORD=dev node server.js        # http://localhost:8080, data in ./data (seeded on first run)
```
Optional env: `PORT`, `DATA_DIR`, `SITE_URL`, `SECURITY_CONTACT`. Delete `./data` to start over from `seed/`.

## Tests
```sh
npm run check      # lint (syntax, CSP-safe HTML, valid JSON) + tests; no npm install needed
```
CI runs the same on every push and PR, then builds the Docker image and smoke-tests it.

## Deploy on QNAP
```sh
cp .env.example .env   # set ADMIN_PASSWORD
echo "$GHCR_PAT" | docker login ghcr.io -u dwightmulcahy --password-stdin   # once; classic PAT with read:packages
docker compose pull && docker compose up -d
```

Release images are published to `ghcr.io/dwightmulcahy/mhb-webpage` (`linux/amd64`, `linux/arm64`) by `.github/workflows/docker-release.yml` on every `v*.*.*` tag. Tags: `X.Y.Z`, `X.Y`, `X`, `latest`, `sha-<short>`. Pin a version with `MHB_TAG=1.2.3` in `.env`. To build locally instead: `docker compose up -d --build`.

### Nightly log report (optional)
[logwatch](https://github.com/dwightmulcahy/logwatch) reads `docker logs mhb-web` (the server writes one JSON line per request in its format) and emails a nightly report: errors, uptime gaps, probes, users vs. bots.
```sh
docker compose -f docker-compose.yml -f docker-compose.logwatch.yml up -d
```
Put its secrets in `/share/Data/config/logwatch/.env` (or set `LOGWATCH_ENV_FILE`). For a test email, run once with `LOGWATCH_RUN_ON_START=1`.

The version, commit and build date show next to **Staff Admin** in `/admin` (also at `/api/version`). Release images get them automatically; local builds show "dev build" unless you pass them:
```sh
docker build --build-arg APP_VERSION=$(git describe --tags --always) \
  --build-arg GIT_SHA=$(git rev-parse HEAD) --build-arg BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ) -t mhb-web .
```

## Security
See [SECURITY.md](SECURITY.md). Release history: [CHANGELOG.md](CHANGELOG.md).

## License
All rights reserved. See [LICENSE](LICENSE).
