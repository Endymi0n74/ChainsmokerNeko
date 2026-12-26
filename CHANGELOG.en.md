# Changelog

All notable changes to **ChainsmokerNeko** are documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

🇫🇷 [Version française](CHANGELOG.md) · 🇬🇧 English

## [3.0.62] - 2026-12-26

### Added

- **MangaFire**: API keys are read directly from the website (window preload capturing the `vrf`
  prefix, the HMAC signing key and the AES-GCM decryption key); the stored keys remain as a
  fallback when reading fails. Multi-page volumes are added to the chapter list.

### Fixed

- **BloatGuard**: blocked ad domain list synchronized with the official haruneko repository (new
  domains and one pattern fix).
- **FRAnime download queue**: the queue is now saved in the Rust profile
  (`<profile>/franime-queue.json`, channels `Ffmpeg::LoadQueue` and `Ffmpeg::SaveQueue`) instead of
  the bundled browser `localStorage`, so it survives a local port change. An existing queue still
  in `localStorage` is migrated into the profile on first load; writes are serialized and atomic
  (`franime-queue.json.tmp` then rename), and a missing, corrupted or oversized queue is ignored
  cleanly.

## [3.0.60] - 2026-12-26

### Fixed

- **MangaFire**: updated the HMAC signing key, the AES-GCM decryption key and the `vrf` token
  prefix (`ihs`), which caused a `403 key_retired` refusal from the v2 API. The protocol and the
  e2e test (`Gun Clover`, chapter 60) stay unchanged.

## [3.0.59] - 2026-12-25

### Fixed

- **MangaFire**: updated the HMAC signing key, the AES-GCM decryption key and the `vrf` token
  prefix (`hc2`), which caused a `403 key_retired` refusal from the v2 API. The protocol and the
  e2e test (`Gun Clover`, chapter 60) stay unchanged.

## [3.0.58] - 2026-12-22

### Fixed

- **MangaFire**: updated the HMAC signing key, the AES-GCM decryption key and the `vrf` token
  prefix (`c73`), which caused a `403 key_retired` refusal from the v2 API; the e2e test now
  follows the current title (`Gun Clover`) and the v2 identifiers of chapter 60.

## [3.0.57] - 2026-12-20

### Added

