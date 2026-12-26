# Changelog

Toutes les modifications notables de **ChainsmokerNeko** sont documentées dans ce fichier.
Format basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## [3.0.62] - 2026-12-26

### Ajouté

- **MangaFire** : lecture des clés API directement depuis le site (préchargement de fenêtre qui
  capture le préfixe `vrf`, la clé de signature HMAC et la clé de déchiffrement AES-GCM) ; les
  clés enregistrées restent en repli si la lecture échoue. Ajout des volumes multipages dans la
  liste des chapitres.

### Corrigé

- **BloatGuard** : liste des domaines publicitaires bloqués synchronisée avec le dépôt officiel
  haruneko (nouveaux domaines et correction d'un motif).
- **FRAnime, file de téléchargement** : la file est maintenant enregistrée dans le profil Rust
  (`<profil>/franime-queue.json`, canaux `Ffmpeg::LoadQueue` et `Ffmpeg::SaveQueue`) au lieu du
  `localStorage` du navigateur intégré, pour survivre à un changement de port local. Une file
  existante encore dans `localStorage` est migrée vers le profil au premier chargement ; les
  écritures sont sérialisées et atomiques (`franime-queue.json.tmp` puis renommage), et une file
  absente, corrompue ou trop volumineuse est ignorée proprement.

## [3.0.60] - 2026-12-26

### Corrigé

- **MangaFire** : mise à jour des clés de signature HMAC et de déchiffrement AES-GCM et du
  préfixe du jeton `vrf` (`ihs`), qui provoquaient un refus `403 key_retired` de l'API v2. Le
  protocole et le test e2e (`Gun Clover`, chapitre 60) restent inchangés.

## [3.0.59] - 2026-12-25

### Corrigé

- **MangaFire** : mise à jour des clés de signature HMAC et de déchiffrement AES-GCM et du
  préfixe du jeton `vrf` (`hc2`), qui provoquaient un refus `403 key_retired` de l'API v2. Le
  protocole et le test e2e (`Gun Clover`, chapitre 60) restent inchangés.

## [3.0.58] - 2026-12-22

### Corrigé

- **MangaFire** : mise à jour des clés de signature HMAC et de déchiffrement AES-GCM et du
  préfixe du jeton `vrf` (`c73`), qui provoquaient un refus `403 key_retired` de l'API v2 ; le test
  e2e suit le titre actuel (`Gun Clover`) et les identifiants v2 du chapitre 60.

## [3.0.57] - 2026-12-20

### Ajouté

- **FRAnime (phase 1, variante Rust/Tauri)** : nouvelle page `/franime` (entrée dans la barre
  latérale et tuile sur l'accueil) pour parcourir le catalogue FRAnime, rechercher un anime,
  choisir saison, épisode, langue (VF/VO) et lecteur supporté, résoudre le flux puis le télécharger.
  - **Résolution API** (`web/src/engine/franime/`) : catalogue mis en cache 15 min, requêtes avec
    `Origin`/`Referer` FRAnime (transmis par les en-têtes `X-FetchAPI-*` de la variante Rust),
    appels sérialisés avec au moins 1,5 s d'intervalle, réessais exponentiels sur HTTP 429 et
    décodage des paramètres `watch2` (base64url, puis hexadécimal, puis XOR sur un octet, les
    paramètres leurres étant ignorés).
  - **Extracteurs** : `uqload` (déballage du packer JS puis lecture de l'URL HLS, sans reconstruire
    l'adresse depuis le code d'embed), `sendvid` (normalisation de `/embed/embed/<id>` et lecture
    du MP4 CDN signé), `filemoon` (attestation d'appareil ECDSA P-256 via WebCrypto, preuve de
    travail `gr`/`wr`, jeton captcha et déchiffrement AES-256-GCM du playback avec la clé
    `key_parts[version]` + `key_parts[31 - version]`) et `vidmoly` (pages `vidmoly.live` et
    `ansembed.net` uniquement, lecture du flux `master.m3u8` hébergé sur un sous-domaine strict de
    `vmptp.online` en HTTPS ; hôtes ressemblants, domaine nu, identifiants, port et chemins hors
    `master.m3u8` refusés). Les lecteurs non pris en charge (sibnet, qui répond 403) sont
    signalés comme non supportés.
  - **ffmpeg embarqué** : binaire FFmpeg 6.0 essentials (GPL v3, `ffmpeg.exe` +
    `FFMPEG-LISEZMOI.txt`) téléchargé au packaging depuis une URL figée et vérifié par SHA-256
    (`--prepare-ffmpeg`, `--ffmpeg` ou `CHAINSMOKERNEKO_FFMPEG` pour un binaire local). Canaux IPC
    `Ffmpeg::Check`, `Ffmpeg::Download`, `Ffmpeg::Cancel`, `Ffmpeg::OpenFolder`, événements
    `Ffmpeg::Progress` et `Ffmpeg::Completed` ; ffmpeg est lancé sans fenêtre avec `-c copy`, la progression
    (`total_size`, `out_time_us`, `speed`) est affichée, l'annulation arrête le processus et
    supprime le fichier partiel. Le suivi du téléchargement reste disponible en changeant de
    page ou d'épisode, et un second téléchargement vers le même fichier est refusé. Les vidéos
    sont enregistrées dans
    `%USERPROFILE%\Downloads\ChainsmokerNeko\FRAnime\<titre>\Saison N` (surcharge
    `CHAINSMOKERNEKO_DOWNLOAD_DIR`) ; dossiers et noms de fichiers sont assainis contre les
    traversées de chemins et les noms réservés Windows. ffmpeg est cherché dans
    `CHAINSMOKERNEKO_FFMPEG`, à côté de l'exécutable, dans `.tmp/ffmpeg` en développement puis dans
    `PATH`.
  - **File de téléchargement** : « Ajouter la saison à la file » (tous les épisodes de la saison,
    langue sélectionnée sinon VF, premier lecteur supporté, épisodes sans lecteur ignorés avec
    message) et « Ajouter à la file » sur un flux résolu ; exécution séquentielle, statuts (en
    attente, résolution, téléchargement, terminé, annulé, échec), progression, annulation, retrait,
    réessai et « Vider les terminés ». L'état est conservé dans `localStorage`
    (`chainsmokerneko.franime.queue.v1`) et restauré au démarrage : les éléments non terminés
    sont remis en file et leur flux est résolu à nouveau, les terminés gardent leur statut.
    `Ffmpeg::OpenFolder` ouvre le dossier de destination (ou celui d'un élément terminé) dans
    l'explorateur ; à la fermeture, les téléchargements en cours sont arrêtés et leurs fichiers
    partiels supprimés.
- **Choix de la qualité FRAnime** : quand un lecteur expose plusieurs variantes (HLS
  `master.m3u8` ou sources multiples filemoon), la page `/franime` liste les qualités disponibles
  (`1080p`, `720p`, `480p`, etc.) avec leur taille estimée (durée de la playlist variante ×
  bande passante, précédée de `≈`) et transmet la variante choisie à ffmpeg ; la qualité choisie
  est conservée dans la file (résolution initiale et relance avec URL fraîche), reprise par
  « Ajouter la saison à la file » quand un flux est résolu et ajoutée au nom du fichier
  (`S01E01 - VF - uqload - 720p.mp4`). Les variantes sans taille connue restent sélectionnables.
- **Dossier de destination et lecteur vidéo FRAnime** : bouton « Choisir le dossier… » dans
  l'en-tête de la page `/franime` ouvrant le sélecteur de dossier natif Windows
  (`IFileOpenDialog`, canal IPC `Ffmpeg::ChooseFolder`) ; le dossier choisi est enregistré dans
  le profil (`download-folder.txt`), prioritaire sur `CHAINSMOKERNEKO_DOWNLOAD_DIR`, et
  restauré au redémarrage. Les vidéos enregistrées sont listées dans la section « Vidéos
  enregistrées » de la page (canal `Ffmpeg::ListMedia` : fichiers `.mp4` sous
  `<dossier>/FRAnime` et entrées de `<profil>/media-library.txt`, alimentée en fin de
  téléchargement), même après « Vider les terminés » ou un redémarrage. « Lire » (dans la
  file ou dans la liste) ouvre un lecteur intégré (`<video>` natif de WebView2, aucune
  bibliothèque supplémentaire) alimenté par le serveur local (`GET /franime/media?path=…`,
  flux HTTP avec `Range`/206, requêtes limitées à la même origine) ; seuls les `.mp4` sous
  `<dossier>/FRAnime` ou enregistrés dans `<profil>/media-library.txt` sont lisibles (403
  sinon). « Fermer » ou Échap ferme le lecteur et rend le focus ; « Ouvrir le dossier » d'un
  élément terminé fonctionne même après un changement de dossier de destination.

### Modifié

- **Téléchargements FRAnime fiabilisés** : un fichier déjà présent n'est pas écrasé — ffmpeg est
  lancé avec `-n`, écrit dans un fichier partiel puis le déplacement final refuse atomiquement
  de remplacer une destination existante (`MoveFileExW` sans remplacement) ; si le nom demandé
  existe déjà (ou vient d'être pris), le fichier est publié sous `nom (1).mp4`, `nom (2).mp4`,
  etc. ; quand le flux échoue (URL signée expirée, coupure), la résolution FRAnime est relancée
  une seule fois avec une URL fraîche (2 tentatives au total ; état « Nouvelle tentative »
  affiché, annulation possible pendant la résolution) ; un second téléchargement vers le même
  fichier demandé reste refusé pendant qu'un job tourne.
- **Releases limitées au zip Rust/Tauri** : les jobs CI `bundles-windows` et `bundles-linux`
  (paquets Electron Windows et Linux) ont été retirés de `.github/workflows/push-ci.yml` ; le job
  `ci` ne construit plus l'application Electron (seul le front web est compilé, publié en
  artefact `web-build` consommé par `bundles-rust`) ; `release` n'attend plus que `bundles-rust`,
  ne télécharge que l'artefact `rust-bundles` et vérifie qu'il contient uniquement
  `ChainsmokerNeko-Rust-v<tag>-win32-x64.zip` avant de publier. Les prochaines releases ne
  publient donc plus que ce zip (la 3.0.56 reste la dernière release avec les neuf artefacts ;
  les installations Electron restent en 3.0.56, leur mise à jour automatique n'ayant plus
  d'archive Electron à télécharger). README FR/EN, `app/rust/README.md`, le guide de
  développement et la règle de release dans `AGENTS.md` mis à jour.

## [3.0.56] - 2026-12-19

### Ajouté

- **Mise à jour automatique de la variante Rust/Tauri** : `AppUpdate::Check` interroge la dernière
  release GitHub du dépôt `Endymi0n74/ChainsmokerNeko` (une requête par heure au maximum, résultat
  mémorisé, échecs compris) et propose l'installation quand une version plus récente existe.
  `AppUpdate::DownloadAndInstall` télécharge `ChainsmokerNeko-Rust-v<version>-win32-x64.zip` avec
  les outils natifs de Windows (`curl.exe`, extraction `tar.exe` avec repli PowerShell), vérifie
  le contenu (`ChainsmokerNeko-Rust.exe`, `web/index.html`), remplace les fichiers du dossier de
  l'exécutable avec un script batch écrit hors du dossier temporaire supprimé (création
  exclusive, chemins passés par des variables d'environnement pour les dossiers accentués ou
  contenant `%`, relances tant que l'ancien exécutable est verrouillé, arguments d'origine entre
  guillemets, auto-suppression), puis relance l'application. Le profil
  `%APPDATA%\ChainsmokerNeko-Rust` est conservé ; seuls les builds portables installent une mise
  à jour. Si le téléchargement ou l'extraction échoue, un message d'erreur (`Error: …`) s'affiche
  dans l'application, qui reste ouverte ; si la copie des fichiers échoue après 20 essais,
  l'ancienne version redémarre et le détail est écrit dans
  `%TEMP%\chainsmokerneko-rust-update-<version>.log`.
- **À noter pour le zip Rust 3.0.55 → 3.0.56** : la 3.0.55 n'a pas encore l'updater ; télécharge
  la 3.0.56 une fois à la main (extraire le nouveau zip). Les mises à jour suivantes vers 3.0.57
  et au-delà se font automatiquement depuis l'application.

### Corrigé

- **Variante Rust : mode portable explicite et démarrage plus robuste** : le mode portable (front
  `web/` à côté de l'exécutable, profil `%APPDATA%\ChainsmokerNeko-Rust`) dépend désormais d'une
  option de compilation (`--features portable`, utilisée par la CI et le zip publié) et non plus
  de la simple présence du dossier `web`. Le fichier `web/index.html` est vérifié avant de créer
  les dossiers WebView2 ; sans lui, l'erreur de démarrage est écrite dans le `diagnostics.log`
  du profil, sans créer de dossier WebView2. Le mode (`portable` ou `development`) est inscrit dans
  le journal de démarrage.
- **Empaquetage Rust** : l'exécutable du zip doit porter un marqueur de build portable ; le
  script d'empaquetage vérifie le contenu du zip (`ChainsmokerNeko-Rust.exe`, `web/index.html`,
  `LISEZMOI.txt`) et sa taille, et nettoie son dossier de préparation temporaire. Identifiant
  Tauri `com.chainsmokerneko.rust`.
- **Mise à jour Electron : arguments toujours entre guillemets** : dans le script batch de
  relance, un argument sans espace contenant `&`, `|`, `<`, `>` ou `^` (par exemple `--foo=a&b`)
  pouvait être interprété comme un opérateur par `cmd.exe` et casser la relance ; tous les
  arguments sont désormais entre guillemets (comme dans la variante Rust), les `%` restant
  doublés.

## [3.0.55] - 2026-12-19

### Corrigé

- **Redémarrage après la mise à jour intégrée** : le script de mise à jour Windows supprimait son
  propre dossier temporaire, donc le fichier `.bat` en cours d'exécution, avant la commande de
  relance ; `cmd.exe` s'arrêtait alors sur « Le chemin d'accès spécifié est introuvable » et
  l'application mise à jour ne redémarrait pas. Le script est désormais écrit à la racine du
  dossier temporaire, hors du dossier supprimé, puis relance l'application avec ses arguments
  d'origine (par exemple `--user-data-dir`) avant de s'effacer. Le script POSIX suit la même règle.
  Les pourcentages des chemins et des arguments sont échappés pour `cmd.exe` ; le script s'efface
  sans erreur (`(goto) 2>nul & del "%~f0"`) et est créé de façon exclusive.
- **À noter pour la 3.0.54 → 3.0.55** : cette mise à jour précise est lancée par l'ancien script
  encore présent dans la 3.0.54 ; l'application ne se relance donc pas seule une fois et doit être
  rouverte à la main. Les mises à jour suivantes redémarrent automatiquement.

### Ajouté

- **Variante Rust/Tauri publiée en parallèle (Windows x64)** : le job CI `bundles-rust` construit
  la variante Tauri 2 + WebView2 et la release inclut désormais un zip portable
  `ChainsmokerNeko-Rust-v3.0.55-win32-x64.zip` (exécutable `ChainsmokerNeko-Rust.exe`, dossier
  `web/` à côté, `LISEZMOI.txt`) en plus des huit paquets Electron. L'exécutable autonome sert le
  dossier `web/` voisin et range son profil dans `%APPDATA%\ChainsmokerNeko-Rust`, séparé
  d'Electron, sans migration du profil Electron et sans mise à jour automatique (téléchargement
  manuel à chaque version). Les deux variantes sont maintenues en parallèle pendant quelques
  versions ; `bump-version.mjs` et `check:versions` couvrent aussi les manifests Rust.

## [3.0.54] - 2026-12-19

### Corrigé

- **MangaFire : migration vers l'API v2** : le connecteur utilise `/api/v2/titles` (catalogue et
  recherche par mot-clé), `/api/v2/titles/{hid}`, `/api/v2/titles/{hid}/chapters` (pagination) et
  `/api/v2/chapters/{id}`, avec jeton `vrf` signé et réponses chiffrées (`x-enc: 1`). Un titre
  déplacé est retrouvé par recherche (slug ou titre). Un refus 403 JSON de l'API (clé retirée,
  par exemple `key_retired`) affiche une erreur explicite
  `MangaFire site API refused the request (HTTP 403)` au lieu d'ouvrir une fenêtre de défi
  Cloudflare ; un vrai défi Cloudflare (`CF-Mitigated: challenge` ou page de défi) continue
  d'utiliser la récupération de défi.
- **MangaFox : accès aux œuvres classées adultes** : le connecteur pose le cookie `isAdult` avec
  `cookieStore.set` au lieu de `cookie.set`, retiré des navigateurs récents ; les listes de
  chapitres ne restent plus vides pour ces titres.
- **Fenêtres de site : ouverture confirmée sans handle natif** : quand le moteur ne renvoie pas de
  handle (WebView2 avec environnement de site isolé), le front vérifie auprès du processus
  principal que la fenêtre a été ouverte avant de la signaler comme ouverte ou en échec.

### Ajouté

