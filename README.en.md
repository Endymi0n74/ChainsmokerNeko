# ChainsmokerNeko 🚬🐱

[![Push (CI)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml/badge.svg)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml)
![Release](https://img.shields.io/github/v/release/Endymi0n74/ChainsmokerNeko?display_name=tag)
![Downloads](https://img.shields.io/github/downloads/Endymi0n74/ChainsmokerNeko/latest/total)
![License](https://img.shields.io/github/license/Endymi0n74/ChainsmokerNeko)

An autonomous fork of [HaruNeko](https://github.com/manga-download/haruneko) (formerly
HakuNeko): a desktop downloader for manga, anime and novels.

The **`3.0.x`** product line lives on the `chainsmoker` branch; `master` stays a pristine
mirror of upstream. A Windows Rust/Tauri variant has been published since 3.0.55; it is now
the only evolution target and the only published variant. CI no longer builds the Electron
packages: the `bundles-windows` and `bundles-linux` jobs were removed and upcoming releases
contain only the Rust/Tauri zip (3.0.56 remains the last release with Electron packages). The
installed Rust/Tauri zip updates itself from the releases.

> **Status**: feature-complete and paused. The latest release is **3.0.62**.

🇫🇷 [Français](README.md) · 🇬🇧 English

## 📥 Download

👉 **[Latest release](https://github.com/Endymi0n74/ChainsmokerNeko/releases/latest)**

**3.0.62** is the latest published release.

| Platform | Package | Status |
|---|---|---|
| Windows 10/11 x64 · Rust/Tauri variant | portable `ChainsmokerNeko-Rust-v3.0.62-win32-x64.zip` | only evolution target and only variant published; automatic update inside the app from 3.0.56 |

The Electron packages for Windows and Linux are no longer built or published: 3.0.56
remains available with its nine artifacts (the eight Electron packages and the Rust zip) and
Electron installations stay on 3.0.56, since their automatic updater no longer has an
Electron archive to download in upcoming releases.

The Rust/Tauri variant (`ChainsmokerNeko-Rust-v3.0.62-win32-x64.zip`, Tauri 2 and WebView2,
`ChainsmokerNeko-Rust.exe` with the `web/` folder next to it) has the automatic update: it
asks the latest GitHub release (at most one query per hour), downloads the new zip, replaces
its files and restarts. Updates from 3.0.56 happen inside the app; only 3.0.55, which does
not have the updater yet, needs a one-time manual download. The Rust variant keeps a separate
profile (`%APPDATA%\ChainsmokerNeko-Rust`)
and does not migrate Electron data; its portable mode depends on a build feature
(`--features portable`) and the `web/index.html` folder is checked before the profile is
created. The Rust variant's **FRAnime** page resolves the `uqload`, `filemoon`, `sendvid` and
`vidmoly` players and downloads videos with the `ffmpeg.exe` bundled in the zip. When a player exposes several variants (1080p, 720p, 480p, etc.), the page offers a quality choice with the estimated size. The download folder can be chosen in the page (“Choisir le dossier…”, remembered in the profile) and saved videos can be played inside the app (Lire button, built-in player).

macOS is no longer distributed: the x64 and arm64 DMGs have not been built since 3.0.49.

## 📸 Screenshots

![Home](docs/screenshots/home.png)
![Plugins](docs/screenshots/plugins.png)
![Settings](docs/screenshots/settings-general.png)

> Screenshots are regenerated with `node scripts/take-screenshots.mjs` (launches the
> Electron app against a local `vite preview` server).

## ✨ What this fork adds

- **Cloudflare suite** (the differentiator): window shown only when a challenge widget
  is actually rendered, reload poller for "managed" challenges, `cf_clearance` persisted
  across restarts, cookie import from Chrome/Edge (v10/v20 decryption + DPAPI), and a
  "Clear Cloudflare cache" button in the settings.
- **One site window everywhere**: play, title, chapters, bookmarks, pasted links and globe
  buttons open or reuse the site window. A page whose challenge was just validated is no
  longer reloaded, and a single dialog guides the validation.
- **Add a bookmark with Ctrl+V**: outside a text field, pasting the URL of a supported
  work adds it to the bookmarks in both Classic and FluentCore, without duplicates; sites
  that require validation go through their window and the dedicated modal.
- **Live bookmarks and fluid lists**: the unread badge follows chapter updates, and long
  lists render only the visible rows at their measured height.
- **Connectors kept alive after upstream drops them**: CrunchyScan, YaoiScanFR,
  HentaiScantrad, MangaDrama (account, coin price, purchased chapters) and
  MangaFire / Comix.
- **Downloads**: PDF / CBZ / omnibus exports, download timeouts (15 s stall, task
  watchdog), progress shown as soon as a task starts.
- **Reliable Windows startup**: the local server listens on the preferred port `127.0.0.1:64211`,
  with automatic fallback `64211–64226` then a system port when that port is busy. The old
  origins `127.0.0.1:64210` and `127.0.0.1:39876` are migrated automatically on first start.
- **Bilingual releases**: `CHANGELOG.md` / `CHANGELOG.en.md`, versions kept aligned
  across the manifests (including the generated Electron manifest and the Rust/Tauri manifests) and enforced by CI.

## 🔧 Development

Node.js 24 is required. The web frontend is shared; the published variant is Rust/Tauri
(`app/rust/README.md`, script `app/rust/run.ps1`).

```bash
npm ci
npm run build:web
npm run build --workspace=app/electron   # also prepares app/electron/build/web (development only; bundles-rust uses the web-build artifact)
./node_modules/electron/dist/electron.exe ./app/electron/build   # frozen Electron variant, development only
```

Other useful commands:

```bash
npm run check        # manifest versions + typecheck/lint for every workspace
npm test             # unit suites (web, Electron, NW)
npm run test:e2e     # end-to-end flows
npm run bundle:x64   # local Electron Windows x64 bundle (development)
```

## 📚 Documentation

- [CHANGELOG.en.md](CHANGELOG.en.md) · [CHANGELOG.md](CHANGELOG.md) — release notes
  (every published version must be documented in both logs).
- [SYNC.md](SYNC.md) — branch policy and upstream merge procedure.
- [ROADMAP.md](ROADMAP.md) — scope and vision.
- [app/rust/README.md](app/rust/README.md) — Rust/Tauri variant (Windows, the only published variant).
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md).

## 📄 License

[Unlicense](UNLICENSE) — public domain.

---

*Built with vibe coding using [Codebuff](https://codebuff.com).*
