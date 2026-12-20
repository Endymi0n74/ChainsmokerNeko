# ChainsmokerNeko 🚬🐱

[![Push (CI)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml/badge.svg)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml)
![Release](https://img.shields.io/github/v/release/Endymi0n74/ChainsmokerNeko?display_name=tag)
![Downloads](https://img.shields.io/github/downloads/Endymi0n74/ChainsmokerNeko/latest/total)
![License](https://img.shields.io/github/license/Endymi0n74/ChainsmokerNeko)

An autonomous fork of [HaruNeko](https://github.com/manga-download/haruneko) (formerly
HakuNeko): a desktop downloader for manga, anime and novels.

The **`3.0.x`** product line lives on the `chainsmoker` branch; `master` stays a pristine
mirror of upstream. CI builds the Windows and Linux bundles on every tag, and an installed
app updates itself from the releases. Since 3.0.55, a Windows Rust/Tauri variant is published
in parallel with the Electron packages; it is now the only evolution target, while the
Electron packages stay published as-is.

> **Status**: feature-complete and paused. The latest release is **3.0.56**.

🇫🇷 [Français](README.md) · 🇬🇧 English

## 📥 Download

👉 **[Latest release](https://github.com/Endymi0n74/ChainsmokerNeko/releases/latest)**

**3.0.56** is the latest published release.

| Platform | Packages | Status |
|---|---|---|
| Windows 10/11 x64 · ia32 · arm64 | portable `.zip` or `setup.exe` (NSIS) | portable x64 zip validated in real use (3.0.52) and checked on a profile copy (3.0.54, 3.0.55); others untested |
| Windows 10/11 x64 · Rust/Tauri variant | portable `ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip` | variant published in parallel, now the only evolution target; 3.0.56 zip checked in a sandbox (startup, separate profile, no migration); automatic update from 3.0.56 |
| Linux x64 | `.AppImage`, `.deb` (amd64) | untested |

3.0.56 ships nine artifacts: the eight usual Electron packages and a portable zip for the
Rust/Tauri variant (`ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip`, Tauri 2 and WebView2,
`ChainsmokerNeko-Rust.exe` with the `web/` folder next to it). The Rust variant now has the
automatic update: it asks the latest GitHub release (at most one query per hour), downloads
the new zip, replaces its files and restarts. Note for the Rust zip 3.0.55 → 3.0.56: 3.0.55
does not have the updater yet, so download 3.0.56 once by hand; later updates to 3.0.57 and
above happen inside the app. The Rust variant keeps a separate profile
(`%APPDATA%\ChainsmokerNeko-Rust`) and does not migrate Electron data; its portable mode
depends on a build feature (`--features portable`) and the `web/index.html` folder is checked
before the profile is created. On the Electron side, the arguments of the updater relaunch
script are always quoted (an argument containing `&` or `|` no longer breaks the relaunch);
the automatic restart after the built-in update stays the one fixed in 3.0.55. The Rust/Tauri
variant is now the only evolution target; the Electron variant is frozen and its packages stay
published as-is. The portable Electron x64 zip was checked on a
copy of the real profile in 3.0.54 and 3.0.55 and validated in real use in 3.0.52 (formerly
3.0.49): the `setup.exe`, the other Windows builds and Linux are produced by CI but have not
been exercised — Linux artifacts carry `.untested` in their file names.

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

Node.js 24 is required.

```bash
npm ci
npm run build:web
npm run build --workspace=app/electron
./node_modules/electron/dist/electron.exe ./app/electron/build
```

Other useful commands:

```bash
npm run check        # manifest versions + typecheck/lint for every workspace
npm test             # unit suites (web, Electron, NW)
npm run test:e2e     # end-to-end flows
npm run bundle:x64   # local Windows x64 bundle
```

## 📚 Documentation

- [CHANGELOG.en.md](CHANGELOG.en.md) · [CHANGELOG.md](CHANGELOG.md) — release notes
  (every published version must be documented in both logs).
- [SYNC.md](SYNC.md) — branch policy and upstream merge procedure.
- [ROADMAP.md](ROADMAP.md) — scope and vision.
- [app/rust/README.md](app/rust/README.md) — Rust/Tauri variant (Windows, the only evolution target).
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md).

## 📄 License

[Unlicense](UNLICENSE) — public domain.

---

*Built with vibe coding using [Codebuff](https://codebuff.com).*