- **`FetchRaw`** : requête native brute, sans validation ni récupération de défi, pour les API
  JSON qui renvoient leur propre corps d'erreur (utilisée par MangaFire) ; tests MangaFire
  associés (refus 403 JSON, vrai défi Cloudflare, autres erreurs d'API).
- **Prototype local Rust/Tauri (`app/rust`)** : variante de validation Windows (Tauri 2 et WebView2)
  qui sert le front web existant, avec `run.ps1` pour compiler, lancer et tester ; il n'est pas
  inclus dans les paquets de la release.

## [3.0.53] - 2026-12-15

### Corrigé

- **Migration automatique des données locales vers la nouvelle origine** : IndexedDB et
  `localStorage` sont isolés par origine, port compris ; le changement de port local cachait
  favoris, réglages, listes de lecture, flags et positions de lecture existants. Au premier
  démarrage sur la nouvelle origine, l'application lit les anciennes origines
  `http://127.0.0.1:64210` (jusqu'à la 3.0.51) et `http://127.0.0.1:39876` (3.0.52) dans une
  fenêtre interne sans ouvrir leurs ports (elle fonctionne même si Acronis occupe 64210).
  Les données déjà présentes sur la nouvelle origine gagnent ; pour un enregistrement absent,
  la source la plus récente gagne (3.0.52 avant 3.0.51). Les scopes de réglages sont fusionnés
  clé par clé et `reading-position` entrée par entrée. La migration est mémorisée par origine
  cible pour ne pas être rejouée. Les données des anciennes origines sont conservées. Le
  dossier de téléchargement doit être rechoisi une fois, car son autorisation est liée à
  l'ancienne origine.

### Modifié

- **Port local préféré `64211`** : le port préféré du serveur local devient `127.0.0.1:64211`
  (au lieu de `39876`) pour retrouver l'origine locale du repli de la 3.0.51. Si 64211 est
  occupé au lancement, l'application essaie les ports suivants 64211–64226 puis un port
  système, sans échec de démarrage ; l'origine locale change alors pour ce lancement.

## [3.0.52] - 2026-12-15

### Corrigé

- **Cohabitation durable avec Acronis** : le serveur local utilisait `127.0.0.1:64210`, un port
  situé dans la plage dynamique Windows (49152–65535). Acronis (`mms_mini.exe`) y réserve des ports
  éphémères et avait pris 64210 après la mise à jour, obligeant l'application à basculer sur 64211.
  Le port préféré devient `39876`, sous la plage dynamique : l'application garde la même origine
  locale à chaque démarrage, qu'Acronis tourne ou non, et conserve le repli automatique
  `39876–39891` puis port système si ce port est occupé.

## [3.0.51] - 2026-12-15

### Corrigé

- **Démarrage bloqué quand le port 64210 est occupé** : sous Windows, l'échec de liaison du serveur
  local sur `127.0.0.1:64210` renvoie `EACCES` (et non `EADDRINUSE`) quand un autre programme a déjà
  pris le port sur `0.0.0.0` ou l'a réservé. Le lancement s'arrêtait alors avant l'ouverture de la
  fenêtre. Le serveur essaie désormais le port suivant de la plage 64210–64225, puis un port libre
  attribué par le système.

## [3.0.50] - 2026-12-06

### Ajouté

- **Ajouter un favori avec Ctrl+V** : hors d'un champ de saisie, coller l'URL d'une œuvre reconnue
  l'ajoute directement aux favoris, sans doublon et sans remplacer la sélection courante, dans les
  interfaces Classic et FluentCore. Classic met à jour l'étoile et la vue Bookmarks ; FluentCore
  affiche une notification de succès, d'information ou d'erreur et met à jour la liste des favoris.
  Dans un champ de saisie ou une modale ouverte, Ctrl+V conserve son comportement natif et n'ajoute
  rien. Dans Classic, les sites qui exigent une fenêtre de validation passent par la même modale.

### Corrigé

- **Recoller exactement la même URL secondaire refocalise sa fenêtre** : une fenêtre ouverte pour un
  lien collé qui n'est pas la page principale du site est désormais mémorisée par site et URL. Un
  second collage identique la remet au premier plan au lieu d'en ouvrir une autre ; la fenêtre validée
  du site reste intacte, et une fenêtre secondaire fermée est remplacée. Après un rechargement du
  renderer, la fenêtre exacte est retrouvée via l'IPC.

### Validation

- Test dédié du registre secondaire : **19/19** tests de fenêtre de site, dont recollage identique,
  fenêtre principale préservée, récupération exacte après rechargement et remplacement après fermeture.
- Tests du collage : **12/12** helpers partagés ; e2e réels **Classic 9/9** et **FluentCore 7/7**
  (Ctrl+V → favori, notification succès/info/erreur, doublon refusé, URL non supportée signalée,
  champ de recherche natif, dialogue ignoré, collage hors du piège de focus d'une modale ouverte et
  parcours déterministe fenêtre de validation → validation → favori, sans réseau).
- Unitaires web **2537 réussis** (5 ignorés, 1 todo), Electron **62/62** ;
  `npm run check --workspace=web`, `npm run check --workspace=app/electron` et `check:versions` verts.

## [3.0.49] - 2026-12-05

### Corrigé

- **Un clic de validation reste acquis même si le widget de défi demeure affiché** : une rotation de
  `cf_clearance` sur un site qui la déclare concluante lève le silence de la sonde, la preuve est prise
  au tour suivant et la navigation reprend. Le scénario permanent « validated widget stays displayed »
  échoue sans cette règle.
- **La fenêtre du site est réutilisée par site** : play, titre, « Browse Chapters », tuiles de favoris et
  boutons globe (classique et fluent) ne rechargent plus une page où le défi vient d'être validé. La
  fenêtre est retrouvée par origine après un rechargement du renderer ; un lien collé différent ouvre une
  fenêtre séparée sans toucher à la fenêtre validée.
- **Tous les accès à un site passent par sa fenêtre et une seule modale** : un lien collé et toute la
  ligne de média suivent désormais le même chemin que le play et le titre ; le bouton de validation dit
  « J'ai validé le défi » et la fenêtre réutilisée est distinguée d'une ouverture ou d'un pop-up bloqué.
- **Le badge « non lus » des favoris est réactif** : les favoris signalent leurs changements de chapitres,
  les notifications de flags et de chapitres sont coalescées, et le remplacement de l'origine par le
  catalogue ne vide plus les chapitres déjà lus d'une origine stand-in.
- **L'icône MangaMoins est de nouveau embarquée** : le WebP est réencodé sous 4 Ko (112×112, 3 930 octets),
  donc Vite l'inline en `data:image/webp` au lieu d'émettre une URL d'asset qui cassait le test d'icônes.

### Modifié

- **La liste des médias est virtualisée** : seules les lignes visibles sont rendues, la hauteur réelle
  d'une ligne (22,39 px) est mesurée au lieu d'être supposée, et le défilement reste contigu sans saut.
- **macOS n'est plus distribué** : le job `bundles-macos` est retiré ; une release publie huit artefacts
  Windows et Linux (3 zips, 3 installeurs NSIS, AppImage, `.deb`). Les DMG des releases antérieures
  restent disponibles.

### Validation

- Unitaires complets : web **2522 réussis** (5 ignorés, 1 todo), Electron **60/60** ; e2e **855/855**.
- `npm run check --workspace=web` : tsc, ESLint, svelte-check, vue-tsc et règles de code verts.
- Tests ciblés `changelog_test.ts` + `BumpVersion_test.ts` : **23/23 réussis**.
- Bundle Windows x64 **3.0.49** construit localement pour validation humaine avant publication.

## [3.0.48] - 2026-12-04

### Corrigé

- **La sonde de contenu se tait tant qu'un widget de défi est réellement affiché** : elle ne dépendait
  que d'une grâce de 20 s sur l'âge du document ; passé ce délai, elle rejouait la requête protégée, ce
  qui créait une nouvelle instance de défi côté Cloudflare et invalidait le clic en cours — « je valide,
  ça revient » dès que la validation prenait plus de 20 s. La sonde est désormais muette aussi longtemps
  qu'un contrôle est rendu (`hasRealWidget`, la même observation qui interdit déjà le rechargement d'un
  défi bloqué), et un accélérateur (rotation de `cf_clearance`, site déclaré fini) ne peut plus différer
  une preuve sous un widget affiché. La grâce de 20 s ne couvre plus que les interstitiels **sans**
  widget ; la preuve reprend dès que le contrôle disparaît, ou que la fenêtre quitte l'interstitiel.
- **La trace nomme le motif du silence** : `proof=skipped:widget` (un contrôle est affiché),
  `proof=skipped:deferred` (un accélérateur a demandé la preuve, le document du clic a un tour
  d'avance) et `proof=skipped:grace` (rien de cliquable, document plus jeune que la grâce), au lieu du
  `skipped` nu qui ne distinguait pas un silence d'une sonde sans réponse.
- **L'UA n'annonce plus l'application ni Electron** : Chromium envoyait `ChainsmokerNeko/<version>` et
  `Electron/<version>`, deux jetons qu'aucun navigateur n'envoie et que la gestion des bots de Cloudflare
  note. Ils sont retirés (`StripProductTokens`), le reste de l'UA est intact et un `user-agent` de
  manifeste reste prioritaire.
- **Le parcours de défi est traçable après coup** : les lignes `[JapScan]` / `[KUMO]` du renderer de
  l'application et des fenêtres de défi n'existaient que dans la console DevTools, perdues à la
  fermeture. Elles sont écrites dans `userData/diagnostics.log` (source `App` ou `Window:<id>`), avec la
  version du build au démarrage (`[startup] ChainsmokerNeko <version>`) et une ligne qui atteste que la
  capture est armée.
- **Un `cf_clearance` obtenu dans une fenêtre de défi survit au redémarrage** : le cookie est réémis avec
  une expiration de 30 jours (lui seul est modifié) au lieu de rester un cookie de session, ce qui
  faisait rencontrer le même défi au lancement suivant.

### Validation

- Nouveau scénario permanent (suite `FetchProviderCommon`) : interstitiel, widget affiché, **aucune**
  requête rejouée pendant tout l'affichage (`proof=skipped:widget` du premier au dernier tour), clic
  après 26 s (au-delà de la grâce), acceptation par le site, fin du défi détectée par le poller
  (`poll#N resolved:`) puis contenu réel récupéré. Il échoue dès `poll#4` si la règle de sonde est
  retirée.
- Banc local `test/cf-simulation.mjs` (désormais versionné), exécuté dans le vrai renderer Electron avec
  un clic à 25 s : la liste des titres revient, aucun défi resservi après le clic, aucune instance
  périmée.
- `FetchProviderCommon_test.ts` **75 réussis**, suite Electron **57 réussis**, `tsc --noEmit` et ESLint
  verts ; bundle web + Electron reconstruits et règle vérifiée dans le JS minifié.
- **Non validé en réel** : le clic de validation sur `www.japscan.lol` reste humain ; le banc simule un
  Turnstile monté en shadow root fermé.

## [3.0.47] - 2026-12-04

### Corrigé

- **Un défi Cloudflare validé n'est plus annulé par notre propre rechargement** : sur une page de défi
  dont le widget est invisible au DOM, le contrôle « défi bloqué » relançait le document toutes les 12 s.
  Le clic venait d'émettre un nouveau `cf_clearance`, et le rechargement suivant effaçait la validation —
  d'où le « je valide et ça revient ». Le `cf_clearance` est désormais relevé à **chaque** contrôle (et
  non plus seulement quand un widget avait été aperçu), et un site peut déclarer
  (`AddConclusiveClearanceRotation`) qu'une rotation émise par le document lui-même prouve que le défi est
  résolu : plus aucun rechargement n'est alors planifié.
- **Un Turnstile monté dans un shadow root fermé compte comme contrôle rendu** : `iframe` invisible à
  `querySelectorAll`, `element.shadowRoot` à `null`, seul l'`input` caché `cf-turnstile-response`
  subsiste — la page passait pour « sans contrôle ». Les sites peuvent le déclarer
  (`AddClosedShadowRootWidget`) : le cadre relevé dans la chronologie des ressources (`…/turnstile/f/…`)
  est accepté comme preuve qu'un contrôle attend un clic.
- **Le renouvellement silencieux ne touche plus les défis interactifs** : `CloudFlareRenewal` ouvrait une
  fenêtre cachée qui ne peut jamais cliquer, et pouvait recharger dans la même session le défi en cours de
  résolution. Le type de défi est classé avant d'ouvrir quoi que ce soit ; un défi géré (auto-résolu) garde
  exactement le renouvellement d'avant.
- **Un `cf_clearance` périmé n'est plus réinjecté par-dessus une session fraîche** : `CloudFlareSession`
  ne restaure que les domaines absents de la session, jamais une valeur différente de celle déjà en place —
  une clairance obtenue après l'instantané lui est forcément postérieure.
- Étanchéité : les trois premiers points passent par les déclarations de site de `ChallengeReload.ts`
  (aucun autre connecteur ne les reçoit) ; le classement du renouvellement se fait par domaine, sur la page
  de ce domaine, et ne change le sort que des domaines qui servent réellement un défi interactif.

## [3.0.46] - 2026-12-04

### Corrigé

- **La synthèse d'extraction des pages arrive enfin dans la trace** : la fenêtre du lecteur est fermée
  dès que son script rend la main, donc les dernières lignes de console qu'elle émet (dont
  `-> N pages`) étaient perdues — aucun essai avant cette version ne contient cette ligne. `FetchPages`
  émet désormais le résumé depuis le renderer de l'application après `ExtractPagesFromReader` :
  `[JapScan] /manga/<manga>/<chapitre>/ -> N pages (reader)`.

## [3.0.45] - 2026-12-04

### Corrigé

- **Un favori JapScan ne se bloque plus sur la page d'amorçage DRM** : `Initialize()` lançait
  `#drm.Initialize(this.URI)` avant `WarmUpSession()`. Le module DRM ouvre une fenêtre sur une page
  factice (`/manga/-/`, slug volontairement bidon) pour amorcer la session : en session froide, c'est
  donc elle qui recevait le défi Cloudflare, et son échec condamnait toute l'initialisation — la liste
  des chapitres n'était jamais demandée et le clic semblait « revenir » sur l'interstitiel. Le warm-up
  (`/mangas/?p=1`, la requête qui franchit le défi) passe maintenant en premier.
- **L'amorçage DRM ne peut plus condamner le parcours** : il est appelé par `PrimeDRM()` avec `try/catch`
  + `console.warn('[JapScan] DRM priming failed, continuing without it:')`. Mesure à l'appui :
  `CreateChapterList` réussit sans lui (exécution du module livré avec un stub de `FetchWindowScript`).
- **Trace explicite** : `[JapScan] DRM priming window: https://www.japscan.foo/manga/-/`, pour que cette
  requête ne soit plus confondue avec un favori cassé dans `diagnostics.log`.

## [3.0.44] - 2026-12-04

### Corrigé

- **Le favori franchit le défi jusqu'au lecteur** : quand un tour de poll était résolu sur la preuve de contenu alors que la fenêtre affichait encore l'interstitiel (le stall Cloudflare que le connecteur déclare lui-même), le script d'extraction était lancé **sur l'interstitiel** — aucune page, chapitre vide, l'utilisateur relançait et le défi revenait. Le poller navigue maintenant la fenêtre vers la page cible (`window.location.reload()`, sans risque une fois la session débloquée), et le `DOMReady` de ce document lance l'extraction dessus. Une seule navigation de libération par fenêtre ; si elle échoue, l'ancien chemin s'applique.
- **Trace** : `poll#N released: the window still displays the interstitial, loading the target document for …` puis `runScript: target document loaded after the challenge release, running the script for …`.

### Validation

- Parcours de bout en bout `favori → interstitiel → validation → contenu du lecteur` (session partagée, fausse fenêtre, IPC simulé), sur l'appel exact d'`ExtractPagesFromReader` : échouait avec `links: []` avant le correctif, renvoie l'image du lecteur après.
- Suite web **2481 réussis** / 5 ignorés / 1 todo ; `tsc --noEmit` et ESLint verts ; `check:versions` 3.0.44 ; bundle x64 reconstruit et inspecté.
- **Non validé en réel** : le clic de validation Cloudflare reste humain.


## [3.0.43] - 2026-12-04

### Corrigé

- **La règle par défaut de la couche générique est appliquée telle quelle** : un interstitiel encore affiché interdit la résolution, quelle que soit la preuve de contenu. L'exception câblée en dur par la 3.0.42 (une preuve propre gagnait sur l'interstitiel) sort de la couche générique et devient une capacité explicite du connecteur : `AddInterstitialRetainedAfterRelease(hostname)` / `IsInterstitialRetainedAfterRelease(url)` dans `ChallengeReload.ts`, déclarée par le seul connecteur concerné. `EvaluateChallengeRound` prend une troisième entrée, `interstitialRetained` : sans déclaration, un interstitiel affiché bloque (`blocked=interstitial`) même avec `proof=clean` ; avec elle, une preuve propre résout. La preuve continue de nommer ce qu'elle a observé (`blocked=content` quand la cible répond encore le défi).
- **Le cooldown de 60 s ne survit plus à une résolution** : `ForgetChallengeCooldown` est appelé dès qu'une requête prouve la session débloquée — document réel rendu par `FetchHTML`, sonde `clean` — au lieu de rester posé une minute entière. Après une résolution, un défi rencontré juste après ouvre sa fenêtre immédiatement au lieu d'être refusé (`suppressed by cooldown`) jusqu'à expiration ; un défi non résolu conserve le cooldown, donc les fenêtres ne s'empilent pas.

### Validation

- Trois parcours de bout en bout sur le chemin réel (session partagée, fausse fenêtre, IPC simulé) : clic qui laisse l'interstitiel affiché puis sonde propre → résolution en moins de 30 s, une seule fenêtre, aucune quarantaine ; rejeu qui retombe une fois sur l'interstitiel juste après la clearance → succès au rejeu suivant, une seule fenêtre ; après résolution, aucune seconde fenêtre, et le défi suivant ouvre la sienne immédiatement (le test échoue si le cooldown est encore posé).
- `FetchProviderCommon_test` (62) et `JapScan.WarmUp_test` verts ; `tsc` web et Electron, ESLint web et Electron, suite web **2480 réussis / 5 ignorés / 1 todo**, suite Electron **47/47**, `check:versions` 3.0.43, bundle x64 reconstruit et inspecté.
- **Non validé en réel** : le clic de validation Cloudflare reste humain.

## [3.0.42] - 2026-12-04

### Corrigé

- **La résolution d'un défi Cloudflare est décidée par une preuve de contenu, plus par des heuristiques de DOM** : à chaque tour de la boucle de poll (une requête toutes les deux rondes, et immédiatement dès qu'un accélérateur se manifeste), la requête sur l'URL cible est rejouée via la session partagée (`ProbeChallengeContent`) ; le tour n'est résolu que si la réponse n'est ni un `403`, ni un `cf-mitigated: challenge`, ni un interstitiel (`IsCloudFlareChallengePage`). Une sonde qui n'a rien observé ne peut jamais conclure. La rotation de `cf_clearance` et la détection anti-scraping du site ne sont plus que des accélérateurs — elles déclenchent une sonde immédiate — et jamais des juges.
- **Injection forcée supprimée** : `PlanScriptInjection` et son `COOKIE_CLEARANCE_DOM_GRACE` (30 s puis « injecte quand même », sans preuve) sont retirés ; le script d'extraction ne part plus que sur une preuve de contenu.
- **Reprise patiente après résolution** : `Fetch` et `FetchHTML` rejouent la requête jusqu'à 3 fois (`CHALLENGE_REPLAY_ATTEMPTS`) avec un backoff de 250 ms à 1 s, au lieu d'un seul rejeu. Un warm-up qui retombe une fois sur l'interstitiel juste après la clearance n'échoue plus, ne met plus le site en quarantaine 60 s et n'ouvre plus une seconde fenêtre. `FetchHTML` lève l'erreur de défi après le dernier rejeu au lieu de rendre l'interstitiel comme s'il était la page (la liste de chapitres vide qui finissait en cache).
- **Plus aucune règle par site dans la couche générique** : `INTERSTITIAL_REPLACED_ON_RELEASE` et l'exclusion `crunchyscan|japscan` sur `widgetGone` disparaissent, et plus aucun nom de site n'entre dans une décision de défi. Règle par défaut, pour tous les sites : un interstitiel encore affiché interdit la résolution, quelle que soit la preuve ; la capacité explicite qui autorise l'inverse pour un site donné arrive en 3.0.43.
- **Budget de rechargement rattaché à la déclaration du connecteur** : `AddStalledChallengeReload(hostname, reloads = 3)` et `StalledChallengeReloadBudget(url)` remplacent le ternaire sur `crunchyscan.org` dans `FetchProviderCommon`. CrunchyScan, en maintenance, ne déclare plus aucun opt-in : rien ne subsiste en son nom dans la mécanique de défi.

### Modifié

- **`AdoptChallengeCookies` supprimé** — méthode du moteur, canal IPC `RemoteBrowserWindowController::AdoptChallengeCookies`, méthode d'interface et leurs tests : la fenêtre de défi et les requêtes partagent déjà `session.defaultSession` (`OpenWindow` l'impose), donc la copie réécrivait des valeurs identiques. Le bénéfice réel, une clearance qui survit au redémarrage, est conservé sans IPC : le processus principal réécrit `cf_clearance` avec une expiration d'un mois (`PersistClearance`).
- **Trace** : `poll#N … clr=… proof=<clean|challenge|unknown|skipped> cleared=… blocked=<interstitial|content|probe|error>` et `poll#N resolved: … proof=…` ; chaque sonde est tracée (`ContentProbe`, `replayed the target request through the shared session: …`).

### Validation