- **FRAnime (phase 1, Rust/Tauri variant)**: new `/franime` page (sidenav entry and home tile) to
  browse the FRAnime catalog, search for an anime, pick season, episode, language (VF/VO) and
  supported player, resolve the stream and download it.
  - **API resolution** (`web/src/engine/franime/`): catalog cached for 15 minutes, requests with
    FRAnime `Origin`/`Referer` (forwarded through the Rust variant's `X-FetchAPI-*` headers),
    serialized calls at least 1.5 s apart, exponential retries on HTTP 429 and decoding of the
    `watch2` parameters (base64url, then hex, then single-byte XOR; decoy parameters ignored).
  - **Extractors**: `uqload` (unpack the JS packer then read the HLS URL, without rebuilding it
    from the embed code), `sendvid` (normalize `/embed/embed/<id>` and read the signed CDN MP4),
    `filemoon` (ECDSA P-256 device attestation with WebCrypto, `gr`/`wr` proof of work, captcha
    token and AES-256-GCM playback decryption with key `key_parts[version]` +
    `key_parts[31 - version]`) and `vidmoly` (`vidmoly.live` and `ansembed.net` embed pages only;
    reads the `master.m3u8` stream hosted on a strict subdomain of `vmptp.online` over HTTPS;
    look-alike hosts, bare domain, credentials, custom port and paths other than `master.m3u8`
    are rejected). Unsupported players (sibnet, which returns 403) are shown as unsupported.
  - **Bundled ffmpeg**: FFmpeg 6.0 essentials binary (GPL v3, `ffmpeg.exe` +
    `FFMPEG-LISEZMOI.txt` notice) downloaded at packaging time from a pinned URL and verified with
    SHA-256 (`--prepare-ffmpeg`, `--ffmpeg` or `CHAINSMOKERNEKO_FFMPEG` for a local binary). IPC
    channels `Ffmpeg::Check`, `Ffmpeg::Download`, `Ffmpeg::Cancel`, `Ffmpeg::OpenFolder`, events
    `Ffmpeg::Progress` and `Ffmpeg::Completed`; ffmpeg runs without a console window with `-c copy`, progress
    (`total_size`, `out_time_us`, `speed`) is shown, cancelling stops the process and removes the
    partial file. The download remains visible and cancellable when navigating away or picking
    another episode, and a second download to the same output file is refused. Videos are saved
    under
    `%USERPROFILE%\Downloads\ChainsmokerNeko\FRAnime\<title>\Saison N` (`CHAINSMOKERNEKO_DOWNLOAD_DIR`
    override); folders and file names are sanitized against path traversal and reserved Windows
    names. ffmpeg is looked up in `CHAINSMOKERNEKO_FFMPEG`, next to the executable, in
    `.tmp/ffmpeg` for development, then in `PATH`.
  - **Download queue**: “Ajouter la saison à la file” (every episode of the season, selected
    language or VF, first supported player, episodes without a supported player skipped with a
    message) and “Ajouter à la file” on a resolved stream; sequential processing, statuses
    (queued, resolving, downloading, done, cancelled, failed), progress, cancel, remove, retry and
    “Vider les terminés”. The state is kept in `localStorage` (`chainsmokerneko.franime.queue.v1`)
    and restored at startup: unfinished items are queued again and their stream is resolved again,
    finished items keep their status. `Ffmpeg::OpenFolder` opens the download folder (or the folder
    of a finished item) in Explorer; on exit, running downloads are stopped and their partial
    files removed.
- **FRAnime quality selection**: when a player exposes several variants (HLS `master.m3u8` or
  multiple filemoon sources), the `/franime` page lists the available qualities (`1080p`,
  `720p`, `480p`, etc.) with their estimated size (variant playlist duration × bandwidth,
  prefixed with `≈`) and passes the chosen variant to ffmpeg; the chosen quality is kept in the
  queue (initial resolution and fresh-URL retry), reused by “Ajouter la saison à la file” when a
  stream is resolved and added to the file name (`S01E01 - VF - uqload - 720p.mp4`). Variants
  without a known size stay selectable.
- **FRAnime download folder and built-in player**: “Choisir le dossier…” button in the
  `/franime` page header opens the native Windows folder picker (`IFileOpenDialog`, IPC channel
  `Ffmpeg::ChooseFolder`); the chosen folder is stored in the profile (`download-folder.txt`),
  takes precedence over `CHAINSMOKERNEKO_DOWNLOAD_DIR`, and is restored on restart. Saved videos
  are listed in the page’s “Vidéos enregistrées” section (`Ffmpeg::ListMedia` channel: `.mp4`
  files under `<folder>/FRAnime` and entries from `<profile>/media-library.txt`, filled at the
  end of a download), even after “Vider les terminés” or a restart. “Lire” (in the queue or in
  the list) opens a built-in player (WebView2 native `<video>`, no extra library) served by the
  local server (`GET /franime/media?path=…`, HTTP stream with `Range`/206, same-origin requests
  only); only `.mp4` files under `<folder>/FRAnime` or recorded in `<profile>/media-library.txt`
  can be played (403 otherwise). “Fermer” or Escape closes the player and restores focus;
  “Ouvrir le dossier” on a finished item still works after the download folder changes.

### Changed

- **More reliable FRAnime downloads**: an existing file is not overwritten — ffmpeg runs with
  `-n`, writes to a partial file, then the final move atomically refuses to replace an existing
  destination (`MoveFileExW` without replace); when the requested name already exists (or was
  just taken), the file is published as `name (1).mp4`, `name (2).mp4`, and so on; when the
  stream fails (expired signed URL, disconnection), FRAnime resolution runs again once with a
  fresh URL (2 attempts in total; a retry status is shown and cancelling stays possible while
  resolving); a second download to the same requested file is still refused while a job is
  running.
- **Releases limited to the Rust/Tauri zip**: the `bundles-windows` and `bundles-linux` CI jobs
  (Windows and Linux Electron packages) have been removed from `.github/workflows/push-ci.yml`;
  the `ci` job no longer builds the Electron application (only the web frontend is built and
  uploaded as the `web-build` artifact consumed by `bundles-rust`); `release` now waits only for
  `bundles-rust`, downloads only the `rust-bundles` artifact and checks that it contains only
  `ChainsmokerNeko-Rust-v<tag>-win32-x64.zip` before publishing. Upcoming releases therefore
  publish only this zip (3.0.56 remains the last release with the nine artifacts; Electron
  installations stay on 3.0.56, since their automatic updater no longer has an Electron archive
  to download). README FR/EN, `app/rust/README.md`, the development guide and the release rule in
  `AGENTS.md` updated.

## [3.0.56] - 2026-12-19

### Added

- **Automatic update for the Rust/Tauri variant**: `AppUpdate::Check` asks the latest GitHub
  release of `Endymi0n74/ChainsmokerNeko` (at most one query per hour; the outcome, failures
  included, is cached) and offers the installation when a newer version exists.
  `AppUpdate::DownloadAndInstall` downloads `ChainsmokerNeko-Rust-v<version>-win32-x64.zip` with
  native Windows tools (`curl.exe`, `tar.exe` extraction with a PowerShell fallback), checks the
  content (`ChainsmokerNeko-Rust.exe`, `web/index.html`), replaces the files of the executable
  folder with a batch script written outside the removed temporary folder (exclusive creation,
  paths passed through environment variables for folders with accents or `%`, retries while the
  old executable is locked, original arguments quoted, self-deletion), then restarts the app.
  The `%APPDATA%\ChainsmokerNeko-Rust` profile is kept; only portable builds install an update.
  If the download or extraction fails, an error message (`Error: …`) is shown in the app, which
  stays open; if the file copy still fails after 20 attempts, the old version restarts and the
  detail is written to `%TEMP%\chainsmokerneko-rust-update-<version>.log`.
- **Note for the Rust zip 3.0.55 → 3.0.56**: 3.0.55 does not have the updater yet; download
  3.0.56 once by hand (extract the new zip). Later updates to 3.0.57 and above happen
  automatically from the app.

### Fixed

- **Rust variant: explicit portable mode and sturdier startup**: the portable layout (`web/`
  next to the executable, `%APPDATA%\ChainsmokerNeko-Rust` profile) now depends on a build
  feature (`--features portable`, used by CI and the published zip) instead of the mere presence
  of the `web` folder. `web/index.html` is checked before the WebView2 folders are created;
  when it is missing, the startup error is written to the profile's `diagnostics.log`, with no
  WebView2 folder created. The mode (`portable` or `development`) is recorded in the startup log.
- **Rust packaging**: the executable in the zip must carry a portable build marker; the
  packaging script checks the zip content (`ChainsmokerNeko-Rust.exe`, `web/index.html`,
  `LISEZMOI.txt`) and its size, and removes its temporary staging folder. Tauri identifier
  `com.chainsmokerneko.rust`.
- **Electron update: arguments always quoted**: in the batch relaunch script, an argument
  without whitespace containing `&`, `|`, `<`, `>` or `^` (for example `--foo=a&b`) could be
  read as an operator by `cmd.exe` and break the relaunch; every argument is now wrapped in
  double quotes (like in the Rust variant), while `%` signs stay doubled.

## [3.0.55] - 2026-12-19

### Fixed

- **Restart after the built-in update**: the Windows update script deleted its own temporary folder,
  and therefore the running `.bat` file, before the relaunch command; `cmd.exe` then stopped with
  "The specified path could not be found" and the updated application did not restart. The script
  is now written at the root of the temp folder, outside the removed folder, and relaunches the
  application with its original arguments (for example `--user-data-dir`) before deleting itself.
  The POSIX script follows the same rule. Percent signs in paths and arguments are escaped for
  `cmd.exe`; the script deletes itself without an error (`(goto) 2>nul & del "%~f0"`) and is
  created exclusively.
- **Note for 3.0.54 → 3.0.55**: this specific update is started by the old script still present in
  3.0.54, so the application does not restart by itself that one time and must be reopened by hand.
  Later updates restart automatically.

### Added

- **Rust/Tauri variant published in parallel (Windows x64)**: the `bundles-rust` CI job builds the
  Tauri 2 + WebView2 variant and the release now includes a portable zip
  `ChainsmokerNeko-Rust-v3.0.55-win32-x64.zip` (`ChainsmokerNeko-Rust.exe`, a `web/` folder next
  to it, `LISEZMOI.txt`) in addition to the eight Electron packages. The standalone executable
  serves the adjacent `web/` folder and stores its profile in `%APPDATA%\ChainsmokerNeko-Rust`,
  separate from Electron, with no Electron profile migration and no automatic update (manual
  download for each version). Both variants are maintained in parallel for a few versions;
  `bump-version.mjs` and `check:versions` also cover the Rust manifests.

## [3.0.54] - 2026-12-19

### Fixed

- **MangaFire: migration to API v2**: the connector now uses `/api/v2/titles` (catalogue and
  keyword search), `/api/v2/titles/{hid}`, `/api/v2/titles/{hid}/chapters` (paginated) and
  `/api/v2/chapters/{id}`, with a signed `vrf` token and encrypted responses (`x-enc: 1`). A
  moved title is found by search (slug or title). A JSON 403 refusal from the API (retired key,
  for example `key_retired`) shows an explicit
  `MangaFire site API refused the request (HTTP 403)` error instead of opening a Cloudflare
  challenge window; a real Cloudflare challenge (`CF-Mitigated: challenge` or a challenge page)
  still goes through challenge recovery.
- **MangaFox: access to adult-rated works**: the connector sets the `isAdult` cookie with
  `cookieStore.set` instead of `cookie.set`, which recent browsers removed; chapter lists no
  longer stay empty for these titles.
- **Website windows: confirmed opening without a native handle**: when the engine returns no
  handle (WebView2 with an isolated website environment), the front end checks with the main
  process that the window was opened before reporting it as opened or failed.

### Added

- **`FetchRaw`**: raw native request without validation or challenge recovery, for JSON APIs
  that return their own error body (used by MangaFire); with associated MangaFire tests (JSON
  403 refusal, real Cloudflare challenge, other API errors).
- **Local Rust/Tauri prototype (`app/rust`)**: Windows validation variant (Tauri 2 and WebView2) that
  serves the existing web front end, with `run.ps1` to build, run and test; it is not included in the
  release packages.

## [3.0.53] - 2026-12-15

### Fixed

- **Automatic migration of local data to the new origin**: IndexedDB and `localStorage` are scoped
  per origin, including the port; changing the local port therefore hid existing bookmarks,
  settings, media lists, flags and reading positions. On the first start on the new origin, the
  application reads the old origins `http://127.0.0.1:64210` (up to 3.0.51) and
  `http://127.0.0.1:39876` (3.0.52) in an internal window without binding their ports (it works
  even when Acronis holds 64210). Data already on the new origin wins; for a missing record, the
  newest source wins (3.0.52 before 3.0.51). Settings scopes are merged key by key and
  `reading-position` entry by entry. The migration is remembered per target origin so it does
  not run again. Data on the old origins is kept. The download folder must be selected again
  once, because its permission is tied to the old origin.

### Changed

- **Preferred local port 64211**: the preferred local server port becomes `127.0.0.1:64211`
  (instead of `39876`) to keep the local origin used by the 3.0.51 fallback. If 64211 is busy
  at launch, the application tries the next ports 64211–64226 then a system port, without
  startup failure; the local origin then changes for that launch.

## [3.0.52] - 2026-12-15

### Fixed

- **Durable coexistence with Acronis**: the local server used `127.0.0.1:64210`, a port inside the
  Windows dynamic range (49152–65535). Acronis (`mms_mini.exe`) reserves ephemeral ports there and
  had taken 64210 after the update, forcing the application onto 64211. The preferred port is now
  `39876`, below the dynamic range: the application keeps the same local origin on every start,
  whether Acronis runs or not, and keeps the automatic fallback `39876–39891` then a system port
  when that port is busy.

## [3.0.51] - 2026-12-15

### Fixed

- **Startup blocked when port 64210 is busy**: on Windows, binding the local server to
  `127.0.0.1:64210` fails with `EACCES` (not `EADDRINUSE`) when another program already bound the
  port on `0.0.0.0` or reserved it. Startup stopped before the window opened. The server now tries
  the next port in the 64210–64225 range, then a free port assigned by the system.

## [3.0.50] - 2026-12-06

### Added

- **Add a bookmark with Ctrl+V**: outside a text field, pasting the URL of a supported work adds it
  directly to the bookmarks, without duplicates and without replacing the current selection, in both
  the Classic and FluentCore interfaces. Classic updates the row star and the Bookmarks view;
  FluentCore shows a success, information or error notification and updates the bookmark list. In a
  text field or an open modal, Ctrl+V keeps its native behavior and adds nothing. In Classic, sites
  requiring a challenge window use the same validation modal.

### Fixed

- **Pasting exactly the same secondary URL again focuses its window**: a window opened for a pasted
  link which is not the site's main page is now remembered by site and URL. Pasting the same link
  again brings it to the front instead of opening another one; the validated site window remains
  untouched, and a closed secondary window is replaced. After a renderer reload, the exact window is
  recovered through IPC.

### Validation

- Dedicated secondary-registry test: **19/19** site-window tests, including repeated paste, primary
  window preservation, exact recovery after a reload and replacement after closing.
- Clipboard tests: **12/12** shared helpers; real e2e **Classic 9/9** and **FluentCore 7/7**
  (Ctrl+V → bookmark, success/info/error notification, rejected duplicate, reported unsupported URL,
  native search-field paste, ignored dialog, paste outside the focus trap of an open modal and a
  deterministic challenge window → validation → bookmark path, without network access).
- Web unit **2537 passed** (5 skipped, 1 todo), Electron **62/62**;
  `npm run check --workspace=web`, `npm run check --workspace=app/electron` and `check:versions` green.

## [3.0.49] - 2026-12-05

### Fixed

- **A validated challenge click is kept even if the challenge widget stays displayed**: a
  `cf_clearance` rotation on a site declaring it conclusive lifts the probe silence, the proof is taken
  on the next round and navigation resumes. The permanent "validated widget stays displayed" scenario
  fails without this rule.
- **The website window is reused per site**: play, title, "Browse Chapters", bookmark tiles and globe
  buttons (classic and fluent) no longer reload a page whose challenge was just validated. The window is
  found again by origin after a renderer reload; a different pasted link opens a separate window without
  touching the validated one.
- **All site accesses go through its window and a single modal**: a pasted link and the whole media row
  now follow the same path as play and title; the validation button reads "J'ai validé le défi"
  ("I have validated the challenge") and a reused window is distinguished from an opening or a blocked
  pop-up.
- **The unread bookmark badge is reactive**: bookmarks report their chapter changes, flag and chapter
  notifications are coalesced, and replacing the origin with the catalogue no longer clears the already
  read chapters of a stand-in origin.
- **The MangaMoins icon is embedded again**: the WebP is re-encoded below 4 KB (112×112, 3,930 bytes),
  so Vite inlines it as `data:image/webp` instead of emitting an asset URL that broke the icon test.

### Changed

- **The media list is virtualized**: only visible rows are rendered, the real row height (22.39 px) is
  measured instead of assumed, and scrolling stays contiguous without jumps.
- **macOS is no longer distributed**: the `bundles-macos` job is removed; a release publishes eight
  Windows and Linux artifacts (3 zips, 3 NSIS installers, AppImage, `.deb`). DMGs from earlier releases
  remain available.

### Validation

- Full unit suites: web **2522 passed** (5 skipped, 1 todo), Electron **60/60**; e2e **855/855**.
- `npm run check --workspace=web`: tsc, ESLint, svelte-check, vue-tsc and coding rules green.
- Targeted `changelog_test.ts` + `BumpVersion_test.ts`: **23/23 passed**.
- Windows x64 **3.0.49** bundle built locally for human validation before publication.

## [3.0.48] - 2026-12-04

### Fixed

- **The content probe stays silent as long as a challenge widget is actually displayed**: it used to
  rely on a 20 s grace on the document age; past it, the probe replayed the protected request, which
  created a new challenge instance on Cloudflare's side and invalidated the click in progress - "I
  validate and it comes back" whenever the validation took longer than 20 s. The probe is now muted for
  as long as a control is rendered (`hasRealWidget`, the very observation which already vetoes the
  stalled-challenge reload), and an accelerator (a `cf_clearance` rotation, a site declaring itself
  done) can no longer defer a proof under a displayed widget. The 20 s grace now only covers
  interstitials **without** a widget; the proof resumes as soon as the control disappears, or the window
  leaves the interstitial.
- **The trace names why a round stayed silent**: `proof=skipped:widget` (a control is displayed),
  `proof=skipped:deferred` (an accelerator asked for the proof, the click's document gets one round) and
  `proof=skipped:grace` (nothing clickable, document younger than the grace), instead of the bare
  `skipped` which could not tell a silence from a probe without an answer.
- **The UA no longer announces the application or Electron**: Chromium sent
  `ChainsmokerNeko/<version>` and `Electron/<version>`, two tokens no browser sends and which
  Cloudflare's bot management scores. Both are stripped (`StripProductTokens`), the rest of the UA is
  untouched and a manifest `user-agent` still wins.
- **The challenge journey is diagnosable afterwards**: the `[JapScan]` / `[KUMO]` lines of the
  application renderer and of the challenge windows only lived in the DevTools console and vanished with
  the window. They are written to `userData/diagnostics.log` (source `App` or `Window:<id>`), together
  with the build version at startup (`[startup] ChainsmokerNeko <version>`) and a line stating that the
  capture is armed.
- **A `cf_clearance` obtained in a challenge window survives a restart**: the cookie is reissued with a
  30 day expiration (only it is touched) instead of staying a session cookie, which made the next launch
  meet the same challenge.

### Validation

- New permanent scenario (`FetchProviderCommon` suite): interstitial, widget displayed, **no** request
  replayed during the whole display (`proof=skipped:widget` from the first to the last round), click
  after 26 s (past the grace), the site accepts, the end of the challenge is detected by the poller
  (`poll#N resolved:`) and the real content is fetched. It fails on `poll#4` as soon as the probe rule
  is removed.
- Local bench `test/cf-simulation.mjs` (now versioned), run in the real Electron renderer with a 25 s
  click: the titles list comes back, no challenge served again after the click, no stale instance.
- `FetchProviderCommon_test.ts` **75 passed**, Electron suite **57 passed**, `tsc --noEmit` and ESLint
  clean; web and Electron bundles rebuilt with the rule checked in the minified JS.
- **Not validated live**: the validation click on `www.japscan.lol` remains human; the bench simulates a
  Turnstile mounted in a closed shadow root.

## [3.0.47] - 2026-12-04

### Fixed

- **A validated Cloudflare challenge is no longer cancelled by our own reload**: on a challenge page
  whose widget is invisible to the DOM, the stalled-challenge check restarted the document every 12 s.
  The click had just issued a new `cf_clearance`, and the next reload wiped that validation - hence
  "I validate and it comes back". The clearance is now read on **every** check (not only once a widget
  had been observed), and a site can declare (`AddConclusiveClearanceRotation`) that a rotation issued
  by the document itself proves the challenge is solved: no reload is planned any more.
- **A Turnstile mounted in a closed shadow root counts as a rendered control**: its `iframe` is
  invisible to `querySelectorAll`, `element.shadowRoot` is `null`, only the hidden
  `cf-turnstile-response` input remains - so the page looked control-less. Sites can declare it
  (`AddClosedShadowRootWidget`) and the frame recorded in the resource timeline (`…/turnstile/f/…`) is
  accepted as proof that a control is waiting for a click.
- **The silent renewal no longer touches interactive challenges**: `CloudFlareRenewal` opened a hidden
  window which can never click, and could reload the very challenge being resolved in the same session.
  The challenge type is classified before anything is opened; a managed (self-resolving) challenge keeps
  exactly the renewal it had before.
- **A stale `cf_clearance` is no longer re-injected over a fresh session**: `CloudFlareSession` only
  restores the domains missing from the session, never a value differing from the one already in place -
  a clearance obtained after the snapshot is necessarily newer than it.
- Isolation: the first three points go through the site declarations of `ChallengeReload.ts` (no other
  connector receives them); the renewal classification is per domain, from that domain's own landing
  page, and only changes the fate of domains actually serving an interactive challenge.

## [3.0.46] - 2026-12-04

### Fixed

- **The page extraction summary finally reaches the trace**: the reader window is closed as soon as its
  script returns, so the last console lines it emits (including `-> N pages`) were lost - no attempt
  before this version contains that line. `FetchPages` now emits the summary from the application
  renderer after `ExtractPagesFromReader`:
  `[JapScan] /manga/<manga>/<chapter>/ -> N pages (reader)`.

## [3.0.45] - 2026-12-04

### Fixed

- **A JapScan bookmark no longer stalls on the DRM priming page**: `Initialize()` ran
  `#drm.Initialize(this.URI)` before `WarmUpSession()`. The DRM module opens a window on a dummy page
  (`/manga/-/`, a deliberately bogus slug) to prime the session: on a cold session that page received
  the Cloudflare challenge, and its failure condemned the whole initialization - the chapter list was
  never requested and the click looked like it "came back" to the interstitial. The warm-up
  (`/mangas/?p=1`, the request that gets through the challenge) now runs first.
- **DRM priming can no longer condemn the flow**: it is called by `PrimeDRM()` with `try/catch` +
  `console.warn('[JapScan] DRM priming failed, continuing without it:')`. Measured first:
  `CreateChapterList` succeeds without it (shipped module run with a stubbed `FetchWindowScript`).
- **Explicit trace**: `[JapScan] DRM priming window: https://www.japscan.foo/manga/-/`, so this request
  is no longer mistaken for a broken bookmark in `diagnostics.log`.

## [3.0.44] - 2026-12-04

### Fixed

- **A bookmark now reaches the reader through the challenge**: when a poll round was resolved on the content proof while the window still displayed the interstitial (the Cloudflare stall the connector declares itself), the extraction script ran **on the interstitial** - no pages, empty chapter, the user retried and the challenge came back. The poller now navigates the window to the target page (`window.location.reload()`, safe once the session is unlocked), and that document's `DOMReady` runs the extraction on it. One release navigation per window; if it fails, the previous path still applies.
- **Trace**: `poll#N released: the window still displays the interstitial, loading the target document for …` then `runScript: target document loaded after the challenge release, running the script for …`.

### Validation

- End-to-end journey `bookmark → interstitial → validation → reader content` (shared session, fake window, simulated IPC), on the exact call `ExtractPagesFromReader` makes: failed with `links: []` before the fix, returns the reader image after it.
- Web suite **2481 passed** / 5 skipped / 1 todo; `tsc --noEmit` and ESLint green; `check:versions` 3.0.44; x64 bundle rebuilt and inspected.
- **Not validated for real**: the Cloudflare validation click stays human.

## [3.0.43] - 2026-12-04

### Fixed

- **The generic layer's default rule is now applied as written**: an interstitial still displayed forbids the resolution, whatever the content proof says. The exception 3.0.42 hard-coded (a clean proof won over the interstitial) leaves the generic layer and becomes an explicit connector capability: `AddInterstitialRetainedAfterRelease(hostname)` / `IsInterstitialRetainedAfterRelease(url)` in `ChallengeReload.ts`, declared by the only connector concerned. `EvaluateChallengeRound` takes a third input, `interstitialRetained`: without a declaration a displayed interstitial blocks (`blocked=interstitial`) even with `proof=clean`; with it, a clean proof resolves. The proof still names what it observed (`blocked=content` while the target itself still answers with the challenge).
- **The 60 s cooldown no longer survives a resolution**: `ForgetChallengeCooldown` runs as soon as a request proves the session is unlocked - a real document returned by `FetchHTML`, a `clean` probe - instead of staying in place for a whole minute. After a resolution, a challenge met a moment later opens its window at once instead of being refused (`suppressed by cooldown`) until the cooldown expires; a challenge which was not resolved keeps it, so windows cannot stack up.

### Validation

- Three end-to-end journeys on the real path (shared session, fake window, simulated IPC): a click which leaves the interstitial displayed then a clean probe → resolution in under 30 s, one single window, no quarantine; a replay which lands once more on the interstitial right after the clearance → success on the next replay, one single window; after a resolution, no second window, and the next challenge opens its own at once (the test fails if the cooldown is still in place).
- `FetchProviderCommon_test` (62) and `JapScan.WarmUp_test` green; `tsc` web and Electron, ESLint web and Electron, web suite **2480 passed / 5 skipped / 1 todo**, Electron suite **47/47**, `check:versions` 3.0.43, x64 bundle rebuilt and inspected.
- **Not validated for real**: the Cloudflare validation click stays human.

## [3.0.42] - 2026-12-04

### Fixed

- **A Cloudflare challenge is now resolved by a content proof instead of DOM heuristics**: every other poll round (and immediately whenever an accelerator fires) the target request is replayed through the shared session (`ProbeChallengeContent`); the round resolves only when the answer is neither a `403`, nor a `cf-mitigated: challenge` header, nor an interstitial (`IsCloudFlareChallengePage`). A probe which observed nothing can never conclude. `cf_clearance` rotation and the site's own anti-scraping detection are accelerators — they trigger an immediate probe — and never judges.
- **Forced injection removed**: `PlanScriptInjection` and its `COOKIE_CLEARANCE_DOM_GRACE` (30 s, then "inject anyway" with no proof) are gone; the extraction script only starts on a content proof.
- **Patient replay after resolution**: `Fetch` and `FetchHTML` replay the request up to 3 times (`CHALLENGE_REPLAY_ATTEMPTS`) with a 250 ms to 1 s backoff, instead of one single replay. A warm-up which lands once more on the interstitial right after the clearance no longer fails, no longer quarantines the site for 60 s and no longer opens a second window. `FetchHTML` now raises the challenge error after the last replay instead of handing the interstitial back as if it were the page (the empty chapter list which was then cached).
- **No per-site rule left in the generic layer**: `INTERSTITIAL_REPLACED_ON_RELEASE` and the `crunchyscan|japscan` exclusion on `widgetGone` are removed, and no site name enters a challenge decision any more. Default rule, for every site: a displayed interstitial forbids the resolution, whatever the proof; the explicit capability which allows the opposite for a given site arrives in 3.0.43.
- **Reload budget attached to the connector's declaration**: `AddStalledChallengeReload(hostname, reloads = 3)` and `StalledChallengeReloadBudget(url)` replace the `crunchyscan.org` ternary in `FetchProviderCommon`. CrunchyScan, under maintenance, no longer opts in: nothing remains in its name in the challenge mechanism.

### Changed

- **`AdoptChallengeCookies` removed** — engine method, `RemoteBrowserWindowController::AdoptChallengeCookies` IPC channel, interface method and their tests: the challenge window and the requests already share `session.defaultSession` (`OpenWindow` forces it), so the copy only rewrote identical values. The real benefit, a clearance surviving a restart, is kept without IPC: the main process rewrites `cf_clearance` with a one-month expiration (`PersistClearance`).
- **Trace**: `poll#N … clr=… proof=<clean|challenge|unknown|skipped> cleared=… blocked=<interstitial|content|probe|error>` and `poll#N resolved: … proof=…`; every probe is traced (`ContentProbe`, `replayed the target request through the shared session: …`).

### Validation

- `FetchProviderCommon_test`: 6 `ProbeChallengeContent` tests against the real code (403, `cf-mitigated`, interstitial served with 200, real document, platform rejection, network failure); interstitial on the first probe then the real page → resolution in under 30 s on the same window, no quarantine; clearance rotation with a probe still challenged → window kept open, nothing injected; a replay landing once more on the interstitial → success on the next replay; failure declared only after every replay; site detection `Interactive` + clean probe → resolved.
- `tsc --noEmit` web and Electron, ESLint web and Electron, the web and Electron suites, `check:versions` 3.0.42 green; x64 bundle rebuilt.
- **Not validated for real**: the Cloudflare validation click stays human. `diagnostics.log` now writes `proof=` on every round and names whatever still blocks.


## [3.0.41] - 2026-12-04

### Fixed

- **The challenge poller could either never conclude or close the window mid-validation** (JapScan): resolution is now decided from evidence observed in the window (`EvaluateChallengeRound`) instead of a composite condition:
  - a Cloudflare interstitial still on screen always blocks the resolution (`blocked=interstitial`), even when `cf_clearance` changed — Cloudflare rotates it **during** the challenge, and that change is what closed the window under the user's click ("I validate, it comes back"). The round writes `clr=changed-dom-pending` and the window stays open;
  - once the real page is displayed, the site's own anti-scraping detection can no longer keep `cleared=false` on its own (`blocked=site`): if that document issued a clearance the session is demonstrably unlocked and the round resolves (`clr=site-overridden:<state>`). Without a fresh clearance nothing moves: no false positive;
  - CrunchyScan keeps its behaviour: its Turnstile lives in a subframe, where the clearance remains the only available evidence.
- **Trace**: every round writes `… cleared=<bool> blocked=<interstitial|site|none|error>`, and the resolution writes `poll#N resolved: clr=… site=… blocked=none` before extraction; the 3.0.40 session adoption follows immediately, so the connector's replayed request carries the validated clearance.

### Added

- `EvaluateChallengeRound` and `INTERSTITIAL_REPLACED_ON_RELEASE` (exported): the resolution decision is a pure function whose every input is an observation of the window.

### Validation

- `FetchProviderCommon_test` (60): interstitial displayed + clearance rotation → window kept open, nothing adopted, nothing injected; real page + site detection still `Interactive` + fresh clearance → resolved, clearance adopted, replay succeeds (200); interstitial still displayed → `cleared=false`.
- `tsc --noEmit` (web and Electron), ESLint (web and Electron), the web and Electron suites, `check:versions` (3.0.41) green; x64 bundle rebuilt.
- **Not validated live**: the validating click stays human; the whole course (named blocker, resolution, adoption) will be written to `diagnostics.log`.

## [3.0.40] - 2026-12-04

### Fixed

- **A clearance solved in the challenge window could never reach the engine's own requests**: the poller did notice the interstitial going away, but nothing moved that window's cookies into the session the engine issues its requests from. While the window shares the application's session the clearance is already there; as soon as it lives on another partition (or requests go through another jar), the validation had just happened… inside the window, and the next request hit the challenge again. Adoption is now explicit, at the exact moment the challenge counts as resolved and **before** the extraction script is injected: every cookie of that window (name, value, domain, path, `secure`, `httpOnly`, a one-month expiry for a clearance issued as a session cookie) is written into the request session, and the replayed request benefits from it.

### Added

- `RemoteBrowserWindowController::AdoptChallengeCookies` IPC channel (`windowID`, `url`) and the `IRemoteBrowserWindow.AdoptChallengeCookies?()` method: runtimes where the window and the requests already share one session copy nothing and behave exactly as before.
- Transfer trace: `[KUMO] challenge session: N cookie(s) handed to the request session (…)` in the renderer and `challenge session: copied … window <id> …` from `Main`, both in `userData/diagnostics.log`.

### Validation

- A new test on the real path (`FetchProviderCommon_test`): interstitial shown → first poll `cleared=false`, nothing adopted, nothing injected → solved in the window (new clearance and real page) → `cleared=true`, the window's clearance is adopted, the script runs, and **then** the request is replayed and succeeds (200). The transfer itself is covered by `RemoteBrowserWindowSession_test` (4 tests: full copy, partial copy when one cookie fails, missing window, destroyed window).
- `tsc --noEmit` (web and Electron), ESLint (web and Electron), the web and Electron suites, `check:versions` (3.0.40) green; x64 bundle rebuilt.
- **Not validated live**: solving the Cloudflare challenge still needs a human hand in the window; the whole course (adoption included) will be written to `diagnostics.log`.

## [3.0.39] - 2026-12-04

### Fixed

- **The engine's `[JapScan]`/`[KUMO]` trace lines never reached `userData/diagnostics.log`**: the engine (challenge poller, connector warm-up) runs in the application's main renderer, whose console was not wired anywhere; only the remote windows wrote to the file. The main renderer is now captured by the same filter and the same helper (`DiagnosticsTrace`), with its source (`App` or `Window:<id>`) and level, so a whole resolution — challenge window and poller decisions — fits in one file.

### Added

- **Boot line in the trace**: `renderer console capture armed for <version>` is written at startup. An attempt that leaves no `[JapScan]`/`[KUMO]` line behind it shows the failure happened before any challenge work, instead of suggesting the capture itself was broken.
- Dedicated trace tests (`DiagnosticsTrace_test`): prefix and page-error filter, line written with source and level, and every write error swallowed.

### Validation

- `tsc --noEmit` (web and Electron), ESLint (web and Electron), the web suite, the Electron suite and `check:versions` (3.0.39) green; x64 bundle rebuilt.
- **Not validated live**: solving the Cloudflare challenge still requires a human, but this time its whole course is written to disk.

## [3.0.38] - 2026-12-04

### Changed

- **JapScan: the bookmark warm-up now performs the exact request the plugin path performs** (supersedes the 3.0.37 approach). The connector issues the same request as the plugin list — `FetchHTML` on `/mangas/?p=1` — and lets the engine deal with Cloudflare: rejection, challenge window, wait for the clearance, request replayed. There is no second mechanism to maintain any more, and the session which gets validated is the one used for reading. The warm-up only counts as successful when the catalogue was actually served; otherwise it is a failure, retried after one minute.

### Fixed

- **After a Cloudflare validation from a bookmark, reading still fell back to the challenge.** The warm-up relied on a script injected into its own window, which returned on the first `cf_clearance` change — a cookie Cloudflare rotates while the challenge is displayed — and was forced after 30 s anyway: the window closed while the interstitial was still shown, the success was recorded regardless, and the chapter list hit the challenge again in a hidden window. The trace of the last attempt confirms it: clearance restored at launch, interstitial loaded, then no request to the site at all.

### Added

- **Identifiable build in the traces**: the running version is written at startup into `userData/diagnostics.log`, next to the `[JapScan]`/`[KUMO]` lines of the challenge windows, so a reported symptom can be matched to the build which produced it (the version stays visible in the UI: sidebar, header, settings).

### Validation

- `tsc --noEmit` (web and Electron), ESLint (web and Electron), `check:versions` (3.0.38), the web suite green and the x64 bundle rebuilt.
- **Not validated live**: solving the Cloudflare challenge requires a human; that is the only step left, in the window of the shipped build.

## [3.0.37] - 2026-12-04

### Fixed

- **JapScan: the challenge window now stays open until the page is usable**: the script injected into the warm-up window no longer returns on the first `cf_clearance` change (Cloudflare rotates the cookie while the challenge is displayed) but only once the interstitial is gone and the site layout has loaded. The engine could inject that script 30 s after a cookie change while the challenge was still shown: the window closed during the validation, the warm-up recorded a success for a session which was still blocked, and the chapter list that followed hit the challenge again in a hidden window — which is why only the plugin list seemed to work. A warm-up which ends on the interstitial is now a failure, retried after one minute.

### Added

- **Persisted challenge traces**: `[JapScan]` and `[KUMO]` lines from the challenge windows are written to `userData/diagnostics.log`, in addition to the F12 console, so a challenge which never resolves can still be diagnosed after the application was closed.

### Validation

- `tsc --noEmit` (web and Electron), ESLint, `check:versions` (3.0.37) and the web suite green; `JapScan.WarmUp_test` covers the "window closed on the interstitial" case, which is no longer counted as a resolution.
- **Not validated live**: the Cloudflare challenge requires a human, so the actual resolution still has to be confirmed in the application.

## [3.0.36] - 2026-12-04

### Changed

- **JapScan: Cloudflare validation triggered by a bookmark**: opening a bookmarked manga now opens the Cloudflare challenge window itself (through `Initialize`, like CrunchyScan and KuManga; also for adding a URL and for the chapter list), once per 30-minute validity window, instead of requiring a detour through the plugin list. The window is visible — Cloudflare only issues `cf_clearance` to a shown window — and the chapter list waits for it to resolve. A failure is not fatal: the chapter list and the reader window each keep their own challenge classification, and a new attempt is only made after one minute.

### Removed

- **`japscan-secours` connector**: a duplicate of `japscan` (same catalogue, same manga page, same chapter list through the DRM provider; only page reading differed, without its DRM fallback). Bookmarks saved under the former identifier are remapped to `japscan` when they are loaded (the same migration mechanism as renamed identifiers), whose reading behaviour is unchanged.

### Validation

- `tsc --noEmit`, ESLint and `check:versions` (3.0.36) green; the source tree carries no reference to the removed connector (apart from the bookmark migration and the release history).
- **Not validated live**: JapScan's Cloudflare challenge requires a human, which the agent environment cannot provide; the challenge window has to be confirmed in the application.

## [3.0.35] - 2026-12-04

### Fixed

- **Windows executable version**: `ChainsmokerNeko.exe` (portable zip and NSIS installer) now carries the application version in its Windows properties. `rcedit` receives `--set-file-version` and `--set-product-version` with the four-part manifest version (`3.0.35.0`) instead of keeping Electron's numeric resources (`43.3.0`).

### Validation

- `npm run check` green (versions, TypeScript, ESLint, svelte-check, vue-tsc, coding rules).
- `npm run bundle:x64` green; `ChainsmokerNeko.exe` extracted from the zip: `FileVersion` and `ProductVersion` = `3.0.35.0`.

## [3.0.34] - 2026-12-01

### Added

- **Targeted upstream synchronisation** (133 commits, 1 November to 1 December 2026): connector fixes, new sites, a reworked pseudo-random generator and a hardened fetch recovery layer.
- **New connectors**: AlphaManga, EShadow, GoodToon, KaktusToon, MangaGoku, Okuscans, OtakuAngel, RenaScans, ToonGrab and YaoiMe, plus the KodanshaBase and AlphaViewer templates.
- **Connectors that were present but not registered** are now exposed: DoujinLC, EcchiDoujin, GodDoujin, LeerManhwas, MangaNeko, NetTruyenGG, RinkoComics and ToonJai.

### Fixed

- **Explicit 429 error**: a rate-limited response now raises a dedicated message instead of a generic failure (upstream 265916d5).
- **Window script stability**: an error during anti-scraping classification now clears the timer, closes the window and rejects the request instead of leaving the promise pending until the timeout; the interactive timeout awaits the actual window close (upstream 280a6cf7).
- **Pseudo-random generator**: XorShift32, Mulberry32, LCG and a configurable Fisher-Yates replace the scattered implementations, with tests (upstream 1bfaa261, f4924c4e, 3dfe9039, 950f8de9, 3dc13288, 363b5ce8, 24e55e21).
- **XOR** replaces DecryptXOR in Crypto.ts (upstream 85526725), connectors updated.
- **Connector fixes taken over**: NicoManga, NocturneSummer, BakaMh, OreManga, AnimeSama, AsuraScans, BigSolo, DuaLeoTruyen (V6/V8), MangaTR, YupMangas, ArabsHentai, XXXYaoi, RinkoComics, MangaWorld, Mangakakalot, MangaBall, Shinigami, CGBum, NexusScans, MangaDenizi, DoujinDesu, HanamiHeaven, MHScans, MistScans, OniSaga, SoraRaw, CoolMic, CosmicScansID, CapibaraTraductor, MangaDex (user agent and refactor), Piccoma (WASM removal), Alphapolis (AlphaViewer template) and MangasBrasuka (page decryption).
- **Fleur Blanche Squads**: domain updated to squadxfbs.com (upstream cb51eca4).
- **Grouple: pages without mirrors**: the decorator read page.Parameters.Mirrors without a guard; Onisaga's Next.js reader creates pages without parameters, which raised "Cannot read properties of undefined (reading 'Mirrors')" and failed the whole page download. Both accesses (mirrors and Referer) are now tolerant.
- **e2e fixtures realigned on the live sites**: MangaTilkisi serves its series under /seri/ (not /manga/), Onisaga renamed two titles.

### Changed

- **Sites removed upstream but kept**: ComickFan, ComicsValley, FavComic, HarmonyScan, HentaiVN, LELScan, Mangazure, ManhwaNex, WebtoonScan, WitchScans, RuyaMangaNet, ReadComicOnline and DomalFansub remain registered.
- **MangaGoku** added alongside Mangakakalot, matching the upstream registry.
- **Sites whose fork version is kept**: Comix, MangaFire, ScanManga, ReadComicsOnline, JapScan, CatharsisWorld and TempleScan (fork-specific fixes and guards).
- **Fork challenge hooks** re-applied to Alphapolis, MangaLink, MangaTilkisi, MangaTR, MangaTube, RainDropFansub and TruyenQQ; RequiresVisibleBrowserWindow kept on the four affected sites.
- **Crowdin locales** realigned on upstream; fork-specific keys stay in en_US.ts.
- **Dependencies and lockfile unchanged**: upstream bumps are not taken over.

### Validation

- Green checks: versions (3.0.34), TypeScript web/Electron/NW, ESLint, svelte-check (0 errors, 0 warnings), vue-tsc, coding rules.
- Web unit suite: 2464 passed, 5 skipped, 1 todo.
- Web build (vite) succeeded.
- **Real e2e runs** (Electron + preview server, live sites): MangaDex 5/5 (proof-of-work challenge passed), AlphaManga 5/5, RinkoComics, DoujinLC, EShadow, ToonGrab and Alphapolis green, Onisaga 10/10, MangaTilkisi 2/2, CatharsisWorld initialised, SamuraiScan 5/5 (a site removed upstream and kept by the fork, real images retrieved). This run set is the one of the final tree, Grouple guard included.
- **Unit coverage for connectors blocked in e2e**: TruyenQQ now has TruyenQQ_test.ts (re-applied challenge hook and connector identity); JapScan stays covered by JapScan_test.ts and JapScan.Extract_test.ts (48 tests).
- **e2e blocked by the environment**: JapScan (interactive Cloudflare challenge on reader pages; connector files identical to 3.0.33, JapScan unit tests 48/48 green), TruyenQQ (managed Turnstile that cannot resolve without human interaction; initialisation succeeded), DomalFansub (dead domain, SSL error).
## [3.0.33] - 2026-11-11

### Fixed

- **JapScan**: the challenge policy is centralised so detection and recovery share the same hosts; both treatments stay separate.

## [3.0.32] - 2026-11-02

### Added

- **Upstream synchronisation** (34 commits, 23 October to 1 November 2026), including 29 connector commits.
- **New connectors**: Bacami, DesireScans, Ritto, XComic and YuriOnline.
- **Mgread replaces LikeManga**: the site moved to `mgread.io` and the connector follows the upstream rename (`24b84237`, `a777c56f`).

### Fixed

- **MangaDex reading was blocked by the proof-of-work anti-bot protection** (upstream `511f5134`): the connector reports the `div#results-inprogress` page to the anti-scraping detection, which then triggers the automatic challenge redirection.
- **FalcoScan returned no pages at all** (upstream `3596a577`).
- **TopManhua connector rewritten**, the site no longer uses Madara (upstream `2dc0d127`).
- **Atsumaru chapter naming and sorting** — the scanlator name is added when there is more than one source and sorting uses `number` instead of `index` (upstream `86c45599`).
- **Okutoon chapter CSS selector updated** (upstream `a2e53cb5`).
- **MangaPeakBase handles a missing token**, sites that do not use one (RoliaScans) read their chapters again (upstream `7b3da174`).
- **ManhwaIndo connector rewritten** (upstream `db13d750`).
- **CoolMic clearer error message** (upstream `f9b0078e`).
- **Bacami manga list fixed** (upstream `c739b118`).
- **Domains updated** for several connectors (upstream `195ed88e`, `674cb37b`, `5e1925f6`).
- **MD5 hashing** is now exposed through `HashUTF8('MD5', …)` in `Crypto.ts`, used by iqiyi, YomuComics and the MangaToonBase template (upstream `aed434ba`).

### Changed

- **Connectors removed upstream are kept**: KomikIndo (renamed KomikIndoId upstream), SamuraiScan, OrigamiOrpheans and StarlightScan stay declared in the fork.
- **LikeManga is no longer exported by the registry**, Mgread takes over: same site, migrated domain. The file is kept but the entry is dropped to avoid a duplicate.
- **Dependencies unchanged**: the upstream “updated package dependencies” commit (`e17b2b39`) is not taken, manifests and `package-lock.json` stay those of 3.0.31.
- **Platform/Electron layer kept as a whole**: `Common.ts`, `BloatGuard.ts` and the manifests keep the fork version.
- **`isMissingLastItemFrom` replaced by `isLastItemDifferentFromNonEmpty`** in `Common.ts`: the `ArrayExtensions` helper was renamed upstream with identical semantics.

### Validation

- Workspace checks green: versions (3.0.32 across the manifests), TypeScript web/Electron/NW, ESLint, svelte-check (0 errors, 0 warnings), vue-tsc and coding rules.
- Web unit suite: **2413 passed**, 5 skipped, 1 todo.

## [3.0.31] - 2026-10-23

### Fixed

- **KuManga returned no pages at all** (upstream fix `5d627bc2`): the page list was read from the reader's `pUrl` global after a `HEAD` request on the chapter link. The site no longer populates it, which left every chapter empty. The connector now asks the reader itself (`imageGallery().images`), on the URL the chapter link redirects to (`/c/…` → `/leer/…`), and sends the site `Referer` with the images. The chapter list is read in a single pass on the title page (`a.media-chapter__link`).

### Changed

- **KuManga no longer offers a catalogue**: the site search API (`searchengine_master2.php`, behind a token computed in the page) is no longer used and the connector declares `MangasNotSupported`. Titles remain reachable by URL and through existing bookmarks, but no longer from the media list. Loading `/mangalist` at initialisation triggers the site's Cloudflare challenge.

### Validation

- Workspace checks green: versions (3.0.31 across the manifests), TypeScript web/Electron/NW, ESLint, svelte-check (0 errors, 0 warnings), vue-tsc and coding rules.
- Web unit suite: **2402 passed**, 5 skipped, 1 todo; Electron **42**; NW **1**.
- `vite` builds of the web client and the Electron package (main + preload) green; Windows, Linux and macOS bundles are built by CI on the tag.

## [3.0.30] - 2026-10-23

### Added

- **Upstream synchronisation** (111 commits, 23 September to 22 October 2026), including 81 website commits.
- **New connectors**: Aftertoon, Aniverse, CGBum, ImperioManhwa, KomikRealm, MangaDusleri, MangaKoma, Mangitto, MugiwaraNoStreaming, Niadd (7 languages), NovaFansub, Novelcool (7 languages, replacing the `legacy/` variants), OrckuMangas, PornhwaPro, Sacguzellik, SleptManga, TopToonJP and Yukomik, with the `NiaddBase` and `QwikMangas` templates.
- **Rewritten Next.js extraction**: `FetchNextJS` now reads every flight payload (Next.js 15 and 16, including base64 binary blocks) instead of only the first `self.__next_f.push` line, and the new `FetchNextProps` exposes `__NEXT_DATA__` `pageProps`. Used by FlameComics, GanGanOnline, PixivComics, SenManga, SoraRaw and the MangakBase template.
- **Download progress shown immediately**: a task appears as soon as it starts instead of waiting for the next refresh cycle of the classic view.

### Fixed

- **28 connectors fixed** by upstream: domain updates (JManga, KLManga(.sh), MiuRaw, Raw18, Raw FREE, Syosetu, Toonkor, Voratoon), API and header changes, selectors, chapter ordering and unscrambling (CatharsisWorld, DuaLeoTruyen, KomikIndo, SekteKomik, Wnacg, Kairatoon).
- **CatharsisWorld**: requests are signed and the reader token (`cap-widget`) is renewed for protected chapters.
- **DuaLeoTruyen**: **V5** page URL decryption (SHA-256 stream + HMAC) and support for pages rendered on `<canvas>`.
- **Toonkor**: chapter titles read from `span.ep-n` so bare episode numbers no longer break the list.
- **i18n**: startup-guide keys moved under `frontend.classic` (`ILocale`/`en_US`); no Crowdin locale is touched.

### Removed

- **Connectors removed upstream** (dead or replaced sites): DigitalTeam, KaliScan, Manhwa68, MgJinx, NineManga (7 variants), PhenixScans, RaijinScans (replaced by Aniverse), SapphireScan, plus the `MadTheme` and `NineMangaBase` templates.

### Kept (fork-specific)

- **CrunchyScan**, **YaoiScanFR** and **HentaiScantrad** remain maintained by the fork: upstream removes the first two and renames `MangaKiss` to `NonaFansub`, but the fork keeps its own `HentaiScantrad` connector alongside the new `NonaFansub`.
- **Platform layer unchanged**: Cloudflare challenge detection, stalled-challenge reload and the access guard (`FetchProviderCommon`, `ChallengeReload`) stay on the fork's version; upstream rewrites that file, so its non-conflicting hunks were dropped.
- **CI unchanged**: `push-ci.yml` (3-OS bundles + release) stays authoritative; upstream's new `create-release`, `continuous-deployment` and `pull-request-deploy` workflows are not adopted.
- **Dependencies and lockfile unchanged**: Electron 43.3.0, NW.js 0.116.0-sdk and the fork's npm versions are kept so the connector sync does not drag a version-bump batch along.

### Validation

- Workspace checks green: versions (3.0.30 in all three manifests), TypeScript web/Electron/NW, ESLint, svelte-check, vue-tsc and coding rules.
- Web unit suite: **2402 passed**, 5 skipped, 1 todo; Electron suite: **42 passed**.
- `vite` builds of the web client and of the Electron package (main + preload) green; the Windows, Linux and macOS bundles are built by CI on the tag.

## [3.0.28] - 2026-10-21

### Fixed

- **Comix: explicitly denied third-party apps are now reported immediately**: catalogue, title, chapter and reader requests check the document on its first DOMReady, before challenge handling and extraction. A “Third-party apps are not supported” page now produces a clear message to open comix.to in a browser instead of waiting for the window to time out. This change does not bypass the site's access decision.

### Validation

- Workspace checks (versions, TypeScript web/NW/Electron, ESLint, Svelte, Vue and coding rules) pass; web unit suite: 2383 passed, 5 skipped, 1 todo; Electron suite: 42 passed.
- Window-flow unit test: the guard rejects before the extraction script is injected and closes the window.
- Validation build `npm run bundle:x64` (x64 zip): the packaged application starts, `GedeComix_e2e` and `PornComix_e2e` both pass 5/5, and 3.0.28 was validated in real use (catalogue, chapters, download, reader).
- Comix: the automated e2e profile receives the denial page (now reported immediately) or a challenge page that never resolves and ends in a 180 s timeout; in a normal user session, comix.to opens with this build. No bypass is included.

## [3.0.27] - 2026-10-17

### Fixed

- **JapScan: empty chapter list and incomplete catalogue fixed**: 3.0.26 shipped, under the `japscan` identifier, a from-scratch rewrite (hand-written DOM scripts) that returned only part of the catalogue and **no chapters at all** — chapter links do not exist in the raw HTML of a manga page, the website injects them. The main connector now uses the "DRM-free" implementation that was actually validated: CSS catalogue (`/mangas/?p={page}` and `/bds/?p={page}`), manga page, and the **chapter list through the DRM provider window** (`CreateChapterList`); pages are still extracted from the reader without the DRM fallback. The website's anti-bot detection (`#jc-overlay`) and the Cloudflare stalled-challenge reload opt-in stay registered by `japscan` for the `japscan.*` origin (so `japscan-secours` benefits too). The **reader (viewer)** is fixed by the same change: pages came from the bespoke extraction, now replaced by the reader's own.

### Validation

- `tsc --noEmit` (web), `eslint` and `check:rules` pass. Web unit tests: 2380 passed, 5 skipped, 1 todo (2386).
- **Validated in the application by the user** (interactive Cloudflare challenge): complete catalogue and chapters load on `japscan`, and the **reader (viewer) works again**.

## [3.0.26] - 2026-10-17

### Added

- **Connectors: JapScan (fallback)**: the former DRM-based JapScan connector is kept as `japscan-secours` ("JapScan (secours)"), as a safety net should DRM-free reading ever break.

### Fixed

- **JapScan: DRM-free reading by default**: the main `japscan` connector now reads pages directly (no DRM) and carries the website's own anti-bot detection (Cloudflare/puzzle challenge). The former `JapScanLite` is removed. Existing `japscan` bookmarks point to this version.
- **ReadComicsOnline: new domain `readcomicsonline.lol`**: `readcomicsonline.ru` is replaced by `readcomicsonline.lol`. Selectors are updated (catalogue `/comics?sort=az`, chapters and reading); the page list is read from the Next.js `self.__next_f` payload, since the reader keeps only one page at a time in the DOM.
- **Removed the `ReadComicOnline` connector** (`rcostation.xyz`, unreachable domain), replaced by `ReadComicsOnline`. `kisscomic` bookmarks migrate to `readcomicsonline`.

### Validation

- `tsc --noEmit` (web), `eslint` and `check:rules` pass. Web unit tests: 2379 passed, 5 skipped, 1 todo (2385 total, −2 due to the removal of the `ReadComicOnline` connector). `ReadComicsOnline_e2e` passes (5/5) against the live website.

## [3.0.25] - 2026-10-14

### Added

- **Connectors: ComicHubFree and Okutoon**: two new manga sources (with e2e tests and icons).

### Fixed

- **ComicHubFree**: the former `MyComicList` connector was renamed and fixed as `ComicHubFree`.
- **Cloudflare import: JapScan puzzle detection**: the `cf_clearance` test no longer relies on the raw HTML alone, which does not contain the puzzle injected by JavaScript. A hidden window loads the page and reads the rendered DOM (`#jc-overlay` visible, title "Just a moment"). The diagnosis tells apart a Cloudflare challenge, the JapScan puzzle, and only embedded Cloudflare scripts (inconclusive).
- **Cloudflare import: pasted value cleaned up**: `cf_clearance=…`, quotes and the trailing `;` copied from DevTools are stripped before injection instead of being stored verbatim.
- **Connectors: domain updates**: updated domains for JManga, KLMangash, Raw18, RawFree and Syosetu.
- **Electron build: vulnerable dependency replaced**: `extract-zip` is replaced by `adm-zip` in `app/electron`. `deploy-app.mjs` imported `extract-zip` without declaring it; the import is now aligned with the declared dependency.
- **Cloudflare import: editable domain**: a "Domain" field in the settings, pre-filled with `japscan.foo` (instead of `crunchyscan.org`).

### Validation

- `tsc --noEmit` for web and electron, unit tests web (2373 passed, 5 skipped, 1 todo) and electron (44) green. The JapScan/Comix performance change (parallel listings, shared chapter list) was reverted: it was not validated. The JapScan and Comix e2e tests still fail (live Cloudflare challenge in the test profile, see MEMORY.md): the release must be validated in the application before any push or tag.

## [3.0.24] - 2026-10-12

### Fixed

- **Comix: no more `Cannot read properties of undefined (reading 'map')` when the window disappears mid-extraction**: reported while validating 3.0.22 (Kamudo chapter 18.1). When the navigation window vanishes while the extraction script is still in flight (closed by the user, or destroyed by a challenge timer), the platform **resolves the request with `undefined`** instead of rejecting — intended behaviour since `b50842fba`, where an unhandled rejection crashed Electron — and `FetchPages` then called `images.map(...)`, producing the `TypeError` shown on the download task. The connector now validates every window result (`RequireWindowResult` for catalogue, title, chapters and reader) and reports an explicit error asking the user to retry and, if needed, complete the security check shown in the window, instead of an obscure crash. +3 unit tests.

- **Validation**: `npm run check` clean (versions 3.0.24) · web **2,367 tests / 43 files** (+3 `Comix_test`) · local win32-x64 bundle rebuilt with its markers verified.

## [3.0.23] - 2026-10-12

### Fixed

- **Comix: navigation windows stay visible during extraction, and decoded responses are captured at the source**: the connector no longer calls the site's HTTP client from the loaded chunks; a preload executed before the site's modules records decoded response objects as the SPA handles them, pagination driven by `history.pushState`/`popstate` — comix.to's short-lived token protocol therefore does not need to be reproduced. The title, chapter and page windows stay visible and wait up to 150 s for the decoded response, giving the user time to solve the rotating-image puzzle on `/@waf/challenge`; if the page is still on the verification screen when that budget expires, the connector reports an explicit error ("complete it in this window and retry") instead of returning an empty list. E2E fixture budgets raised from 15 s to 180 s, matching the navigation window.

- **Validation**: `npm run check` clean (versions 3.0.23) · real e2e run **15/15 across three files** (Comix 5/5, GedeComix 5/5, PornComix 5/5) on 12 October, without human intervention during that run: the healthy path is validated, solving the puzzle by a person is not — no automatic CAPTCHA bypass is claimed.

## [3.0.21] - 2026-10-10

### Fixed

- **The Comix connector works again**: the site's HTTP client is no longer exposed by a chunk named `env-<hash>.js`, it now ships inside `tmonyg-<hash>.js` chunks, and **no `env-*.js` file is loaded by the page anymore** (verified on `/browse`, the title page and the reader). Since the connector located the client solely from the presence of `/env-` in the script name (`performance.getEntriesByType('resource')…find(url => url.includes('/env-'))`), that guard threw `Comix: env chunk not loaded` **before any attempt**, on every title, chapter and page listing — hence the "Plugin failed to load items" message. The connector scripts still locate the client **by shape** (the bag of `get/post/put/patch/delete` verbs, falling back to a raw axios instance), but now search it **among the scripts `.js` already loaded by the page**, the URL containing `/env-` remaining the first candidate tested — a future build bringing the chunk name back stays covered. Importing an already-evaluated module returns its cached namespace: the scan never re-executes a chunk. Validated against the live site and then inside the application (1,032 chapters, 183 pages, image of 64,546 bytes — exactly the value expected by the e2e fixture), and from the UI: a 20/20 chapter list and a downloaded chapter.

### Changed

- **Back to the 3.0.20 base**: the additions made after 3.0.20 (refactor of the Cloudflare challenge state owner, trace persistence on disk, replay harness) are withdrawn from the product branch by decision — the history stays reachable through the `challenge/trace-persistante` and `backup/pre-rollback-3.0.22` branches. JapScan keeps its plugin-window flow.

## [3.0.20] - 2026-10-08

### Fixed

- **The update check now queries GitHub at most once per hour**: every click on "Check for updates" (sidenav entry or "What's new" panel) issued a fresh request to the GitHub API, which allows only 60 unauthenticated requests per hour per IP — the budget was quickly exhausted, the check then failed with a `403`, and **the failure was displayed as "Up to date"** (the panel lied to stay quiet). The application's single entry point now claims the hourly budget (`UPDATE_CHECK_INTERVAL_MS = 60 min`) *before* sending the request: every trigger within the hour — startup check, clicks, concurrent calls — shares one single query and receives the last known outcome without touching the network, **failures included** — an offline or rate-limited service never invites a retry storm. The check can no longer exceed one request per hour. The release notes of the "What's new" panel are read from the bundled changelog (no request).

## [3.0.19] - 2026-10-08

### Fixed

- **A dead image host no longer poisons every subsequent Comix download**: `FetchImage` ran unbounded once queued into the image pool (the download task's 15 s budget only rejects the promise, it never cancels the request), so four requests left in flight against a dead domain — the rotating `*.kkplayer.wtf` CDNs drop without notice — kept the pool workers pinned, and every following page, including pages of other chapters served by perfectly healthy hosts, died waiting for a worker after 15 s, long after the host had recovered. Each image request is now bounded at 15 s from its own start (cancellation via `AbortController`), and a host whose request failed at the network level enters a 20 s cooldown: the remaining pages fail immediately with a clear error instead of stacking new waits on a dead host, and downloads resume by themselves once the host is back. Transient network errors get a single retry after 500 ms.
- **Chapters with more than ~57 pages no longer lose their tail**: the download task's 15 s budget starts when every page is launched, while the Comix pool only started requests at 4 per second (250 ms throttle) — beyond roughly 57 pages, all remaining pages died in the queue with `timed out after 15000ms` without ever having been requested, even though the host answered in 50 ms (measured on the 183-page chapter 232: 58 pages recovered). The pool throttle now runs at 20 requests/s (50 ms): concurrency stays at 4 simultaneous requests, only the start cadence increases — the ceiling now exceeds 300 pages and small chapters get faster (15 pages in 0.9 s instead of 3.7 s). `FetchImage` also rejects non-`ok` HTTP responses with the status instead of letting them masquerade as images: a broken page becomes a visible error rather than a silent hole.

## [3.0.18] - 2026-10-07

### Fixed

- **The Comix connector works again**: comix.to's 1 October build re-bundled its exports — the axios instance was no longer exposed as the `x` export (which had become a plain `e=>aa(t,e)` helper, passing the `typeof === 'function'` check while having no `.get`), hence the `TypeError: __axios.get is not a function` thrown for every title, chapter and page listing. The connector scripts now locate the HTTP client **by shape** — the bag of `get/post/put/patch/delete` verbs, falling back to a raw axios instance — instead of by an export name that changes on every deploy, with adaptive unwrapping: depending on the build, `get` resolves either to the full axios response or directly to the payload.
- **Comix images can be downloaded again**: the image CDN (rotating hosts such as `*.softvisualstudio.site`, `*.kkplayer.wtf`) answers `403` (hotlink protection) to any request carrying a non-empty `Referer`, even one reduced to the image's own origin, while the connector always attached `Referer: https://comix.to/` — so every page download hit `FetchProvider_Fetch_Forbidden`. `FetchPages` no longer attaches a `Referer` to the pages and `FetchImage` downloads with `referrerPolicy: 'no-referrer'`, the way the site's own reader loads its images.

### Changed

- **The Comix e2e fixtures target a healthy image host**: chapter 66, used by the fixtures, is served from `rnn-d.kkplayer.wtf`, a host which no longer answers (TCP timeout, unchanged public DNS resolution) — the "fetch valid blob" test could only ever time out. `Comix_e2e` and the full flow of `CloudflareList_e2e` now use chapter 232, hosted on a reachable CDN node, with a note to avoid falling back onto a dead host.

## [3.0.17] - 2026-10-01

### Fixed

- **Simple requests blocked by Cloudflare are resolved through the plugin window again**: a simple request rejected with `CF-Mitigated` or `403` used to fail without offering any resolution — once `cf_clearance` expired, pasting a media URL and the listings silently did nothing. The fetch provider now resolves those failures through the site's challenge window (the fork flow), retries the request exactly once, concurrent requests join the window which is already open, and a cooldown prevents one window per request; challenge pages served with a success status are detected in `FetchHTML` and handled the same way. The media list surfaces the paste error as a notification instead of the console only.
- **A Cloudflare challenge which renders no control no longer stalls until the timeout**: when Cloudflare issues a `cf_clearance` without ever rendering a widget and without redirecting the interstitial, the stalled reload was gated on a fresh clearance — a probabilistic signal firing only about half the time, which left the window pinned until its timeout. `PlanStalledChallengeReload` now decides between two cases: no control ever rendered → deterministic reload after a 12 s render grace with no clearance gate (the widget itself stays in charge, reloading a checkbox the user is about to click only resets it), a control seen first and then a fresh clearance → unchanged behaviour for CrunchyScan. Empty chapter lists are no longer cached (an extraction run against a still-challenged document cannot pin "0 items") and JapScan opts into the stalled reload.
- **Every reader window close is now explicit**: the flow logs its reason (timeout, script settled, script failed, open failed) before closing, and a window which disappears without our command — a click, a renderer crash, the OS — announces itself in the console with the crash reason when there is one. A poller's `Failed to find window with id N` can no longer be mistaken for our own cleanup.

### Added

- **Challenge stall diagnostics**: the probe line now also reports the document age, the markers which decided the classification, the challenge scripts and elements with their source and visibility, and — while no widget is visible — the real frame tree as the debugger sees it (`cdpFrames=`), which reaches frames hidden inside a shadow root that no DOM query can see. On the Electron side, reader window consoles are relayed into the application console, errors included.

## [3.0.16] - 2026-09-30

### Fixed

- **Intermittent JapScan chapter timeouts**: when the site navigates (post-clearance redirect) 7 to 13 seconds after the extraction script is injected, the document — and with it the execution context — disappears: `ExecuteScript` never resolves, the chapter update burns its 300 seconds without a single reply from the reader window and the whole chapter fails (observed on chapters 86, 94, 115.5 and 116, **always after an anti-bot challenge was solved** — chapters that succeed, on the other hand, load without a challenge). Any main-frame navigation during a pending injection now unblocks the flow at the next `DOMReady` (challenge detection, grace period, `runScript`), re-dispatching the script onto the new clean document. Every attempt carries a number — only the most recent one may resolve or fail the request, a superseded attempt is discarded with a trace — and a navigation-induced failure waits for the new document instead of failing the chapter; the `runScript: inject/returned attempt=N after Xms` milestones tell a successful injection apart from an execution that never gives control back.

### Added

- **Timeout diagnostic probe**: every sensitive stage (`chapter-update` 300 s, `page-stall` 15 s, `reader-extract` 300 s, `drm-pages` 30 s, `chapter-list` 30 s) leaves a filterable, timestamped (`+M:SS.s`) `[probe]` trail with stage milestones and a 30 s heartbeat; on every timeout an automatic recap replays the trail from the start of the stage (1.5 s lead-in, 30 lines max) mixed with the relayed console lines (`[KUMO]`, `[ReaderWindow:`, `[JapScan]`, `[DownloadTask]`, a 300-line ring). The reader window's console is relayed to the renderer — that relay is how the root cause above was identified.

## [3.0.15] - 2026-09-30

### Added

- **A “What's new” panel on the home page**: the “Guides / Advanced / Support” block now shows the release notes of the running version, read from `CHANGELOG.en.md` **bundled into the build** — hence offline, with no request to `hakuneko.download` — together with the current version, a “Check for updates” button (same store as the “About” entry and the banner: only one check ever in flight, and the banner is raised as soon as a newer release exists) and a link to every release of the repository. The notes live in a scrollable `16em` box, so they never push the page down (the longest section, 3.0.7, measures 1746 px of content inside a 202 px box). Validation: pure helper `lib/changelog.ts` plus 14 tests — section extraction that cannot confuse `3.0.1` / `3.0.10` / `3.0.11`, HTML escaping (no injected element), bold/code/links, nested bullets, and a guard which fails the suite when the changelog stops documenting the version of the application; `npm run check` green, 2300 web tests + 30 Electron tests green, `vite build` green (the changelog is present in `FrontendClassic.js`).

### Changed

- **The home page card now speaks for the fork**: “ChainsmokerNeko is a fork of HaruNeko: same interface, same connectors, and its own releases — the application updates itself from them”, with the “ad-hoc consumption” philosophy reworded (replacing the upstream text “was made to help users who download media for circumstances that requires offline usage”); the HaruNeko/HakuNeko credits are kept.

### Removed

- **The upstream documentation panel** (`Documentation.svelte` + `stores/Documentation.ts`): it was fetching `https://hakuneko.download/docs/haruneko/`, a page labelled “Temporary documentation” dated December 1, 2023, filled with “Temporary filler” and lorem ipsum (“Find your source”, “Select a plugin”, “Download”, the whole Support block), written for HakuNeko — one weekly network call with a one-week `localStorage` cache to display dead text.

## [3.0.14] - 2026-09-29

### Fixed

- **Update banner: the “Download on GitHub” link broke mid-word** (“Downloa / d on / GitHub” on the user's screenshot) — `.update-actions` is a flex row **without `flex-wrap`** and the “Install” button refuses to shrink (`white-space: nowrap`), so the link absorbed the whole squeeze, fell below the width of its text and broke in the middle of a word. The banner now uses `width: max-content` (capped at `24rem` so it can never overflow a narrow window), the action row uses `flex-wrap: wrap` and the link `white-space: nowrap`: it therefore occupies its own row at its natural width. Validated with a **before/after harness** reproducing Carbon's toast DOM (`sidenav-harness/toast.html`, shown in the review pane): **2 broken lines / link squeezed to 65 px before → one full line / 133 px after**, box at 304 px under the 384 px cap.

## [3.0.13] - 2026-09-29

### Fixed

- **CI: detaching the DMG disk image failed at times on the macOS runner** — `hdiutil detach` returned `Resource busy` (exit 16) right after `sync`, failing the “Create macOS Bundles” job even though the same job succeeded on a rerun (flakiness observed on 3.0.11). Detaching now goes through the new `detachVolume()` function: 3 attempts, escalating to `-force` from the second one, 5 s of waiting between attempts, and the last error is rethrown so a corrupted disk image is never shipped silently. No application change: this release also serves as the **trigger** to exercise auto-update from 3.0.12 (“About” menu → “Check for updates”).

## [3.0.12] - 2026-09-29

### Added

- **Manual update check in the “About” menu**: a new “Check for updates” entry (*Renew* icon) below the merged entry, whose label doubles as its own status — `Check for updates` → `Checking for updates...` → `Up to date — v3.0.12` or `Update available — v3.0.13` — and raises the bottom-right banner whenever a newer release exists. The check state is shared through the store (`update`, `updateOpen`, `CheckForUpdate()`), so the startup notification and this entry stay in sync, and only one query is ever in flight: clicking while the automatic check runs awaits the same promise instead of getting a premature `null` that would report “Up to date”. The entry reuses the `.about-line` class to wrap over several lines (harness: OK, nothing truncated, “Maintainers” control kept at 32 px).

### Fixed

- **The update banner never showed, for anyone** (since the beginning, hence in 3.0.9, 3.0.10 and 3.0.11 as well): `Store.WindowController` was assigned **after** `mount(App)` while `UpdateNotification` triggered its check inside `onMount` — `UI.WindowController` was still `undefined` there, and the optional chain `UI.WindowController?.CheckForUpdates()` short-circuited silently: no request, no error, no log. Every other consumer goes through `$effect`/`$derived`, which re-run at assignment time — hence the version correctly displayed in the title, which masked the bug. Fixed twice over: the assignment now happens **before** the mount (`FrontendClassic.ts`) and `UpdateNotification` relies on a reactive `$effect`, with an invariant test (`FrontendClassic_test.ts`) locking the order of both.
- **Validation**: `npm run check` green (versions + ts + eslint + svelte-check + vue-tsc + coding rules) and 2,286 web tests + 30 Electron tests green.

## [3.0.11] - 2026-09-29

### Fixed

- **“About” menu: the merged entry was truncated** — Carbon forces `height:2rem` on menu links and `white-space: nowrap` with an ellipsis on their label, so “Using version 3.0.10 — Vibe coding with Codebuff (Kumo) 🤖” did not fit and was cut off. The label now goes through the `SideNavLink` slot (`<span class="about-line">`) and three targeted `:has(.about-line)` rules allow line wrapping and an automatic entry height, **leaving the other entries untouched**. Validated with a measurement harness (without the rules: truncated; with them: the whole label is visible and “Maintainers” stays at 32 px).

## [3.0.10] - 2026-09-29

### Changed

- **Single “About” menu entry**: the version and the credit now share one line — “Using version 3.0.10 — Vibe coding with Codebuff (Kumo) 🤖” — replacing the two separate entries, and it opens `https://github.com/Endymi0n74/ChainsmokerNeko` instead of the `https://todo.com` placeholder.

### Fixed

- **Auto-update locked to the fork**: the update channel (latest-release query as well as archive download) used to follow the manifest's `repository` field; it is now bounded by the `UPDATE_REPOSITORY = Endymi0n74/ChainsmokerNeko` constant and the manifest is no longer read. No configuration value can therefore redirect an update to the upstream project (`manga-download/*`), and an installed application does pick up the releases published on this repository — three tests lock down both the API URL and the archive URL.

## [3.0.9] - 2026-09-29

### Added

- **Composed translated overlays (KomaScans)**: the speech bubbles of French and Spanish chapters are genuinely translated into English, both on screen and in downloads. The `@Common.ImageAjax` decorator is replaced by an overloaded `FetchImage` (`Common.FetchImageAjax.call(this, page, priority, signal, true)` + composition): the `translationOverlay` request carried by `Page.Parameters` stacks a text layer over the source image (canvas `fillText`, `convertToBlob({ type: 'image/webp', quality: 0.9 })`), and any failure — font, translation or rendering — silently falls back to the base image. The site's fonts (Comic Relief, Koma Patrick Hand SC, Oswald, Barlow Condensed) are read from the page's CSS properties (URL in single quotes, regex `[\w-]+`), cached through a shared `Map<string, Promise<void>>` so concurrent compositions await the same load, and guarded by `if (!keys.size)` against the race that emptied the index — three bugs found and fixed by the visual harness. Validated on GEED ch.1 FR: 7 regions composed (722,316 bytes of webp, ~700 ms), identical output under concurrency.
- **Language flags in the list**: every entry shows the Unicode flag of its locale (🇬🇧🇫🇷🇪🇸🇮🇩🇩🇪🇵🇹🇸🇦🇹🇷…), visible from startup without a refresh — including for Manga rebuilt from the cache. The shared helper `lib/flags.ts` (`ExtractUnicodeFlagFromTags`) recognises `^[\p{RI}\p{Extended_Pictographic}\uFE0F]+` sequences and avoids the `slice(0, 4)` "🌐 M" artefact. Root bug fixed additively: `MangaPlugin.Prepare()` rebuilds Manga from the local cache through `CreateEntry(id, title)` without tags, hence the `MangaScraper.GetMangaTags(identifier)` hook (default `[]`, no impact on other connectors) propagated by `MangaPlugin.CreateEntry`; KomaScans overrides `GetMangaTags` with `[MapLanguageTag(identifier)]`. Cache format unchanged.

### Changed

- **“ChainsmokerNeko” identity throughout the application**: title bar, header, home page, startup guide, settings window, content-area breadcrumb, Electron splash and boot screen now display ChainsmokerNeko, as do the bookmark export (`ChainsmokerNeko (date).bookmarks`), the EPUB `generator` metadata and the NW.js build title. The 13 Crowdin locales stay untouched: the name replacement is applied once when the resources are bound in `Localization.ts` (`ApplyBrandName`), Arabic transliteration « هاكونيكو » included, while the external “HakuNeko Assistant” extension keeps its name in every language (guard on the `assistant`/`asistente`/`助理`/`مساعد` forms). Credits for the original project added on the home page (HaruNeko, then HakuNeko, both linked) and kept in `og:description`; `productName` becomes `ChainsmokerNeko` → `ChainsmokerNeko.exe` and local zip `chainsmokerneko-electron-v{version}-win32-x64.zip`, with the user profile `%APPDATA%\ChainsmokerNeko` unchanged. Internal identifiers (`window.HakuNeko`, theme key `hakuneko`, IndexedDB `HakuNeko`, RPC path `/hakuneko`) are kept so nothing breaks.
- **Validation**: `npm run check` green (versions + ts + eslint + svelte-check + vue-tsc + coding rules) and 2,285 tests green across 37 files.

### Fixed

- **Auto-update returning 404**: `AppUpdate` built `hakuneko-{platform}.zip` while the release publishes `ChainsmokerNeko-v{version}-{platform}.zip` — so the update download from the banner always failed. The asset name, the User-Agents and the temporary directory now follow the real product name, the `repository` config already targeting `Endymi0n74/ChainsmokerNeko`.

## [3.0.8] - 2026-09-28

### Added

- **New KomaScans connector** (`komascans.com`): the catalogue is rebuilt from the sitemaps — `series-0.xml` for English (8,176 series) and `series-{locale}.xml` per locale (~156 entries each), taking ~3 s, with titles reconstructed from the slugs (`Log-Leveling-Lawyer` → `Log Leveling Lawyer`, ~90 % fidelity), sorted alphabetetically by the connector (the UI does not sort) and tagged with each locale's language (the site is already declared multilingual: `Tags.Language.Multilingual`). Chapters use a **fast-then-complete hybrid**: the series page only hydrates a maximum of 50 chapters (~1.5 s is enough for Nano Machine), and when `firstChapter` is missing from that partial list (truncated series: 331 real chapters for 50 hydrated) completion falls back to the `chapters-N.xml` (English) / `chapters-{locale}-N.xml` (other locales) sitemaps, in batches of 4 requests to bound memory — ~45 s for the full Nano Machine. Chapters are ordered **descending** (engine convention) and carry no `publishedAt` (the sitemaps' `lastmod` is an import date, not a publication date). Pages are extracted from the episode's RSC payload and ordered by `position` (the HTML only holds the video players), images are served through `ImageAjax` with real type detection; `Initialize()` opens no browser window (the API is public) and `ValidateMangaURL` also accepts `/read/...` URLs (normalised to `/series/...`). **Localized chapter labels**: the chapter title stored by the site is English for *every* locale (its translation only exists in the rendered HTML — "Chapitre 1 VF", "Capítulo 1 en español"), hence the pure function `LocalizeChapterWord`, which swaps the `Chapter` word for the one the site itself uses for that locale: `Chapitre` (fr) and `Capítulo` (es) **only**, the seven remaining locales being displayed as `Chapter` on the site — the connector therefore never diverges from the source, and titles without a chapter word (`Start Reading`, `107: Special Forces <4>`) or already localized are left untouched. **Known limitation — content not composed outside English**: the translation only exists **rendered by the site** (`<img src={page.url}>` plus an SVG overlay drawn in the browser from `translationOverlay.cleanLayerUrl`, the patch layer, and `translationOverlay.translation.regions[]`, the positioned text); no server-side composite is exposed (the APIs are limited to `audience`/`views`/`progress`/`comments`, `renderKind: null`, no export), and `pages[].url` points to **the very same file** as the English version (`sameUrl: true`, 622,704 bytes of webp for chapter 1 of *The Greatest Estate Developer*): HakuNeko therefore downloads the base image, **the content of the fr/es/de/id/pt/ar/tr chapters stays English** — only the labels are localized. Scope: 8,181 English series against 19 French and 22 per other locale (1 to 4 chapters each). +31 unit tests over the exported pure functions (`SeriesTitleFromSlug`, `MapChapterNumber`, `MapChapterTitle`, `LocalizeChapterWord`, `ResolveSeriesIdentifier`, `HydratedChapter`) and an e2e fixture; `npm run check` with 0 errors and 0 warnings, 2,232 unit tests green, e2e 5/5.

## [3.0.7] - 2026-09-27

### Fixed

- **JapScan — the download aborted itself while the pages were still being resolved** ("the chapter shows up in the viewer, I solve the puzzle, then the download times out"): two safety nets coming from the **same** commit contradicted each other. `CHAPTER_UPDATE_TIMEOUT_MS` (300 s) allowed `Media.Update()` to be long, but the `DownloadManager` stall guard (20 s without progress) cancelled the task **before** it — yet during `Update()` there is *no* progress at all, and that is expected: JapScan opens a visible reader window, waits for the user to solve the puzzle, then lazy-loads the pages. The task was therefore aborted ~20 s after the click while `Update()` kept running as a zombie until its 300 s, hence `Chapter update for Volume 22 timed out after 300000ms` even though the extraction eventually succeeded (204/204). The pages started afterwards were given an already-cancelled signal and **all** of them failed (204 errors in 17 ms); since `errors` was non-empty `Media.Store()` was never called: nothing was written to disk, and you had to click again — the second time the puzzle is already solved, `Update()` finishes under 20 s and everything works. The decision is now the exported pure function `StallTimeoutFor(status, progress)`: as long as no page has been fetched (`Downloading` with no progress) the bound is the resolution one, and the 20 s applies again as soon as a page has gone through or the task stores its result — the original intent ("never block the queue") is preserved, only its contradiction removed.
- **JapScan — the Cloudflare loop is gone ("puzzle to solve too often" + window looping while validating)**: two complementary causes, neither sufficient on its own.
  - **Puzzle detection tested existence instead of visibility**: `JapScan.ts` used `!!document.querySelector('#jc-overlay')` while the node **lingers in the DOM after resolution** (hidden via CSS — already documented in 3.0.3 for the collection). `CheckAntiScrapingDetection` therefore never returned `None`, `cleared` never became true in `PollForChallengeResolution` (which requires `antiScraping === None`), every window ended on a 150 s timeout and the connector re-opened a new one. Detection is now decided on the overlay's **visibility** (display/visibility/opacity/offsetHeight), exactly like `isBlocked()` in `JapScan.Extract.ts`; the pre-render announcement via `window.__captcha.needed` is still detected because the node does not exist yet at that point.
  - **A pre-existing `cf_clearance` was taken for a fresh one**: `PollForChallengeResolution` initialized `lastClearance` to `''`, so the **first** CDP read (~4 s after the window opened) made the previously **persisted** cookie look like a fresh clearance → `cleared = true` → `runScript()` ran **while the user was still validating**, the window destroyed itself, the extraction ran on a locked page (few pages) and triggered the next DRM window → another challenge to validate, in a loop. Same root cause as the 27 Sept CrunchyScan fix. The baseline is now the value read at `DOMReady` (same source as `ReloadStalledCloudFlareChallenge`) and only a genuine change or a clearance issued after that baseline ends the poller.
- **JapScan — window not shown in Automatic mode**: the Automatic branch of `FetchWindowPreloadScript` only called `win.Show()` for the opt-in "stalled reload" sites, whereas `1bb8d2fc1` had added it for every fork-handled site and `LESSONS.md` documents it as required ("JapScan and CrunchyScan need this window"). The `1dfea5555` refactor lost it along the way → the Cloudflare challenge ran in the background with no window → never resolved → timeout → re-opening. All fork-handled sites show the window again before starting the poller.
- **JapScan — parasitic thumbnails on chapters** (up to 4 extra pages: blank tiles, an ad, "Resource is not an image"): the reader mounts its own chrome images (`/images/top-banner-728x90.png`, `/images/donate.png`, ad creatives under `/imgs/japys/`) on the site host, and they pass the generic CDN test (JapScan-owned host + image extension) → the DOM path reported them as pages. The chrome filter only existed in the `adoptProbe` branch (taken only when the probe covers DOM+5 and the site's own announcement), so the three other branches (`drm`, plain DOM) returned the raw list — hence the "still 4 parasitic thumbnails" report while `dom: 17` was announced against `total: 13`. The filter is now an exported pure function `FilterSiteChrome()` applied **once** to `domLinks` before every branch: the `_banner_`/`/e44j82.jpg` markers, the document host / `www.` / apex outside the `/manga/` tree, the static asset directories (`/images/`, `/imgs/`, `/ad/`, …) and chrome file names on any other host; a `/manga/` entry on the document host is kept so the result can never be emptied if the site moves to a same-origin proxy. The log and diagnostics now report `chrome: N` plus `chromeDropped` to show exactly what was removed.

- **JapScan — the 4th parasitic thumbnail (fetched but never mounted)**: probe reading on a real chapter — `dom: 17` → `chrome: 3` removed → **14** delivered against `total: 13`, with a probe/DOM overlap of 0.929: exactly one DOM URL was missing from the site's `imgUrls` list, and that list held *exactly* `total` entries (matching the reader's own selector). It is a URL the site **fetches but never assigns to an `<img>`** (the very one raising the CORS error in the log): never displayed by the reader, therefore a candidate — and no host/path rule can tell it from a real page. `adoptProbe` only fired when the probe was **at least 5 links longer** than the DOM; the condition now also accepts the case where the probe **covers the announced total**, which yields exactly `total` pages in the site's own order. All 4 original thumbnails are now handled: 3 by `FilterSiteChrome`, the 4th by probe adoption.
- **JapScan — big chapters (200+ pages) needed 2-3 attempts until a timeout**: every stop condition (lazy-loader drain, page-selector walk, scroll loop) tested `seen.size`, which **also contains the site chrome** (3-4 entries passing the CDN test). The stop therefore fired N URLs too early, `finalize()` then stripped that chrome from the result, and `links.length` came back below `total` → `IsIncompleteReaderResult` triggered the DRM fallback window (or a failure) while every page was in fact there. The three conditions now use `contentSize()`, which applies **exactly** the same filtering as `finalize()`: the count being tested and the list being delivered can no longer disagree. Probes added on request: `probeMiss` (DOM URLs absent from the probe's `imgUrls` list, i.e. candidates that are not pages) and `budget` — active phase, `DEADLINE` when the 240 s hard timer won, why the drain stopped (`total`/`stall`/`budget`/`drm`), URLs found by the walk, budget left when it started and why it stopped (`timeout`/`complete`/`blocked`/`drm`/`no-urls`) — with a dedicated `[JapScan] … budget:` log line.
- **JapScan — extraction safety nets**: `filterSiteChrome` is wrapped in a `try/catch` (a filter error must never cost the whole chapter; falls back to the raw list) and `finalize()` now cancels the hard timer — without it a normal finalize was followed 240 s later by the timer, which re-ran `finalize()` and overwrote the reported phase.
- **JapScan — the drain stopped while the site was still building its URLs**: the waiting conditions (lazy-loader drain and scroll loop) only measured the DOM, which plateaus around ~110 images on a volume while the reader keeps assigning the announced pages' URLs. On a Cloudflare-throttled chapter the drain exited on `stall` at 24.1 s, **at the very moment the site completed its construction** (last assignment 33.4 s after the window opened, `fetch: 404 = 2` on the site's side) → `finalize()` cut the extraction mid-work. Both loops now use `progressSize()`, which returns `max(contentSize(), probeSize())` while the probe is still below the announced total: construction growth blocks the stall, and as soon as the probe covers the total it stops driving the wait — the normal path therefore keeps its previous timing exactly (on the successful attempts the probe is already complete before the drain). New `probe@drain` probe (construction size when the drain gave up) in the `[JapScan] … budget:` log line.
- **JapScan — a partial probe was rejected in favour of the DOM alone**: `adoptProbe` required the probe to **cover the announced total**, so an interrupted construction (167 URLs out of 204, see the fix above) was discarded entirely and the result fell back to the 106 DOM links — half the chapter, even though the other 61 URLs existed. The rule is now an exported pure function `ProbeAdoption(probeLen, domLen, total, anchor, overlap)` with a third way in: a **partial** probe is accepted when it still dominates the DOM (+5 links), covers at least 70% of the announced total and overlaps the DOM by 90% — beyond those thresholds the extra URLs are page content, not unrelated traffic. The result stays incomplete (the DRM fallback window is therefore still attempted), but the host now reports the long list instead of the short one. The diagnostics mark `adopt: "partial"` to tell this case apart from a full adoption, and `budget.probeAtDrain` shows whether the shortfall came from the site or from our own stop.

### Changed

- **Task logging**: `DownloadTask` never wrote its errors to the renderer log, so a failed task was indistinguishable from a slow one when reading the output — which made it impossible to tell a resolution timeout, a page timeout and a cancellation apart. A `[DownloadTask] <title>: N error(s) -> …` line is now emitted in the `finally`, and `PollForChallengeResolution` logs **on every round** `[KUMO] poll#N cf=… widget=… site=… clr=… cleared=…` to show which of its two conditions is holding. No behaviour change.
- **Readable cancellation message**: `DeferredTask` rejected with `new DOMException(null, 'AbortError')` — WebIDL converts `null` to the literal string `"null"`, so every cancelled page reported `null` as its error message without ever hinting at a cancellation. The message is now `Aborted` (already used by CrunchyScan).
- The `cf_clearance` baseline decision was extracted into exported pure functions (`NormalizeClearance`, `NextClearanceState`), the JapScan detection script into an exported constant (`JAPSCAN_CHALLENGE_DETECTION_SCRIPT`), the chrome filter into an exported pure function (`FilterSiteChrome`), the probe acceptance rule into an exported pure function (`ProbeAdoption`) and the stall guard decision into an exported pure function (`StallTimeoutFor`) so unit tests can cover them; the reader injection script is now exported as `BuildReaderScript` — its body lives in a template literal that `tsc` does **not** type-check, so one stray backtick in a comment closes it early and the break only shows up at injection time, invisible to `tsc` and to every other test. +4 guard tests (the rendered script must parse as JavaScript; the stop conditions must no longer read `seen.size`; the wait must follow the site's own construction; the script must go through the adoption rule that is itself under test) +4 tests for the resolution bound and the cancellation message; +35 tests (2199 total).

## [3.0.6] - 2026-09-27

### Fixed

- **CrunchyScan — Cloudflare loop gone (flashing window)**: the challenge reload compared `cf_clearance` against an empty baseline, so the previously **persisted** cookie triggered a `window.location.reload()` about 5 s after the window opened → the Turnstile restarted from scratch (flash) and any validation the user was in the middle of completing was cancelled → timeout. The baseline is now re-read on every `DOMReady` (CDP read guarded by a 5 s timeout) and the reload only happens when a **fresh** clearance was issued by the current document — the real "solved but never redirected" stall. Budget unchanged (1 navigation for CrunchyScan, 3 for the other opt-in sites).
- **CrunchyScan — no more series of timeouts**: every chapter opened its own DRM window (150 s each) while the session was not warmed up → one Cloudflare popup per downloaded chapter. After a failure, a **window-less probe** (403/503 status, `CF-Mitigated` header, interstitial title) now precedes any new window: still challenged → immediate failure with the localized Cloudflare message; session warmed up (plugin URL link or `cf_clearance` import) → the gate reopens by itself. An `Initialize()` failure is no longer cached for the whole session, which used to keep the connector broken until restart.

## [3.0.4] - 2026-09-05

### Added

- **Fork restructured into two branches**: `master` is back to being a pristine mirror of `manga-download/haruneko` (sync = `git pull` fast-forward, never any conflict); the v3 product line (v3.0.x, Cloudflare/Electron platform, kept sites) now lives on `chainsmoker`. `SYNC.md` documents the workflow and the fork-first merge procedure.
- **Upstream integration** (since v3.0.3) via two fork-first merges (`7d94f3a14`, `41431fcc8`): classic UI revamp (Svelte 5 migration, next-item preload in the viewer, faster quickaction fade…), new connectors (Batcave, LeerManhwas, Onisaga, WhyToon, AeroToon, MerlinShoujo, ManhwaNex, RinkoComics, RawFree, NovelDex template…), dozens of site recodes/fixes, removal of dead sites, dependency updates.
- **Sites kept despite their upstream removal**: MangaFury, ManhwaHub, JManga — fork-first policy: we keep and maintain what upstream abandons.

### Fixed

- **svelte-check at 0 errors / 0 warnings**: ported the `ViewerPreloadNextItem` setting (enum key + registry + settings block) missing from the `Settings` store — used by `ImageViewer.svelte`/`viewer/Settings.svelte`; `MediaSelect.svelte`: `scrollTop` made reactive (`$state`) and deprecated `on:scroll` replaced by `onscroll`.
- **13 Crowdin locales realigned with upstream** (`check:rules` forbids editing them by hand); fork-specific keys stay in `en_US.ts` — falls back to the key name while awaiting the Crowdin translation.

### Changed

- **Full validation**: check:ts/eslint/svelte-check/vue-tsc/rules/versions green on all 3 workspaces, 2155+ web unit tests passing, web + electron builds OK and the app launched in a boot test.
- **Safety**: no history lost — the old fork tip `70b2ccb89`/`7d94f3a14` remains covered by the tags `3.0.0`–`3.0.3`, `archive/*` and the `chainsmoker` branch.

> *Note (2026-09-05): after the v3.0.4 release, the `3.0.0`–`3.0.3` and `archive/*` tags were retired from the fork; the history remains reachable via the `chainsmoker` branch and the SHAs preserved in `SYNC.md`.*

## [3.0.3] - 2026-09-04

### Added

- **JapScan — reader-first volume extraction** (`JapScan.DRM.preload.ts`, `JapScan.Extract.ts`):
  a single visible reader window with the DRM bootstrap in preload; the site's protected script
  decodes the page list via CustomEvent once the puzzle is solved — removal of the parallel 2nd DRM
  window that was blocking (30s budget always exceeded by async `captcha_d.js`).
- **JapScan — page-selector walk**: when the reader's lazy-load plateaus (~110 images) while the
  page selector announces the real total, the remaining pages are fetched via the selector URLs
  (3 workers, 15s/timeout, 100s budget).
- **JapScan — source-breakdown diagnostics**: `ReaderExtraction` exposes `drm`/`dom`/`selector`/
  `probe` + phase durations (`puzzle`/`drain`/`walk`/`scroll`) and a `reader diag` JSON (real scroll,
  img inventory, resource-timing, selector, overlay) — log `[JapScan] /path/ -> N pages (...)`.
- **JapScan — full volume recovery via probe preload** (`DRM_URL_PROBE_PRELOAD`):
  a probe installed BEFORE any page script captures the CDN URLs built by the site at init
  (204/204 pages on Dreamland vol-24, 156/156 on Saint Seiya Dark Wing vol-7). The site builds
  all URLs in a single deterministic burst, but only mounts ~110 (reader virtualization);
  the probe recovers the missing ~90-94.

### Fixed

- **JapScan - "Chapter update … timed out after 120000ms" timeout**: `CHAPTER_UPDATE_TIMEOUT_MS`
  raised from 120s to 300s (real pipeline budget of puzzle + drain + walk) in `DownloadTask.ts` and
  `CollectionDownloadTask.ts`; the per-page stall stays bounded at 15s.
- **JapScan - residual overlay blocking collection**: collection no longer starts while the
  `#jc-overlay` puzzle is displayed and no longer stays stuck if the overlay persists in the DOM after
  resolution.
- **JapScan - parasitic N+1 page**: runs adopted by the probe no longer return `total+1` pages
  (a chrome image of the site or a token-refreshed remount was appended to the list) — `www.*` filters
  and `_banner_`/`e44j82.jpg` markers on the append.
- **JapScan - robust probe adoption guard**: anchored on the first 5 DOM URLs, match without
  query (token/redirect variants), forward/reversed detection, overlap ≥ 50%, hard deadline 240s
  (`EXTRACT_DEADLINE`) to never exceed the 300s host budget again.

## [3.0.2] - 2026-08-31

### Fixed

- **JapScan - puzzle not offered on volume change**: the anti-bot
  `#jc-overlay` puzzle is rendered asynchronously (AJAX call a few seconds after
  DOMReady, typically on the reader's 2nd consecutive request — download a volume
  then request another). The single DOMReady detection returned
  `None` too early: extraction started on a page about to be
  locked. Added a grace period in `FetchWindowPreloadScript`
  (fork-handled sites + visible window): re-polling of the site detection every
  2s for 16s, upgrade to Interactive/Automatic handling as soon as the
  puzzle appears. Lint: redundant parentheses removed in the
  `cleared` condition (`&&`/`||` precedence unchanged).
- **JapScan - missing pages + CDN 404s**: collection stopped on `atBottom`
  OR stability without waiting for the lazy-load to finish (pending images lost), and
  ran on a puzzle-locked page. Now: collection pauses while the puzzle is displayed
  (the user solves it in the visible window) with early exit if real images
  (`decodedBodySize > 10 ko`) are re-decoded (the overlay can persist in the DOM after
  resolution, like Turnstile); end of collection = bottom of page REACHED and stable (8 rounds);
  collection extended to generic `data-src` holders.

## [3.0.1] - 2026-08-28

### Fixed

- **Cloudflare PollForChallengeResolution**: revert of the hadWidget guard that blocked
  managed challenges (CrunchyScan). Back to the original widgetGone which works
  for all sites. Initial poll delay increased from 2s to 4s to let the
  Turnstile load.
- **JapScan - missing pages**: large chapters (150+ images) lost pages
  because the scroll stopped too early. DRM extraction + scroll launched in parallel,
  results merged and deduplicated. Scroll limit increased from 80 to 500 steps,
  stability detection added (20 steps without new images), timeout raised to 300s.

## [3.0.0] - 2026-08-26

> **Major.** Non-regression fixes, new connectors, advanced Cloudflare fix,
> virtual scroll bookmarks and complete repo cleanup.

### Added

- **MangaNova connector**: listing, chapters, pages (93 pages tested), WebP logo.
- **17 connectors wired** in `_index.ts`: Alphapolis, JapScan, MangaLi, MangaLink,
  MangaTR, MangaTilkisi, MangaTube, RainDropFansub, TruyenQQ — opt-in fork challenge
  handling for custom Cloudflare detection.
- **MangaNova e2e regression test**: 7 tests (catalog, chapters, pages, image).
- **ScanManga e2e regression test**: 5 tests (chapter, pages, image).
- **Cloudflare e2e regression test**: full manga → chapters → pages → image
  flow for MangaFire, Comix, MangaDrama.
- **VirtualList bookmarks fix**: the VirtualList component no longer activates when the
  Bookmarks plugin is selected — bookmarks all display without forced scroll.

### Fixed

- **ScanManga — sentinel cookies**: the server only serves chapters to requests
  without cookies. New sentinel `Cookie: __hkn_no_session_cookies__` consumed in
  the Electron `FetchProvider`.
- **ScanManga — reader API**: new endpoint `bqj.scan-manga.com/lel/<idc>.json`
  with `yf` token, WebGL/connection fingerprint, gzip decoding. Pagescript rewritten.
- **ScanManga — cookie injection**: session cookies are no longer injected into
  remote window requests (they keep their native cookies).
- **CrunchyScan — DRM cache**: DRM results are cached per chapter URL,
  preventing multiple windows.
- **Cloudflare classification**: site detections (AddAntiScrapingDetection) are
  tested in priority before the generic DOM heuristic (ChallengeReload).
- **CDP timeout**: `protocolTimeout` raised to 300s on the puppeteer `connect()` of
  the e2e fixture, to absorb network slowness on large listings (mangafire).

### Changed

- **Restricted cookie injection**: in `FetchProvider`, the merged session cookie
  injection is only applied to the app renderer's requests, not remote windows.
- **Opt-in fork challenge**: 8 custom-detection sites (Alphapolis, JapScan, etc.)
  use the fork challenge handling.

## [2.2.0] - 2026-08-22

### Removed

- **VirtualList**: removed from bookmarks and chapters lists. The component
  wasn't wired in upstream and caused a truncated display
  (scrollTop=0 without overflow-y:auto). Back to the classic {#each}.

## [2.1.2] - 2026-08-22

### Fixed

- **MangaDrama FetchPages**: replace regex literals with string checks to fix "Script failed to execute".
- **FetchProviderCommon**: [KUMO] diagnostic logs for runScript and redirect errors.

## [2.1.1] - 2026-08-20

### Added

- **Auto-update**: an "Install v…" button in the update notification
  downloads the platform zip from GitHub Releases, replaces the app
  and restarts it automatically. Falls back to the GitHub link in NW.js.
- **Improved scroll persistence**: the exact scroll position (pixel)
  is saved per chapter in addition to the image index, for precise
  restoration on webtoons/long strips.
- **Upstream connectors**: DivaScans, RawFree, Voratoon, WhyToon wired
  (cherry-picked from upstream). +8 available sites.
- **Linux .deb package**: added to the release workflow for Debian/Ubuntu
  distros (dpkg-deb).

## [2.1.0] - 2026-08-20

### Improved

- **MangaFire — list loading**: the API per-page limit went
  from 100 to 500 titles, reducing the number of requests from ~702 to
  ~141. Loading time drops from about 77s to ~15s (estimated).
  Graceful degradation if the server enforces a lower limit.
- **Upstream PRs relaunched**: rebased onto upstream/master (18 commits
  behind) — PR #1797 (Cloudflare fixes) and #1798 (perf optimizations)
  ready for review.

## [2.0.7] - 2026-08-20

### Fixed

- **JapScan — residual `.bin` file**: the download produced an empty
  `01.bin` file (0 bytes) next to the real images. Cause: the
  first URL collected by the reader returned an empty blob → MIME
  fingerprint failed → `.bin` extension. Two-layer fix: (1) image
  extension filter (`.jpg/.png/.webp/...`) on JapScan CDN URLs,
  (2) `DownloadTask` ignores empty blobs (`size === 0`) and re-indexes
  the remaining files for contiguous numbering (01, 02, …).

### Improved

- **Fuzzy Fuse.js search**: tightened options (`threshold: 0.4`,
  `minMatchCharLength: 2`, `fieldNormWeight: 0.3`) — far fewer
  false positives in fuzzy mode on the 70k MangaFire titles.
- **Persisted reading position**: the reading position (current image) is
  saved per chapter in `localStorage` and restored on
  opening — resume where you left off.
- **Cloudflare docs**: step-by-step guide for JapScan (anti-bot puzzle,
  initial warm-up) and CrunchyScan (same principle) added in
  `CLOUDFLARE.md` §§7-8.
- **Simplified build**: single script `bash scripts/bundle-x64.sh`
  (web + electron + x64 zip in one command, npm PATH managed).

## [2.0.6] - 2026-08-19

### Fixed

- **JapScan — image download**: `FetchPages` now opens the
  reader in a **visible window**, scrolls it to trigger
  lazy loading, then collects the CDN image URLs `*.japscan.foo`
  (`<img>` + network timeline, deduplicated) — with `CreateImageLinks` (DRM) as
  fallback. The `Referer` is that of the **chapter** (instead of the root) — cause
  of the 403 hotlink. `@Common.ImageAjax(true)` detects the type by bytes
  (`.jpg` files, no more black image).
- **Interactive challenge without navigation**: in `Interactive` mode, the window
  shows, then extraction restarts as soon as the challenge is lifted
  (bounded polling) — fixes the infinite spinner for "in-place" puzzles like
  JapScan's (`#jc-overlay`).
- **Diagnostics**: new `Diagnostics::WriteLog` IPC channel that writes to
  `userdata/diagnostics.log` (bounded at 5 MB, silent on error).
- Still a residual `.bin` at the chapter head (unrecognized non-image URL) —
  cosmetic, no impact on reading.

## [2.0.5] - 2026-08-18

### Added

- **Atomic version bump**: new script `scripts/bump-version.mjs`
  (alias `npm run bump:version`) — updates the three versioned `package.json`
  and inserts the CHANGELOG entry in a single step, refusing any
  execution if the manifests are misaligned, if the version already exists or if
  the semver format is invalid (`--dry-run` to preview). Eliminates the
  version misalignment that the CI guard detects.

## [2.0.4] - 2026-08-18

### Added

- **MangaDrama non-regression tests**: 12 unit tests lock down the
  chapter lock/unlock logic according to `is_purchased`.
  The rule is extracted into a pure `MapMangaDramaChapter` function,
  shared between the connector and the tests — the 🔒 lock can no longer
  regress without failing the suite.
- **CI version guard**: the three versioned `package.json` (root,
  web, electron) must share the same version before any build/release.
  A misalignment fails `push-ci` and `create-release` right from the start.

## [2.0.3] - 2026-08-18

### Fixed

- **MangaDrama**: **unpurchased** chapters show the 🔒
  lock and coin price again — the DOM overlay introduced in 2.0.1 was overriding the REST state
  (DOM items only carry `id`/`title`, so their lock state was
  always false) and visually unlocked every chapter. The app now
  trusts the `is_purchased` field of the API, correctly filled by
  the connected session: locked if not purchased, unlocked if purchased.

## [2.0.2] - 2026-08-18

### Added

- **Suggestions**: "Check for new chapters now" button on the
  Suggestions tile — triggers the bookmark scan without waiting for the configured
  period (still respects the "silent" setting that ignores sites
  requiring a browser window).

### Fixed

- **Linux snap bundle**: the snapcraft staging folders (`parts/`, `stage/`,
  `prime/`, created as root) are removed after the build — the
  3-OS release workflow no longer crashes when trying to attach a folder to the release.

## [2.0.1] - 2026-08-18

### Fixed

- **MangaDrama**: purchased (coin) chapters are no longer displayed as
  locked in the list — the lock state now respects the `is_purchased` field of the API
  and the rendered page (the real state for the connected
  user), instead of the sole `lock_type`.

### Added

- **Windows NSIS installer** (per-user, FR/EN bilingual, Add/Remove Programs,
  Start menu shortcuts, uninstaller): `hakuneko-electron-v2.0.1-win32-{ia32,x64,arm64}-setup.exe`
  in addition to the portable zips.
- **Linux snap bundle** (`.snap`) in addition to the AppImage, attached to the release
  GitHub (upload to the Snap Store stays opt-in via `SNAPCRAFT_STORE_CREDENTIALS`).

## [2.0.0] - 2026-08-18

> **Major.** ChainsmokerNeko is no longer a simple fork of HakuNeko: this
> version marks the move to a standalone product — complete Cloudflare
> bypass suite, massive performance optimizations, 3-OS distribution and
> bilingual releases.

### Added

- **Complete Cloudflare suite**: `cf_clearance` cookie import from
  Chrome/Edge (v10/v20 decryption + DPAPI, multi-browser fallthrough),
  manual paste as fallback, cookie persistence across restarts,
  "Clear Cloudflare cache" button, visible window only when a real
  widget is present.
- **MangaDrama**: account login, coin price display on the
  locked chapters, unlocking purchased chapters.
- **Configurable new-content scan**: recurrence (default 1440 min),
  lazy (triggered when opening the Suggestions view, never at
  boot) and silent (ignores sites requiring a visible window —
  CrunchyScan, JapScan, MangaFire, MangaLink, MangaTilkisi, MangaTR,
  RainDropFansub).
- **Automatic download** of new chapters under 48h from
  bookmarks (English versions only).
- **Automatic update** (electron-updater) with notification and button
  in the app.
- **Localized "no Electron environment" warning** when a
  connector requires a real browser window on a runtime that doesn't
  provide one.
- **Country flags** in front of chapter names.
- **Version displayed** in the sidebar, the reader footer, the
  splash screen and the settings.
- **3-OS distribution**: Windows bundles (ia32/x64/arm64), macOS (dmg),
  Linux (snap) built by CI; executable renamed `hakuneko(.exe)`.
- **FR/EN bilingual releases**, version/download badges, changelog and
  roadmap (`ROADMAP.md`).

### Changed

- **Performance**: virtualized chapter list (VirtualList, centralized
  subscriptions), sharded MediaLists store with on-the-fly diff (no more the
  91k-entry single blob), fuzzy Fuse.js search moved into a Web
  Worker, filter debounce with single sort, shared IndexedDB singleton.
- **Coral accent `#e5484d`** (danger semantics kept).
- **Default UA kept** (`Electron` segment) — eliminates the
  MangaFire challenge.
- **Bookmark scan**: no more Cloudflare window at launch.

### Fixed

- MangaFire / Comix / CrunchyScan Cloudflare loops (UA, reload poller,
  real widget control).
- MangaDrama login (non-shared session).
- Settings persistence on app close.
- v10 import: `RangeError expires_utc` (Edge closed) and 32-byte prefix of
  Chromium cookies.
- New-content scan that opened the window at every start; a failing site
  (e.g. CrunchyScan without `cf_clearance`) no longer blocks
  remembering the check.

## [0.1.15] - 2026-08-18

### Changed

- **Lazy new-content scan**: the bookmark check no
  longer runs at app startup — it only runs when the Suggestions
  view is displayed, at most once per period
  (`check-new-content-period`, default 1440 min). No more CrunchyScan Cloudflare window opening at launch.
- **"Check for new chapters without opening a window" setting**
  (enabled by default): during the check, sites whose
  operation requires a visible browser window (CrunchyScan) are
  ignored — no window opens during the scan. Disableable in
  Settings → General.

## [0.1.14] - 2026-08-17

### Added

- **Localized "no Electron environment" warning**: when a
  connector requires a real browser window (`FetchWindowScript`) on a
  runtime that doesn't provide one (web preview, Deno, Node…), the app displays a
  clear localized message instead of the opaque `InternalError`. Translated in
  the 14 locales, covered by 6 unit tests. Desktop behavior
  (Electron/NW.js) unchanged.

### Fixed

- **CI back to green**: three problems introduced by the 3-OS rewrite
  fixed — non-ASCII characters in YAML comments of workflows (ghost runs
  failing at 0s), `${{ runner.temp }}` in a job `env:` block forbidden, and
  top-level `extract-zip` import breaking the Windows bundles job (moved to
  lazy import, macOS/Linux only).

### Documentation

- Step-by-step **CrunchyScan warm-up guide** (CLOUDFLARE.md §7) + live test
  script verifying the `cf_clearance` snapshot (value, domain, persistence).
- **Release badges** (version + downloads of the latest release) in
  the French and English READMEs; download links verified (HTTP 200/206).

## [0.1.13] - 2026-08-17

### Added

- **"Clear Cloudflare cache" button** in Settings → General → Cloudflare
  bypass: clears in one click the `cloudflare-clearance.json` snapshot and all
  `cf_clearance` cookies of the shared session (to use when the cookie is
  stale and the site re-challenges). Returns a cleanup summary.

### Documentation

- **Bilingual README**: added `README.en.md` (complete English translation)
  with a language selector at the top of both files. Releases follow the
  same FR + EN convention.

## [0.1.12] - 2026-08-17

### Added

- **Update notification**: at launch, the app checks the latest
  GitHub release of the fork (`Endymi0n74/ChainsmokerNeko` via the `repository` field
  of the manifest) and displays a non-blocking toast "Update available — vX.Y.Z"
  with a download link to the release. Silent check on
  failure (offline, rate-limit, network outage) — never a blocking error.
  Semver comparison (`v` prefix tolerated), 15s timeout, a single GitHub API call
  per launch.

## [0.1.11] - 2026-08-17

### Added

- **`cf_clearance` cookie persistence**: the cookie obtained by solving a
  Cloudflare challenge (the "open the site" flow or import) is now
  saved in `cloudflare-clearance.json` (userData folder) and re-injected at
  startup with a fresh 30-day expiration. No more Cloudflare
  warm-up at every launch; a cookie that becomes invalid (revoked
  server-side or tied to another IP/UA) automatically falls back to the normal
  challenge flow that re-populates the snapshot.

### Fixed

- The `cf_clearance` set by the site as a **session cookie** (without expiration)
  was lost at app close → the warm-up restarted from zero at
  every restart.

## [0.1.10] - 2026-08-17

### Added

- **Cross-platform `cf_clearance` import**: automatic import now works
  on **Windows, macOS and Linux** (platform-specific AES key
  retrieval: DPAPI / Keychain + PBKDF2 / `peanuts` passphrase + keyring),
  without external dependency. Edge/Chrome profiles (and Chromium on Linux) are
  detected per OS; cookies decrypt in v10 AES-256-GCM (Windows)
  or v10/v11 AES-128-CBC (macOS/Linux). Algorithms verified against the
  Chromium source. The Windows path is validated for real (Edge v20 → Chrome v10,
  exact injected value, no regression).
- **"Test now" button** in Settings → General → Cloudflare bypass:
  verifies in one click whether the injected `cf_clearance` actually unlocks the site
  (fetch via the shared session + Cloudflare challenge detection).

### Changed

- Cloudflare documentation (`CLOUDFLARE.md` + README section) translated into
  English for non-French-speaking users.

## [0.1.9] - 2026-08-17

### Fixed

- **v10 `cf_clearance` import — integrity prefix removed**: Chromium 130+
  prefixes cookie values with a 32-byte integrity block before
  AES-256-GCM encryption. The v10 decryption did not remove it → the injected
  value contained 32 parasitic bytes. The prefix is now removed after
  decryption (validated for real on Chrome for Testing: Edge v20 import → Chrome
  v10, clean injected value).

## [0.1.8] - 2026-08-17

### Improved

- **Multi-browser `cf_clearance` import**: if Edge fails (locked or
  App-Bound Encryption v20), the import now tries **Chrome** before
  giving up. Documentation added (README + settings help text):
  v10 auto-read only works with **Chrome** or **Edge without ABE**;
  manual paste remains the universal fallback.

## [0.1.7] - 2026-08-17

### Fixed

- **`cf_clearance` import — crash fixed**: `expires_utc` (microseconds
  since 1601) exceeds `Number.MAX_SAFE_INTEGER` → node:sqlite raised a
  `RangeError` as soon as auto-read read a cookie (Edge/Chrome closed).
  The timestamp is now cast to TEXT in the query and parsed as BigInt.

## [0.1.6] - 2026-08-17

### Added

- **`cf_clearance` import from the real browser**: new
  "Cloudflare bypass" section in Settings → General. A button reads the cookie
  `cf_clearance` from Edge/Chrome (DPAPI + AES-256-GCM decryption of the SQLite
  store) and injects it into the shared session of the app; a
  **manual paste** field remains available when the browser is open (locked
  store) or protected by App-Bound Encryption (v20, detected with an
  explicit message).

## [0.1.5] - 2026-08-17

### Fixed

- **CrunchyScan — Cloudflare loop resolved**: three chained problems
  blocked the listing on the "One moment…" challenge:
  - the `cf_clearance` cookie is only issued when the remote window is
    **visible** → the window now shows for opt-in reload sites
    (CrunchyScan), without a flash for other sites (MangaFire,
    MangaDrama, Comix stay hidden);
  - `cf_clearance` is **httpOnly** → the poller reads it via the CDP debugger
    (`Network.getCookies`) instead of `document.cookie` (always empty);
  - reload budget **bounded globally at 3** (instead of an unbounded
    loop: ~35 navigations in 40s) and all pollers stopped at
    `destroy()`.

## [0.1.4] - 2026-08-17

### Added

- **MangaDrama login in the app**: the connector checks the session via
  the REST API (`/wp-json/wp/v2/users/me`). If the user is not logged in,
  a **visible window opens on `/my-account/`** to log in from
  the app — session cookies persist in the shared session and
  **purchased (coin) chapters unlock** (`is_purchased`,
  `InitMangaEncryptedChapter`). The window closes automatically as soon as the
  session is authenticated (5s poll, max ~5 min).

### Changed

- **MangaDrama — coin price visible**: coin-locked chapters
  now display their cost in the list (e.g. "Chapter 76 - Title
  (3 coins)"), information provided by the API (`lock_type`/`lock_value`).

## [0.1.3] - 2026-08-16

### Changed

- **Adaptive manga filter debounce**: the delay goes to **120 ms in substring
  mode** (default) instead of 200 ms — the measured E2E latency typing → list update
  drops from **~313 ms to ~192 ms** (see `BENCHMARKS.md`
  §1). **Fuzzy** mode (opt-in) keeps 200 ms: the Fuse.js search (~205 ms)
  runs in a Web Worker and a longer delay avoids stacking searches.

## [0.1.2] - 2026-08-16

### Changed

- **Differential manga list updates (`MediaLists`)**: on refresh,
  only the batches (`#0`, `#1`, …) whose content actually changed are
  rewritten (comparison `id` + `title`), instead of rewriting the total of
  batches at each update. Each batch is compared **one by one on the fly**
  (read then possible write), without ever materializing the whole old list in memory.
- **Measured gain (live, real IndexedDB — see `BENCHMARKS.md` §2)**: on a
  70,000-entry list, writes per refresh drop from **70** (full shard
  rewrite, v0.1.1) / 1 blob of 70k (mono-key, v0.1.0) to **0** on an
  unchanged list and **1–2** with a few changes. The wall-to-wall duration stays
  ~30 ms on NVMe (the network fetch of the 70k titles, ~77s, dominates the refresh) —
  the gain is structural: no systematic rewrite/clone, writes in
  O(changes) instead of O(list), and the old list is no longer materialized
  in memory. Regression tests also covering the shrink (purge of stale shards
  without rewriting unchanged shards).

## [0.1.1] - 2026-08-16

### Added

- **Automatic download of new chapters** in the settings (General
  tab): a button detects chapters published in the **last 48 hours**
  among the **bookmarks**, filters **English versions** and adds them to the
  download queue.
- `PublishedAt` field on the `Chapter` model: publication date reported from the
  site (MangaFire provides `createdAt` per chapter) and used by the "48h" filter.
- Unit test of the `ApplicationWindow::GetVersion` IPC channel
  (`ApplicationWindow_test.ts`, with `app.getVersion` mocked).
- **Language flags in front of chapters**: the country flag (emoji) is
  now displayed in front of each chapter name with a language tag,
  to distinguish versions (previously reserved for multilingual mode).
- **Version in the title bar and window title**: the app version
  (e.g. `v0.1.1`) is displayed next to the name in the AppBar and in the
  window title (`document.title`).
- **Version in the reader footer**: in fullscreen mode (image reading),
  a discreet footer displays `v0.1.1` at the bottom left.
- **Functional splash screen with version**: the Electron loading window
  (`OpenSplash`) actually displays at startup (it was ignored by
  `ShowWindow` on the main side) and displays the version read via IPC. The window is
  recreated cleanly at each display (fix of the `Object has been destroyed`
  on reload).
- **Minimum splash screen duration**: "Splash screen" setting in the General
  tab of settings that keeps the startup screen visible for at least the
  specified duration (0 = no minimum).

### Changed

- Bundle executables renamed **`hakuneko`** on all platforms
  (`hakuneko.exe` on Windows, `hakuneko` binary in the macOS .app and the Linux
  snap) instead of `hakuneko-electron`: the app runs under a process name
  distinct from `electron.exe`, which avoids closing it when killing test probes.
- **Smoothed manga search**: input is debounced (200 ms) and the list
  is sorted only once at load instead of being re-sorted at each keystroke
  (filtering preserves the already-sorted order).
- **Virtualized chapter list**: the chapter list of a manga now uses
  `VirtualList` (only visible rows are rendered, instead of the
  ~1,200 DOM nodes of a long series). Flag and download queue
  subscriptions are **centralized in the list** (one per list) and the state is
  passed to items via props, instead of ~2 subscriptions per chapter (thousands in total).
- **Sharded manga list (`MediaLists`)**: a site's list (e.g. ~70,000
  entries MangaFire) is no longer loaded/rewritten as a single mono-key blob; it is
  split into batches of 1,000 entries (keys `#0`, `#1`, … + meta `#meta`), with fallback
  on the old mono-key format and purge of obsolete batches upon update.
- **Fuzzy search in a Web Worker**: Fuse.js indexing and search
  now run in a worker (`FuseSearchWorker`) instead of the UI thread — the
  search (up to ~200 ms on 70,000 titles) no longer blocks the interface. The
  worker indexes the titles and returns indices, remapped afterwards to the items.

### Removed

- "**Save all images**" action of the image reader (overlaid button removed: deemed
  superfluous compared to standard chapter downloads).

### Fixed

- **Settings/bookmarks lost on close**: the local server chose a
  **random port** at each launch (`listen(0)`), which changed the origin
  `http://127.0.0.1:<port>` and reset IndexedDB/localStorage (therefore the
  settings and bookmarks) between two sessions. The server now listens on a
  **stable port** (64210, with fallback 64211–64225 then free port in case of collision),
  which preserves the origin and persistence from one session to the next.

## [0.1.0] - 2026-08-16

### Added

- Clean project version (`0.1.0`): bundles are now named
  `hakuneko-electron-v0.1.0-<platform>-<arch>.zip` instead of carrying Electron's version
  (`v43.3.0`); the version is also propagated to the embedded manifest and the snap.
- The app version is displayed in the settings ("HakuNeko v0.1.0") and in the
  "About" menu of the sidebar ("Using version 0.1.0"), read from the manifest
  via the `ApplicationWindow::GetVersion` IPC channel.

- **CrunchyScan** and **MangaDrama** connectors (scrapers + WAF), "New chapters" panel and improved reader UX.
- **Comix** connector fully rebuilt **without DRM** (~91,000 mangas, chapters and pages via the site's axios scripts).
- 17 new connectors.
- Context menu of the image reader: save / copy the image.
- Download button of the items in the classic interface + source display in case of list failure.
- E2E listing regression test for Cloudflare sites (`web/src/engine/websites/CloudflareList_e2e.ts`).

### Fixed

- **Infinite Cloudflare challenges** (MangaFire, Comix, CrunchyScan):
  - Standard UA kept: removal of the produced token (`hakuneko-electron/…`) from the user-agent instead of the `Electron` segment.
  - Shared Electron session with remote windows + partitioned cookies (`cf_clearance`) included in the fetch injection.
  - Auto-resolution of "managed" challenges in the background: removal of the `win.Hide()` (which paused the challenge) and grace delay before inspection of the page.
  - **Opt-in reload** of blocked challenges (`ChallengeReload.ts`, used by CrunchyScan).
- CrunchyScan downloads: retry (3×) with backoff + per-attempt timeout against intermittent Cloudflare 403s.
- **MangaFire** and **MangaDrama** scrapers.
- CrunchyScan moved to `crunchyscan.org`.

### Changed

- The web app is served by a **local HTTP server embedded** in the Electron client.
- Deterministic installation: `package-lock.json` committed + `npm ci` in CI.
- CI: typecheck + lint + svelte-check + vue-tsc + build (web/electron/nw) at each push, with npm cache and Electron binary.
- Removal of the Cloudflare deployment workflow inherited from upstream.

---

## Upstream history

The complete history (3,900+ commits) comes from [HaruNeko](https://github.com/manga-download/haruneko)
and from [HakuNeko](https://github.com/manga-download/hakuneko). This changelog only covers the
changes specific to this fork.


## Credits

Developed with vibe coding, assisted by **Codebuff (Kumo)** — 🤖 Generated with Codebuff · Co-Authored-By: Codebuff <noreply@codebuff.com>.

Développé en vibe coding avec l'assistance de **Codebuff (Kumo)** — 🤖 Generated with Codebuff · Co-Authored-By: Codebuff <noreply@codebuff.com>.