# Prototype local Rust / Tauri

Variante de validation Windows de ChainsmokerNeko (version 3.0.54, 19/12/2026). Elle remplace Electron par Tauri 2 et Rust et utilise la WebView2 déjà présente sous Windows. Le prototype n'est pas inclus dans les paquets publiés de la release.

## Périmètre validable

- Démarrage de l'application, splash, affichage du front web complet et contrôles de fenêtre.
- Couche IPC de base derrière `window.ipcRenderer`, sans modification du front web.
- Fenêtres distantes (`remote-*`) : ouverture, fermeture, visibilité, chargement d'URL avec options (`userAgent`, `httpReferrer`, `extraHeaders`), exécution de script avec retour de valeur, événements `OnDomReady` et `OnBeforeNavigate`.
- Fenêtres de site (`website-*`, ex. JapScan) : vraie fenêtre Tauri visible créée dans l'environnement WebView2 auxiliaire, cookies synchronisés avec la fenêtre principale, titre suivi, réutilisation et focus (`ApplicationWindow::FocusWebsiteWindow`).
- Couche `FetchProvider` : en-têtes `X-FetchAPI-*`, fusion des cookies, cookie sentinelle `__hkn_no_session_cookies__`, protection `Origin`/`Referer` de l'hôte local, options de `LoadURL` par fenêtre, `FetchRaw`.
- `SendDebugCommand` via le protocole DevTools de WebView2 (utilisé par `Network.getCookies` et `Page.getFrameTree`).
- Fenêtres de défi Cloudflare : validation manuelle du Turnstile dans une fenêtre visible, injection du cookie `cf_clearance`.
- Listes de chapitres des favoris validées sur MangaDex, Comix, MangaFox, MangaFire, MangaNova, MangaDrama, Shueisha, Seimanga, MangaMoins et JapScan.

## Validation (18-19 décembre 2026)

Validations exécutées sur des copies du profil réel ; le profil réel n'est pas modifié par les essais.

- MangaFire : 86/86 favoris affichent leurs chapitres (API v2, réponses chiffrées `x-enc: 1`) ; un titre déplacé est retrouvé par recherche ; un refus 403 JSON de l'API affiche une erreur explicite ; lecteur vérifié (22/22 images).
- MangaFox : cookie `isAdult` posé par `cookieStore.set` et synchronisé avant la requête des chapitres ; fiches avec avertissement d'âge validées (`Fairy Tail: 100 Years Quest` 243/243) ; `Kuroshitsuji` nécessite l'URL `/manga/kuroshitsuji_1/` (l'ancienne `/manga/kuroshitsuji/` répond 404).
- MangaDex (`Under Ninja`, 93 chapitres), MangaMoins (`Hunter X Hunter`, 40 chapitres, Turnstile validé), JapScan (Turnstile validé à la main, chapitres chargés, fenêtre de site `website-*` ouverte puis lecteur), Comix, MangaNova, MangaDrama, Shueisha, Seimanga : listes de chapitres chargées.
- `run.ps1 -Test` : 27/27 tests.

## Ce que fait le prototype

- Sert le front web existant (`web/build`) sur `http://127.0.0.1:64211`, avec repli sur `64212` à `64226` puis un port système.
- Ouvre la fenêtre principale sans cadre, avec le splash et les contrôles réduire / agrandir / restaurer / fermer.
- Intercepte les requêtes avec `WebResourceRequested` (réécriture des en-têtes, cookies, options de chargement) et évalue les scripts des fenêtres distantes par CDP `Runtime.evaluate` (`awaitPromise: true`, `returnByValue: true`).
- Isole `--disable-web-security` dans l'environnement WebView2 de la fenêtre principale (`<profil>/webview2`), comme `webSecurity: false` dans Electron ; les fenêtres `remote-*` et `website-*` utilisent un second environnement (`<profil>/webview2-sites`) sans ce drapeau, pour que Cloudflare Turnstile puisse se valider.
- Synchronise les cookies entre les deux environnements par CDP (`cookie_sync.rs`, clés normalisées, politique unique `sync_action`/`plan_window_cookie_sync`, sérialisée par fenêtre, budget de 3 s à la fermeture d'une fenêtre).
- Écrit les diagnostics dans `<profil>/diagnostics.log`.

## Limites connues

- La synchronisation des cookies entre `webview2` et `webview2-sites` est périodique (environ 0,5 s) et ne partage pas les autres états du navigateur (localStorage, IndexedDB, cache).
- `window.open` renvoie `null` dans la fenêtre principale (WebView2 impose le même environnement pour la fenêtre cible) ; le front confirme l'ouverture via `ApplicationWindow::FocusWebsiteWindow`.
- Les en-têtes de réponse ne sont pas modifiés (pas de suppression de `Link` ni de nettoyage `Set-Cookie` partitionné comme dans Electron).
- Pas de gestionnaire RPC pour l'extension, ni de mise à jour automatique (`AppUpdate::Check` renvoie `null`), ni d'import automatique de `cf_clearance` depuis Edge ou Chrome.
- Les événements de navigation des fenêtres distantes ne couvrent que la frame principale.
- Pas de migration du profil Electron : le profil WebView2 est neuf.
- Pas de paquet installable : lancement local uniquement. Le binaire utilise `web/build` du dépôt ou `CHAINSMOKERNEKO_WEB_ROOT`.

## Lancer la validation

Le script redirige Cargo, les fichiers temporaires et le profil WebView2 dans `.tmp`, à l'intérieur du dépôt. Sans variable préalable, il utilise le profil `.tmp/rust-profile`. Pour valider sur une copie sans toucher au profil réel, définir `CHAINSMOKERNEKO_RUST_PROFILE` avant l'appel (le script vérifie que le dossier existe) ; `CHAINSMOKERNEKO_WEB_ROOT` est respecté de la même façon.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1
```

Exemple sur une copie du profil réel :

```powershell
$env:CHAINSMOKERNEKO_RUST_PROFILE = "D:\Codex\haruneko\.tmp\rust-profile-copie"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Release
```

Compilation seule, build release, débogage WebView2 sur un port local :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -BuildOnly
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Release -BuildOnly
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -RemoteDebuggingPort 9333
```

Le front doit être construit avant la compilation : `npm run build --workspace=web`.

## Tests et binaires locaux

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Test
```

- Développement : `.tmp/rust-target/debug/chainsmokerneko-rust.exe`
- Release : `.tmp/rust-target/release/chainsmokerneko-rust.exe`
- Profil : `.tmp/rust-profile` (`webview2`, `webview2-sites`, `diagnostics.log`), ou copie via `CHAINSMOKERNEKO_RUST_PROFILE`
- Cible Cargo : `.tmp/rust-target` ; cache Cargo : `.tmp/cargo-home`

Le prototype utilise le port `64211` s'il est libre. Si Electron tourne encore sur ce port, il bascule sur `64212`.