- `FetchProviderCommon_test` : 6 tests de `ProbeChallengeContent` sur le code réel (403, `cf-mitigated`, interstitiel servi en 200, document réel, rejet de la plateforme, panne réseau) ; interstitiel à la première sonde puis page réelle → résolution en moins de 30 s sur la même fenêtre, sans quarantaine ; rotation de clearance avec une sonde toujours en défi → fenêtre gardée ouverte, rien d'injecté ; rejeu qui retombe une fois sur l'interstitiel → succès au rejeu suivant ; échec déclaré seulement après tous les rejeux ; détection du site `Interactive` + sonde propre → résolu.
- `tsc --noEmit` web et Electron, ESLint web et Electron, suites web et Electron, `check:versions` 3.0.42 verts ; bundle x64 reconstruit.
- **Non validé en réel** : le clic de validation Cloudflare reste humain. `diagnostics.log` écrira désormais `proof=` à chaque tour et nommera ce qui bloque, s'il reste un blocage.

## [3.0.41] - 2026-12-04

### Corrigé

- **Le poller de défi pouvait soit ne jamais conclure, soit fermer la fenêtre pendant la validation** (JapScan) : la résolution est désormais décidée par des preuves observées dans la fenêtre (`EvaluateChallengeRound`) au lieu d'une condition composite :
  - l'interstitiel Cloudflare encore affiché bloque toujours la résolution (`blocked=interstitial`), même quand `cf_clearance` a changé — Cloudflare le fait tourner **pendant** le défi, et c'est ce changement qui refermait la fenêtre sous le clic (« je valide, ça revient »). Le tour écrit `clr=changed-dom-pending` et la fenêtre reste ouverte ;
  - une fois la page réelle affichée, la détection anti-scraping du site ne peut plus, à elle seule, maintenir `cleared=false` (`blocked=site`) : si ce document a émis une clearance, la session est démontrablement débloquée et le tour est résolu (`clr=site-overridden:<état>`). Sans clearance fraîche, rien ne bouge : aucun faux positif ;
  - CrunchyScan garde son comportement : son Turnstile vit dans une sous-frame, la clearance y reste la seule preuve disponible.
- **Trace** : chaque tour écrit `… cleared=<bool> blocked=<interstitial|site|none|error>`, et la résolution écrit `poll#N resolved: clr=… site=… blocked=none` avant l'extraction ; l'adoption de session de 3.0.40 suit immédiatement, donc la requête rejouée du connecteur part avec la clearance validée.

### Ajouté

- `EvaluateChallengeRound` et `INTERSTITIAL_REPLACED_ON_RELEASE` (exportés) : la décision de résolution est une fonction pure, testable, dont chaque entrée est une observation de la fenêtre.

### Validation

- `FetchProviderCommon_test` (60) : interstitiel affiché + rotation de clearance → fenêtre gardée ouverte, rien d'adopté, rien d'injecté ; page réelle + détection du site encore `Interactive` + clearance fraîche → résolu, clearance adoptée, rejeu réussi (200) ; interstitiel toujours affiché → `cleared=false`.
- `tsc --noEmit` (web et Electron), ESLint (web et Electron), suites web et Electron, `check:versions` (3.0.41) verts ; bundle x64 reconstruit.
- **Non validé en réel** : le clic de validation reste humain ; le déroulé complet (blocage nommé, résolution, adoption) sera écrit dans `diagnostics.log`.

## [3.0.40] - 2026-12-04

### Corrigé

- **Une clearance validée dans la fenêtre de défi pouvait ne jamais servir au moteur** : le poller constatait bien la disparition de l'interstitiel, mais rien ne transférait les cookies de cette fenêtre vers la session dont le moteur émet ses propres requêtes. Tant que la fenêtre partage la session de l'application, la clearance s'y trouve déjà ; dès qu'elle est sur une autre partition (ou que les requêtes passent par un autre jar), la validation venait d'avoir lieu… dans la fenêtre, et la requête suivante retombait sur le défi. L'adoption est désormais explicite, au moment exact où le défi est considéré résolu et **avant** l'injection du script d'extraction : chaque cookie de la fenêtre (nom, valeur, domaine, chemin, `secure`, `httpOnly`, expiration à un mois pour une clearance émise en cookie de session) est écrit dans la session des requêtes, puis la requête rejouée en profite.

### Ajouté

- Canal IPC `RemoteBrowserWindowController::AdoptChallengeCookies` (`windowID`, `url`) et méthode `IRemoteBrowserWindow.AdoptChallengeCookies?()` : les runtimes où fenêtre et requêtes partagent déjà la session ne copient rien et ne changent rien.
- Trace du transfert : `[KUMO] challenge session: N cookie(s) handed to the request session (…)` dans le renderer et `challenge session: copied … window <id> …` côté `Main`, tous deux dans `userData/diagnostics.log`.

### Validation

- Nouveau test sur le chemin réel (`FetchProviderCommon_test`) : interstitiel affiché → premier poll `cleared=false`, rien d'adopté, rien d'injecté → validation dans la fenêtre (nouvelle clearance et page réelle) → `cleared=true`, la clearance de la fenêtre est adoptée, le script s'exécute, **puis** la requête est rejouée et réussit (200). Le transfert lui-même est couvert par `RemoteBrowserWindowSession_test` (4 tests : copie complète, copie partielle quand un cookie échoue, fenêtre absente, fenêtre détruite).
- `tsc --noEmit` (web et Electron), ESLint (web et Electron), suites web et Electron, `check:versions` (3.0.40) verts ; bundle x64 reconstruit.
- **Non validé en réel** : le défi Cloudflare exige toujours un geste humain dans la fenêtre ; le déroulé complet (dont l'adoption) sera écrit dans `diagnostics.log`.

## [3.0.39] - 2026-12-04

### Corrigé

- **Les traces `[JapScan]`/`[KUMO]` du moteur n'arrivaient pas dans `userData/diagnostics.log`** : le moteur (poller de défi, warm-up du connecteur) s'exécute dans le renderer principal de l'application, dont la console n'était branchée nulle part ; seules les fenêtres distantes écrivaient dans le fichier. Le renderer principal est désormais capturé par le même filtre et le même helper (`DiagnosticsTrace`), avec la source (`App` ou `Window:<id>`) et le niveau, de sorte que le déroulé complet d'une résolution — fenêtre de défi et décisions du poller — tient dans un seul fichier.

### Ajouté

- **Ligne d'amorçage dans la trace** : `renderer console capture armed for <version>` est écrite au démarrage. Un essai qui ne laisse aucune ligne `[JapScan]`/`[KUMO]` derrière elle montre que l'échec est survenu avant tout travail de défi, au lieu de laisser croire que la capture ne fonctionnait pas.
- Tests dédiés de la trace (`DiagnosticsTrace_test`) : filtre des préfixes et des erreurs de page, écriture de la ligne avec source et niveau, et absorption de toute erreur d'écriture.

### Validation

- `tsc --noEmit` (web et Electron), ESLint (web et Electron), suite web, suite Electron et `check:versions` (3.0.39) verts ; bundle x64 reconstruit.
- **Non validé en réel** : la validation du défi Cloudflare exige toujours une intervention humaine, mais son déroulé sera cette fois entièrement écrit sur disque.

## [3.0.38] - 2026-12-04

### Modifié

- **JapScan : le warm-up d'un favori refait exactement la requête du parcours plugin** (remplace l'approche 3.0.37). Le connecteur ouvre la même requête que la liste des plugins — `FetchHTML` sur `/mangas/?p=1` — et laisse le moteur traiter Cloudflare : rejet, ouverture de la fenêtre de défi, attente de la clearance, rejeu de la requête. Il n'y a donc plus deux mécaniques à maintenir et la session validée est celle qui sert réellement à la lecture. Le warm-up n'est compté comme réussi que si le catalogue a effectivement été servi ; sinon c'est un échec, retenté après une minute.

### Corrigé

- **Après une validation Cloudflare depuis un favori, la lecture retombait sur le défi.** Le warm-up reposait sur un script injecté dans sa propre fenêtre, rendu dès le premier changement de `cf_clearance` — cookie que Cloudflare fait tourner pendant le défi — et de toute façon forcé après 30 s : la fenêtre se fermait alors que l'interstitiel était encore affiché, le succès était enregistré quand même, et la liste des chapitres retombait sur le défi dans une fenêtre cachée. La trace du dernier essai le confirme : clearance restaurée au lancement, interstitiel chargé, puis plus aucune requête vers le site.

### Ajouté

