# Variante Rust / Tauri (Windows)

Variante Windows de ChainsmokerNeko (Tauri 2 + Rust + WebView2), publiée à partir de la 3.0.55 ; c'est désormais la seule cible des évolutions et la seule variante publiée dans les releases (les jobs CI des paquets Electron ont été retirés ; la 3.0.56 reste la dernière release à contenir les paquets Electron). Le front web est le même que celui d'Electron. La version courante est celle de `src-tauri/Cargo.toml` et de `package.json` (alignées par `check:versions`).

## Télécharger et lancer

- Release : seul artéfact publié, `ChainsmokerNeko-Rust-v<version>-win32-x64.zip` (portable, Windows 10/11 x64), construit par le job CI `bundles-rust` (`app/rust/scripts/bundle-x64.mjs`).
- Extraire le dossier, puis lancer `ChainsmokerNeko-Rust.exe` ; le dossier `web/`, `ffmpeg.exe` et `FFMPEG-LISEZMOI.txt` doivent rester à côté de l'exécutable.
- Données et profil WebView2 : `%APPDATA%\ChainsmokerNeko-Rust` (séparés d'Electron `%APPDATA%\ChainsmokerNeko` ; aucune migration du profil Electron).
- Mise à jour automatique : au démarrage et depuis « Check for updates », l'application interroge la dernière release GitHub (une requête par heure au maximum) ; « Install vX » télécharge `ChainsmokerNeko-Rust-v<version>-win32-x64.zip`, remplace les fichiers du dossier de l'exécutable puis relance l'application. Seuls les builds portables (`--features portable`, comme le zip publié) installent une mise à jour ; un build de développement la refuse. Le profil `%APPDATA%\ChainsmokerNeko-Rust` est conservé.
- Port local : `127.0.0.1:64211`, avec repli `64212` à `64226` puis port système si 64211 est occupé ; Electron et la variante Rust peuvent tourner en même temps.
- FRAnime (page `/franime`, entrée « FRAnime » de la barre latérale et tuile de l'accueil) : catalogue, recherche, saisons/épisodes, VF/VO, lecteurs `uqload`, `filemoon` et `sendvid`, résolution du flux et téléchargement par ffmpeg. Les vidéos sont enregistrées dans `%USERPROFILE%\Downloads\ChainsmokerNeko\FRAnime\<titre>\Saison N` (surcharge `CHAINSMOKERNEKO_DOWNLOAD_DIR`).

## Périmètre validable

- Démarrage de l'application, splash, affichage du front web complet et contrôles de fenêtre.
- Couche IPC de base derrière `window.ipcRenderer`, sans modification du front web.
- Fenêtres distantes (`remote-*`) : ouverture, fermeture, visibilité, chargement d'URL avec options (`userAgent`, `httpReferrer`, `extraHeaders`), exécution de script avec retour de valeur, événements `OnDomReady` et `OnBeforeNavigate`.
- Fenêtres de site (`website-*`, ex. JapScan) : vraie fenêtre Tauri visible créée dans l'environnement WebView2 auxiliaire, cookies synchronisés avec la fenêtre principale, titre suivi, réutilisation et focus (`ApplicationWindow::FocusWebsiteWindow`).
- Couche `FetchProvider` : en-têtes `X-FetchAPI-*`, fusion des cookies, cookie sentinelle `__hkn_no_session_cookies__`, protection `Origin`/`Referer` de l'hôte local, options de `LoadURL` par fenêtre, `FetchRaw`.
- `SendDebugCommand` via le protocole DevTools de WebView2 (utilisé par `Network.getCookies` et `Page.getFrameTree`).
- Fenêtres de défi Cloudflare : validation manuelle du Turnstile dans une fenêtre visible, injection du cookie `cf_clearance`.
- Listes de chapitres des favoris validées sur MangaDex, Comix, MangaFox, MangaFire, MangaNova, MangaDrama, Shueisha, Seimanga, MangaMoins et JapScan.
- FRAnime (phase 1) : résolution API et extracteurs `uqload`, `filemoon` et `sendvid` validés en direct le 20 décembre 2026 (HLS uqload, MP4 sendvid, HLS 1080p filemoon) ; téléchargements ffmpeg et interface à confirmer dans l'application.

## Validation (18-19 décembre 2026)

Validations exécutées sur des copies du profil réel ; le profil réel n'est pas modifié par les essais.

- MangaFire : 86/86 favoris affichent leurs chapitres (API v2, réponses chiffrées `x-enc: 1`) ; un titre déplacé est retrouvé par recherche ; un refus 403 JSON de l'API affiche une erreur explicite ; lecteur vérifié (22/22 images).
- MangaFox : cookie `isAdult` posé par `cookieStore.set` et synchronisé avant la requête des chapitres ; fiches avec avertissement d'âge validées (`Fairy Tail: 100 Years Quest` 243/243) ; `Kuroshitsuji` nécessite l'URL `/manga/kuroshitsuji_1/` (l'ancienne `/manga/kuroshitsuji/` répond 404).
- MangaDex (`Under Ninja`, 93 chapitres), MangaMoins (`Hunter X Hunter`, 40 chapitres, Turnstile validé), JapScan (Turnstile validé à la main, chapitres chargés, fenêtre de site `website-*` ouverte puis lecteur), Comix, MangaNova, MangaDrama, Shueisha, Seimanga : listes de chapitres chargées.
- `run.ps1 -Test` : tests Rust (serveur local, bridge IPC, Cloudflare, synchronisation des cookies, FetchProvider, chemins, mise à jour) verts ; 45/45 en mode défaut et 45/45 avec `-Portable` le 19 décembre 2026 (12 tests `update` : comparaison et validation de versions, payload GitHub, cache horaire, échappement batch, zip réel, HTTP local via `curl.exe`). Le 20 décembre 2026 : 56/56 avec les 11 tests `ffmpeg` (recherche du binaire, dossier de destination, assainissement des chemins, arguments, progression, clés de sortie, copie locale réelle par ffmpeg avec événements de progression et de fin, annulation réelle avec suppression du fichier partiel).
- FRAnime (phase 1, 20 décembre 2026) : tests Vitest ciblés `web/src/engine/franime` 50/50 ; extracteurs réels uqload/sendvid/filemoon 3/3 en direct (test temporaire supprimé) ; `npm run check:ts`, `check:lint`, `check:svelte` et `npm run build --workspace=web` verts ; `cargo build --release --features portable` vert (52 s) ; zip `bundle-x64.mjs` avec le nouveau binaire, `web/build` et `ffmpeg.exe` : 41 494 240 o, 32 entrées (`ffmpeg.exe` et `FFMPEG-LISEZMOI.txt` inclus). Application extraite et lancée en sandbox (APPDATA/LOCALAPPDATA/TEMP redirigés, sans `CHAINSMOKERNEKO_*`) : `Ffmpeg::Check` → ffmpeg 6.0 essentials trouvé à côté de l'exécutable ; page FRAnime ouverte depuis la barre latérale, catalogue 2 555 animes, recherche « Naruto » (17 résultats), Boruto S01E01 VF via filemoon résolu en HLS 1080p (221,2 Mo), téléchargement ffmpeg suivi jusqu'à 44 % (97 Mo, 62,1x) puis annulé → « Téléchargement annulé. » et fichier partiel supprimé ; processus de test arrêté, instance utilisateur intacte, sandbox supprimée.
- Mise à jour Rust : contrôle réel du cycle d'installation dans `.tmp` (19 décembre 2026, exécutable portable et front construits localement, zip réel préparé par `prepare_install`) : fichiers remplacés (28 copiés, `LISEZMOI.txt` OLD → NEW), journal `updated to 3.0.56`, dossier temporaire et script `.bat` supprimés, application relancée avec le profil sandbox en `mode=portable` sur le port 64212 (64211 occupé par l'instance de l'utilisateur), HTTP 200, puis `[ipc] AppUpdate::Check` réel suivi de `[update] aucune nouvelle version` dans `diagnostics.log` (dernière release GitHub 3.0.55 = version courante) ; arbre de test arrêté, processus utilisateur (PID 17016) intact. Second passage avec des chemins contenant espaces, `&` et accents (`essai maj & Télé`, argument `--user-data-dir=D:\data & tests\100% Télé`) et un fichier de destination verrouillé 5 s : le journal montre deux `Violation de partage` (échecs `xcopy`), puis la copie réussit (28 fichiers, `updated to 3.0.56`) grâce aux relances ; redémarrage portable et HTTP 200 à nouveau.
- Zip portable 3.0.55 contrôlé localement : extrait dans `.tmp`, lancé sans variable `CHAINSMOKERNEKO_*` avec `APPDATA`/`LOCALAPPDATA`/`TEMP` redirigés ; le serveur sert le dossier `web/` voisin de l'exécutable, HTTP 200 sur 64211, profil créé dans `%APPDATA%\ChainsmokerNeko-Rust`, fenêtre et processus actifs, fermeture propre.

## Ce que fait la variante

- Sert le front web existant (`web/` à côté de l'exécutable, ou `web/build` du dépôt en développement, ou `CHAINSMOKERNEKO_WEB_ROOT`) sur `http://127.0.0.1:64211`, avec repli sur `64212` à `64226` puis un port système.
- Ouvre la fenêtre principale sans cadre, avec le splash et les contrôles réduire / agrandir / restaurer / fermer.
- Intercepte les requêtes avec `WebResourceRequested` (réécriture des en-têtes, cookies, options de chargement) et évalue les scripts des fenêtres distantes par CDP `Runtime.evaluate` (`awaitPromise: true`, `returnByValue: true`).
- Isole `--disable-web-security` dans l'environnement WebView2 de la fenêtre principale (`<profil>/webview2`), comme `webSecurity: false` dans Electron ; les fenêtres `remote-*` et `website-*` utilisent un second environnement (`<profil>/webview2-sites`) sans ce drapeau, pour que Cloudflare Turnstile puisse se valider.
- Synchronise les cookies entre les deux environnements par CDP (`cookie_sync.rs`, clés normalisées, politique unique `sync_action`/`plan_window_cookie_sync`, sérialisée par fenêtre, budget de 3 s à la fermeture d'une fenêtre).
- Mise à jour intégrée (`update.rs`) : `AppUpdate::Check` lit `https://api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest` avec `curl.exe` (repli PowerShell `Invoke-WebRequest`), compare la version comme Electron et mémorise le résultat une heure, échecs compris ; des appels simultanés partagent une seule requête. `AppUpdate::DownloadAndInstall` n'accepte qu'une version valide (chiffres, points, suffixe `-…`) et strictement plus récente, télécharge le zip avec `curl.exe` (`--retry 3`, erreur HTTP explicite `download failed (404)`), l'extrait avec `tar.exe` (repli `Expand-Archive`), vérifie `ChainsmokerNeko-Rust.exe` et `web/index.html`, puis écrit un script `.bat` à la racine du dossier temporaire, hors du dossier supprimé, créé exclusivement (`create_new`). Le script attend la sortie de l'application (`ping`, sans entrée console), copie avec `xcopy` en réessayant tant que l'ancien exécutable est verrouillé (20 essais), supprime le dossier temporaire, relance l'exécutable avec ses arguments échappés (`%` doublé) puis s'efface (`(goto) 2>nul & del "%~f0"`). Les chemins passent par des variables d'environnement (`CSNK_UPDATE_*`) : le script reste ASCII même avec des dossiers accentués ou contenant `%`. L'application quitte une seconde après le lancement du script ; si la copie échoue, l'ancienne version redémarre et le détail est écrit dans `%TEMP%\chainsmokerneko-rust-update-<version>.log`. Le dépôt source est une constante (`Endymi0n74/ChainsmokerNeko`) : aucune configuration ne peut le rediriger.
- FRAnime (`web/src/engine/franime/`) : résolution API cadencée (1,5 s minimum entre appels, réessais sur 429), extracteurs `uqload`, `filemoon` (attestation ECDSA P-256, preuve de travail `gr`/`wr`, déchiffrement AES-256-GCM) et `sendvid`, lecteurs non pris en charge désactivés (sibnet répond 403, vidmoly non activé).
- ffmpeg embarqué (`ffmpeg.rs`) : canaux IPC `Ffmpeg::Check`, `Ffmpeg::Download`, `Ffmpeg::Cancel` et événements `Ffmpeg::Progress`, `Ffmpeg::Completed`. ffmpeg est cherché dans `CHAINSMOKERNEKO_FFMPEG`, à côté de l'exécutable, dans `.tmp/ffmpeg/ffmpeg.exe` en développement puis dans `PATH`. Chaque téléchargement lance `ffmpeg -hide_banner -loglevel error -nostdin -y -progress pipe:1 -nostats -i <url> -c copy <sortie>` sans fenêtre console ; la progression (`total_size`, `out_time_us`, `speed`) est émise au plus toutes les 250 ms, l'annulation tue le processus et supprime le fichier partiel ; un second téléchargement vers le même fichier de sortie est refusé pendant qu'un job tourne. Le suivi est porté par un store partagé (`FranimeDownloads`) qui reste actif en changeant de page ou d'épisode. Dossiers et noms de fichiers sont assainis (traversées supprimées, noms réservés Windows préfixés, `.mp4` forcé) et restent sous le dossier de téléchargement (par défaut `%USERPROFILE%\Downloads\ChainsmokerNeko`).
- Écrit les diagnostics dans `<profil>/diagnostics.log`.

## Limites connues

- La synchronisation des cookies entre `webview2` et `webview2-sites` est périodique (environ 0,5 s) et ne partage pas les autres états du navigateur (localStorage, IndexedDB, cache).
- `window.open` renvoie `null` dans la fenêtre principale (WebView2 impose le même environnement pour la fenêtre cible) ; le front confirme l'ouverture via `ApplicationWindow::FocusWebsiteWindow`.
- Les en-têtes de réponse ne sont pas modifiés (pas de suppression de `Link` ni de nettoyage `Set-Cookie` partitionné comme dans Electron).
- Pas de gestionnaire RPC pour l'extension, ni d'import automatique de `cf_clearance` depuis Edge ou Chrome.
- Les événements de navigation des fenêtres distantes ne couvrent que la frame principale.
- Pas de migration du profil Electron : le profil WebView2 est neuf (`%APPDATA%\ChainsmokerNeko-Rust`).
- Uniquement le zip portable Windows x64 : pas d'installeur NSIS/MSI, pas d'autres architectures, pas d'autres systèmes.
- FRAnime : sibnet n'est pas couvert (HTTP 403 « Request forbidden by administrative rules ») et vidmoly n'est pas activé ; seuls `uqload`, `filemoon` et `sendvid` sont résolus. Le téléchargement ffmpeg est disponible uniquement dans la variante Rust.

## Développement et tests

Le script `run.ps1` redirige Cargo, les fichiers temporaires et le profil WebView2 dans `.tmp`, à l'intérieur du dépôt. Sans variable préalable, il utilise le profil `.tmp/rust-profile`. Pour valider sur une copie sans toucher au profil réel, définir `CHAINSMOKERNEKO_RUST_PROFILE` avant l'appel (le script vérifie que le dossier existe) ; `CHAINSMOKERNEKO_WEB_ROOT` est respecté de la même façon.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1
```

Compilation seule, build release, tests, build portable, débogage WebView2 sur un port local :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -BuildOnly
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Release -BuildOnly
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Release -BuildOnly -Portable
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -Test
powershell.exe -NoProfile -ExecutionPolicy Bypass -File app/rust/run.ps1 -RemoteDebuggingPort 9333
```

Le front doit être construit avant la compilation : `npm run build --workspace=web`. `-Portable` ajoute `--features portable` : c'est ce mode qu'utilisent la CI (`cargo build --release --features portable`) et le zip publié.

Emballage du zip portable (même commande que la CI, après un build release `-Portable` ou `--features portable`) :

```bash
node app/rust/scripts/bundle-x64.mjs --binary .tmp/rust-target/release/chainsmokerneko-rust.exe
```

Par défaut, le script lit `app/rust/src-tauri/target/release/chainsmokerneko-rust.exe` (chemin de la CI), `web/build`, et écrit `app/rust/bundle/ChainsmokerNeko-Rust-v<version>-win32-x64.zip` ; options `--binary`, `--web`, `--output`, `--ffmpeg` et variables `CHAINSMOKERNEKO_RUST_BINARY` / `CHAINSMOKERNEKO_FFMPEG`. Il refuse un binaire sans le marqueur du mode portable (`chainsmokerneko-portable-build`), vérifie le contenu du zip (`ChainsmokerNeko-Rust.exe`, `ffmpeg.exe`, `FFMPEG-LISEZMOI.txt`, `web/index.html`, `LISEZMOI.txt`) et supprime son dossier de préparation temporaire ; l'outil zip est partagé avec Electron dans `app/zip-archive.mjs`.

ffmpeg embarqué : sans `--ffmpeg`, le script télécharge FFmpeg 6.0 essentials (build `eugeneware/ffmpeg-static` b6.0, GPL v3) dans `.tmp/ffmpeg/` et vérifie les SHA-256 de l'archive (`450d6622…`) et du binaire décompressé (`e9fd5e71…`, 81 114 624 o). `--prepare-ffmpeg` prépare seulement le cache sans construire le zip ; `--ffmpeg <chemin>` ou `CHAINSMOKERNEKO_FFMPEG` utilise un binaire local.

## Résolution des chemins

- Mode portable (binaire compilé avec `--features portable`, comme la CI et le zip publié) : front dans `<exe>/web`, profil dans `%APPDATA%\ChainsmokerNeko-Rust` (Windows) ou `~/.local/share/chainsmokerneko-rust` (POSIX), avec repli `<exe>/profile`. Ce mode ne dépend pas de la présence du dossier `web` : s'il manque, le profil reste dans `%APPDATA%\ChainsmokerNeko-Rust` et l'erreur de démarrage y est écrite (`diagnostics.log`), sans créer de dossier WebView2.
- Mode développement (binaire sans `--features portable`, par exemple `run.ps1 -Release -BuildOnly`) : front dans `<dépôt>/web/build`, profil dans `<dépôt>/.tmp/rust-profile`.
- `CHAINSMOKERNEKO_WEB_ROOT` et `CHAINSMOKERNEKO_RUST_PROFILE` sont prioritaires dans tous les modes.
- Le hook pre-push exécute `cargo test` (si `cargo` est disponible, caches dans `.tmp`), comme la CI.
- Binaires locaux : `.tmp/rust-target/debug/chainsmokerneko-rust.exe` et `.tmp/rust-target/release/chainsmokerneko-rust.exe` ; cible Cargo `.tmp/rust-target`, cache Cargo `.tmp/cargo-home`. Cache ffmpeg : `.tmp/ffmpeg/ffmpeg.exe` et `.tmp/ffmpeg/ffmpeg-win32-x64.gz` (ignoré par Git).