- **Build identifiable dans les traces** : la version en cours est écrite au démarrage dans `userData/diagnostics.log`, à côté des lignes `[JapScan]`/`[KUMO]` des fenêtres de défi, pour qu'un symptôme rapporté puisse être rattaché au build qui l'a produit (la version reste affichée dans l'interface : barre latérale, en-tête, réglages).

### Validation

- `tsc --noEmit` (web et Electron), ESLint (web et Electron), `check:versions` (3.0.38), suite web verte et bundle x64 reconstruit.
- **Non validé en réel** : la validation du défi Cloudflare exige une intervention humaine ; c'est le seul geste restant, dans la fenêtre du build livré.

## [3.0.37] - 2026-12-04

### Corrigé

- **JapScan : la fenêtre de défi reste ouverte jusqu'à ce que la page soit utilisable** : le script injecté dans la fenêtre de warm-up ne rend plus la main au premier changement de `cf_clearance` (Cloudflare fait tourner le cookie pendant le défi), mais seulement quand l'interstitiel a disparu et que le gabarit du site est chargé. Le moteur pouvait injecter ce script 30 s après un changement de cookie alors que le défi était encore affiché : la fenêtre se refermait pendant la validation, le warm-up enregistrait un succès pour une session toujours bloquée, et la liste des chapitres qui suivait retombait sur le défi dans une fenêtre cachée — d'où l'impression que seul le passage par la liste des plugins fonctionnait. Un warm-up qui se termine sur l'interstitiel est désormais un échec, retenté après une minute.

### Ajouté

- **Traces de défi persistées** : les lignes `[JapScan]` et `[KUMO]` des fenêtres de défi sont écrites dans `userData/diagnostics.log`, en plus de la console F12, afin de pouvoir diagnostiquer un défi qui ne se résout pas même après la fermeture de l'application.

### Validation

- `tsc --noEmit` (web et Electron), ESLint, `check:versions` (3.0.37) et suite web verte ; `JapScan.WarmUp_test` couvre le cas « fenêtre fermée sur l'interstitiel », qui n'est plus compté comme une résolution.
- **Non validé en réel** : le défi Cloudflare exige une intervention humaine ; la résolution effective reste à confirmer dans l'application.

## [3.0.36] - 2026-12-04

### Modifié

- **JapScan : validation Cloudflare déclenchée par un favori** : ouvrir un manga en favori ouvre désormais lui-même la fenêtre de défi Cloudflare (via `Initialize`, comme CrunchyScan et KuManga ; aussi pour l'ajout d'une URL et la liste des chapitres), une seule fois par fenêtre de validité de 30 minutes, au lieu d'exiger un passage préalable par la liste des plugins. La fenêtre est visible — Cloudflare ne délivre `cf_clearance` que dans une fenêtre affichée — et la liste des chapitres attend sa résolution. Un échec n'est pas bloquant : la liste des chapitres et la fenêtre du lecteur gardent chacune leur propre classification du challenge, et une nouvelle tentative n'est faite qu'après une minute.

### Supprimé

- **Connecteur `japscan-secours`** : doublon de `japscan` (même catalogue, même fiche, même liste de chapitres via le fournisseur DRM ; seule la lecture des pages différait, et sans son repli DRM). Les favoris enregistrés sous l'ancien identifiant sont réaffectés automatiquement à `japscan` au chargement (même mécanisme de migration que les identifiants renommés), dont la lecture ne change pas.

### Validation

- `tsc --noEmit`, ESLint et `check:versions` (3.0.36) verts ; base de code débarrassée de toute référence au connecteur supprimé (hors migration des favoris et historique des versions).
- **Pas de validation en réel** : le défi Cloudflare de JapScan exige une intervention humaine, impossible depuis l'environnement de l'agent ; la fenêtre de défi doit être confirmée dans l'application.

## [3.0.35] - 2026-12-04

### Fix

- **Version des exécutables Windows** : `ChainsmokerNeko.exe` (zip portable et installeur NSIS) porte désormais la version de l'application dans ses propriétés Windows. `rcedit` reçoit `--set-file-version` et `--set-product-version` avec la version du manifeste en quatre segments (`3.0.35.0`) au lieu de conserver les ressources numériques d'Electron (`43.3.0`).

### Validation

- `npm run check` vert (versions, TypeScript, ESLint, svelte-check, vue-tsc, règles de codage).
- `npm run bundle:x64` vert ; `ChainsmokerNeko.exe` extrait du zip : `FileVersion` et `ProductVersion` = `3.0.35.0`.

## [3.0.34] - 2026-12-01

### Ajouté

- **Synchronisation amont ciblée** (133 commits, du 1er novembre au 1er décembre 2026) : correctifs de connecteurs, nouveaux sites, refonte du générateur pseudo-aléatoire et de la couche de récupération.
- **Nouveaux connecteurs** : AlphaManga, EShadow, GoodToon, KaktusToon, MangaGoku, Okuscans, OtakuAngel, RenaScans, ToonGrab et YaoiMe, plus les gabarits KodanshaBase et AlphaViewer.
- **Connecteurs déjà présents mais non déclarés** désormais exposés : DoujinLC, EcchiDoujin, GodDoujin, LeerManhwas, MangaNeko, NetTruyenGG, RinkoComics et ToonJai.

### Fix

- **Erreur 429 explicite** : une réponse « trop de requêtes » lève désormais un message dédié au lieu de remonter un échec générique (amont 265916d5).
- **Stabilité des scripts de fenêtre** : une erreur pendant la classification anti-scraping nettoie le minuteur, ferme la fenêtre et rejette la requête au lieu de laisser la promesse en suspens jusqu'au délai ; le délai interactif attend la fermeture effective (amont 280a6cf7).
- **Générateur pseudo-aléatoire** : XorShift32, Mulberry32, LCG et un Fisher-Yates paramétrable remplacent les implémentations dispersées, avec leurs tests (amont 1bfaa261, f4924c4e, 3dfe9039, 950f8de9, 3dc13288, 363b5ce8, 24e55e21).
- **XOR** remplace DecryptXOR dans Crypto.ts (amont 85526725), connecteurs mis à jour.
- **Correctifs de connecteurs repris** : NicoManga, NocturneSummer, BakaMh, OreManga, AnimeSama, AsuraScans, BigSolo, DuaLeoTruyen (V6/V8), MangaTR, YupMangas, ArabsHentai, XXXYaoi, RinkoComics, MangaWorld, Mangakakalot, MangaBall, Shinigami, CGBum, NexusScans, MangaDenizi, DoujinDesu, HanamiHeaven, MHScans, MistScans, OniSaga, SoraRaw, CoolMic, CosmicScansID, CapibaraTraductor, MangaDex (agent utilisateur et refactor), Piccoma (suppression du WASM), Alphapolis (gabarit AlphaViewer) et MangasBrasuka (déchiffrement des pages).
- **Fleur Blanche Squads** : domaine mis à jour vers squadxfbs.com (amont cb51eca4).
- **Grouple : pages sans miroirs** : le décorateur lisait page.Parameters.Mirrors sans garde ; le lecteur Next.js d'Onisaga crée des pages sans paramètres, ce qui levait « Cannot read properties of undefined (reading 'Mirrors') » et faisait échouer tout le téléchargement de la page. Les deux accès (miroirs et Referer) sont désormais tolérants.
- **Fixtures e2e réalignées sur les sites vivants** : MangaTilkisi sert ses séries sous /seri/ (et non /manga/), Onisaga a renommé deux titres.

### Modifié

- **Sites retirés par l'amont et conservés** : ComickFan, ComicsValley, FavComic, HarmonyScan, HentaiVN, LELScan, Mangazure, ManhwaNex, WebtoonScan, WitchScans, RuyaMangaNet, ReadComicOnline et DomalFansub restent déclarés.
- **MangaGoku** ajouté à côté de Mangakakalot, conformément au registre amont.
- **Sites dont la version fork est conservée** : Comix, MangaFire, ScanManga, ReadComicsOnline, JapScan, CatharsisWorld et TempleScan (correctifs et garde-fous propres au fork).
- **Hooks de challenge du fork** réappliqués sur Alphapolis, MangaLink, MangaTilkisi, MangaTR, MangaTube, RainDropFansub et TruyenQQ ; RequiresVisibleBrowserWindow conservé sur les quatre sites concernés.
- **Locales Crowdin** réalignées sur l'amont ; les clés propres au fork restent dans en_US.ts.
- **Dépendances et lockfile inchangés** : les bumps amont ne sont pas repris.

### Validation

- Contrôles verts : versions (3.0.34), TypeScript web/Electron/NW, ESLint, svelte-check (0 erreur, 0 avertissement), vue-tsc, règles de codage.
- Suite unitaire web : 2464 réussis, 5 ignorés, 1 todo.
- Build web (vite) réussi.
- **e2e réels** (Electron + serveur preview, sites vivants) : MangaDex 5/5 (défi proof-of-work franchi), AlphaManga 5/5, RinkoComics, DoujinLC, EShadow, ToonGrab et Alphapolis verts, Onisaga 10/10, MangaTilkisi 2/2, CatharsisWorld initialisé, SamuraiScan 5/5 (site supprimé par l'amont et conservé par le fork, images réelles récupérées). Ce jeu de runs est celui de l'arbre final, correctif Grouple inclus.
- **Couverture unitaire des connecteurs bloqués en e2e** : TruyenQQ dispose désormais de TruyenQQ_test.ts (hook de challenge réappliqué + identité du connecteur) ; JapScan reste couvert par JapScan_test.ts et JapScan.Extract_test.ts (48 tests).
- **e2e bloqués par l'environnement** : JapScan (défi Cloudflare interactif sur les pages de lecture ; fichiers du connecteur identiques à la 3.0.33, tests unitaires JapScan 48/48 verts), TruyenQQ (Turnstile managé non résoluble sans intervention humaine ; initialisation réussie), DomalFansub (domaine mort, erreur SSL).

## [3.0.33] - 2026-11-11

### Fix

- **JapScan :** centralise la politique de challenge pour appliquer les mêmes hôtes à la détection et à la récupération Cloudflare; les deux traitements restent distincts.

## [3.0.32] - 2026-11-02

### Ajouté

- **Synchronisation amont** (34 commits, du 23 octobre au 1er novembre 2026), dont 29 commits de connecteurs.
- **Nouveaux connecteurs** : Bacami, DesireScans, Ritto, XComic et YuriOnline.
- **Mgread** remplace LikeManga : le site a migré sur `mgread.io`, le connecteur suit le renommage amont (`24b84237`, `a777c56f`).

### Fix

- **MangaDex : la lecture était bloquée par la protection anti-bot proof-of-work** (amont `511f5134`) : le connecteur déclare la page `div#results-inprogress` à la détection anti-scraping, qui déclenche alors la redirection automatique du défi.
- **FalcoScan : plus aucune page n'était lue** (amont `3596a577`).
- **TopManhua : connecteur réécrit**, le site n'utilise plus Madara (amont `2dc0d127`).
- **Atsumaru : noms et tri des chapitres** — le nom du scantrad est ajouté lorsqu'il y a plusieurs sources et le tri se fait sur `number` et non `index` (amont `86c45599`).
- **Okutoon : sélecteur CSS des chapitres mis à jour** (amont `a2e53cb5`).
- **MangaPeakBase : jeton absent géré**, les sites qui n'en utilisent pas (RoliaScans) relisent leurs chapitres (amont `7b3da174`).
- **ManhwaIndo : connecteur réécrit** (amont `db13d750`).
- **CoolMic : message d'erreur explicite** (amont `f9b0078e`).
- **Bacami : liste des mangas corrigée** (amont `c739b118`).
- **Domaines mis à jour** pour plusieurs connecteurs (amont `195ed88e`, `674cb37b`, `5e1925f6`).
- **Hachage MD5** désormais exposé par `HashUTF8('MD5', …)` dans `Crypto.ts`, utilisé par iqiyi, YomuComics et le gabarit MangaToonBase (amont `aed434ba`).

### Modifié

- **Connecteurs retirés par l'amont et conservés** : KomikIndo (renommé KomikIndoId en amont), SamuraiScan, OrigamiOrpheans et StarlightScan restent déclarés dans le fork.
- **LikeManga n'est plus exposé dans le registre** au profit de Mgread, même site au domaine migré ; le fichier est conservé mais l'entrée est retirée pour éviter un doublon.
- **Dépendances inchangées** : le commit amont « updated package dependencies » (`e17b2b39`) n'est pas repris, les manifests et le `package-lock.json` restent ceux de la 3.0.31.
- **Couche plateforme/Electron conservée en bloc** : `Common.ts`, `BloatGuard.ts` et les manifests gardent la version du fork.
- **`isMissingLastItemFrom` remplacé par `isLastItemDifferentFromNonEmpty`** dans `Common.ts` : l'extension d'`ArrayExtensions` a été renommée en amont, la sémantique est identique.

### Validation

- Contrôles workspace verts : versions (3.0.32 dans les manifests), TypeScript web/Electron/NW, ESLint, svelte-check (0 erreur, 0 avertissement), vue-tsc et règles de codage.
- Suite unitaire web : **2413 réussis**, 5 ignorés, 1 todo.

## [3.0.31] - 2026-10-23

### Fix

- **KuManga : la lecture ne rendait plus aucune page** (correctif amont `5d627bc2`) : la liste des pages était lue dans la variable globale `pUrl` du lecteur, après une requête `HEAD` sur le lien de chapitre. Le site ne l'alimente plus, d'où un chapitre vide. Le connecteur interroge désormais l'API du lecteur lui-même (`imageGallery().images`), sur l'URL vers laquelle le lien de chapitre redirige (`/c/…` → `/leer/…`), et joint le `Referer` du site aux images. La liste des chapitres est lue en un seul passage sur la fiche (`a.media-chapter__link`).

### Modifié

- **KuManga : le catalogue n'est plus proposé** : l'API de recherche du site (`searchengine_master2.php`, derrière un jeton calculé dans la page) n'est plus utilisée ; le connecteur déclare `MangasNotSupported`. Les titres restent accessibles par URL et par les favoris existants, mais plus par la liste des médias. Le chargement de `/mangalist` à l'initialisation déclenche le défi Cloudflare du site.

### Validation

- Contrôles workspace verts : versions (3.0.31 dans les manifests), TypeScript web/Electron/NW, ESLint, svelte-check (0 erreur, 0 avertissement), vue-tsc et règles de codage.
- Suite unitaire web : **2402 réussis**, 5 ignorés, 1 todo ; Electron **42** ; NW **1**.
- Builds `vite` du client web et du paquet Electron (main + preload) verts ; les bundles Windows, Linux et macOS sont construits par la CI sur le tag.

## [3.0.30] - 2026-10-23

### Ajouté

- **Synchronisation amont** (111 commits, du 23 septembre au 22 octobre 2026), dont 81 commits de connecteurs.
- **Nouveaux connecteurs** : Aftertoon, Aniverse, CGBum, ImperioManhwa, KomikRealm, MangaDusleri, MangaKoma, Mangitto, MugiwaraNoStreaming, Niadd (7 langues), NovaFansub, Novelcool (7 langues, qui remplacent les variantes `legacy/`), OrckuMangas, PornhwaPro, Sacguzellik, SleptManga, TopToonJP et Yukomik, avec les gabarits `NiaddBase` et `QwikMangas`.
- **Extraction Next.js réécrite** : `FetchNextJS` lit désormais l'intégralité des payloads flight (Next.js 15 et 16, y compris les blocs binaires base64) au lieu de la seule première ligne `self.__next_f.push`, et un nouveau `FetchNextProps` expose les `pageProps` de `__NEXT_DATA__`. Utilisée par FlameComics, GanGanOnline, PixivComics, SenManga, SoraRaw et le gabarit MangakBase.
- **Progression de téléchargement affichée immédiatement** : une tâche qui démarre apparaît sans attendre le premier cycle de rafraîchissement de la vue classique.

### Fix

- **28 connecteurs corrigés** par l'amont : mise à jour de domaine (JManga, KLManga(.sh), MiuRaw, Raw18, Raw FREE, Syosetu, Toonkor, Voratoon), API et en-têtes (RoseNeko… ), sélecteurs, ordre des chapitres et descrambling (CatharsisWorld, DuaLeoTruyen, KomikIndo, SekteKomik, Wnacg, Kairatoon).
- **CatharsisWorld** : les requêtes sont signées et le jeton lecteur (`cap-widget`) est renouvelé pour les chapitres protégés.
- **DuaLeoTruyen** : déchiffrement des URL de pages en **V5** (flux SHA-256 + HMAC) et prise en charge des planches rendues en `<canvas>`.
- **Toonkor** : titre de chapitre lu sur `span.ep-n` (les épisodes nus ne cassaient plus la liste).
- **i18n** : les clés de la visite de démarrage sont rangées côté `frontend.classic` (`ILocale`/`en_US`) ; aucune locale Crowdin n'est touchée.

### Retiré

- **Connecteurs supprimés par l'amont** (sites morts ou remplacés) : DigitalTeam, KaliScan, Manhwa68, MgJinx, NineManga (7 variantes), PhenixScans, RaijinScans (remplacé par Aniverse), SapphireScan, ainsi que les gabarits `MadTheme` et `NineMangaBase`.

### Conservé (spécifique au fork)

- **CrunchyScan**, **YaoiScanFR** et **HentaiScantrad** restent maintenus par le fork : l'amont supprime les deux premiers et renomme `MangaKiss` en `NonaFansub`, mais le fork garde son propre connecteur `HentaiScantrad` en plus du nouveau `NonaFansub`.
- **Couche plateforme inchangée** : détection de challenge Cloudflare, rechargement des défis bloqués et garde d'accès (`FetchProviderCommon`, `ChallengeReload`) restent la version du fork ; l'upstream réécrit ce fichier, ses hunks non conflictuels ont été écartés.
- **CI inchangée** : `push-ci.yml` (bundles 3 OS + release) reste la référence, les nouveaux workflows amont (`create-release`, `continuous-deployment`, `pull-request-deploy`) ne sont pas repris.
- **Dépendances et lockfile inchangés** : Electron 43.3.0, NW.js 0.116.0-sdk et les versions npm du fork sont conservées pour ne pas mêler un lot de montées de version à la synchronisation des connecteurs.

### Validation

- Controles workspace verts : versions (3.0.30 dans les trois manifests), TypeScript web/Electron/NW, ESLint, svelte-check, vue-tsc et regles de codage.
- Suite unitaire web : **2402 reussis**, 5 ignores, 1 todo ; suite Electron : **42 reussis**.
- Builds `vite` du client web et du paquet Electron (main + preload) verts ; les bundles Windows, Linux et macOS sont construits par la CI sur le tag.

## [3.0.28] - 2026-10-21

### Fix

- **Comix : le refus explicite des applications tierces est maintenant signalé immédiatement** : catalogue, fiche, chapitres et lecteur vérifient le document dès son premier DOMReady, avant le traitement de challenge et l'extraction. Une page « Third-party apps are not supported » produit ainsi un message clair invitant à ouvrir comix.to dans un navigateur, au lieu d'attendre l'expiration de la fenêtre. Ce changement ne contourne pas la décision d'accès du site.

### Validation

- Contrôles workspace (versions, TypeScript web/NW/Electron, ESLint, Svelte, Vue et règles de codage) passés ; suite unitaire web : 2383 réussis, 5 ignorés, 1 todo; suite Electron : 42 réussis.
- Test unitaire du cycle de fenêtre : le précontrôle rejette avant l'injection du script d'extraction et ferme la fenêtre.
- Build de validation `npm run bundle:x64` (zip x64) : l'application packagée démarre, `GedeComix_e2e` et `PornComix_e2e` passent 5/5 chacune, et la 3.0.28 a été validée en usage réel (catalogue, chapitres, téléchargement, lecteur).
- Comix : le profil e2e automatisé reçoit la page de refus (désormais signalée immédiatement) ou une page de challenge qui ne se résout jamais et finit en expiration de 180 s ; en session utilisateur normale, comix.to s'ouvre avec cette version. Aucun contournement n'est inclus.

## [3.0.27] - 2026-10-17

### Fix

- **JapScan : chapitres vides et catalogue incomplet corrigés** : la 3.0.26 livrait, sous l'identifiant `japscan`, une implémentation réécrite de zéro (scripts DOM maison) qui ne remontait qu'une partie du catalogue et **aucun chapitre** — les liens de chapitres n'existent pas dans le HTML brut de la fiche manga, le site les injecte. Le connecteur principal reprend l'implémentation « sans DRM » réellement validée : catalogue en CSS (`/mangas/?p={page}` et `/bds/?p={page}`), fiche manga, et **liste des chapitres via la fenêtre du fournisseur DRM** (`CreateChapterList`) ; les pages restent extraites du lecteur sans repli DRM. La détection anti-bot du site (`#jc-overlay`) et l'opt-in de rechargement de challenge Cloudflare restent portés par `japscan` pour l'origine `japscan.*` (donc aussi pour `japscan-secours`). La **lecture (viewer)** est réparée par la même occasion : les pages provenaient de l'extraction maison, désormais remplacée par celle du lecteur.

### Validation

- `tsc --noEmit` web, `eslint` et `check:rules` verts. Tests unitaires web : 2380 réussis, 5 ignorés, 1 todo (2386).
- **Validé dans l'application par l'utilisateur** (défi Cloudflare interactif) : catalogue complet et chapitres chargés sur `japscan`, **lecture (viewer) de nouveau fonctionnelle**.

## [3.0.26] - 2026-10-17

### Ajout

- **Connecteurs : JapScan (secours)** : l'ancien connecteur JapScan avec DRM est conservé sous l'identifiant `japscan-secours` (« JapScan (secours) »), en filet de sécurité si la lecture sans DRM venait à casser.

### Fix

- **JapScan : lecture sans DRM par défaut** : le connecteur principal `japscan` lit désormais directement les pages (sans DRM) et porte lui-même la détection anti-bot du site (défi Cloudflare/puzzle). L'ancien `JapScanLite` est supprimé. Les favoris existants en `japscan` pointent vers cette version.
- **ReadComicsOnline : nouveau domaine `readcomicsonline.lol`** : `readcomicsonline.ru` est remplacé par `readcomicsonline.lol`. Les sélecteurs sont mis à jour (catalogue `/comics?sort=az`, chapitres et lecture) ; la liste des pages est lue depuis le payload Next.js `self.__next_f`, le lecteur ne gardant qu'une page à la fois dans le DOM.
- **Suppression du connecteur `ReadComicOnline`** (`rcostation.xyz`, domaine injoignable), remplacé par `ReadComicsOnline`. Les favoris `kisscomic` migrent vers `readcomicsonline`.

### Validation

- `tsc --noEmit` web, `eslint` et `check:rules` verts. Tests unitaires web : 2379 réussis, 5 ignorés, 1 todo (2385 au total, −2 liés au retrait du connecteur `ReadComicOnline`). E2E `ReadComicsOnline_e2e` vert (5/5) contre le site live.

## [3.0.25] - 2026-10-14

### Ajout

- **Connecteurs : ComicHubFree et Okutoon** : deux nouvelles sources de manga (avec tests e2e et icônes).

### Fix

- **ComicHubFree** : l'ancien connecteur `MyComicList` est renommé et corrigé en `ComicHubFree`.
- **Import Cloudflare : détection du puzzle JapScan** : le test de `cf_clearance` ne se fie plus au seul HTML brut, qui ne contient pas le puzzle injecté par JavaScript. Une fenêtre cachée charge la page et lit le DOM rendu (`#jc-overlay` visible, titre « Just a moment »). Le diagnostic distingue un défi Cloudflare, le puzzle JapScan et de simples scripts Cloudflare embarqués (résultat non concluant).
- **Import Cloudflare : valeur collée nettoyée** : `cf_clearance=…`, les guillemets et le `;` final copiés depuis DevTools sont retirés avant l'injection, au lieu d'être stockés tels quels.
- **Connecteurs : mises à jour de domaines** : domaines mis à jour pour JManga, KLMangash, Raw18, RawFree et Syosetu.
- **Build Electron : dépendance vulnérable remplacée** : `extract-zip` est remplacé par `adm-zip` dans `app/electron`. `deploy-app.mjs` importait `extract-zip` sans le déclarer ; l'import est aligné sur la dépendance déclarée.
- **Import Cloudflare : domaine modifiable** : champ « Domain » dans les paramètres, pré-rempli avec `japscan.foo` (au lieu de `crunchyscan.org`).

### Validation

- `tsc --noEmit` web et electron, tests unitaires web (2373 réussis, 5 ignorés, 1 todo) et electron (44) verts. La perf JapScan/Comix (listes en parallèle, liste partagée) a été retirée par revert : elle n'était pas validée. Les e2e JapScan et Comix échouent encore (défi Cloudflare en direct dans le profil de test, voir MEMORY.md) : la release doit être validée dans l'application avant tout push ou tag.

## [3.0.24] - 2026-10-12

### Fix

- **Comix : plus de `Cannot read properties of undefined (reading 'map')` quand la fenêtre disparaît pendant l'extraction** : relevé lors de la validation de la 3.0.22 (chapitre 18.1 de *Kamudo*). Quand la fenêtre de navigation disparaît alors que le script d'extraction est encore en vol (fermeture par l'utilisateur, ou destruction par le minuteur d'un défi), la plateforme **résout la requête avec `undefined`** au lieu de la rejeter — comportement voulu depuis `b50842fba`, une promesse rejetée non gérée ayant fait planter Electron — et `FetchPages` enchaînait sur `images.map(...)`, d'où le `TypeError` affiché dans la tâche de téléchargement. Le connecteur vérifie désormais chaque résultat de fenêtre (`RequireWindowResult`, sur le catalogue, la fiche, les chapitres et le lecteur) et remonte une erreur explicite invitant à réessayer et, si nécessaire, à résoudre le contrôle de sécurité affiché dans la fenêtre, au lieu d'un plantage obscur. +3 tests unitaires.

- **Validation** : `npm run check` 0/0 (versions 3.0.24) · web **2 367 tests / 43 fichiers** (+3 `Comix_test`) · bundle win32-x64 local reconstruit et marqueurs vérifiés.

## [3.0.23] - 2026-10-12

### Fix

- **Comix : les fenêtres de navigation restent visibles pendant l'extraction, et les réponses décodées sont capturées à la source** : le connecteur n'appelle plus la cliente HTTP du site depuis les chunks chargés ; un preload exécuté avant les modules du site enregistre les objets de réponse décodés au fil du rendu de la SPA, la pagination étant pilotée par `history.pushState`/`popstate` — le protocole de jeton éphémère de comix.to n'a donc pas besoin d'être reproduit. Les fenêtres de la fiche, des chapitres et des pages restent visibles et attendent la réponse décodée jusqu'à 150 s, laissant à l'utilisateur le temps de résoudre le puzzle rotatif de `/@waf/challenge` ; si la page est encore sur l'écran de vérification à la fin du délai, le connecteur renvoie une erreur explicite (« complete it in this window and retry ») au lieu de rendre une liste vide. Budgets du fixture e2e portés de 15 s à 180 s, cohérents avec la fenêtre de navigation.

- **Validation** : `npm run check` 0/0 (versions 3.0.23) · run e2e réel **15/15 sur trois fichiers** (Comix 5/5, GedeComix 5/5, PornComix 5/5) le 12 octobre, sans intervention humaine pendant ce run : le parcours sain est validé, la résolution du puzzle par une personne ne l'est pas — aucun contournement automatique de CAPTCHA n'est revendiqué.

## [3.0.21] - 2026-10-10

### Fix

- **Le connecteur Comix fonctionne de nouveau** : le build du 9 octobre de comix.to a regroupé ses bundles — le client HTTP du site n'est plus exposé dans un chunk nommé `env-<hash>.js`, il est désormais embarqué dans des chunks `tmonyg-<hash>.js`, et **aucun fichier `env-*.js` n'est plus chargé par la page** (vérifié sur `/browse`, la fiche titre et le lecteur). Comme le connecteur localisait la cliente par la seule présence de `/env-` dans le nom du script (`performance.getEntriesByType('resource')…find(url => url.includes('/env-'))`), ce garde jetait `Comix: env chunk not loaded` **avant tout essai**, sur chacune des listes de titres, de chapitres et de pages — d'où le message « Plugin failed to load items ». Les scripts du connecteur cherchent toujours la cliente **par forme** (le sac de verbes `get/post/put/patch/delete`, à défaut une instance axios brute), mais la recherchent désormais **dans les scripts `.js` déjà chargés par la page**, l'URL contenant `/env-` restant le premier candidat testé — un retour du nom de chunk dans un futur build reste donc couvert. L'import d'un module déjà évalué renvoie son namespace en cache : le balayage ne ré-exécute aucun chunk. Validation sur le site réel puis dans l'application (1 032 chapitres, 183 pages, image 64 546 octets — la valeur exacte attendue par le fixture e2e), et depuis l'interface : liste 20/20 chapitres et chapitre téléchargé.

### Modifié

- **Retour à la base 3.0.20** : les ajouts effectués après la 3.0.20 (refactor du propriétaire de l'état de challenge Cloudflare, persistance de la trace sur disque, harnais de rejeu) sont retirés de la branche produit sur décision — l'historique reste accessible via les branches `challenge/trace-persistante` et `backup/pre-rollback-3.0.22`. JapScan conserve son flux par fenêtre de plugin.

## [3.0.20] - 2026-10-08

### Fix

- **La vérification des mises à jour n'interroge plus GitHub plus d'une fois par heure** : chaque clic sur « Check for updates » (entrée du menu latéral ou panneau « What's new ») déclenchait une requête neuve vers l'API GitHub, qui n'accepte que 60 requêtes/heure non authentifiées par adresse IP — le quota était vite épuisé, la vérification échouait ensuite en `403` et **l'échec s'affichait comme « Up to date »** (le panneau mentait pour ne jamais casser l'interface). Le point d'entrée unique de l'application revendique désormais le budget horaire (`UPDATE_CHECK_INTERVAL_MS = 60 min`) **avant** d'envoyer la requête : tous les déclencheurs de l'heure — vérification au démarrage, clics, appels simultanés — partagent une seule interrogation et reçoivent le dernier résultat connu sans toucher au réseau, **un échec compris** — un service hors ligne ou en limite de débit n'invite jamais une tempête de re-essais. Les notes de release du panneau « What's new » sont lues dans le changelog embarqué (aucune requête).

## [3.0.19] - 2026-10-08

### Fix

- **Une panne d'hôte d'image n'entraîne plus en cascade l'échec des téléchargements Comix suivants** : `FetchImage` s'exécutait sans borne propre une fois placé dans le pool d'images (le budget de 15 s de la tâche de téléchargement n'annule que la promesse, jamais la requête), si bien que quatre requêtes laissées en vol sur un domaine mort — les CDN tournants `*.kkplayer.wtf` retombent sans préavis — gardaient les workers du pool bloqués, et toutes les pages suivantes, y compris celles d'autres chapitres servis par des hôtes en pleine santé, mouraient en attente de worker au bout de 15 s, bien après le rétablissement de l'hôte. Chaque requête image est désormais bornée à 15 s à partir de son propre démarrage (annulation via `AbortController`), et un hôte dont la requête a échoué au niveau réseau passe en refroidissement 20 s : les pages restantes échouent immédiatement avec une erreur claire au lieu d'empiler de nouvelles attentes sur un hôte mort, et le téléchargement reprend de lui-même dès que l'hôte revient. Les erreurs réseau passagères bénéficient d'une reprise unique après 500 ms.
- **Les chapitres de plus de ~57 pages ne perdent plus toute leur queue** : le budget de 15 s de la tâche de téléchargement part au lancement de toutes les pages alors que le pool Comix ne démarrait les requêtes qu'à 4 par seconde (throttle de 250 ms) — au-delà d'environ 57 pages, toutes les pages suivantes mouraient en file d'attente avec `timed out after 15000ms` sans jamais avoir été demandées, alors même que l'hôte répondait en 50 ms (mesuré sur le chapitre 232 de 183 pages : 58 pages récupérées). Le throttle du pool passe à 20 requêtes/s (50 ms) : la concurrence reste à 4 requêtes simultanées, seule la cadence de démarrage augmente — le plafond dépasse désormais 300 pages et les petits chapitres s'accélèrent (15 pages en 0,9 s au lieu de 3,7 s). `FetchImage` rejette aussi les réponses HTTP non-`ok` en affichant le statut, au lieu de les faire passer pour des images : une page cassée devient une erreur visible et non plus un trou silencieux.

## [3.0.18] - 2026-10-07

### Fix

- **Le connecteur Comix fonctionne de nouveau** : le build du 1er octobre de comix.to a regroupé ses exports — l'instance axios n'était plus exposée sous l'export `x` (redevenu un simple helper `e=>aa(t,e)`, qui satisfaisait le test `typeof === 'function'` sans posséder de `.get`), d'où l'erreur `TypeError: __axios.get is not a function` sur chaque liste de titres, de chapitres et de pages. Les scripts du connecteur repèrent désormais le client HTTP **par forme** — le sac de verbes `get/post/put/patch/delete`, à défaut une instance axios brute — au lieu d'un nom d'export qui change à chaque déploiement, avec une désencapsulation adaptative : selon le build, `get` renvoie la réponse axios complète ou directement la payload.
- **Les images Comix sont de nouveau téléchargeables** : le CDN images (hébergeurs tournants `*.softvisualstudio.site`, `*.kkplayer.wtf`) répond `403` (hotlink protection) à toute requête portant un `Referer` non vide, même réduit à l'origine de l'image, alors que le connecteur joignait systématiquement `Referer: https://comix.to/` — l'application recevait donc `FetchProvider_Fetch_Forbidden` sur chaque page. `FetchPages` n'attache plus de `Referer` aux pages et `FetchImage` télécharge avec `referrerPolicy: 'no-referrer'`, la façon qu'a le lecteur du site de charger ses images.

### Modifié

- **Les tests e2e Comix visent un hébergeur image sain** : le chapitre 66 des fixtures est servi par `rnn-d.kkplayer.wtf`, un hôte qui ne répond plus (timeout TCP, résolution publique inchangée) — le test « fetch valid blob » ne pouvait que tomber en timeout. `Comix_e2e` et le flux complet de `CloudflareList_e2e` utilisent désormais le chapitre 232, hébergé sur un nœud CDN joignable, avec une note pour éviter de retomber sur un hôte mort.

## [3.0.17] - 2026-10-01

### Fix

- **Les requêtes simples bloquées par Cloudflare repassent par la fenêtre du plugin** : une requête simple rejetée (`CF-Mitigated`, `403`) échouait sans proposer aucune résolution — une fois le `cf_clearance` expiré, le collage d'URL média et les listages ne se passaient plus rien. Le fetch provider résout désormais ces échecs par la fenêtre de défi du site (flux fork), relance la requête une seule fois, et les requêtes concurrentes rejoignent la fenêtre déjà ouverte avec un cooldown pour éviter une fenêtre par requête ; les pages de défi servies avec un statut de succès sont détectées dans `FetchHTML` et traitées de la même façon. La liste médias affiche l'erreur du collage comme notification au lieu de la seule console.
- **Un défi Cloudflare qui n'affiche aucun contrôle ne bloque plus jusqu'au délai dépassé** : quand Cloudflare émet un `cf_clearance` sans jamais rendre de widget et sans rediriger l'interstitiel, le rechargement de la page bloquée était conditionné à une clearance fraîche — un signal probabiliste déclenché seulement environ une fois sur deux, ce qui laissait la fenêtre figée jusqu'à son timeout. `PlanStalledChallengeReload` tranche désormais en deux cas : aucun contrôle jamais rendu → rechargement déterministe après une grâce de rendu de 12 s, sans condition de clearance (le widget reste prioritaire : recharger une case que l'utilisateur est en train de cliquer ne fait que la remettre à zéro), contrôle déjà vu puis clearance fraîche → comportement inchangé pour CrunchyScan. Les listes de chapitres vides ne sont plus mises en cache (un extrait sur un document encore en défi ne fige plus « 0 élément ») et JapScan bascule sur l'opt-in de rechargement.
- **Chaque fermeture d'une fenêtre lecteur est désormais explicite** : le flux journalise sa raison (délai dépassé, script résolu, script en échec, ouverture impossible) avant de fermer, et une fenêtre qui disparaît sans notre commande — clic, crash du renderer, système — l'annonce dans la console avec la raison du crash quand il y en a un. Le `Failed to find window with id N` des sondeurs ne peut plus se confondre avec notre propre nettoyage.

### Ajouté

- **Diagnostics de blocage du défi** : la ligne de sonde déclare en plus l'âge du document, les marqueurs qui ont décidé du classement, les scripts et éléments de défi avec leur source et leur visibilité, et — quand aucun widget n'est visible — l'arbre de frames réel tel que le voit le débogueur (`cdpFrames=`), qui atteint les frames cachées dans une shadow root que la requête DOM ne voit pas. Côté electron, les consoles des fenêtres de lecture sont relayées vers la console de l'application, erreurs comprises.

## [3.0.16] - 2026-09-30

### Fix

- **Timeouts intermittents des chapitres JapScan** : quand le site navigue (redirection post-clearance) 7 à 13 secondes après l'injection du script d'extraction, le document — et avec lui le contexte d'exécution — disparaît : `ExecuteScript` ne se résout jamais, la mise à jour de chapitre brûle ses 300 secondes sans un seul retour de la fenêtre lecteur et le chapitre entier échoue (constaté sur les chapitres 86, 94, 115.5 et 116, **toujours après la résolution d'un défi anti-bot** — les chapitres qui réussissent, eux, se chargent sans défi). Toute navigation de la trame principale pendant une injection en vol débloque désormais le flux au `DOMReady` suivant (détection de challenge, période de grâce, `runScript`) : le script est ré-injecté sur le nouveau document propre. Chaque tentative porte un numéro — seule la plus récente peut résoudre ou échouer la requête, une tentative abandonnée est écartée avec une trace — et un échec dû à une navigation attend le nouveau document au lieu de faire échouer le chapitre ; les jalons `runScript: inject/returned attempt=N after Xms` distinguent l'injection réussie d'une exécution qui ne rend jamais la main.

### Ajouté

- **Sonde de diagnostic des timeouts** : chaque étape sensible (`chapter-update` 300 s, `page-stall` 15 s, `reader-extract` 300 s, `drm-pages` 30 s, `chapter-list` 30 s) laisse un fil filtrable `[probe]` horodaté (`+M:SS.s`) avec jalons d'étape et heartbeat toutes les 30 s ; à chaque timeout, un récap automatique reprend le fil depuis le début de l'étape (marge de 1,5 s, 30 lignes maximum) en y mêlant les lignes console relayées (`[KUMO]`, `[ReaderWindow:`, `[JapScan]`, `[DownloadTask]`, anneau de 300 lignes). La console de la fenêtre lecteur est relayée vers le renderer — c'est grâce à elle que la cause racine ci-dessus a été identifiée.

## [3.0.15] - 2026-09-30

### Ajouté

- **Panneau « What's new » sur la page d'accueil** : le bloc « Guides / Advanced / Support » laisse la place aux notes de la version en cours, lues dans `CHANGELOG.en.md` **embarqué dans le bundle** — donc hors ligne, sans appel à `hakuneko.download` — avec la version courante, un bouton « Check for updates » (même store que l'entrée « À propos » et la bannière : un seul contrôle en vol, et la bannière monte dès qu'une release plus récente existe) et un lien vers toutes les releases du dépôt. Les notes tiennent dans une boîte de `16em` scrollable : elles ne poussent jamais la page (section la plus longue, la 3.0.7, mesurée à 1746 px de contenu pour une boîte affichée de 202 px). Validation : helper pur `lib/changelog.ts` + 14 tests — extraction par section sans confusion `3.0.1` / `3.0.10` / `3.0.11`, échappement anti-XSS (aucun élément injecté), gras/code/liens, listes imbriquées, et un garde-fou qui fait échouer la suite si le changelog ne documente plus la version de l'application ; `npm run check` vert, 2300 tests web + 30 tests Electron verts, `vite build` vert (le changelog est bien présent dans `FrontendClassic.js`).

### Modifié

- **Carte d'accueil réécrite pour le fork** : « ChainsmokerNeko is a fork of HaruNeko: same interface, same connectors, and its own releases — the application updates itself from them », la philosophie « ad-hoc consumption » reformulée (et non plus le texte de l'amont « was made to help users who download media for circumstances that requires offline usage ») ; les crédits HaruNeko/HakuNeko sont conservés.

### Retiré

- **Le panneau de documentation de l'amont** (`Documentation.svelte` + `stores/Documentation.ts`) : il récupérait `https://hakuneko.download/docs/haruneko/`, une page dite « Temporary documentation » datée du 1ᵉʳ décembre 2023, composée de « Temporary filler » et de lorem ipsum (« Find your source », « Select a plugin », « Download », tout le bloc Support), écrite pour HakuNeko — soit un appel réseau hebdomadaire avec une semaine de cache en `localStorage` pour afficher du texte mort.

## [3.0.14] - 2026-09-29

### Fix

- **Bannière de mise à jour : le lien « Download on GitHub » se coupait en plein mot** (« Downloa / d on / GitHub » sur la capture de l'utilisateur) — `.update-actions` est un flex **sans `flex-wrap`** et le bouton « Install » refuse de se rétrécir (`white-space: nowrap`), si bien que le lien absorbait tout le rétrécissement, descendait sous la largeur de son texte et se cassait au milieu d'un mot. La bannière passe en `width: max-content` (plafonnée à `24rem` pour ne jamais déborder une fenêtre étroite), la ligne d'actions en `flex-wrap: wrap` et le lien en `white-space: nowrap` : il occupe alors sa propre ligne à sa largeur naturelle. Validé par un harnais **avant/après** reproduisant le DOM Carbon du toast (`sidenav-harness/toast.html`, affiché dans le volet de revue) : **2 lignes cassées / lien écrasé à 65 px avant → 1 ligne entière / 133 px après**, boîte à 304 px sous le plafond de 384 px.

## [3.0.13] - 2026-09-29

### Fix

- **CI : le détachement du disque DMG échouait parfois sur le runner macOS** — `hdiutil detach` retournait `Resource busy` (exit 16) juste après le `sync`, ce qui faisait échouer le job « Create macOS Bundles » alors que le même job réussissait au relancement (flakiness constatée sur la 3.0.11). Le détachement passe désormais par la fonction `detachVolume()` : 3 tentatives, passage en `-force` dès la seconde, 5 s d'attente entre chacune, et la dernière erreur est relancée pour ne jamais livrer une image disque corrompue en silence. Aucun changement applicatif : cette release sert aussi de **déclencheur** pour éprouver l'auto-mise à jour depuis la 3.0.12 (menu « À propos » → « Check for updates »).

## [3.0.12] - 2026-09-29

### Ajouté

- **Contrôle de mise à jour manuel dans le menu « À propos »** : nouvelle entrée « Check for updates » (icône *Renew*) sous l'entrée fusionnée, dont le libellé tient lieu de statut — `Check for updates` → `Checking for updates...` → `Up to date — v3.0.12` ou `Update available — v3.0.13` — et fait apparaître la bannière en bas à droite quand une version plus récente existe. L'état du contrôle est partagé par le store (`update`, `updateOpen`, `CheckForUpdate()`), si bien que la bannière de démarrage et cette entrée restent synchronisées, et qu'une seule requête est en vol : un clic pendant le contrôle automatique attend la même promesse au lieu d'obtenir un `null` prématuré qui afficherait « Up to date » à tort. L'entrée reprend la classe `.about-line` pour se retourner sur plusieurs lignes (harnais : OK, rien de tronqué, contrôle « Maintainers » maintenu à 32 px).

### Fix

- **La bannière de mise à jour ne s'affichait jamais, pour personne** (depuis le début, donc aussi en 3.0.9, 3.0.10 et 3.0.11) : `Store.WindowController` était assigné **après** `mount(App)`, or `UpdateNotification` déclenchait son contrôle dans `onMount` — `UI.WindowController` y était encore `undefined`, et la chaîne optionnelle `UI.WindowController?.CheckForUpdates()` raccourcissait silencieusement : aucune requête, aucune erreur, aucun log. Les autres consommateurs passent par `$effect`/`$derived`, qui se ré-exécutent à l'assignation — d'où la version correctement affichée dans le titre, qui masquait le bug. Double correction : assignation **avant** le montage (`FrontendClassic.ts`) et `$effect` réactif dans `UpdateNotification`, un test d'invariant (`FrontendClassic_test.ts`) verrouillant l'ordre des deux.
- **Validation** : `npm run check` vert (versions + ts + eslint + svelte-check + vue-tsc + règles de codage) et 2286 tests web + 30 tests Electron verts.

## [3.0.11] - 2026-09-29

### Fix

- **Menu « À propos » : l'entrée fusionnée était tronquée** — Carbon impose `height:2rem` aux liens de menu et `white-space: nowrap` + ellipse à leur libellé, si bien que « Using version 3.0.10 — Vibe coding with Codebuff (Kumo) 🤖 » ne tenait pas sur la largeur et se coupait. Le libellé passe désormais par le slot de `SideNavLink` (`<span class="about-line">`) et trois règles ciblées via `:has(.about-line)` autorisent le retour à la ligne et la hauteur automatique de l'entrée, **sans toucher aux autres entrées**. Validé par un harnais de mesure (sans les règles : tronqué ; avec : texte intégralement visible et « Maintainers » maintenu à 32 px).

## [3.0.10] - 2026-09-29

### Modifié

- **Menu « À propos » du panneau latéral** : une seule entrée commune à la version et au crédit — « Using version 3.0.10 — Vibe coding with Codebuff (Kumo) 🤖 » — remplace les deux lignes précédentes, et ouvre désormais `https://github.com/Endymi0n74/ChainsmokerNeko` au lieu du lien de remplacement `https://todo.com`.

### Fix

- **Mise à jour automatique limitée au fork** : la chaîne de mise à jour (interrogation de la dernière release comme téléchargement de l'archive) suivait le champ `repository` du manifeste ; elle est désormais bornée par la constante `UPDATE_REPOSITORY = Endymi0n74/ChainsmokerNeko`, la lecture du manifeste étant supprimée. Aucune valeur de configuration ne peut donc plus rediriger une mise à jour vers le projet d'origine (`manga-download/*`), et une application installée récupère bien les releases publiées sur ce dépôt — trois tests verrouillent l'URL d'appel de l'API et l'URL d'archive.

## [3.0.9] - 2026-09-29

### Ajouté

- **Composition des overlays traduits (KomaScans)** : les bulles des chapitres français et espagnols sont réellement traduites en anglais à l'affichage comme au téléchargement. Le décorateur `@Common.ImageAjax` est supprimé au profit d'un `FetchImage` surchargé (`Common.FetchImageAjax.call(this, page, priority, signal, true)` + composition) : la requête `translationOverlay` portée par `Page.Parameters` empile un calque de texte sur l'image source (canvas `fillText`, `convertToBlob({ type: 'image/webp', quality: 0.9 })`), tout échec — police, traduction ou rendu — retombant silencieusement sur l'image de base. Les polices du site (Comic Relief, Koma Patrick Hand SC, Oswald, Barlow Condensed) sont lues dans les propriétés CSS de la page (URL entre guillemets simples, regex `[\w-]+`), mises en cache par un `Map<string, Promise<void>>` commun pour que des compositions concurrentes attendent le même chargement, et verrouillées par `if (!keys.size)` contre la course qui vidait l'index — trois bugs trouvés et corrigés par le harnais visuel. Validé sur GEED ch.1 FR : 7 régions composées (722 316 octets en webp, ~700 ms), rendu identique quelle que soit la concurrence.
- **Drapeaux de langue dans la liste** : chaque entrée affiche le drapeau Unicode de sa locale (🇬🇧🇫🇷🇪🇸🇮🇩🇩🇪🇵🇹🇸🇦🇹🇷…), visible dès le démarrage sans rafraîchissement — y compris pour les Manga recréés depuis le cache. Le helper partagé `lib/flags.ts` (`ExtractUnicodeFlagFromTags`) reconnaît les séquences `^[\p{RI}\p{Extended_Pictographic}\uFE0F]+` et évite l'artefact « 🌐 M » du `slice(0, 4)`. Bug racine corrigé de façon additive : `MangaPlugin.Prepare()` recrée les Manga du cache local via `CreateEntry(id, title)` sans tags, d'où le hook `MangaScraper.GetMangaTags(identifier)` (défaut `[]`, sans impact sur les autres connecteurs) propagé par `MangaPlugin.CreateEntry` ; KomaScans surcharge `GetMangaTags` avec `[MapLanguageTag(identifier)]`. Format de cache inchangé.

### Modifié

- **Identité « ChainsmokerNeko » dans toute l'application** : barre de titre, en-tête, page d'accueil, guide de démarrage, fenêtre de réglages, fil d'ariane de la zone de contenu, splash Electron et écran de démarrage affichent désormais ChainsmokerNeko, de même que l'export de favoris (`ChainsmokerNeko (date).bookmarks`), la métadonnée `generator` des EPUB et le titre de la build NW.js. Les 13 locales Crowdin restent intactes : le remplacement du nom est appliqué une fois au chargement des ressources dans `Localization.ts` (`ApplyBrandName`), translittération arabe « هاكونيكو » comprise, tandis que l'extension externe « HakuNeko Assistant » conserve son nom dans toutes les langues (garde sur les formes `assistant`/`asistente`/`助理`/`مساعد`). Crédits du projet d'origine ajoutés sur la page d'accueil (HaruNeko puis HakuNeko, avec liens) et conservés dans `og:description` ; `productName` passe à `ChainsmokerNeko` → exécutable `ChainsmokerNeko.exe` et zip local `chainsmokerneko-electron-v{version}-win32-x64.zip`, la config utilisateur `%APPDATA%\ChainsmokerNeko` étant inchangée. Les identifiants internes (`window.HakuNeko`, clé de thème `hakuneko`, base IndexedDB `HakuNeko`, chemin RPC `/hakuneko`) sont conservés pour ne rien casser.
- **Validation** : `npm run check` vert (versions + ts + eslint + svelte-check + vue-tsc + règles de codage) et 2285 tests verts sur 37 fichiers.

### Fix

- **Auto-mise à jour en 404** : `AppUpdate` construisait `hakuneko-{plateforme}.zip` alors que la release publie `ChainsmokerNeko-v{version}-{plateforme}.zip` — le téléchargement de mise à jour échouait donc systématiquement depuis la bannière. Le nom d'asset, les User-Agent et le répertoire temporaire suivent désormais le nom réel du produit, la config `repository` visant déjà `Endymi0n74/ChainsmokerNeko`.

## [3.0.8] - 2026-09-28

### Ajouté

- **Nouveau connecteur KomaScans** (`komascans.com`) : le catalogue est reconstruit à partir des sitemaps — `series-0.xml` pour l'anglais (8 176 séries) et `series-{locale}-0.xml` par locale (~156 entrées chacune), soit ~3 s, les titres étant reconstitués depuis les slugs (`Log-Leveling-Lawyer` → `Log Leveling Lawyer`, ~90 % de fidélité), triés alphabétiquement par le connecteur (l'UI ne trie pas) et marqués du tag de langue de chaque locale (le site est déjà déclaré multilingue : `Tags.Language.Multilingual`). Les chapitres suivent un mode **hybride rapide puis complétion** : la page série ne hydrate que 50 chapitres au maximum (~1,5 s suffisent pour Nano Machine), et quand `firstChapter` est absent de cette liste partielle (séries tronquées : 331 chapitres réels pour 50 hydratés) la complétion passe par les sitemaps `chapters-N.xml` (anglais) / `chapters-{locale}-N.xml` (autres locales), par lots de 4 requêtes pour borner la mémoire — ~45 s pour Nano Machine complet. Chapitres ordonnés **décroissant** (convention du moteur), sans `publishedAt` (le `lastmod` des sitemaps est une date d'import, pas une date de publication). Pages extraites du payload RSC de l'épisode et ordonnées par `position` (le HTML ne contient que les lecteurs vidéo), images servies via `ImageAjax` avec détection du type réel ; `Initialize()` sans fenêtre navigateur (l'API est publique) et `ValidateMangaURL` acceptant aussi les URL `/read/...` (normalisées vers `/series/...`). **Intitulés de chapitre localisés** : le titre stocké par le site est anglais pour *toutes* les locales (la traduction n'existe que dans son HTML rendu — « Chapitre 1 VF », « Capítulo 1 en español »), d'où la fonction pure `LocalizeChapterWord` qui remplace le mot `Chapter` par celui que le site emploie lui-même pour la locale : `Chapitre` (fr) et `Capítulo` (es) **uniquement**, les sept autres locales étant affichées en `Chapter` sur le site — le connecteur ne diverge donc jamais de la source, et les titres sans mot de chapitre (`Start Reading`, `107: Special Forces <4>`) ou déjà localisés sont laissés intacts. **Limite connue — contenu non composé hors anglais** : la traduction n'existe que rendue **par le site** (`<img src={page.url}>` + overlay SVG dessiné dans le navigateur à partir de `translationOverlay.cleanLayerUrl`, couche de patch, et `translationOverlay.translation.regions[]`, texte positionné) ; aucun composite serveur n'est exposé (API limitées à `audience`/`views`/`progress`/`comments`, `renderKind: null`, aucun export), et `pages[].url` désigne **le même fichier** que la version anglaise (`sameUrl: true`, 622 704 o en webp pour le chapitre 1 de *The Greatest Estate Developer*) : HakuNeko télécharge donc l'image de base, **le contenu des chapitres fr/es/de/id/pt/ar/tr reste anglais** — seuls les intitulés sont localisés. Portée : 8 181 séries en contre 19 fr et 22 par autre locale (1 à 4 chapitres chacune). +31 tests unitaires sur les fonctions pures exportées (`SeriesTitleFromSlug`, `MapChapterNumber`, `MapChapterTitle`, `LocalizeChapterWord`, `ResolveSeriesIdentifier`, `HydratedChapter`) et fixture e2e ; `npm run check` sans erreur ni avertissement, 2 232 tests unitaires verts, e2e 5/5.

## [3.0.7] - 2026-09-27

### Fix

- **JapScan — le téléchargement s'annulait lui-même pendant la résolution des pages** (« le chapitre s'affiche dans le viewer, je résous le puzzle, puis le téléchargement timeout ») : deux garde-fous issus du **même** commit se contredisaient. `CHAPTER_UPDATE_TIMEOUT_MS` (300 s) autorisait `Media.Update()` à être long, mais le stall guard du `DownloadManager` (20 s sans progress) annulait la tâche **avant** — or pendant `Update()` il n'y a *aucun* progress, et c'est normal : JapScan ouvre une fenêtre de lecteur visible, attend la résolution du puzzle, puis lazy-charge les pages. La tâche était donc abortée ~20 s après le clic alors qu'`Update()` continuait en zombie jusqu'à ses 300 s, d'où `Chapter update for Volume 22 timed out after 300000ms` alors que l'extraction finissait par réussir (204/204). Les pages lancées ensuite recevaient un signal déjà annulé et échouaient **toutes** (204 erreurs en 17 ms), `errors` étant non vide `Media.Store()` n'était jamais appelé : rien n'était écrit sur le disque, il fallait recliquer — la seconde fois le puzzle étant déjà résolu, `Update()` passe sous les 20 s et tout fonctionne. La décision est désormais la fonction pure exportée `StallTimeoutFor(status, progress)` : tant qu'aucune page n'a été récupérée (`Downloading` à progress nul) la borne est celle de la résolution, dès qu'une page est passée ou que la tâche stocke son résultat les 20 s reviennent — l'intention d'origine (« ne jamais bloquer la file ») est préservée, seule sa contradiction supprimée.
- **JapScan — fin de la boucle Cloudflare (« puzzle à résoudre trop souvent » + fenêtre qui tourne en boucle quand on valide)** : deux causes complémentaires, aucune ne suffisant seule.
  - **Détection du puzzle par existence au lieu de visibilité** : `JapScan.ts` testait `!!document.querySelector('#jc-overlay')` alors que le nœud **persiste dans le DOM après résolution** (masqué en CSS — déjà documenté en 3.0.3 pour la collecte). `CheckAntiScrapingDetection` ne retournait donc jamais `None`, `cleared` ne devenait jamais vrai dans `PollForChallengeResolution` (qui exige `antiScraping === None`), chaque fenêtre finissait en timeout de 150 s et le connecteur en rouvrait une nouvelle. La détection est désormais tranchée sur la **visibilité** de l'overlay (display/visibility/opacity/offsetHeight), identiquement à `isBlocked()` de `JapScan.Extract.ts` ; l'annonce pré-rendu via `window.__captcha.needed` reste détectée puisque le n'existe pas encore à ce stade.
  - **`cf_clearance` pris pour « frais » alors qu'il était déjà là** : `PollForChallengeResolution` initialisait `lastClearance` à `''`, si bien que la **première** lecture CDP (~4 s après l'ouverture) faisait passer l'ancien cookie **persisté** pour une clearance fraîche → `cleared = true` → `runScript()` s'exécutait **pendant que l'utilisateur validait**, la fenêtre se détruisait, l'extraction tournait sur une page verrouillée (peu de pages) et déclenchait la fenêtre DRM suivante → un nouveau challenge à valider, en boucle. Même cause racine que le fix CrunchyScan du 27 sept. La baseline est désormais celle lue au `DOMReady` (même source que `ReloadStalledCloudFlareChallenge`) et seuls un changement réel ou une clearance émise après cette baseline terminent le poller.
- **JapScan — fenêtre non affichée en mode Automatic** : la branche Automatic de `FetchWindowPreloadScript` n'appelait plus `win.Show()` que pour les sites opt-in « stalled reload », alors que `1bb8d2fc1` l'avait ajouté pour tout site fork-handled et que `LESSONS.md` le documente comme requis (« JapScan et CrunchyScan ont besoin de cette fenêtre »). Le refactor `1dfea5555` l'avait perdu au passage → challenge Cloudflare tourné en arrière-plan sans fenêtre → jamais résolu → timeout → re-ouverture. Tous les sites fork-handled affichent de nouveau la fenêtre avant de lancer le poller.
- **JapScan — vignettes parasites sur les chapitres** (jusqu'à 4 pages en trop : cases vides, pub, « Resource is not an image ») : le lecteur monte ses propres images de chrome (`/images/top-banner-728x90.png`, `/images/donate.png`, créas pub sous `/imgs/japys/`) sur l'hôte du site, et elles passent le test CDN générique (hôte JapScan + extension d'image) → le chemin « DOM » les remontait comme des pages. Le filtre anti-chrome n'existait que dans la branche `adoptProbe` (déclenchée seulement si le probe couvre DOM+5 et l'annonce du site) : les trois autres branches (`drm`, DOM simple) renvoyaient la liste brute — d'où le reproche « toujours 4 vignettes » alors que `dom: 17` annonçait `total: 13`. Le filtre est désormais une fonction pure exportée `FilterSiteChrome()` appliquée **une fois** à `domLinks` avant toutes les branches : marqueurs `_banner_`/`/e44j82.jpg`, hôte du document / `www.` / apex hors arbre `/manga/`, répertoires d'assets statiques (`/images/`, `/imgs/`, `/ad/`, …) et noms de fichiers de chrome sur tout autre hôte ; l'entrée `/manga/` sur l'hôte du document est conservée pour ne jamais vider le résultat si le site passe en proxy same-origin. Le log et la diag annoncent désormais `chrome: N` + `chromeDropped` pour voir exactement ce qui a été retiré.

- **JapScan — la 4ᵉ vignette parasite (URL fetchée mais jamais montée)** : relevé de sonde sur un chapitre réel — `dom: 17` → `chrome: 3` retirés → **14** livrées contre `total: 13`, avec un recouvrement probe/DOM de 0,929 : une seule URL DOM manquait à la liste `imgUrls` du site, et cette liste contenait exactement `total` entrées (en accord avec le sélecteur du lecteur). C'est une URL que le script du site **fetch sans jamais l'affecter à un `<img>`** (c'est la même qui provoque l'erreur CORS du log) : jamais affichée par le lecteur, donc candidate — et aucune règle hôte/chemin ne peut la distinguer d'une vraie page. `adoptProbe` n'était déclenché que si le probe était **au moins 5 liens plus long** que le DOM ; la condition accepte désormais aussi le cas où le probe **couvre le total annoncé**, ce qui donne exactement `total` pages dans l'ordre propre du site. Les 4 vignettes d'origine sont donc toutes traitées : 3 par `FilterSiteChrome`, la 4ᵉ par l'adoption du probe.
- **JapScan — les gros chapitres (200+ pages) exigeaient 2-3 tentatives jusqu'au timeout** : toutes les conditions d'arrêt (drain du lazy-loader, marche du sélecteur de pages, boucle de scroll) testaient `seen.size`, qui **contient aussi le chrome du site** (3 à 4 entrées qui passent le test CDN). L'arrêt tombait donc N URLs trop tôt, `finalize()` retirait ensuite ce chrome du résultat, et `links.length` revenait inférieur à `total` → `IsIncompleteReaderResult` déclenchait la fenêtre DRM de secours (ou l'échec) alors que les pages existaient toutes. Les trois conditions passent à `contentSize()`, qui applique **exactement** la même filtration que `finalize()` : le compte testé et la liste livrée sont désormais toujours d'accord. Sondes ajoutées à la demande : `probeMiss` (URLs DOM absentes de la liste `imgUrls` du probe, c.-à-d. les candidates qui ne sont pas des pages) et `budget` — phase active, `DEADLINE` si le timer dur de 240 s a gagné, pourquoi le drain s'est arrêté (`total`/`stall`/`budget`/`drm`), nombre d'URLs trouvées par la marche, budget restant à son démarrage et raison de son arrêt (`timeout`/`complete`/`blocked`/`drm`/`no-urls`) — avec une ligne de log dédiée `[JapScan] … budget:`.
- **JapScan — garde-fous d'extraction** : `filterSiteChrome` est entourée d'un `try/catch` (une erreur de filtre ne doit jamais coûter tout le chapitre ; repli sur la liste brute) et `finalize()` annule désormais le timer dur — sans cela un finalize normal était suivi 240 s plus tard par le timer, qui ré-exécutait `finalize()` et écrasait la phase rapportée.
- **JapScan — le drain s'arrêtait pendant que le site construisait encore ses URLs** : les conditions d'attente (drain du lazy-loader et boucle de scroll) ne mesuraient que le DOM, qui plafonne vers ~110 images sur un volume alors que le lecteur continue d'affecter les URLs des pages annoncées. Sur un chapitre ralenti par Cloudflare, le drain est sorti sur `stall` à 24,1 s **au moment exact où le site achevait sa construction** (dernière affectation à 33,4 s après l'ouverture de la fenêtre, `fetch: 404 = 2` côté site) → `finalize()` a coupé l'extraction en plein travail. Les deux boucles utilisent désormais `progressSize()`, qui renvoie `max(contentSize(), probeSize())` tant que le probe reste en dessous du total annoncé : la croissance de la construction empêche le stall, et dès que le probe couvre le total il cesse de piloter l'attente — le chemin normal garde donc exactement son ancien rythme (sur les tentatives réussies, le probe est déjà complet avant le drain). Nouvelle sonde `probe@drain` (taille de la construction au moment où le drain a cédé) dans la ligne `[JapScan] … budget:`.
- **JapScan — un probe partiel était rejeté au profit du seul DOM** : `adoptProbe` exigeait que le probe **couvre le total annoncé**, si bien qu'une construction interrompue (167 URLs sur 204, cf. le fix précédent) était jetée en entier et que le résultat retombait sur les 106 liens DOM — la moitié du chapitre, les 61 autres URLs existant pourtant. La règle est désormais une fonction pure exportée `ProbeAdoption(probeLen, domLen, total, anchor, overlap)` avec une troisième voie : un probe **partiel** est accepté s'il domine encore le DOM (+5 liens), couvre au moins 70 % du total annoncé et recouvre le DOM à 90 % — au-delà de ces seuils les URLs supplémentaires sont du contenu de page, pas du trafic sans rapport. Le résultat reste incomplet (la fenêtre DRM de secours reste donc tentée), mais l'hôte annonce la liste longue au lieu de la liste courte. La diag marque `adopt: "partial"` pour distinguer ce cas d'une adoption complète, et `budget.probeAtDrain` permet de voir si le déficit venait du site ou de notre propre arrêt.

### Modifié

- **Journalisation du diagnostic** : `DownloadTask` n'écrivait **jamais** ses erreurs dans le log renderer, si bien qu'une tâche échouée était indistinguable d'une tâche lente en lecture de sortie — d'où l'impossibilité de trancher entre timeout de résolution, timeout de page et annulation. Une ligne `[DownloadTask] <titre>: N error(s) -> …` est désormais émise au `finally`, et `PollForChallengeResolution` logue **à chaque tour** `[KUMO] poll#N cf=… widget=… site=… clr=… cleared=…` pour dire laquelle de ses deux conditions bloque. Aucun changement de comportement.
- **Message d'annulation lisible** : `DeferredTask` rejetait avec `new DOMException(null, 'AbortError')` — WebIDL convertit `null` en la chaîne `"null"`, si bien que chaque page annulée remontait `null` comme message d'erreur sans jamais évoquer une annulation. Le message est `Aborted` (déjà employé par CrunchyScan).
- Décision de baseline `cf_clearance` extraite en fonctions pures exportées (`NormalizeClearance`, `NextClearanceState`) et script de détection JapScan exporté (`JAPSCAN_CHALLENGE_DETECTION_SCRIPT`) pour être couverts par les tests unitaires ; filtrage anti-chrome JapScan exporté (`FilterSiteChrome`) ; décision d'adoption du probe exportée (`ProbeAdoption`) ; script d'injection du lecteur exporté (`BuildReaderScript`) : son corps vit dans un template literal que `tsc` **ne** type-check **pas**, donc un backtick de trop dans un commentaire le ferme prématurément et le plantage n'apparaît qu'à l'injection — invisible de `tsc` comme de tous les autres tests. Décision du stall guard exportée (`StallTimeoutFor`). +4 tests de garde (le script rendu doit être analysable en JavaScript ; les conditions d'arrêt ne doivent plus lire `seen.size` ; l'attente doit suivre la construction du site ; le script doit passer par la règle d'adoption qui est elle-même testée) +4 tests de la borne de résolution et du message d'annulation ; +35 tests (2199 au total).

## [3.0.6] - 2026-09-27

### Fix

- **CrunchyScan — fin de la boucle Cloudflare (fenêtre qui clignote)** : le reload du challenge comparait le `cf_clearance` à une baseline vide, si bien que l'ancien cookie **persisté** déclenchait un `window.location.reload()` ~5 s après l'ouverture de la fenêtre → le Turnstile repartait de zéro (flash) et la validation que l'utilisateur était en train d'effectuer était systématiquement annulée → timeout. La baseline est désormais re-lue à chaque `DOMReady` (lecture CDP protégée par un timeout de 5 s) et le reload n'a lieu que si une **nouvelle** clearance a été émise par le document en cours — le cas réel « challenge résolu mais jamais redirigé ». Budget inchangé (1 navigation pour CrunchyScan, 3 pour les autres sites opt-in).
- **CrunchyScan — fin des échecs en série (timeout)** : chaque chapitre ouvrait sa propre fenêtre DRM (150 s chacune) quand la session n'est pas débloquée → autant de popups Cloudflare que de chapitres téléchargés. Après un échec, une **vérification sans fenêtre** (statut 403/503, en-tête `CF-Mitigated`, titre interstitiel) précède toute nouvelle ouverture : session toujours challengée → échec immédiat avec le message Cloudflare localisé ; session réchauffée (lien URL du plugin ou import `cf_clearance`) → la porte se rouvre d'elle-même. L'échec de `Initialize()` n'est plus conservé en cache pour toute la session, ce qui bloquait le connecteur jusqu'au redémarrage.

## [3.0.5] - 2026-09-23

### Ajouté

- **Sync amont 91 commits** `e41bbc95f..d22ac64b2` (`manga-download/haruneko` #1823-#1842) : tri `DESC` chapitres (`b986a4c11`), `forward electron stdout` (`480992720`), bumps `web/package.json`/`app/electron` (pdfkit, svelte, fluentui), domaines, nouveaux sites `MistScans/Inkapk/VioletScans/MangaToon/WebComicsApp`, renames `Atikrost→HentaiVN`/`ManhuaNext→Inkapk`/`MeianPlus→Komiko`.
- **Nettoyage code mort** `knip 6.37` + `tsc --noUnusedLocals` : `VirtualList.svelte`/`Console.svelte`/`Network.svelte`/`mock.ts`, `RandomUTF8`, `ConvertImage`, `SetInterval/ClearInterval` + `BackgroundTimersWorker` — `+5 -376` lignes, `check`/`build`/`vitest 2153` verts.

### Modifié

- **JapScan préservé** : 0 commit JapScan dans le range amont — couche `JapScan.DRM.preload.ts`/`JapScan.Extract.ts` intacte (probe preload, reader-first, walk selector) — politique `SYNC.md` fork-first.
- **Fusion `chainsmoker` fork-first** : `_index.ts` régénéré après renames amont + suppressions fork (`ArthurScan` etc hors fork), `WordPressMadara_e2e` filtré, `package-lock.json` régénéré (`--engine-strict=false --package-lock-only`).

### Fix

- **Conflits `_index`/`WordPressMadara_e2e`** après renames amont : filtrage par existence fichier pour éviter `TS2307` sur sites supprimés côté fork.

## [3.0.4] - 2026-09-05

### Ajouté

- **Restructuration du fork en deux branches** : `master` redevient un miroir pristine d'`manga-download/haruneko` (synchronisation = `git pull` fast-forward, sans jamais de conflit) ; la ligne produit v3 (v3.0.x, plateforme Cloudflare/Electron, sites conservés) vit désormais sur `chainsmoker`. `SYNC.md` documente le workflow et la procédure de fusion fork-first.
- **Intégration de l'amont** (depuis v3.0.3) via deux fusions fork-first (`7d94f3a14`, `41431fcc8`) : refonte UI classique (migration Svelte 5, préchargement de l'item suivant dans le viewer, fondu accéléré des quickactions…), nouveaux connecteurs (Batcave, LeerManhwas, Onisaga, WhyToon, AeroToon, MerlinShoujo, ManhwaNex, RinkoComics, RawFree, template NovelDex…), dizaines de recodes/fixes de sites, suppression des sites morts, mise à jour des dépendances.
- **Sites conservés malgré leur suppression chez l'amont** : MangaFury, ManhwaHub, JManga — politique fork-first : on garde et on maintient ce que l'amont abandonne.

### Fix

- **svelte-check à 0 erreur / 0 warning** : port du réglage `ViewerPreloadNextItem` (clé enum + registre + bloc de réglage) manquant dans le store `Settings` — utilisé par `ImageViewer.svelte`/`viewer/Settings.svelte` ; `MediaSelect.svelte` : `scrollTop` rendu réactif (`$state`) et `on:scroll` déprécié remplacé par `onscroll`.
- **13 locales Crowdin réalignées sur l'amont** (`check:rules` interdit de les modifier à la main) ; les clés propres au fork restent dans `en_US.ts` — repli sur le nom de clé en attendant la traduction Crowdin.

### Modifié

- **Validation complète** : check:ts/eslint/svelte-check/vue-tsc/rules/versions verts sur les 3 workspaces, 2155+ tests unitaires web passés, builds web + electron OK et app démarrée en test de boot.
- **Sécurité** : aucun historique perdu — l'ancien tip fork `70b2ccb89`/`7d94f3a14` reste couvert par les tags `3.0.0`–`3.0.3`, `archive/*` et la branche `chainsmoker`.

> *Note (2026-09-05) : après la sortie de la v3.0.4, les tags `3.0.0`–`3.0.3` et `archive/*` ont été retirés du fork ; l'historique reste joignable via la branche `chainsmoker` et les SHA préservés dans `SYNC.md`.*

## [3.0.3] - 2026-09-04

### Ajouté

- **JapScan - extraction reader-first des volumes** (`JapScan.DRM.preload.ts`, `JapScan.Extract.ts`) :
  une seule fenêtre visible reader avec le bootstrap DRM en preload ; le script protégé du site
  décode la liste des pages via CustomEvent une fois le puzzle résolu — suppression de la 2e fenêtre
  DRM parallèle qui bloquait (budget 30s toujours dépassé par `captcha_d.js` async).
- **JapScan - page-selector walk** : quand le lazy-load du reader plafonne (~110 images) alors que
  le sélecteur de pages annonce le vrai total, les pages restantes sont récupérées via les URLs du
  sélecteur (3 workers, 15s/timeout, 100s budget).
- **JapScan - diagnostics source-breakdown** : `ReaderExtraction` expose `drm`/`dom`/`selector`/
  `probe` + durées de phase (`puzzle`/`drain`/`walk`/`scroll`) et `reader diag` JSON (scroll real,
  inventaire img, resource-timing, sélecteur, overlay) — log `[JapScan] /path/ -> N pages (...)`.
- **JapScan - récupération complète des volumes via probe preload** (`DRM_URL_PROBE_PRELOAD`) :
  un probe installé AVANT tout script page capture les URLs CDN construites par le site à l'init
  (204/204 pages sur Dreamland vol-24, 156/156 sur Saint Seiya Dark Wing vol-7). Le site construit
  toutes les URLs en un seul burst déterministe, mais n'en monte que ~110 (virtualisation reader) ;
  le probe récupère les ~90-94 manquantes.

### Fix

- **JapScan - timeout « Chapter update … timed out after 120000ms »** : `CHAPTER_UPDATE_TIMEOUT_MS`
  porté de 120s à 300s (budget réel du pipeline puzzle + drain + walk) dans `DownloadTask.ts` et
  `CollectionDownloadTask.ts` ; le stall par page reste borné à 15s.
- **JapScan - overlay résiduel bloquant la collecte** : la collecte ne démarre plus tant que le
  puzzle `#jc-overlay` est affiché et ne reste plus bloquée si l'overlay persiste dans le DOM après
  résolution.
- **JapScan - page parasite N+1** : les runs adoptés par le probe ne renvoient plus `total+1` pages
  (une image chrome du site ou un remount token-refreshé était apposé à la liste) — filtres `www.*`
  et marqueurs `_banner_`/`e44j82.jpg` sur l'append.
- **JapScan - garde d'adoption du probe robuste** : ancrage sur les 5 premières URLs DOM, match sans
  query (variantes token/redirect), détection forward/reversed, overlap ≥ 50%, deadline dure 240s
  (`EXTRACT_DEADLINE`) pour ne plus jamais dépasser le budget hôte de 300s.

## [3.0.2] - 2026-08-31

### Fix

- **JapScan - puzzle non proposé au changement de volume** : le puzzle anti-bot
  `#jc-overlay` est rendu de façon asynchrone (appel AJAX quelques secondes après
  DOMReady, typiquement sur la 2e requête du lecteur consécutive — télécharger un
  volume puis en demander un autre). La détection unique au DOMReady renvoyait
  `None` trop tôt : l'extraction démarrait sur une page sur le point d'être
  verrouillée. Ajout d'une période de grâce dans `FetchWindowPreloadScript`
  (sites fork-handled + fenêtre visible) : re-polling de la détection site toutes
  les 2 s pendant 16 s, upgrade vers le traitement Interactive/Automatic dès que
  le puzzle apparaît. Lint : parenthèses redondantes retirées dans la condition
  `cleared` (précédence `&&`/`||` inchangée).
- **JapScan - pages manquantes + 404 CDN** : la collecte s'arrêtait sur `atBottom`
  OU stabilité sans attendre la fin du lazy-load (images en attente perdues), et
  tournait sur une page verrouillée par le puzzle. Désormais : pause de la collecte
  tant que le puzzle est affiché (l'utilisateur le résout dans la fenêtre visible)
  avec sortie anticipée si de vraies images (`decodedBodySize > 10 ko`) sont
  re-décodées (l'overlay peut persister dans le DOM après résolution, comme le
  Turnstile) ; fin de collecte = bas de page ATTEINT et stable (8 rounds) ;
  collecte élargie aux holders génériques `data-src`.

## [3.0.1] - 2026-08-28

### Fix

- **Cloudflare PollForChallengeResolution** : revert du garde hadWidget qui bloquait
  les challenges manages (CrunchyScan). Retour au widgetGone original qui fonctionne
  pour tous les sites. Delai initial du poll augmente de 2s a 4s pour laisser le
  Turnstile se charger.
- **JapScan - pages manquantes** : les gros chapitres (150+ images) perdaient des pages
  car le scroll sarretait trop tot. Extraction DRM + scroll lancees en parallele,
  resultats fusionnes et deduplicates. Limite scroll augmente de 80 a 500 steps,
  detection de stabilite ajoutee (20 steps sans nouvelles images), timeout porte a 300s.
## [3.0.0] - 2026-08-26

> **Majeure.** Correction de non-régression, nouveaux connecteurs, fix Cloudflare avancé,
> virtual scroll bookmarks et cleanup complet du repo.

### Ajouté

- **Connecteur MangaNova** : listing, chapitres, pages (93 pages testées), logo WebP.
- **17 connecteurs câblés** dans `_index.ts` : Alphapolis, JapScan, MangaLi, MangaLink,
  MangaTR, MangaTilkisi, MangaTube, RainDropFansub, TruyenQQ — opt-in fork challenge
  handling pour la détection Cloudflare personnalisée.
- **Test de régression e2e MangaNova** : 7 tests (catalogue, chapitres, pages, image).
- **Test de régression e2e ScanManga** : 5 tests (chapter, pages, image).
- **Test de régression e2e Cloudflare** : flux complet manga → chapitres → pages → image
  pour MangaFire, Comix, MangaDrama.
- **Fix VirtualList bookmarks** : le composant VirtualList ne s'active plus quand le
  plugin Bookmarks est sélectionné — les bookmarks s'affichent tous sans scroll forcé.

### Fix

- **ScanManga — sentinel cookies** : le serveur ne sert les chapitres qu'aux requêtes
  sans cookies. Nouveau sentinel `Cookie: __hkn_no_session_cookies__` consommé dans
  `FetchProvider` Electron.
- **ScanManga — API lecteur** : nouveau endpoint `bqj.scan-manga.com/lel/<idc>.json`
  avec token `yf`, fingerprint WebGL/connection, décodage gzip. Pagescript réécrit.
- **ScanManga — injection cookies** : les cookies de session ne sont plus injectés dans
  les requêtes des fenêtres distantes (elles gardent leurs cookies natifs).
- **CrunchyScan — cache DRM** : les résultats du DRM sont cachés par URL de chapitre,
  empêchant les fenêtres multiples.
- **Classification Cloudflare** : les détections de site (AddAntiScrapingDetection) sont
  testées en priorité avant l'heuristique DOM générique (ChallengeReload).
- **CDP timeout** : `protocolTimeout` augmenté à 300s sur le `connect()` puppeteer de
  la fixture e2e, absorber les lenteurs réseau sur les gros listings (mangafire).

### Modifié

- **Injection cookies restreinte** : dans `FetchProvider`, l'injection des cookies de
  session fusionnés n'est appliquée qu'aux requêtes du renderer de l'app, pas aux
  fenêtres distantes.
- **Opt-in fork challenge** : 8 sites à détection custom (Alphapolis, JapScan, etc.)
  utilisent le fork challenge handling.

## [2.2.0] - 2026-08-22

### Retiré

- **VirtualList** : retiré des listes bookmarks et chapitres. Le composant
  n'était pas câblé dans l'upstream et causait un affichage tronqué
  (scrollTop=0 sans overflow-y:auto). Revenu au {#each} classique.

## [2.1.2] - 2026-08-22

### Fixed

- **MangaDrama FetchPages** : remplacer regex literals par string checks pour corriger "Script failed to execute".
- **FetchProviderCommon** : logs diagnostiques [KUMO] pour erreurs runScript et redirect.

## [2.1.1] - 2026-08-20

### Ajouté

- **Auto-update** : un bouton "Install v…" dans la notification de mise à jour
  télécharge le zip de la plateforme depuis GitHub Releases, remplace l'app
  et la redémarre automatiquement. Fallback vers le lien GitHub en NW.js.
- **Scroll persistence amélioré** : la position de scroll exacte (pixel)
  est sauvegardée par chapitre en plus de l'index d'image, pour une
  restauration précise sur les webtoons/long strips.
- **Connecteurs upstream** : DivaScans, RawFree, Voratoon, WhyToon câblés
  (cherry-picked depuis upstream). +8 sites disponibles.
- **Package Linux .deb** : ajouté au workflow de release pour les distros
  Debian/Ubuntu (dpkg-deb).

## [2.1.0] - 2026-08-20

### Amélioré

- **MangaFire — chargement de la liste** : la limite par page de l'API est
  passée de 100 à 500 titres, réduisant le nombre de requêtes de ~702 à
  ~141. Le temps de chargement passe d'environ 77 s à ~15 s (estimé).
  Dégradation gracieuse si le serveur impose une limite inférieure.
- **PR upstream relancées** : rebasées sur upstream/master (18 commits
  en retard) — PR #1797 (Cloudflare fixes) et #1798 (perf optimizations)
  prêtes pour review.

## [2.0.7] - 2026-08-20

### Corrigé

- **JapScan — fichier `.bin` résiduel** : le téléchargement produisait un
  fichier `01.bin` vide (0 octet) à côté des vraies images. Cause : la
  première URL collectée par le reader renvoyait un blob vide → fingerprint
  MIME échouait → extension `.bin`. Fix en deux couches : (1) filtre
  d'extension image (`.jpg/.png/.webp/...`) sur les URLs du CDN JapScan,
  (2) `DownloadTask` ignore les blobs vides (`size === 0`) et ré-indexe
  les fichiers restants pour une numérotation contiguë (01, 02, …).

### Amélioré

- **Recherche floue Fuse.js** : options resserrées (`threshold: 0.4`,
  `minMatchCharLength: 2`, `fieldNormWeight: 0.3`) — beaucoup moins de
  faux positifs en mode flou sur les 70k titres MangaFire.
- **Relecture persistée** : la position de lecture (image courante) est
  sauvegardée par chapitre dans `localStorage` et restaurée à
  l'ouverture — reprendre là où on s'était arrêté.
- **Doc Cloudflare** : guide pas-à-pas pour JapScan (puzzle anti-bot,
  warm-up initial) et CrunchyScan (même principe) ajoutés dans
  `CLOUDFLARE.md` §§7-8.
- **Build simplifié** : script unique `bash scripts/bundle-x64.sh`
  (web + electron + zip x64 en une commande, PATH npm géré).

## [2.0.6] - 2026-08-19

### Corrigé

- **JapScan — téléchargement des images** : `FetchPages` ouvre désormais le
  lecteur dans une **fenêtre visible**, le fait défiler pour déclencher le
  chargement paresseux, puis collecte les URLs du CDN image `*.japscan.foo`
  (`<img>` + timeline réseau, dédoublonnées) — avec `CreateImageLinks` (DRM) en
  repli. Le `Referer` est celui du **chapitre** (au lieu de la racine) — cause
  du 403 hotlink. `@Common.ImageAjax(true)` détecte le type par octets
  (fichiers `.jpg`, plus d'image noire).
- **Challenge interactif sans navigation** : en mode `Interactive`, la fenêtre
  s'affiche puis l'extraction est relancée dès que le challenge est levé
  (polling borné) — corrige le spinner infini des puzzles « in-place » comme
  celui de JapScan (`#jc-overlay`).
- **Diagnostics** : nouveau canal IPC `Diagnostics::WriteLog` qui écrit dans
  `userdata/diagnostics.log` (borné à 5 Mo, silencieux en cas d'erreur).
- Reste un `.bin` résiduel en tête de chapitre (URL non-image non reconnue) —
  cosmétique, sans impact sur la lecture.

## [2.0.5] - 2026-08-18

### Ajouté

- **Bump de version atomique** : nouveau script `scripts/bump-version.mjs`
  (alias `npm run bump:version`) — met à jour les trois `package.json`
  versionnés et insère l'entrée CHANGELOG en un seul pas, en refusant toute
  exécution si les manifests sont désalignés, si la version existe déjà ou si
  le format semver est invalide (`--dry-run` pour prévisualiser). Élimine la
  cause du désalignement de versions que le garde-fou CI détecte.

## [2.0.4] - 2026-08-18

### Ajouté

- **Tests de non-régression MangaDrama** : 12 tests unitaires verrouillent la
  logique de verrouillage/déverrouillage des chapitres selon `is_purchased`.
  La règle est extraite dans une fonction pure `MapMangaDramaChapter`,
  partagée entre le connecteur et les tests — le cadenas 🔒 ne peut plus
  régresser sans faire échouer la suite.
- **Garde-fou CI des versions** : les trois `package.json` versionnés (racine,
  web, electron) doivent partager la même version avant tout build/release.
  Un désalignement fait échouer `push-ci` et `create-release` dès le départ.

## [2.0.3] - 2026-08-18

### Corrigé

- **MangaDrama** : les chapitres **non achetés** affichent à nouveau le cadenas
  🔒 et le prix en coins — l'overlay DOM introduit en 2.0.1 écrasait l'état REST
  (les items DOM ne portent que `id`/`title`, donc leur état de verrou était
  toujours faux) et déverrouillait visuellement tous les chapitres. L'app fait
  désormais confiance au champ `is_purchased` de l'API, correctement rempli par
  la session connectée : verrouillé si non acheté, déverrouillé si acheté.

## [2.0.2] - 2026-08-18

### Ajouté

- **Suggestions** : bouton « Vérifier les nouveaux chapitres maintenant » sur la
  tuile Suggestions — déclenche le scan des bookmarks sans attendre la période
  configurée (respecte toujours le réglage « silencieux » qui ignore les sites
  nécessitant une fenêtre navigateur).

### Corrigé

- **Bundle snap Linux** : les dossiers de staging snapcraft (`parts/`, `stage/`,
  `prime/`, créés en root) sont supprimés après le build — le workflow de
  release 3 OS ne plante plus en tentant d'attacher un dossier à la release.

## [2.0.1] - 2026-08-18

### Corrigé

- **MangaDrama** : les chapitres achetés (coins) ne sont plus affichés comme
  verrouillés dans la liste — l'état de verrouillage respecte désormais le champ
  `is_purchased` de l'API et la page rendue (l'état réel pour l'utilisateur
  connecté), au lieu du seul `lock_type`.

### Ajouté

- **Installateur NSIS Windows** (per-user, bilingue FR/EN, Add/Remove Programs,
  raccourcis menu Démarrer, désinstallateur) : `hakuneko-electron-v2.0.1-win32-{ia32,x64,arm64}-setup.exe`
  en plus des zips portables.
- **Bundle Linux snap** (`.snap`) en plus de l'AppImage, attaché à la release
  GitHub (l'upload vers le Snap Store reste opt-in via `SNAPCRAFT_STORE_CREDENTIALS`).

## [2.0.0] - 2026-08-18

> **Majeure.** ChainsmokerNeko n'est plus un simple fork d'HakuNeko : cette
> version acte le passage au produit autonome — suite complète de contournement
> Cloudflare, optimisations de performance massives, distribution 3 OS et
> releases bilingues.

### Ajouté

- **Suite Cloudflare complète** : import du cookie `cf_clearance` depuis
  Chrome/Edge (déchiffrement v10/v20 + DPAPI, fallthrough multi-navigateurs),
  collage manuel en secours, persistance du cookie entre les redémarrages,
  bouton « Clear Cloudflare cache », fenêtre visible uniquement quand un
  widget réel est présent.
- **MangaDrama** : connexion au compte, affichage du prix en coins sur les
  chapitres verrouillés, déverrouillage des chapitres achetés.
- **Scan de nouveau contenu configurable** : récurrence (défaut 1440 min),
  paresseux (déclenché à l'ouverture de la vue Suggestions, plus jamais au
  boot) et silencieux (ignore les sites nécessitant une fenêtre visible —
  CrunchyScan, JapScan, MangaFire, MangaLink, MangaTilkisi, MangaTR,
  RainDropFansub).
- **Téléchargement automatique** des nouveaux chapitres de moins de 48 h des
  bookmarks (versions anglaises uniquement).
- **Mise à jour automatique** (electron-updater) avec notification et bouton
  dans l'app.
- **Avertissement localisé « environnement sans Electron »** quand un
  connecteur requiert une vraie fenêtre navigateur sur un runtime qui n'en
  fournit pas.
- **Drapeaux de pays** devant les noms des chapitres.
- **Version affichée** dans la barre latérale, le pied de page du lecteur, le
  splash screen et les paramètres.
- **Distribution 3 OS** : bundles Windows (ia32/x64/arm64), macOS (dmg),
  Linux (snap) construits par CI ; exécutable renommé `hakuneko(.exe)`.
- **Releases bilingues FR/EN**, badges version/téléchargements, changelog et
  feuille de route (`ROADMAP.md`).

### Modifié

- **Performance** : liste des chapitres virtualisée (VirtualList, abonnements
  centralisés), store MediaLists shardé avec diff à la volée (fini le blob
  mono-clé de 91k entrées), recherche floue Fuse.js déplacée dans un Web
  Worker, débounce du filtre avec tri unique, singleton IndexedDB partagé.
- **Accent corail `#e5484d`** (sémantique danger conservée).
- **UA par défaut conservée** (segment `Electron`) — élimine le challenge
  MangaFire.
- **Scan des bookmarks** : plus aucune fenêtre Cloudflare au lancement.

### Corrigé

- Boucles Cloudflare MangaFire / Comix / CrunchyScan (UA, poller de reload,
  contrôle du widget réel).
- Login MangaDrama (session non partagée).
- Persistance des réglages à la fermeture de l'app.
- Import v10 : `RangeError expires_utc` (Edge fermé) et préfixe 32 octets des
  cookies Chromium.
- Scan du nouveau contenu qui ouvrait la fenêtre à chaque démarrage ; un site
  en échec (ex. CrunchyScan sans `cf_clearance`) ne bloque plus la
  mémorisation de la vérification.

## [0.1.15] - 2026-08-18

### Modifié

- **Scan du nouveau contenu paresseux** : la vérification des bookmarks ne
  s'exécute plus au démarrage de l'app — elle ne tourne que quand la vue
  Suggestions est affichée, et au plus une fois par période
  (`check-new-content-period`, défaut 1440 min). Plus de fenêtre Cloudflare
  CrunchyScan qui s'ouvre au lancement.
- **Réglage « Vérifier les nouveaux chapitres sans ouvrir de fenêtre »**
  (activé par défaut) : pendant la vérification, les sites dont le
  fonctionnement nécessite une fenêtre navigateur visible (CrunchyScan) sont
  ignorés — aucune fenêtre ne s'ouvre pendant le scan. Désactivable dans
  Paramètres → Général.

## [0.1.14] - 2026-08-17

### Ajouté

- **Avertissement localisé « environnement sans Electron »** : quand un
  connecteur requiert une vraie fenêtre navigateur (`FetchWindowScript`) sur un
  runtime qui n'en fournit pas (aperçu web, Deno, Node…), l'app affiche un
  message clair et localisé au lieu de l'`InternalError` opaque. Traduit dans
  les 14 locales, couvert par 6 tests unitaires. Comportement desktop
  (Electron/NW.js) inchangé.

### Corrigé

- **CI remis au vert** : trois problèmes introduits par le rewrite 3-OS corrigés
  — caractères non-ASCII dans des commentaires YAML de workflows (runs fantômes
  en échec 0 s), `${{ runner.temp }}` dans un bloc `env:` de job interdit, et
  import top-level d'`extract-zip` cassant le job bundles Windows (passé en
  import lazy, macOS/Linux uniquement).

### Documentation

- Guide **pas-à-pas du réchauffage CrunchyScan** (CLOUDFLARE.md §7) + script de
  test live vérifiant le snapshot `cf_clearance` (valeur, domaine, persistance).
- **Badges de release** (version + téléchargements de la dernière version) dans
  les README français et anglais ; liens de téléchargement vérifiés (HTTP 200/206).

## [0.1.13] - 2026-08-17

### Ajouté

- **Bouton « Clear Cloudflare cache »** dans Paramètres → Général → Cloudflare
  bypass : efface en un clic le snapshot `cloudflare-clearance.json` et tous les
  cookies `cf_clearance` de la session partagée (à utiliser quand le cookie est
  périmé et que le site rechallenge). Retourne un résumé du nettoyage.

### Documentation

- **README bilingue** : ajout de `README.en.md` (traduction anglaise complète)
  avec sélecteur de langue en tête des deux fichiers. Les releases suivent la
  même convention FR + EN.

## [0.1.12] - 2026-08-17

### Ajouté

- **Notification de mise à jour** : au lancement, l'app vérifie la dernière
  release GitHub du fork (`Endymi0n74/ChainsmokerNeko` via le champ `repository`
  du manifest) et affiche un toast non bloquant « Update available — vX.Y.Z »
  avec un lien de téléchargement vers la release. Vérification silencieuse en
  cas d'échec (hors-ligne, rate-limit, panne réseau) — jamais d'erreur bloquante.
  Comparaison semver (préfixe `v` toléré), timeout 15 s, un seul appel à l'API
  GitHub par lancement.

## [0.1.11] - 2026-08-17

### Ajouté

- **Persistance du cookie `cf_clearance`** : le cookie obtenu en résolvant un
  challenge Cloudflare (flux « open the site » ou import) est désormais
  sauvegardé dans `cloudflare-clearance.json` (dossier userData) et réinjecté au
  démarrage avec une expiration fraîche de 30 jours. Plus besoin de réchauffer
  Cloudflare à chaque lancement ; un cookie devenu invalide (révoqué côté
  serveur ou lié à une autre IP/UA) retombe automatiquement sur le flux
  challenge normal qui re-peuple le snapshot.

### Corrigé

- Le `cf_clearance` posé par le site en **cookie de session** (sans expiration)
  était perdu à la fermeture de l'app → l'échauffement repartait de zéro à
  chaque redémarrage.

## [0.1.10] - 2026-08-17

### Ajouté

- **Import `cf_clearance` multiplateforme** : l'import automatique fonctionne
  désormais sur **Windows, macOS et Linux** (récupération de la clé AES propre à
  la plateforme : DPAPI / Keychain + PBKDF2 / passphrase `peanuts` + keyring),
  sans dépendance externe. Les profils Edge/Chrome (et Chromium sur Linux) sont
  détectés selon l'OS ; les cookies se déchiffrent en v10 AES-256-GCM (Windows)
  ou v10/v11 AES-128-CBC (macOS/Linux). Algorithmes vérifiés contre la source
  Chromium. Le chemin Windows est validé en réel (Edge v20 → Chrome v10, valeur
  injectée exacte, aucune régression).
- **Bouton « Test now »** dans Paramètres → Général → Cloudflare bypass :
  vérifie en un clic si le `cf_clearance` injecté débloque réellement le site
  (fetch via la session partagée + détection du challenge Cloudflare).

### Modifié

- Documentation Cloudflare (`CLOUDFLARE.md` + section README) traduite en
  anglais pour les utilisateurs non francophones.

## [0.1.9] - 2026-08-17

### Corrigé

- **Import `cf_clearance` v10 — préfixe d'intégrité retiré** : Chromium 130+
  préfixe les valeurs de cookies d'un bloc d'intégrité de 32 octets avant le
  chiffrement AES-256-GCM. Le décryptage v10 ne le retirait pas → la valeur
  injectée contenait 32 octets parasites. Le préfixe est désormais retiré après
  décryptage (validé en réel sur Chrome for Testing : import Edge v20 → Chrome
  v10, valeur injectée propre).

## [0.1.8] - 2026-08-17

### Amélioré

- **Import `cf_clearance` multi-navigateur** : si Edge échoue (verrouillé ou
  App-Bound Encryption v20), l'import essaie désormais **Chrome** avant
  d'abandonner. Documentation ajoutée (README + texte d'aide des paramètres) :
  l'auto-lecture v10 ne fonctionne qu'avec **Chrome** ou **Edge sans ABE** ;
  le collage manuel reste le fallback universel.

## [0.1.7] - 2026-08-17

### Corrigé

- **Import `cf_clearance` — crash corrigé** : `expires_utc` (microsecondes
  depuis 1601) dépasse `Number.MAX_SAFE_INTEGER` → node:sqlite levait un
  `RangeError` dès que l'auto-lecture lisait un cookie (Edge/Chrome fermé).
  Le timestamp est désormais casté en TEXT dans la requête et parsé en BigInt.

## [0.1.6] - 2026-08-17

### Ajouté

- **Import du `cf_clearance` depuis le navigateur réel** : nouvelle section
  « Cloudflare bypass » dans Paramètres → Général. Un bouton lit le cookie
  `cf_clearance` d'Edge/Chrome (décryptage DPAPI + AES-256-GCM du store
  SQLite) et l'injecte dans la session partagée de l'app ; un champ de
  **collage manuel** reste disponible quand le navigateur est ouvert (store
  verrouillé) ou protégé par l'App-Bound Encryption (v20, détecté avec un
  message explicite).

## [0.1.5] - 2026-08-17

### Corrigé

- **CrunchyScan — boucle Cloudflare résolue** : trois problèmes chaînés
  bloquaient le listing sur le challenge « Un instant… » :
  - le cookie `cf_clearance` n'est émis que lorsque la fenêtre distante est
    **visible** → la fenêtre s'affiche désormais pour les sites opt-in du
    reload (CrunchyScan), sans flash pour les autres sites (MangaFire,
    MangaDrama, Comix restent cachés) ;
  - `cf_clearance` est **httpOnly** → le poller le lit via le debugger CDP
    (`Network.getCookies`) au lieu de `document.cookie` (toujours vide) ;
  - budget de reload **borné globalement à 3** (au lieu d'une boucle
    non-bornée : ~35 navigations en 40 s) et arrêt de tous les pollers au
    `destroy()`.

## [0.1.4] - 2026-08-17

### Ajouté

- **Connexion MangaDrama dans l'app** : le connecteur vérifie la session via
  l'API REST (`/wp-json/wp/v2/users/me`). Si l'utilisateur n'est pas connecté,
  une **fenêtre visible s'ouvre sur `/my-account/`** pour se connecter depuis
  l'app — les cookies de session persistent dans la session partagée et les
  **chapitres achetés (coins) se déverrouillent** (`is_purchased`,
  `InitMangaEncryptedChapter`). La fenêtre se ferme automatiquement dès que la
  session est authentifiée (poll 5 s, max ~5 min).

### Modifié

- **MangaDrama — prix en coins visible** : les chapitres verrouillés par coins
  affichent désormais leur coût dans la liste (ex. « Chapter 76 - Title
  (3 coins) »), information fournie par l'API (`lock_type`/`lock_value`).

## [0.1.3] - 2026-08-16

### Modifié

- **Débounce adaptatif du filtre mangas** : le délai passe à **120 ms en mode
  sous-chaîne** (défaut) au lieu de 200 ms — la latence E2E saisie → mise à jour de
  la liste mesurée en réel passe de **~313 ms à ~192 ms** (voir `BENCHMARKS.md`
  §1). Le mode **flou** (opt-in) garde 200 ms : la recherche Fuse.js (~205 ms)
  tourne en Web Worker et un délai plus long évite d'empiler les recherches.

## [0.1.2] - 2026-08-16

### Modifié

- **Mise à jour différentielle des listes de mangas (`MediaLists`)** : lors d'un
  refresh, seuls les lots (`#0`, `#1`, …) dont le contenu a réellement changé sont
  réécrits (comparaison `id` + `title`), au lieu de réécrire la totalité des lots à
  chaque mise à jour. Chaque lot est comparé **un par un à la volée** (lecture puis
  éventuelle écriture), sans jamais matérialiser toute l'ancienne liste en mémoire.
- **Mesure du gain (live, IndexedDB réel — voir `BENCHMARKS.md` §2)** : sur une
  liste de 70 000 entrées, les écritures par refresh passent de **70** (réécriture
  complète des shards, v0.1.1) / 1 blob de 70 k (mono-clé, v0.1.0) à **0** sur une
  liste inchangée et **1–2** avec quelques changements. La durée mur-à-mur reste
  ~30 ms sur NVMe (le fetch réseau des 70 k titres, ~77 s, domine le refresh) — le
  gain est structurel : pas de réécriture/clone systématique, écritures en
  O(modifications) au lieu de O(liste), et l'ancienne liste n'est plus matérialisée
  en mémoire. Tests de régression couvrant aussi le rétrécissement (purge des shards
  périmés sans réécrire les shards inchangés).

## [0.1.1] - 2026-08-16

### Ajouté

- **Téléchargement automatique des nouveaux chapitres** dans les paramètres (onglet
  Général) : un bouton détecte les chapitres publiés dans les **48 dernières heures**
  parmi les **bookmarks**, filtre les **versions anglaises** et les ajoute à la file de
  téléchargement.
- Champ `PublishedAt` sur le modèle `Chapter` : date de publication remontée depuis le
  site (MangaFire fournit `createdAt` par chapitre) et utilisée par le filtre « 48h ».
- Test unitaire du channel IPC `ApplicationWindow::GetVersion`
  (`ApplicationWindow_test.ts`, avec `app.getVersion` mocké).
- **Drapeaux de langue devant les chapitres** : le drapeau du pays (emoji) est
  désormais affiché devant le nom de chaque chapitre doté d'un tag de langue,
  pour distinguer les versions (auparavant réservé au mode multilingue).
- **Version dans la barre de titre et le titre de fenêtre** : la version de l'app
  (ex. `v0.1.1`) est affichée à côté du nom dans l'AppBar et dans le titre de la
  fenêtre (`document.title`).
- **Version en pied de page du lecteur** : en mode plein écran (lecture d'images),
  un pied de page discret affiche `v0.1.1` en bas à gauche.
- **Splash screen fonctionnel avec version** : la fenêtre de chargement Electron
  (`OpenSplash`) s'affiche réellement au démarrage (elle était ignorée par
  `ShowWindow` côté main) et affiche la version lue via IPC. La fenêtre est
  recréée proprement à chaque affichage (correction du `Object has been destroyed`
  sur rechargement).
- **Durée minimale du splash screen** : réglage « Splash screen » dans l'onglet
  Général des paramètres qui maintient l'écran de démarrage visible au moins la
  durée indiquée (0 = pas de minimum).

### Modifié

- Exécutables des bundles renommés **`hakuneko`** sur toutes les plateformes
  (`hakuneko.exe` sous Windows, binaire `hakuneko` dans le .app macOS et le snap
  Linux) au lieu de `hakuneko-electron` : l'appli tourne sous un nom de processus
  distinct d'`electron.exe`, ce qui évite de la fermer en tuant les sondes de test.
- **Recherche de mangas fluidifiée** : la saisie est débouncée (200 ms) et la liste
  n'est triée qu'une seule fois au chargement au lieu d'être re-triée à chaque frappe
  (le filtrage préserve l'ordre déjà trié).
- **Liste des chapitres virtualisée** : la liste des éléments d'un manga utilise
  désormais `VirtualList` (seules les lignes visibles sont rendues, au lieu des
  ~1 200 nœuds DOM d'une longue série). Les abonnements aux flags et à la file de
  téléchargement sont **centralisés dans la liste** (un par liste) et l'état est
  passé aux items en props, au lieu de ~2 abonnements par chapitre (milliers au total).
- **Liste des mangas shardée (`MediaLists`)** : la liste d'un site (ex. ~70 000
  entrées MangaFire) n'est plus chargée/réécrite en un seul blob mono-clé ; elle est
  découpée en lots de 1 000 entrées (clés `#0`, `#1`, … + méta `#meta`), avec repli
  sur l'ancien format mono-clé et purge des lots obsolètes lors d'une mise à jour.
- **Recherche floue dans un Web Worker** : l'indexation et la recherche Fuse.js
  tournent désormais dans un worker (`FuseSearchWorker`) au lieu du thread UI — la
  recherche (jusqu'à ~200 ms sur 70 000 titres) ne bloque plus l'interface. Le
  worker indexe les titres et renvoie des indices, remappés ensuite vers les items.

### Retiré

- Action **« Save all images »** du lecteur d'images (bouton superposé retiré : jugée
  superflue par rapport au téléchargement standard des chapitres).

### Corrigé

- **Réglages/bookmarks perdus à la fermeture** : le serveur local choisissait un
  **port aléatoire** à chaque lancement (`listen(0)`), ce qui changeait l'origin
  `http://127.0.0.1:<port>` et réinitialisait IndexedDB/localStorage (donc les
  réglages et les bookmarks) entre deux sessions. Le serveur écoute désormais un
  **port stable** (64210, avec repli 64211–64225 puis port libre en cas de collision),
  ce qui conserve l'origin et la persistance d'une session à l'autre.

## [0.1.0] - 2026-08-16

### Ajouté

- Version propre du projet (`0.1.0`) : les bundles sont désormais nommés
  `hakuneko-electron-v0.1.0-<plateforme>-<arch>.zip` au lieu de porter la version
  d'Electron (`v43.3.0`) ; la version est aussi propagée au manifest embarqué et au snap.
- La version de l'app est affichée dans les paramètres (« HakuNeko v0.1.0 ») et dans le
  menu « À propos » de la barre latérale (« Using version 0.1.0 »), lue depuis le manifest
  via le channel IPC `ApplicationWindow::GetVersion`.

- Connecteurs **CrunchyScan** et **MangaDrama** (scrapers + WAF), panneau « Nouveaux chapitres » et UX du lecteur améliorée.
- Connecteur **Comix** entièrement reconstruit **sans DRM** (~91 000 mangas, chapitres et pages via scripts axios du site).
- 17 nouveaux connecteurs.
- Menu contextuel du lecteur d'images : enregistrer / copier l'image.
- Bouton de téléchargement des éléments dans l'interface classique + affichage de la source en cas d'échec de la liste.
- Test e2e de régression de listing pour les sites Cloudflare (`web/src/engine/websites/CloudflareList_e2e.ts`).

### Corrigé

- **Challenges Cloudflare infinis** (MangaFire, Comix, CrunchyScan) :
  - UA standard conservée : retrait du token produit (`hakuneko-electron/…`) de l'user-agent au lieu du segment `Electron`.
  - Session Electron partagée avec les fenêtres distantes + cookies partitionnés (`cf_clearance`) inclus dans l'injection fetch.
  - Auto-résolution des challenges « managés » en arrière-plan : suppression du `win.Hide()` (qui mettait le challenge en pause) et délai de grâce avant inspection de la page.
  - Reload **opt-in** des challenges bloqués (`ChallengeReload.ts`, utilisé par CrunchyScan).
- Téléchargements CrunchyScan : retry (3×) avec backoff + timeout par tentative contre les 403 Cloudflare intermittents.
- Scrapers **MangaFire** et **MangaDrama**.
- CrunchyScan déplacé vers `crunchyscan.org`.

### Modifié

- La web app est servie par un **serveur HTTP local embarqué** dans le client Electron.
- Installation déterministe : `package-lock.json` committé + `npm ci` dans la CI.
- CI : typecheck + lint + svelte-check + vue-tsc + build (web/electron/nw) à chaque push, avec cache npm et binaire Electron.
- Retrait du workflow de déploiement Cloudflare hérité de l'upstream.

---

## Historique amont

L'historique complet (3 900+ commits) provient de [HaruNeko](https://github.com/manga-download/haruneko)
et de [HakuNeko](https://github.com/manga-download/hakuneko). Ce changelog ne couvre que les
modifications propres à ce fork.


## Crédits / Credits

Développé en vibe coding avec l'assistance de **Codebuff (Kumo)** — 🤖 Generated with Codebuff · Co-Authored-By: Codebuff <noreply@codebuff.com>.

Developed with vibe coding, assisted by **Codebuff (Kumo)** — 🤖 Generated with Codebuff · Co-Authored-By: Codebuff <noreply@codebuff.com>.
