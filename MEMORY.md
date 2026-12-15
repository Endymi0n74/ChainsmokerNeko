# Mémoire du projet — ChainsmokerNeko (fork Haruneko)

> Fichier de contexte pour les sessions Freebuff. À lire en début de session.
> Session 6 déc. 2026 (**PROJET ABOUTI — PAUSE**) : la 3.0.50 reste la seule release et le seul tag
> (sept anciennes releases 3.0.31→3.0.49 et tous les tags historiques supprimés, localement et sur le
> fork). Nettoyage local : `.tmp`, `app/electron/.tmp`, `app/electron/bundle`, builds web/nw/Electron
> et docs supprimés ; le dossier `app/electron/bundle` reste vide (verrou Windows) ; `.user-data`
> (profil/cookies) et `node_modules` conservés. Les messages de
> commit français de l'historique n'ont pas été réécrits : cela aurait changé les hashes et invalidé
> le tag/release 3.0.50 ; les nouveaux commits sont en anglais.
> Session 6 déc. 2026 (**3.0.50 PUBLIÉE**) : recoller exactement la même URL secondaire
> refocalise désormais sa fenêtre. `websiteWindow.ts` mémorise les fenêtres secondaires par site et URL
> (`secondaryWindows`), sans toucher au registre principal validé ; une fenêtre secondaire fermée est
> remplacée, et `ApplicationWindow::FocusWebsiteWindow(url, exact)` retrouve la fenêtre exacte après un
> rechargement du renderer. Test dédié ajouté : 19/19 tests de fenêtre, dont recollage, préservation du
> principal, récupération IPC exacte et remplacement. Ctrl+V hors champ de saisie ajoute maintenant
> l'URL copiée aux favoris dans **Classic et FluentCore** : `Clipboard.ts` filtre les URL HTTP(S) et
> détecte champs éditables/modales via `composedPath`, `MediaSelect.svelte` ajoute sans doublon,
> rafraîchit la vue Bookmarks et affiche une notification ; `MediaTitleSelect.ts` fait de même dans
> FluentCore avec une notification visuelle succès/info/erreur. Les champs de recherche gardent le
> collage natif, les dialogues Fluent sont ignorés et, dans Classic, les sites à fenêtre passent par
> la modale de validation. L'étoile et la liste Bookmarks sont réactives via `BookmarkPlugin.Entries` ;
> un second Ctrl+V ne crée pas de doublon. Le reset e2e partagé attend désormais le moteur et le
> shadow DOM FluentCore, resélectionne le frontend après la suppression de la base et ignore les
> dialogues déjà fermés par l'application. E2E réels : **Classic 9/9**, **FluentCore 7/7** (favori,
> notification succès/info/erreur, doublon, URL non supportée, recherche native, dialogue ignoré,
> collage hors du piège de focus d'une modale ouverte, et parcours déterministe fenêtre de validation
> → validation → favori : plugin de test sur `challenge.test` avec `window.open` bouchonné, aucun
> réseau, favori absent avant le clic et présent après) ;
> **12/12** helpers. Unitaires web 2537/2543, Electron 62/62, checks web/Electron et `check:versions`
> verts. Version 3.0.50 dans les quatre manifests + entrées CHANGELOG FR/EN ; README FR/EN mis à jour
> (Ctrl+V + release 3.0.50). Branche et tag poussés sur `fork/chainsmoker` (commit `2f161bfc2`) ;
> release « ChainsmokerNeko 3.0.50 » publiée le 6 déc. à 08:00:38 Z :
> https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.50, CI `47624598284` verte 4/4,
> huit artefacts Windows/Linux, `latest` non brouillon ; les anciennes releases, dont la 3.0.49, ont
> été supprimées lors de la clôture. Bundle local x64 3.0.50 construit puis supprimé au nettoyage
> (SHA-256 `e29e9d96…`) ; Ctrl+V dans l'UI packagée reste à confirmer par l'utilisateur.
> Session 6 déc. 2026 (**3.0.49 publiée**) : release GitHub
> https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.49, huit artefacts Windows/Linux
> (macOS retiré), notes bilingues. Le workflow du tag a construit et publié les assets ; le zip
> portable x64 CI `ChainsmokerNeko-v3.0.49-win32-x64.zip` (145 507 865 octets, SHA-256
> `f402f0fce247d175d1b533bb573af13177ffa408570f8f6946e0cae9d50c478a`) a été téléchargé, testé
> avec 7-Zip, manifeste 3.0.49, exe `3.0.49.0`, notes EN présentes, aucune donnée utilisateur.
> Le zip local validé par l'utilisateur (145 639 047 octets, SHA-256 `928eb614…`) a été supprimé
> avec les autres builds lors de la clôture ; la release 3.0.49 a aussi été retirée. Commits de préparation : `3ef6699` build/e2e, `bb1baf8` UI,
> `83c39f7` release, `92cd17c` README ; tag `3.0.49`. Contrôles : web 2522/2528, Electron 60,
> e2e 855, checks web/Electron et `check:versions` verts. Caches `.tmp`, `app/electron/.tmp`,
> builds web/nw/docs et ancien bundle supprimés ; `app/electron/build/package.json` (suivi)
> conservé.
> Session 5 déc. 2026 (**e2e réparé sur npm 11.19**) : `npm run test:e2e` échouait à
> l'installation du workspace `app/nw` avec `EALLOWSCRIPTS` — npm exporte la valeur
> `allow-scripts` du `.npmrc` utilisateur dans `npm_config_allow_scripts` pour les scripts
> de cycle de vie, et l'installation imbriquée de la dépendance git `websocket-rpc` la
> rejette comme un drapeau CLI. L'installation de `app/nw/scripts/build-app.mjs` passe
> désormais une valeur blanche (politique vide) pour cette variable, et le manifeste
> généré reprend le champ `allowScripts` racine afin d'autoriser explicitement le
> `prepare` de websocket-rpc ; `app/tools.mjs` accepte un environnement supplémentaire
> pour ses processus enfants. Vérifié : `npm run test:e2e` construit web, nw, Electron et
> docs puis lance Vitest — 855/855, 5 fichiers, exit 0. Pour y arriver, l'icône
> `MangaMoins.webp` a été réencodée en 112×112 WebP (3 930 octets, cwebp qualité 65)
> afin de passer sous la limite d'inlining de Vite (4 096 octets), et le fixture classique
> lit le titre du chapitre dans `a.title > span[title]` car l'ancre contient aussi le
> drapeau de langue ; la liste des chapitres MangaDex dispose de 15 s et le chargement des
> 14 images de preview de 30 s (boucle à échéance unique dans `GetPreviewImageLinks`).
> Session 5 déc. 2026 (**lignes de médias virtualisées**) : les `div.media` qui enveloppaient
> chaque ligne de `MediaSelect` ont été retirés (les deux branches rendent `<Media>` directement,
> le fixture e2e vise `#MediaList > div.media`), et `VIRTUAL_ITEM_HEIGHT` (25,6 px) est remplacé
> par la mesure d'une ligne rendue (hauteur réelle 22,390625 px = 1,6em sur la police Carbon
> 0,875rem), avec repli 22,4 px. Vérifié sur le build Electron, 120 entrées : `scrollHeight`
> 2687 px pour 120 × 22,390625 = 2686,875 (les ~3 px du bas viennent du bouton de ligne qui
> déborde), lignes contiguës de 1 à 120, pas de saut au défilement, dernière ligne alignée,
> sélection sans déplacement ; `npm run check` 0/0, builds web/Electron verts.
> Session 5 déc. 2026 (**fenêtre du site réutilisée**) : `websiteWindow.ts` garde une fenêtre
> visible par site (`Map<Identifier, { window, url }>`) ; play, titre, « Browse Chapters », tuiles
> de favoris et boutons globe (classique et fluent) réutilisent cette fenêtre au lieu de rappeler
> `window.open`, donc une page où le défi vient d'être validé n'est pas rechargée. Si le registre
> ne la connaît pas (fenêtre du moteur, rechargement du renderer), l'IPC de focus la retrouve par
> origine avant d'en ouvrir une. Un lien collé sur une autre page ouvre une fenêtre séparée sans
> toucher la fenêtre validée, et réutilise uniquement une fenêtre déjà sur la même URL. `opener`
> est remis à null, une fenêtre fermée est oubliée et remplacée, et le dialogue distingue `reused`,
> `opened` et le cas où le navigateur a bloqué le pop-up. Le focus cross-origin passe par
> `ApplicationWindow::FocusWebsiteWindow` (processus principal, appariement URL exacte puis
> origine), sinon le `focus()` JS est ignoré par Electron. Vérifié sur le build Electron avec un
> faux JapScan local : play/titre/Browse/globe → même cible et `pageLoads`/`timeOrigin` inchangés,
> fenêtre du site focusée ; après reload de l'app, le titre retrouve la fenêtre sans nouvel onglet ;
> un lien collé différent ouvre une fenêtre séparée, la cible validée reste intacte ; nouvelle
> cible après fermeture. Deux clics rapides partagent une seule ouverture (verrou par site dans
> `pendingWindows`). `npm run check` 0/0, vitest 2520 réussis (+9), tests Electron 59, build vert.
> Pas de bump ni de release.
> Session 5 déc. 2026 (**badge « non lus » réactif**) : le badge/play d'une ligne de favori
> (`Media.svelte`) se met à jour quand les chapitres changent : les favoris émettent
> `Bookmark.ChaptersChanged` après chaque `Update()` (signal stable même si l'origine du favori
> est remplacée par le catalogue), les autres conteneurs gardent l'abonnement à `Entries`, et
> les notifications de flags/chapitres sont coalescées en un seul recalcul, sans second calcul
> dû au canal de flags pendant un scan (l'appel `LoadContainerFlags` redondant a été retiré de
> `RefreshAllFlags` ; la vue Suggestions dérive son propre compteur). `BookmarkPlugin.Load`
> conserve les instances inchangées (clé de
> stockage factorisée dans `Bookmark.StorageKeyFor`), donc le bouton Update ne vide plus les
> chapitres déjà lus d'une origine stand-in. Vérifié sur le build Electron local avec un favori
> MangaNova à chapitres simulés : ancien code 3→3 malgré 4 chapitres et 0 événement de flags,
> nouveau code 3→4 (scan), 3→5 (Update du média et bouton Update), 3→4 après remplacement de
> l'origine (0 événement), stand-in conservé au bouton Update, disparition à la lecture complète,
> réapparition à 1 sur un nouveau chapitre (0 événement), bouton play activé (4 chapitres
> listés) ; `npm run check` 0/0, vitest 2511 réussis (+4), builds web/Electron verts. Pas encore
> de bump ni de release.
> Session 5 déc. 2026 (**macOS retiré des releases**) : le job `bundles-macos` (DMG x64 +
> arm64, `macos-latest`) est supprimé de `.github/workflows/push-ci.yml` et `release` n'attend
> plus que `bundles-windows` + `bundles-linux` → **8 artefacts** (3 zips, 3 NSIS, AppImage,
> `.deb`). Motif : ses échecs intermittents au démontage du volume (`hdiutil detach`, `Resource
> busy`) ont coûté deux relances à la 3.0.48. Toutes les promesses documentaires alignées :
> tableau des plateformes et comptage des README FR/EN, liste d'artefacts d'AGENTS.md §4,
> section MacOS de `.github/RELEASE_TEMPLATE/pre-release.md` et de `docs/user-manual/setup.md`
> (qui renvoie désormais aux anciennes releases). `app/electron/scripts/deploy-app.mjs` n'est
> pas touché, le job `macos-latest` de `pull-request-ci.yml` (contrôle de PR, aucun artefact)
> non plus. Les entrées CHANGELOG antérieures (10 artefacts, flake `hdiutil`) restent telles
> quelles : c'est l'histoire des releases déjà publiées.
> Même session : un clic sur un **favori JapScan** ouvre désormais la fenêtre du site (l'appel
> du bouton globe de la liste des plugins) et affiche une info expliquant d'y valider le défi
> Cloudflare, avec un bouton « Ouvrir le manga » ; le moteur et le connecteur ne changent pas.
> Session 4 déc. 2026 (**correctif prêt, NON publié** — « clic validé, il revient » : le site garde
> à la fois son interstitiel ET son contrôle après le clic (Turnstile en shadow root fermé), donc
> `hasRealWidget` restait vrai pour toute la vie du document et le mute de la 3.0.48 ne pouvait plus
> jamais prouver la libération → aucun tour résolu, timeout 150 s, défi relancé. Une rotation de
> `cf_clearance` sur un site qui la déclare concluante (`AddConclusiveClearanceRotation`, déjà
> déclarée par JapScan) lève le mute et la preuve est prise un tour plus tard
> (`conclusiveProofPending`). Cause aggravante trouvée : `deferredProbe` (et ce drapeau) étaient
> déclarés DANS le corps du tour, donc remis à zéro avant le tour suivant — le « un tour plus tard »
> annoncé par la trace ne fonctionnait pas ; les deux sont hissés dans la portée du poller. Banc
> `test/cf-simulation.mjs` : nouveau mode `CF_SIM_RETAIN_INTERSTITIAL=1` (le clic pose la clairance,
> le site ne navigue jamais) → la sonde sort de `skipped:widget`, `poll#N resolved: proof=clean`,
> l'app navigue la fenêtre, la liste des titres revient, 0 défi resservi, 0 instance périmée ; mode
> navigation inchangé. `FetchProviderCommon_test.ts` 76 réussis (nouveau scénario « validated widget
> stays displayed », qui échoue sans la règle). `CrunchyScan.ts` : modification locale abandonnée
> (le watchdog ne recharge plus sous un widget ni après une rotation concluante, l'opt-in n'avait
> plus de raison d'être retiré). Aucun bump, aucune release : le clic réel de l'utilisateur reste
> la validation attendue avant 3.0.49.
> Session 4 déc. 2026 (**3.0.48** — correctif « clic tardif » : la sonde de contenu se tait
> tant qu'un widget de défi est rendu (`hasRealWidget`, la même observation que le veto de rechargement),
> la grâce de 20 s ne couvrant plus que les interstitiels sans widget ; la trace nomme le motif
> (`proof=skipped:widget|deferred|grace`) ; UA sans jetons app/Electron ; `diagnostics.log` persiste
> `[JapScan]`/`[KUMO]` + version au démarrage ; `cf_clearance` conservé 30 j. Commits `10e05cb9b` (code,
> tests, harnais) et bump 3.0.48. Validation : scénario permanent du clic à 26 s (échoue si la règle est
> retirée) + banc Electron `test/cf-simulation.mjs` avec un clic à 25 s (liste des titres, 0 défi
> resservi, 0 instance périmée). **Aucune validation réelle** : le clic sur `www.japscan.lol` reste
> humain. `web/src/engine/websites/CrunchyScan.ts` (retrait de l'opt-in au rechargement des défis
> bloqués) resté hors dépôt, non validé.)
> Session 4 déc. 2026 (**3.0.35 PUBLIÉE** — tag `3.0.35`, run tag `47277627679` vert 5/5, run branche `47277627313` vert, release « ChainsmokerNeko 3.0.35 » le 4 déc. à 06:08:36 Z, **10 artefacts**, `Latest`. Les exécutables Windows portent enfin la version de l'application : `bundle-app-zip.mjs` passe `--set-file-version` / `--set-product-version` à `rcedit` (`3.0.35.0`) au lieu de laisser les ressources d'Electron `43.3.0`. Vérifié sur les artefacts publiés : exe du zip x64 et exe embarqué dans le setup x64 = `3.0.35.0`. Bump des 4 manifests, CHANGELOG FR+EN, addendum 34. Aucun changement applicatif.)
> Session 23 oct. 2026 (**3.0.30 PUBLIÉE** le 23 oct. à 05:25:00 Z — tag `3.0.30`, CI `39904064226` verte 5/5, release non brouillon, **10 artefacts**, `Latest` ; sync amont de 111 commits sur `chainsmoker`, voir addendum 25 : helpers NextJS réécrits, 81 commits de connecteurs, 28 connecteurs corrigés, 19 nouveaux sites, 9 sites morts retirés par l'amont, CrunchyScan / YaoiScanFR / HentaiScantrad conservés par le fork, couche plateforme et CI inchangées, dépendances et lockfile inchangés ; version 3.0.30 dans les 3 manifests, CHANGELOG FR+EN, contrôles workspace verts, tests web 2402 / Electron 42, builds web et Electron OK). Ancienne erreur à ne pas répéter : le tag `3.0.29` avait été posé sur `master` (snapshot squashé en 3.0.4, 0 artefact) — la ligne produit est `chainsmoker`, jamais `master`.
> Session 17 oct. 2026 (**3.0.27 PUBLIÉE** — correctif JapScan, voir addendum 23 : retour à l'implémentation « sans DRM » validée, la 3.0.26 publiée ne remontait qu'une partie du catalogue, **aucun chapitre** et cassait la lecture ; validé en réel par l'utilisateur puis publié). Avant : **3.0.26 publiée** le 17 oct. — addendum 22 : JapScan sans DRM en principal + `japscan-secours`, ReadComicsOnline sur `readcomicsonline.lol`, retrait de `ReadComicOnline`.
> Session 14 oct. 2026 (**3.0.25 PUBLIÉE** — voir « Dernière mise à jour » ci-dessous. États de la session : bump 3.0.25 commité (`8df4ebd83`) sur la perf JapScan/Comix `117dc73f1` (non validée, gain non mesuré) → **revert** `95166e3a1` (nouveau commit, pas de réécriture). Tests : tsc web/electron verts, unitaires web 2367 + electron 44 verts. E2E `JapScan_e2e` + `Comix_e2e` : **19 échecs / 30** après revert aussi (Comix Violet Scans 4/5, JapScan 15/15 : timeout 25 s du plugin, profil de test sans `cf_clearance`, site en défi Cloudflare/puzzle live). Le revert ne change pas l'échec : cause environnementale probable, non réglée. **Puis publication à la demande explicite de l'utilisateur** : push `fork/chainsmoker` (`a73b8557b`), tag `3.0.25` — 1er build CI **échoué** (`npm ci` : `Missing: adm-zip@0.6.1 from lock file`, le commit de release avait ajouté `adm-zip` à `app/electron/package.json` sans le lockfile racine) → lockfile régénéré en local (`npm install --package-lock-only --engine-strict=false`, diff minime : +`adm-zip@0.6.1`, − chaîne `extract-zip`/`yauzl`, versions 3.0.5→3.0.25), `npm ci --dry-run` vert, fix commité `46c6745d7`, tag **déplacé** dessus (retag forcé, ancien `d88da69e7` remplacé car aucune release n'existait), run tag `38528979179` **vert** (5/5 jobs), 10 artefacts, **Latest** à 07:45:01 Z, API `releases/latest` = 3.0.25 → auto-update opérationnelle. Run branche `38528886258` échoué sur « Install NSIS » (transitoire) → rerun lancé. **Validation live JapScan/Comix toujours NON faite** (reste bloquant documenté). Hors release : ReadComicOnline + mapping `kisscomic` non committés. GedeComix/PornComix non relancés depuis le revert.
>
> Dernière mise à jour : 21 octobre 2026 — **3.0.28 PUBLIÉE** (tag `3.0.28`, CI `39659875987` verte, release « ChainsmokerNeko 3.0.28 » le 21 oct. 19:30:42 Z, **10 artefacts**, `Latest`) : le connecteur Comix signale désormais immédiatement le refus « Third-party apps are not supported » (précontrôle au premier DOMReady, avant challenge et extraction), sans contourner la décision du site. Build validé en usage réel par l'utilisateur (catalogue, chapitres, téléchargement, lecteur) ; **Comix s'ouvre normalement dans sa session** — le refus observé ne concerne que le profil e2e automatisé. Aucun push sur `origin`/`master`. Voir addendum 24.
>
> Dernière mise à jour : 14 octobre 2026 — **3.0.25 publiée** le 14 oct. à 07:45:01 Z (fix lockfile `46c6745d7`, tag poussé, run tag `38528979179` vert, 10 artefacts, `Latest`) · avant : **3.0.24 publiée** le 12 oct. à 09:15:51 Z (commit `74a39224c` + tag poussés sur `fork`, CI branche `38227362237` et tag `38227364861` vertes, release non brouillon, 10 artefacts) : fix du TypeError Comix relevé en validation de la 3.0.22 → addendum 19 ; avant : **3.0.23** (08:04:03 Z, 10 artefacts) puis 3.0.21 (e2e Comix 15/15 validé sans défi humain dans ce run) ; le dernier changement fonctionnel publié est le **budget horaire de vérification des mises à jour** — 1 requête GitHub/heure maximum, échec compris, quota 60/h de l'API non authentifiée préservé → addendum 17 ; **3.0.19 publiée le 8 oct. à 07:32 Z** (tag, CI `37742508029` vert en 14m43, 10 artefacts, `Latest`) : **fiabilisation Comix contre l'aléatoire** — requêtes images bornées à 15 s à partir de leur démarrage + hôte mort en refroidissement 20 s, throttle du pool 4 → 20 req/s, plafond des gros chapitres corrigé (58/183 → 183/183) → addendum 16 ; **3.0.18 publiée le 7 oct.** (tag poussé, CI vert, 10 artefacts) → addendum 15 ; 3.0.17 publiée le 1 oct. → addendum 14 ; 3.0.16 = release **poussée et publiée** : fix des timeouts JapScan — ré-injection du script du lecteur après navigation de la fenêtre — + sonde de diagnostic `[probe]` avec récap automatique ; 3.0.15 = panneau « What's new » sur la page d'accueil ; 3.0.14 = fix du lien « Download on GitHub » de la bannière (coupure en plein mot), validé au harnais avant/après ; 3.0.13 = retry `hdiutil detach` en CI + release déclencheur du test auto-update ; 3.0.12 = **fix de la bannière de mise à jour** (jamais affichée) + entrée manuelle « Check for updates » ; 3.0.11 = ligne About affichée en entier ; 3.0.10 = menu About fusionné + auto-update verrouillée sur le fork ; 3.0.9 = composition des overlays traduits + drapeaux de langue + identité ChainsmokerNeko, voir addenda en fin de fichier) ; sessions du 1→4 sept condensées en §12 ; règles durables → AGENTS.md, leçons techniques → LESSONS.md
> 📚 Structure doc : **MEMORY.md** = état courant · **AGENTS.md** = règles durables · **LESSONS.md** = leçons techniques — carte complète des docs racine en §0
> Dernière mise à jour (état) : 21 octobre 2026 (**v3.0.28 publiée** le 21 oct. à 19:30:42 Z (tag `3.0.28`, CI `39659875987` verte 5/5 jobs, release non brouillon, **10 artefacts**, `Latest` ; zip x64 livré téléchargé et contrôlé : manifeste `3.0.28`, précontrôle présent dans `DownloadTask.js`, message Comix présent dans `HakuNeko.js`) ; Comix signale son refus dès le premier DOMReady sans contourner le site et s'ouvre normalement en session utilisateur (retour du 21 oct.) ; `npm run check` vert, tests web 2383 / 5 ignorés / 1 todo, Electron 42/42, `npm run bundle:x64` vert, build validé en usage réel par l'utilisateur ; voir addendum 24 en fin de fichier ; avant : **v3.0.21 publiée** ; e2e Comix vivant 15/15 le 12 oct., sans puzzle à résoudre dans ce run — voir addendum 19 ; dernier changement applicatif : **budget horaire de vérification des mises à jour** : l'API GitHub non authentifiée n'accepte que 60 req/h par IP et chaque clic sur « Check for updates » déclenchait une requête neuve → quota épuisé, `403` affiché mensongèrement comme « Up to date » → `AppUpdate.Check()` (main electron, seul point réseau) revendique `UPDATE_CHECK_INTERVAL_MS` (60 min) **avant** l'envoi, tous déclencheurs confondus (démarrage, clics, concurrents), **échec compris** ; 3 tests electron → 33/33, `npm run check` 0/0, unitaires 2364+1+33 ; **v3.0.19 publiée 07:32 Z** — tag `3.0.19`, CI `37742508029` vert en 14m43, 10 artefacts, `Latest` — **fiabilisation Comix** : deux défauts mesurés au banc → (1) une panne d'hôte image bloquait **en permanence les 4 workers du pool** (le budget 15 s de l'engine annule la promesse, jamais la requête) et toute la suite des téléchargements échouait même sur des hôtes sains — chapitre suivant sain : 0/20 au banc → chaque requête bornée à 15 s à partir de son propre démarrage (attemptSignal) + **refroidissement 20 s par hôte** (`Image host unreachable`, reprise automatique, une reprise 500 ms pour l'erreur réseau passager) ; (2) throttle du pool à 4/s : toutes les pages au-delà de ~57 mouraient en file sans être demandées (chapitre 183 pages → 58 récupérées) → **throttle 20 req/s**, concurrence inchangée (4 workers) ; réponses HTTP non-`ok` rejetées avec le statut (fin des trous silencieux) → **addendum 16** ; **v3.0.18 publiée 7 oct. 20:52 Z** (tag, CI `37683656239` vert, 10 artefacts) — fix client HTTP par forme + images sans referer → addendum 15 ; **v3.0.17 publiée 1 oct.** → addendum 14 ; **v3.0.16 publiée** — **fix des timeouts intermittents des chapitres JapScan** : la navigation post-clearance, 7 à 13 s après l'injection, tuait le script d'extraction (`ExecuteScript` ne se résout plus → timeout 300 s sans un seul retour du lecteur, 4 chapitres ratés documentés) → re-dispatch au `DOMReady` suivant avec jeton de tentative `attempt=N`, + **sonde `[probe]`** (horodatage, jalons d'étape, heartbeat 30 s, récap automatique du fil, relais de la console du lecteur) ; tag `3.0.16` poussé, run tag **36704105482** vert, 10 artefacts, **Latest** à 10:55 Z · **v3.0.15 publiée** — panneau « What's new » sur la page d'accueil (changelog embarqué + garde-fou de version) et carte d'accueil réécrite ; tag `3.0.15`, 10 artefacts à 04:26 Z · **v3.0.14 publiée** — fix du lien « Download on GitHub » de la bannière (coupure en plein mot relevée sur la capture utilisateur), validé au **harnais avant/après** (2 lignes cassées / 65 px avant → 1 ligne / 133 px après) ; **✅ auto-update validée en réel 3.0.12 → 3.0.13** : bannière « Update available — v3.0.13 » au lancement → Install → l'utilisateur repassé en 3.0.13 après redémarrage — première exécution complète de la chaîne · **v3.0.13 publiée** — retry `hdiutil detach` (3 essais, `-force`, 5 s d'attente, dernière erreur relancée) contre la flakiness « Resource busy » de la 3.0.11, et release **déclencheur** du test auto-update ; tag `3.0.13` poussé, 2 CI vertes, 10 artefacts, **Latest** à 13:47 Z · **v3.0.12 publiée** — **la bannière de mise à jour ne s'affichait jamais, pour personne** (`Store.WindowController` assigné **après** `mount()` → `onMount` lisait `undefined` → chaîne optionnelle raccourcie sans trace) : correctif double (assignation avant le montage + `$effect` réactif, test d'invariant) **et** nouvelle entrée manuelle **« Check for updates »** dans le menu About (état partagé via le store, requête unique en vol, libellé = statut) ; tag `3.0.12` poussé, 2 CI vertes, 10 artefacts à 13:26 Z · **v3.0.11 publiée** — entrée About affichée en entier (fix troncature Carbon, validé au harnais), tag poussé, release 10 artefacts à 12:28 Z · **v3.0.10 publiée** — menu About fondu en une seule ligne « Using version X — Vibe coding with Codebuff (Kumo) » → GitHub, et auto-update verrouillée sur le fork par la constante `UPDATE_REPOSITORY` ; tag `3.0.10` poussé, 2 CI vertes, 10 artefacts · **v3.0.9 publiée** — composition des overlays traduits KomaScans (validée au harnais ; téléchargement FR en réel : à confirmer) + drapeaux de langue dans la liste (validés en réel) + **rebrand ChainsmokerNeko** dans toute l'UI et `productName`, fix auto-update (404) ; tag `3.0.9` poussé, CI release verte, 10 artefacts ; fix boucles Cloudflare CrunchyScan **puis JapScan** validés au premier coup)
> ⚠️ **Règles durables** (langue, git/commits, push, suppressions, régression, versioning, release, i18n, build/CI, tests, pratiques agent) → voir **`AGENTS.md`**
> ⚠️ **Leçons techniques** (plateforme, Cloudflare, sites, CI/CD) → voir **`LESSONS.md`**

---

## 0. Carte des documents (racine)

| Fichier | Rôle |
|---|---|
| `README.md` / `README.en.md` | Présentation produit FR/EN — features, installation, releases |
| `MEMORY.md` | État courant du projet (ce fichier) — à lire en début de session |
| `AGENTS.md` | Règles durables agents — langue, git/commits, versioning, build/CI, tests |
| `LESSONS.md` | Leçons techniques — plateforme, Cloudflare, sites, CI/CD, JapScan, exporters |
| `SYNC.md` | Procédure de sync upstream + structure 2 branches (master vierge / chainsmoker) |
| `CLOUDFLARE.md` | Guide utilisateur bypass Cloudflare — cf_clearance, puzzles, status 0.1.5→3.0.0 |
| `CHANGELOG.md` / `CHANGELOG.en.md` | Journal des versions FR/EN |
| `BENCHMARKS.md` | Mesures de perf réelles via CDP — filtre liste (70k titres), viewer |
| `ROADMAP.md` | Vision produit / feuille de route (v3.0.0) |
| `CONTRIBUTING.md` | Guide de contribution — workflow, conventions |
| `SECURITY.md` | Politique de signalement des vulnérabilités |

---

## 1. Le projet

Fork personnel de **Haruneko** (successeur de HakuNeko) : application desktop de
scraping de mangas. **Web app** (TypeScript, Svelte + quelques composants Vue)
dans un shell **Electron** (Chromium 150, Node 26 local / 24 CI).

- **Repo** : [Endymi0n74/ChainsmokerNeko](https://github.com/Endymi0n74/ChainsmokerNeko)
- **Upstream** : `manga-download/haruneko`
- **Version courante** : **3.0.50** (6 décembre 2026), seule release et seul tag restants ; projet abouti, mis en pause. L'historique des versions antérieures reste dans le CHANGELOG et Git.
- **Release courante** : [ChainsmokerNeko 3.0.50](https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.50) — 8 artefacts (3 zips, 3 NSIS, AppImage, .deb), notes bilingues ; les releases antérieures ont été supprimées.

## 2. Chemins & remotes

- **Racine locale** : `D:\Codex\haruneko`
  - ⚠️ CWD outils = `D:\Codex` → tous les chemins prefixés `haruneko/`, commandes `cd haruneko`
- **Remotes** : `origin` = upstream, `fork` = Endymi0n74/ChainsmokerNeko
- `.tmp/` = gitignoré (sondes, builds de test, electron cache)

## 3. Architecture

```
web/src/engine/websites/*.ts     → connecteurs/scrapers (1 fichier/site)
web/src/engine/websites/_index.ts → registre PluginController
web/src/engine/platform/          → FetchWindowScript, ChallengeReload, AntiScrapingDetection
web/src/engine/providers/         → MangaPlugin, Chapter, BookmarkPlugin, etc.
app/electron/src/Main.ts          → main Electron (UA fix, serveur local port 64210)
app/electron/src/ipc/             → FetchProvider (cookies, sentinel, session), RemoteBrowserWindow
app/electron/scripts/             → deploy-app.mjs, bundle-app-{zip,nsis,appimage,deb}.mjs (Windows + Linux)
.github/workflows/push-ci.yml    → CI complète 5 jobs en cascade
```

### Scraping — points clés
→ Déplacé vers `LESSONS.md` (§ Plateforme & scraping).

### Connecteurs câblés

| Site | Fichier | Statut | Notes |
|------|---------|--------|-------|
| Comix | `Comix.ts` | ✅ validé 7 oct. | Client HTTP repéré **par forme** dans le chunk `env-` (l'export `x` n'est plus axios), images téléchargées en `no-referrer` (le CDN refuse tout `Referer` non vide) |
| MangaFire | `MangaFire.ts` | ✅ validé | API `vrf` + signature, UA fix |
| MangaDrama | `MangaDrama.ts` | ✅ validé | Paywall débloqué |
| CrunchyScan | `CrunchyScan.ts` | ✅ validé | DRM + cache par URL chapitre (fix fenêtres multiples) |
| MangaNova | `MangaNova.ts` | ✅ validé | Next.js RSC extraction, 93 pages fixture |
| JapScan | `JapScan.ts` | ✅ validé | Probe harvest volumes complets (204/204), poll delay 4s |
| ScanManga | `ScanManga.ts` | ✅ validé | Sentinel cookies + API bqj |
| PornComix | `PornComix.ts` | ✅ validé | e2e complet |
| MangaMoins | `MangaMoins.ts` | ✅ validé | @Common.ImageAjax |
| + 17 upstream | divers | non câblés | Domaines morts/bloqués (historique dans git) |

## 4. Connecteurs — détails techniques

→ Déplacé vers `LESSONS.md` (§ Sites — Comix, MangaFire, CrunchyScan, ScanManga, JapScan, MangaNova). Le tableau de câblage (statut par site) reste en §3.

## 5. Cloudflare — Architecture

→ Déplacé vers `LESSONS.md` (§ Cloudflare & challenges) : fix UA, shared session, classification `FetchProviderCommon.ts`, ChallengeReload, widgetGone/CDP cookie check.

## 5b. Export amélioré + Omnibus (31 août)
- Export/PDF/CBZ/omnibus + `CloudFlareRenewal` : `dff45a7a7` (feat(export)). Japon : puzzle/collecte v3.0.2 : `1dfea5555` ; timeouts 300s + pré-chauffage : `fd0f5608c`/`cf615186f` ; reader-first : `c3289d7fe`. Détails techniques : `LESSONS.md` §Exporters + §JapScan. Récapitulatif : §12.

## 6. Frontend — Fixes

### VirtualList Bookmarks (`MediaSelect.svelte`)
- Virtual scroll désactivé pour plugin Bookmarks (`VThreshold * 2` bypass)
- CSS `.no-scroll { overflow-y: visible; }` quand Bookmarks sélectionné
- Validé : 103+ bookmarks tous visibles sans scroll forcé ✅

## 7. CI/CD (`push-ci.yml`)

Pipeline **4 jobs en cascade** à chaque push non-docs (paths-ignore : `*.md`, `docs/**`, `MEMORY.md`) — en pratique sur `chainsmoker` (jamais de push direct sur `master`, upstream vierge) ; PRs via `pull-request-ci.yml`:

| Job | Runner | Contenu |
|-----|--------|---------|
| ci | ubuntu | typecheck web/electron/nw + eslint + svelte-check + vue-tsc + build web/electron |
| bundles-windows | ubuntu | zip x64 + NSIS (3 arches) via deploy-app.mjs |
| bundles-linux | ubuntu | AppImage + .deb x64 (snap skip si absent) |
| release | ubuntu | publie "ChainsmokerNeko <version>" avec les 8 artefacts (Windows + Linux) |

- **Cache**: `${{ runner.temp }}/electron-zips` (clé par OS + `package.json` hash)
- **Artefacts** : 3 zip Windows (x64/ia32/arm64), 3 NSIS (x64/ia32/arm64), AppImage, .deb — 8 fichiers (plus de DMG macOS depuis le retrait du job `bundles-macos`)
- **Release** : "ChainsmokerNeko <version>" (release nommée, pas nightly), `--latest=false`, `--generate-notes`
- **Déclenchement release** : push d'un tag `3.*` sur `chainsmoker` (condition `startsWith(github.ref, 'refs/tags/3.')`) — jamais sur `master` (pristine) ; la release prend le nom du tag poussé (`github.ref_name`)
- ⚠️ Pas d'unicode dans commentaires YAML GitHub
- ⚠️ Pas `${{ runner.* }}` dans bloc `env:` de job

### Local build
⚠️ Ordre fiable (AGENTS.md §6) : `vite build` (web) → `build-app.mjs` → `vite build` (main) → `vite build --config vite.preload.config.ts` (preload, config SÉPARÉE) → copier `web/build` → `build/web`.
```bash
# Web
cd haruneko/web && node ../node_modules/vite/bin/vite.js build
# App (purge build/, copie web/build + package.json)
cd haruneko/app/electron && node ./scripts/build-app.mjs
# Main
cd haruneko/app/electron && ../../node_modules/.bin/vite build
# Preload (config séparée — la compilation conjointe cassait)
cd haruneko/app/electron && ../../node_modules/.bin/vite build --config vite.preload.config.ts
# Copier le web build APRÈS (le build principal ne nettoie pas)
cp -r ../../web/build/. build/web/
# Bundle x64
cd haruneko/app/electron && node scripts/bundle-x64.mjs
# Full deploy (3 arches)
cd haruneko/app/electron && node scripts/deploy-app.mjs
```

⚠️ `makePortable()` supprimé — zips ne contiennent plus de `userdata/`.
⚠️ `npm run bundle` NE reconstruit PAS web (copie `web/build`) → `npm run build:web` d'abord, et vérifier le fix DANS les artefacts (AGENTS.md §6).

## 8. Tests

```bash
cd haruneko/web && node ../node_modules/typescript/bin/tsc --noEmit           # web
cd haruneko && node node_modules/typescript/bin/tsc --noEmit -p app/electron/tsconfig.json  # electron
cd haruneko/web && node ../node_modules/vitest/vitest.mjs run                  # unit (2153 passed, 6 sept 2026)
cd haruneko/web && npm run check:lint                                          # eslint (depuis web/, PAS --ext .ts,.svelte,.vue)
cd haruneko/web && node ../node_modules/svelte-check/bin/svelte-check
cd haruneko/web && node ../node_modules/vue-tsc/bin/vue-tsc --noEmit
```

### E2E (test/Puppeteer*)
- Commande (DEPUIS la racine `haruneko/`, PATH node exporté) : `node node_modules/vitest/vitest.mjs run --config test/vitest.websites.ts <Site>_e2e` — tuer electron.exe + port 5000 avant (AGENTS.md §7)
- `CloudflareList_e2e.ts`: listing mangafire ✅, comix ✅, mangadrama ✅, crunchyscan (skip si IP Cloudflare)
- `MangaNova_e2e.ts`: catalogue, fiche, chapitres, 93 pages, image
- `ScanManga_e2e.ts`: 5/5 vert (plugin, manga, chapitre 1-2s, page, blob 658k)
- **Convention anti-régression**: → voir `AGENTS.md` (§ Tests) — chaque changement vérifie les e2e existants AVANT déclaration terminé
- **CDP timeout 300s** (`PuppeteerFixture.ts`) pour listings longs (mangafire 70k+)

## 9. Conventions

→ **Règles durables déplacées vers `AGENTS.md`** (§ Conventions & process) : langue française, pas de `git add -A`, format de commit, pas de push sans demande, aucune suppression sans approbation, aucune régression, versioning 3 manifests + CHANGELOG, release « ChainsmokerNeko <version> », pas de userdata dans les bundles, rafraîchissement MEMORY.md ≥ 2×/heure.

## 10. Outils & environnement

- Electron 43.3.0 (Chromium 150), Node 26 local, CI Node 24
- `.npmrc`: `engine-strict=true`, `package-lock.json` committé (`npm ci` en CI)
- `app/electron/.tmp/` : supprimé lors de la clôture (builds de test, sondes, cache Electron).
- `app/electron/bundle/` : contenu supprimé lors de la clôture ; le dossier vide reste verrouillé par Windows ; les artefacts 3.0.50 sont sur GitHub.
- Env bundle : `MAKENSIS` (NSIS portable), `HAKUNEKO_ELECTRON_CACHE=D:\Codex\.electron-cache`
- ⚠️ Windows quirks: `//` au lieu de `/` pour paths Git Bash, `taskkill //F //IM` pour tuer l'app
- Lancement app : `node .tmp/launch-app.mjs` (détaché, profil `.user-data`, log `.tmp/electron-launch.log`)
- Sonde = `electron.exe app/electron/.tmp/xxx.cjs`, PID identifiable via `tasklist | grep electron`

## 11. Leçons techniques

→ Leçons CI/CD & bundling, Cloudflare, CrunchyScan, ScanManga déplacées vers **`LESSONS.md`**.
→ Pratiques agent/outils : voir **`AGENTS.md`** (§ Pratiques agent/outils).

## 12. Travaux récents (sept. 2026)

> Résumé des sessions du 1er → 4 sept. Détails techniques : `LESSONS.md`. Règles : `AGENTS.md`. Historique complet : git.

### Statut & points ouverts
- **v3.0.4** (5 sept.) : fusion upstream fork-first (`48cf9aebd`) + restructuration 2 branches (master vierge / `chainsmoker` produit) + suite de checks verte — voir la procédure de sync ci-dessous.
- **v3.0.3** (4 sept.) : bump 3 manifests + CHANGELOG, poussé sur `fork` → release CI « ChainsmokerNeko 3.0.3 » (10 artefacts). ⚠️ Bundle local `app/electron/bundle/` = ère v3.0.2 (hash MTN3PIJW) — les artefacts 3.0.3+ sont produits par la CI.
- **Validé utilisateur (6 sept.)** : JapScan v3.0.4 — chapitres téléchargés complets (puzzle au 1er lancement, Dreamland vol-24 = 204 pages, file non bloquée par les timeouts). Reste à confirmer au prochain volume : ligne log `[JapScan] … (probe: N, total: 204)` dans `.tmp/electron-launch.log`.
- **E2E** : ScanManga 5/5 + MangaNova 7/7 ✅ ; JapScan e2e 🚫 bloqué (Cloudflare interactif, profil temporaire sans `cf_clearance`) → validation runtime manuelle.
- **Vérification CDP automatisée abandonnée sur instruction** : la validation manuelle est la seule preuve acceptée.
- **Clôture (6 sept.)** : tout est validé ✅ — le projet est mis de côté (aucune tâche active prévue).

### JapScan — volumes complets via probe harvest
- **Reader-first** (`c3289d7fe`) : une seule fenêtre reader visible avec bootstrap DRM en preload ; fallback DRM séquentiel (`CreateImageLinks`).
- **Probe preload** : la construction des URLs CDN (burst unique ~700ms, déterministe, ordre d'affichage) n'est visible qu'en PRELOAD (`__jpUrlProbe`) — le reader ne monte que ~110-115 des ~204 pages (virtualisation). `finalize()` adopte `imgUrls` si ≥5 pages de plus que DOM + couvre le total annoncé + ancre d'ordre OK.
- **Résultat** : Dreamland vol-24 → `1.png..204.png` (204 fichiers) ; Saint Seiya Dark Wing vol-7 → 157/156. Filtres chrome + `_banner_`/`e44j82.jpg` ; N+1 stray supprimé (`c32e7b292`).
- **DRM payload** : `drmPages: 0` (12+ runs) — hook `String.prototype.replace` jamais déclenché ; non bloquant (test décisif `replaceProxyActive` : LESSONS.md §JapScan).
- **Diag** : `drm/dom/selector/probe` + `[JapScan] reader diag` + timings `puzzle/drain/walk/scroll` portés par l'objet résultat + console reader routée `[ReaderWindow]`.

### Timeouts de téléchargement (1 sept.)
- Stall 15s/page (`wait_with_timeout` + `STALL_TIMEOUT_MS`), watchdog `DownloadManager.Process()` (inactivité 15s → Abort → Failed, la file avance), `CHAPTER_UPDATE_TIMEOUT_MS = 300s`. Tests : 40/40 moteur, 2154/2154 web.

### Export & omnibus (31 août, `dff45a7a7`)
- PDF thèmes White/Sepia/Dark + double-page ; CBZ streaming image-par-image ; omnibus (Collection → 1 volume CBZ/EPUB/PDF). `CloudFlareRenewal.ts` : renouvellement périodique `cf_clearance` en arrière-plan. Détails : LESSONS.md §Exporters.

### Bundles & environnement Windows (2 sept.)
- Bundle multi-arch : 3 zips + 3 NSIS dans `app/electron/bundle/` ; NSIS portable via `MAKENSIS` ; cache Electron partagé `HAKUNEKO_ELECTRON_CACHE` ; ⚠️ `npm run bundle` ne reconstruit PAS web (AGENTS.md §6).
- PATH machine réparé (guillemets corrompus) via `.tmp/fix-machine-path.ps1` ; index git recréé (`git reset` après disparition de `.git/index`) ; commit `0ce03b955` (preload config + `.user-data` ignoré).

---

## 📋 Procédure de sync upstream (documentée le 2026-09-05)

### Structure des branches (restructuration du 2026-09-05)

- **`master` (local + fork) = upstream vierge** `manga-download/haruneko` — ZÉRO commit fork.
  Tracking : `origin/master`, `pull.ff only` configuré (jamais de merge auto sur master).
  Sync = `git checkout master && git pull` → fast-forward, zéro conflit possible.
- **`chainsmoker` (local + fork) = ligne produit v3** (356+ commits fork : releases 3.0.x, couche
  Cloudflare/électron, sites conservés, viewer perf…). Tracking : `fork/chainsmoker`.
- **Tags retirés le 2026-09-05** (nettoyage releases + tags, seul `3.0.4` reste) : les tags
  `3.0.0` … `3.0.3` (releases supprimées) et `archive/*` (snapshots des branches `upstream/*`
  des PRs fermées #1797 cloudflare, #1798 perf, #1804 crunchyscan, #1805 japscan, variante
  -local) n'existent plus sur le fork ; leurs SHA sont préservés dans `SYNC.md` §1.

### Politique de fusion fork-first (pour intégrer upstream dans chainsmoker)

Contexte : le fork et l'upstream ont divergé **architecturalement** (refactor IPC/FetchProvider
upstream incompatible avec la couche Cloudflare du fork ; l'upstream supprime des sites que le
fork maintient). Une fusion naïve casse le build. Politique appliquée lors du merge 7d94f3a14 :

1. `git checkout chainsmoker && git merge origin/master --no-commit --no-edit`
2. **Conflits de contenu → garder le fork** : `git checkout HEAD -- <fichier>` pour chaque
   fichier en conflit de la liste `git diff --name-only --diff-filter=U`.
3. **Modify/delete → trancher selon le sens** : fork a supprimé → `git rm -f` ; upstream a
   supprimé un fichier que le fork utilise → `git checkout HEAD -- <fichier> && git add`.
4. **Sous-système platform/IPC → fork integral** : si le merge casse les types
   (`FetchConcealed`, `InterProcessCommunication`), restaurer TOUTE la couche depuis HEAD :
   `git checkout HEAD -- web/src/engine/platform app/electron/src app/nw/src app/src/ipc
   app/electron/vite.config.ts` et supprimer les fichiers ajoutés par l'upstream non utilisés
   (ex: `FetchConcealedRequest.ts`, `InterProcessCommunicationChannels.ts`, `CookieHelper.ts`).
5. **Fichiers supprimés par upstream mais utilisés par le fork** → restaurer depuis HEAD
   (sites web, workflows). Comparer : `git ls-tree -r --name-only HEAD` vs l'index du merge.
6. **i18n : ne JAMAIS éditer les 13 locales Crowdin** (ar_SA, de_DE, es_ES, fil_PH, fr_FR,
   hi_IN, id_ID, ja_JP, pt_PT, th_TH, tr_TR, zh_CN, zu_ZA) — `check:rules` compare au master
   upstream et refuse toute modification. Les clés fork-specific vont UNIQUEMENT dans `en_US.ts`
   (seule locale exemptée). Les autres langues afficheront la clé brute jusqu'à traduction.
7. **Valider** : `tsc --noEmit` dans web, app/electron, app/nw (binaire : `node_modules/.bin/tsc`
   à la racine) puis `npm run check --workspaces` (versions, eslint, svelte-check, vue-tsc,
   coding-rules).
8. Commiter le merge, pousser sur `fork/chainsmoker` — JAMAIS sur master.

### Leçons du merge 7d94f3a14

- `-X ours` ne suffit pas : l'upstream injecte quand même ses hunks non-conflictuels dans les
  fichiers semi-modifiés → restaurer explicitement depuis HEAD les fichiers qui doivent rester
  100% fork (vérifier avec `git rev-parse HEAD:<fichier>` vs `:0:<fichier>`).
- 44 fichiers en conflit + 37 fichiers platform/IPC différents + 31 fichiers restaurés :
  s'attendre à ce volume à chaque sync, la divergence est structurelle.
- `check:rules` crée une branche temporaire `master-local` depuis l'URL upstream en dur —
  échoue si pas d'accès réseau à github.com.
- Les settings du viewer fork (ex: `ViewerPreloadNextItem`) doivent être déclarés dans
  `stores/Settings.svelte.ts` (enum Key + Initialize + SettingStore) ET dans `en_US.ts`, sinon
  svelte-check échoue sur ImageViewer/Settings.svelte.

### Addendum 23 sept. — v3.0.5, dead-code, CI

- **Sync amont + release 3.0.5** (`2b408c48e`, `a129ea9c6`) : 91 commits upstream, dead-code knip (`+5 -376`), tag + release `3.0.5` (zip win32-x64 buildé localement, JapScan 0 touch).
- **Push CI rouge → vert** (`86511e874`, `0206d27a3`, `d856bc03e`, `138f1cd33`, run `35842839549` SUCCESS 12m11s le 23 sept.) : (1) le merge avait committé 84 marqueurs `<<<<<<<` dans `package-lock.json` → `npm ci` EUSAGE ; (2) postinstall `nw@0.116.0-sdk` (`yauzl-promise`/`@node-rs/crc32` natif) crashait sur ubuntu — fausses pistes `--ignore-scripts` (cassait le `prepare` de `websocket-rpc`) et Node 24 latest (npm ignore `allowScripts`) ; vraie cause : lock régénéré sous Windows sans les variantes Linux/macOS → `npm update @node-rs/crc32` (1.10.6→1.10.8, 13 plateformes enregistrées). Leçon : régénérer un lock multi-plateforme se vérifie par audit des `optionalDependencies`, pas au jugé.
- **Jobs nettoyés** : `Continuous Deployment` déjà supprimé d'upstream (plus de fichier sur master) ; `Website Status/Metrics` désactivé via API le 23 sept. (schedule rouge 2×/sem., bug npm `edgesOut` sur master sans lockfile — irréparable sans toucher master pristine). Restent actifs : `Push (CI)`, `Pull Request (CI)`.
- **Clé `CatharsisWorld.ts:91` (alerte secret GitHub)** : clé API publique du site héritée d'upstream (`cd4a4e19c`), pas un credential privé — alerte à dismiss en faux positif, rien à purger.

---

## Addendum 27 sept. — CrunchyScan : boucle Cloudflare (flash + timeouts en série)

**Symptôme remonté (release 3.0.5 installée)** : la fenêtre challenge Cloudflare « clignote » et les tentatives s'enchaînent en timeouts (~150 s).

1. **Flash = baseline `cf_clearance` manquante** (`web/src/engine/platform/FetchProviderCommon.ts`) : le poller comparait le cookie à `budget.lastReloadedClearance = ''`, donc l'ancien cookie **persisté** passait pour « frais » dès le 1er check (~5 s) → `window.location.reload()` → le Turnstile repartait de zéro, l'utilisateur ne pouvait plus valider → timeout. Fix : nouvelle `ReadClearance()` (CDP) dont la baseline est **re-lue à chaque `DOMReady`**, reload uniquement si la valeur a changé depuis cette baseline (= clearance émise par ce document). Budget toujours 1 pour CrunchyScan. Historique : `6b0b3a531` avait restreint le reload au mode `Automatic`, `851d04f36` l'avait annulé le soir même — la baseline traite la cause racine (détail dans `LESSONS.md`).
2. **Série de timeouts = une fenêtre DRM par chapitre** (`web/src/engine/websites/CrunchyScan.ts`) : `CrunchyScan.DRM.CreateImageLinks` ouvre une fenêtre par chapitre, sans garde → N × 150 s. Fix : drapeau `challengeSuspected` posé à l'échec + probe **sans fenêtre** avant toute nouvelle ouverture (403/503, header `CF-Mitigated`, `<title>` interstitiel « Just a moment / Un instant ») : toujours challengé → `Exception(FetchProvider_Fetch_CloudFlareChallenge)` immédiate (message localisé existant) ; session réchauffée (lien URL du plugin = `window.open`, ou import `cf_clearance` en Settings) → la porte se rouvre d'elle-même. `initializePromise` n'est plus cachée en échec (retry possible après réchauffage).

**Validations** : `tsc --noEmit` web ✅ + electron ✅ · `eslint .` ✅ · vitest **2164 passed** ✅ · **`CloudflareList_e2e` 5 passed / 1 skipped** ✅ (mangafire + comix + mangadrama : couvre le code plateforme partagé, rejoué 2× dont 1× après le garde timeout CDP 5 s) · `CrunchyScan_e2e` : 9/10 échecs avec le fix contre **10/10 sur HEAD propre** → échec antérieur, environnemental (IP marquée par Cloudflare, cas déjà `it.skip` dans `CloudflareList_e2e`) — **aucune régression**.
⚠️ `web/build` reconstruit (nécessaire pour tout e2e) ; fichiers **non committés** : `FetchProviderCommon.ts`, `CrunchyScan.ts`, `LESSONS.md`, `CLOUDFLARE.md`, `MEMORY.md`.

---

## Addendum 27 sept. (2) — JapScan : boucle Cloudflare (puzzle trop souvent + fenêtre qui tourne)

**Symptômes remontés** : « puzzle à résoudre trop souvent » et « fenêtre cloudflare qui tourne en boucle quand on valide ». **Deux causes complémentaires — aucun des deux correctifs ne suffit seul** :

1. **Détection du puzzle par existence au lieu de visibilité** (`web/src/engine/websites/JapScan.ts`) : `!!document.querySelector('#jc-overlay')` alors que le nœud **persiste dans le DOM après résolution** (masqué en CSS — déjà documenté en 3.0.3 pour la *collecte*, mais la **classification** n'avait jamais été alignée). `CheckAntiScrapingDetection` ne retournait donc jamais `None` → dans `PollForChallengeResolution`, `cleared = widgetGone || (isChallenge !== true && antiScraping === None)` restait faux (et `widgetGone` est de toute façon forcé à `false` sur `japscan.`) → **40 tentatives puis timeout de 150 s** → le connecteur rouvre une fenêtre → boucle visible. Fix : trancher sur la **visibilité** (`display`/`visibility`/`opacity`/`offsetHeight`), exactement `isBlocked()` de `JapScan.Extract.ts` ; l'annonce pré-rendu `window.__captcha.needed` reste couverte car le n'existe pas encore à ce stade. Script exporté en `JAPSCAN_CHALLENGE_DETECTION_SCRIPT` pour être testable.
2. **`cf_clearance` persisté pris pour « frais »** (`web/src/engine/platform/FetchProviderCommon.ts`, `PollForChallengeResolution`) : `let lastClearance = ''` → la **première** lecture CDP (~4 s) faisait passer l'ancien cookie pour une clearance fraîche → `cleared = true` → `runScript()` **pendant la validation**, fenêtre détruite, extraction sur page verrouillée (peu de pages) → `ShouldCompleteWithDRM` → fenêtre DRM suivante → un nouveau challenge. **Même cause racine que le fix CrunchyScan du 27 sept** (§ addendum précédent), juste une autre occurrence. Fix : baseline = valeur lue au **`DOMReady`** (même `clearanceBaseline` que `ReloadStalledCloudFlareChallenge`), plus un fallback « première lecture réussie » si cette lecture a échoué ; seuls un **changement réel** ou une clearance **émise après** la baseline terminent le poller. Logique extraite en `NormalizeClearance()` / `NextClearanceState()` (pures, exportées, testées).
3. **`win.Show()` perdu en mode Automatic** (régression `1dfea5555` du 1er sept., qui avait écrasé `1bb8d2fc1` du 28 août) : la branche Automatic n'affichait la fenêtre que pour les sites opt-in « stalled reload ». `LESSONS.md` pourtant explicite : « JapScan et CrunchyScan ont besoin de cette fenêtre » → sans affichage, le challenge tourne en arrière-plan, ne se résout jamais → timeout → re-ouverture. Désormais **tous** les sites fork-handled affichent la fenêtre avant le poller.

**Retour utilisateur intermédiaire** : « clairement bien mieux » (boucle Cloudflare réglée) **mais « toujours les 4 vignettes parasites sur les chapitres »** → 4ᵉ correctif, 4ᵉ cause distincte :

4. **Vignettes parasites = images de chrome du lecteur remontées comme des pages** (`web/src/engine/websites/JapScan.Extract.ts`, `finalize()`) : sur `one-piece/1194`, le log montrait `-> 17 pages (dom: 17, total: 13)` et la diag `probeHarvest.domFirst` = `www.japscan.foo/images/top-banner-728x90.png`, `.../images/donate.png`, `.../imgs/japys/image-1.jpg` — soit **exactement les 4 pages en trop**, et l'image de pub visible dans le viewer est une créa `japys` servie depuis l'hôte du site (elle passe donc le test CDN « hôte JapScan + extension d'image »). Le filtre anti-chrome existait **uniquement à l'intérieur de la branche `adoptProbe`** (refusée ici : probe 14 < dom 17+5) → les trois autres branches (`drm`, DOM simple) renvoyaient la liste brute. Fix : fonction pure exportée **`FilterSiteChrome(links, documentHost)`**, appliquée **une fois** à `domLinks` avant toutes les branches (marqueurs `_banner_`/`/e44j82.jpg` · hôte du document/`www.`/apex hors arbre `/manga/` · répertoires d'assets statiques · noms de chrome sur tout autre hôte ; `/manga/` sur l'hôte du document conservé → un futur proxy same-origin ne peut pas vider le résultat) + trace mesurable : `chrome: N` dans le log et `chromeDropped` dans la diag. `domFirst` affiche désormais le chrome brut (avant filtrage) et `filteredLen` la longueur retenue.

**Retour utilisateur suivant** : « ça fonctionne » (le chapitre se lance bien) **mais « je dois relancer 2-3 fois sur certains gros chapitres en attendant un timeout jusqu'à ce qu'il charge les 200+ pages »** → 5ᵉ et 6ᵉ correctifs, plus les sondes demandées :

5. **La 4ᵉ vignette = une URL fetchée par le site mais jamais affectée à un `<img>`** : la nouvelle sonde montrait `dom: 17 → chrome: 3 → 14 livrées contre total: 13`, overlap probe/DOM **0,929** → une seule URL DOM absente de `imgUrls`, alors que cette liste contenait *exactement* `total` entrées. C'est la même URL que celle qui provoque l'erreur CORS du log (`…z937z31.jpg`) : le script du site la fetch, n'affecte jamais d'`<img>`, donc le lecteur ne l'affiche pas — mais elle entre dans `seen` via le resource timing et aucune règle hôte/chemin ne peut la distinguer d'une vraie page. Fix : `adoptProbe` accepte désormais aussi le cas **« le probe couvre le total annoncé »** (au-delà de l'ancien « probe ≥ DOM+5 »), ce qui donne exactement `total` pages dans l'ordre du site, plafonnées à `total`.
6. **Les conditions d'arrêt lisaient un ensemble que `finalize()` filtre ensuite** : `seen.size >= total` dans le **drain**, dans la **marche du sélecteur** et dans le **scroll** — alors que `seen` contient aussi les 3-4 entrées de chrome que `FilterSiteChrome` retirera. Arrêt N URLs trop tôt → `links.length = total - N` → `IsIncompleteReaderResult` → fenêtre DRM de secours / échec, d'où les relances. **C'est une régression du correctif 4** (avant, le chrome comptait comme page et le total tombait juste par accident). Fix : `contentSize()`, qui applique exactement la même filtration que `finalize()` (avec repli sur `seen.size` si le filtre lève).
7. **Garde-fous** : `filterSiteChrome` enveloppée d'un `try/catch` (une erreur de filtre ne doit jamais coûter tout le chapitre) et `clearTimeout(hardTimer)` en tête de `finalize()` (sinon le timer de 240 s ré-exécutait `finalize()` après un finalize normal et écrasait la phase rapportée).
8. **Sondes ajoutées à la demande** : `probeMiss` (URLs DOM absentes de `imgUrls`, c'est-à-dire les candidates qui ne sont pas des pages) et l'objet `budget` — phase active, `DEADLINE` si le timer dur a gagné, `drainExit` (`total`/`stall`/`budget`/`drm`), `walkUrls`, budget restant au démarrage de la marche (`walkRemainMs`) et `walkStop` (`timeout`/`complete`/`blocked`/`drm`/`no-urls`) — avec une ligne de log dédiée `[JapScan] … budget:`. Le script d'injection est désormais exporté **`BuildReaderScript(eventName)`** pour qu'un test le parse : son corps est un template literal que `tsc` ne type-check pas, et **un backtick dans un commentaire le ferme prématurément** — cette 3ᵉ occurrence du piège a été commise… pendant l'écriture de ces correctifs, et n'aurait été visible qu'à l'injection en production.

**Validations** : `npm run check` ✅ (tsc web + electron, eslint, `check:rules`, svelte-check 0/0, vue-tsc) · vitest **2185 passed** (+21 au total : 9 `FetchProviderCommon_test`, 4 `JapScan_test` détection, 6 `FilterSiteChrome`, 2 garde `BuildReaderScript`) ✅ · `check:versions` 3.0.7 ✅ · `npm run bundle:x64` ✅ → `app/electron/bundle/hakuneko-electron-v3.0.7-win32-x64.zip` (139 MiB, 104 fichiers), code nouveau vérifié présent dans `build/web/MUJMZ7LB/HakuNeko.js` · app relancée **pid 44144** (log `.tmp/electron-launch.log`, rotation faite). `CloudflareList_e2e` 5 passed / 1 skipped · `JapScan_e2e` 15 failed **= 15 failed sur HEAD propre** → échec antérieur/environnemental (IP marquée par Cloudflare) — **aucune régression**. ⚠️ Validation live **impossible depuis l'environnement** : IP marquée → le puzzle, les vignettes, le budget et les logs `[KUMO]`/`[JapScan]` ne peuvent être observés qu'en local par l'utilisateur (le test de syntaxe du script d'injection, lui, tourne dans la CI).

✅ Version **3.0.7 poussée et validée** : commit `b448bd64c` (19 fichiers, +981/−130), branche `fork/chainsmoker` + tag `3.0.7` léger, **CI verte** sur les deux runs, release **Latest** avec 10 artefacts ; arbre local **propre** (local == remote).

---

## Addendum 28 sept. — JapScan : le déficit venait du site, et nos conditions d'arrêt ne le voyaient pas

**Retour utilisateur** : « à nouveau le téléchargement de dreamland tome 24 a fonctionné après 2 timeout ». Recoupement des 3 `reader diag` du log `.tmp/electron-launch.log` (11:59:05 OK 204 p., 12:04:42 ECHEC 106 p., 12:10:04 OK 204 p.) :

- Tentative ratée : `probeLen=167 / total=204`, `domLen=109 -> filteredLen=106`, `overlap=0.991`, `anchorIdx=0`, `adopt=false`, `drain: 24.1s drainExit=stall`, `budget.walkRemainMs=215867` (215 s de budget inexploité).
- Côté site : `fetch:200=170` + **`fetch:404=2`** (les deux réussites : `fetch:200=205`, zéro 404), `imgSrc=167`, `firstMs=3500`, **`lastMs=33392`** contre 16 728 ms et 4 818 ms. Le site était ralenti (challenge interactif de 12:04:03) et s'est arrêté **de lui-même** à 167.
- Chronologie : dernière affectation d'<img> à 33,4 s après l'ouverture = **au moment exact** où le drain cédait sur `stall` (12:04:12 + 24,1 s = 12:04:36), soit 5,6 s avant `finalize()` (12:04:42). Les 37 URLs manquantes n'existent nulle part côté hôte.

**Deux défauts distincts, aucun ne suffisant seul :**

9. **Le stall ne voyait pas la construction du site** : `contentSize()` (fix du 27 sept.) ne mesure que le DOM, qui plafonne à ~110 montages sur un volume alors que le lecteur continue d'affecter les URLs des pages annoncées. Fix : `progressSize()` = `max(contentSize(), probeSize())` tant que `0 < probe < total`, appliqué au drain (`grown`) et au scroll (`currentCount` + condition de sortie) ; **dès que le probe couvre le total il cesse de piloter l'attente**, donc `progressSize()` retombe sur `contentSize()` et le chemin normal garde exactement son ancien rythme (les réussites ont un probe déjà complet avant le drain). `probeSize()` applique les mêmes marqueurs que `finalize()` (`_banner_`, `/e44j82.jpg`) ; `imgUrls` étant plafonné à 300 dans le rapport, aucune boucle d'attente infinie possible. Sonde `budget.probeAtDrain`.
10. **Un probe partiel était jeté au profit du seul DOM** : `adoptProbe` exigeait `probePages.length >= total`, donc les 167 URLs déjà construites étaient abandonnées pour 106 liens DOM — la moitié du chapitre. Décision sortie dans **`ProbeAdoption(probeLen, domLen, total, anchor, overlap)`** (pure, exportée, testée, sérialisée dans le script via `.toString()`) avec une 3e voie `partial` = `!coversTotal && total && dominates && overlap >= 0.9 && probeLen >= Math.ceil(total * 0.7)` ; cas réel : `ProbeAdoption(167, 106, 204, 0, 0.991).adopt === true` alors que `ProbeAdoption(130, 106, 204, 0, 0.991).adopt === false`. Le résultat reste incomplet (la fenêtre DRM de secours reste tentée), mais l'hôte reçoit la liste longue au lieu de la liste courte. Diag : `adopt: "partial"`.

**Piège reproduit puis corrigé** : en sortant la décision de `finalize()`, le bloc de déclarations du probe a été **dupliqué** (deux `const probe` / `const probePages` au même scope) — détecté à la relecture avant même `tsc`. Toute extraction de code depuis l'intérieur du template literal doit revérifier qu'aucune déclaration n'a été recopiée.

**Hors de portée (confirmé)** : `walkUrls=0` en permanence — `ReadPageSelectorURLs` ne renvoie rien (options = numéros nus) et la synthèse de templates (`base+n/`, `page/n/`, `?page=n`, `?p=n`) ne trouve aucune image fraîche dans le HTML brut, le lecteur construisant ses images en JS. Sur ce volume, c'est le site qui décide de la complétude : on ne peut que mieux récupérer ce qu'il a construit.

**Les « 2 timeout » restent non attribuables depuis l'environnement** : `grep Chapter update` / `Page fetch` / `timed out after` = 0 occurrence dans le renderer — `DownloadTask` ne `console.log` jamais ses erreurs, elles vont dans `this.errors` (statut UI uniquement). Intervalles entre tentatives : 4 min 58 s et 4 min 53 s, proches de `CHAPTER_UPDATE_TIMEOUT_MS` (300 s) alors que `Media.Update()` était rendu bien avant, et aucun mécanisme de relance automatique n'existe dans `web/src/engine`. **Question à poser à l'utilisateur : le texte exact des 2 messages.**

**Validations** : `npm run check` OK (tsc web + electron, eslint, `check:rules`, svelte-check 0/0, vue-tsc) · vitest **2195 passed** (+10 : 2 garde `BuildReaderScript` supplémentaires + 8 `ProbeAdoption`) · `check:versions` 3.0.7 OK · `node .tmp/check-script-syntax.mjs` -> `SCRIPT_SYNTAX_OK chars=50656 lines=820` OK · `npm run bundle:x64` OK -> `app/electron/bundle/hakuneko-electron-v3.0.7-win32-x64.zip` (139 MiB, 104 fichiers), nouveau hash **MUKRJWB1** (l'ancien MUJMZ7LB n'est plus dans `web/build`), code neuf vérifié dans `HakuNeko.js` (`probe@drain`, `ProbeAdoption`, `progressSize`, `partial`) -> app relancée **pid 20180**, log `.tmp/electron-launch.log` remis à zéro.

-> **Arbre non committé** ; commit/push/tag 3.0.7 uniquement après « ok on envoi ».


---

## Addendum 28 sept. (soir) - Le téléchargement s'annulait lui-même : deux bornes contradictoires

**Symptôme restant après les fixes d'extraction** : « le chapitre s'affiche dans le viewer, je résous le puzzle, le téléchargement timeout ; je reclic sur télécharger, nouveau puzzle, cette fois il se télécharge. »

**Instrumentation (fix J)** - deux logs ajoutés, **zéro** changement de comportement :
- `PollForChallengeResolution` logue **à chaque tour** : `[KUMO] poll#N cf=… widget=… site=… clr=… cleared=…`
- `DownloadTask` logue ses erreurs au `finally` : `[DownloadTask] <titre>: N error(s) -> …`

**Ce que le log a montré (Volume 24, 08:19-08:20, session pid 6708)** :
```
08:19:12  poll#1 cf=false widget=false site=Interactive clr=changed cleared=true
08:20:02  [JapScan] volume-24 -> 204 pages (total: 204, drain 39.3s)   <- extraction REUSSIE
08:20:02  [DownloadTask] Volume 24: 204 error(s) -> null | null | null
```
- Le poller **ne bloque pas** (résolu au 1er tour) : l'hypothèse du matin (« PollForChallengeResolution ne conclut jamais ») ne concernait que le cycle de 07:14, pas celui-ci.
- **204 erreurs en 17 ms** = impossible pour du vrai réseau -> signal déjà annulé.
- Message `null` = `new DOMException(null, 'AbortError')` dans `DeferredTask.RejectWhenAborted` : WebIDL convertit `null` en la chaine `"null"`.

**Cause racine** : `DownloadManager.RunWithStallGuard` (commit `cf615186f`, 2 sept.) annule toute tâche dont le progress n'a pas bougé depuis `PROCESS_STALL_TIMEOUT_MS = 20_000`. Or pendant `Media.Update()` **aucun** progress n'est produit - et c'est normal (fenêtre de lecteur visible, résolution du puzzle par l'utilisateur, lazy-load des URLs). Abort a ~20 s alors que le `WithTimeout(CHAPTER_UPDATE_TIMEOUT_MS = 300_000)` du **meme** commit continue en arriere-plan -> `Chapter update ... timed out after 300000ms` alors que l'extraction finit par rendre 204/204 ; les pages lancees ensuite recoivent un signal deja annule, echouent toutes, `errors` non vide -> `Media.Store()` **jamais** appele -> rien n'ecrit sur le disque. Le reclic reussit parce que le puzzle est deja resolu et qu'`Update()` passe sous 20 s. Le poller survit a l'abort et n'est tue qu'a la destruction de la fenetre (`Failed to find window with id 25`, 12 min 32 s apres son demarrage) - d'ou l'illusion d'un poller bloque.

**Fix K** : decision sortie dans la fonction pure exportee `StallTimeoutFor(status, progress)` - `Downloading` avec progress <= 0 (phase de resolution) -> `CHAPTER_UPDATE_TIMEOUT_MS + 30_000` ; sinon 20 s (download avec au moins une page, ou `Processing`). **Fix L** : `new DOMException('Aborted', 'AbortError')`.

**Lecons** (detail dans `LESSONS.md`, section Plateforme) : un garde-fou doit savoir **quelle phase** il surveille (« pas de progress » n'est un stall que depuis que le progress aurait du commencer) ; deux bornes posees ensemble doivent etre ordonnees (300 s sous 20 s ne sert jamais) ; une tâche dont les erreurs ne sont jamais journalisees est indiagnosticable - les deux logs ont rendu ce diagnostic possible en une session au lieu de trois.

**Validations** : `npm run check` OK (tsc x2, eslint, check:rules, svelte-check 0/0, vue-tsc) -> vitest **2199 passed** (+4 `StallTimeoutFor` + 2 assertions `message === 'Aborted'`) -> `npm run bundle:x64` OK -> `app/electron/bundle/hakuneko-electron-v3.0.7-win32-x64.zip` (139 MiB, 104 fichiers), nouveau hash **MUKWFCXB** ; code verifie dans le build (`StallTimeoutFor` dans `HakuNeko.js` = `t===Downloading&&r<=0?WA:UA` avec `WA = CHAPTER_UPDATE_TIMEOUT_MS+3e4` ; `new DOMException('Aborted','AbortError')` dans `InterProcessCommunication.js`) -> app relancee **pid 74708**.

**Validé par l'utilisateur le 28 sept.** : volume-24 (204 pages) télécharge **du premier coup**, sans reclic — extraction 204/204, drain 4.1 s (vs 39,3 s avant), **0** erreur de tâche, **0** timeout 300 s, **0** `stopping poller` anormal (session pid 74708, `MUKWFCXB`, 09:14:05). Le `[DownloadTask] N error(s)` n'est émis que si `errors.length > 0` : son absence = `Status.Completed` = `Media.Store()` appelé.

---

## Addendum 29 sept. — v3.0.8 : connecteur KomaScans, intitulés localisés, limite des locales non-en

**Release** : bump 3 manifests + `app/electron/build/package.json` + CHANGELOG FR/EN (`07941b5bc`, lockfile racine intact) → push `fork/chainsmoker` → tag léger `3.0.8` (`100742064`) → CI `36424601913` **verte en 11 min 07 s** (5 jobs : typecheck/build, Linux, macOS, Windows, publish) → release **[ChainsmokerNeko 3.0.8](https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.8)** avec les 10 artefacts et des notes FR (écrites après publication via `gh release edit --notes-file`). Run de branche `36424578657` également vert. `origin` et `master` **jamais touchés**.

**KomaScans** (`2c0d2c48b`, 5 fichiers, +485) :
- **Catalogue** : `sitemap.xml` → `series-0.xml` (8 181 séries en) + `series-{locale}-0.xml` (19 fr, 22 par autre locale) ; titres reconstitués depuis les slugs (`SeriesTitleFromSlug`, ~90 % de fidélité), **tri alphabétique** fait par le connecteur (l'UI ne trie pas), tag de langue par locale + `Tags.Language.Multilingual` au constructeur.
- **Chapitres** : mode **hybride** — la page série n'hydrate que 50 chapitres ; si `firstChapter` est absent de cette liste (série tronquée) → scan des sitemaps `chapters-N.xml` (en) / `chapters-{locale}-N.xml` (autres), **par lots de 4 requêtes** (mémoire bornée, ~45 s sur Nano Machine 331/331) ; ordre **décroissant** (convention moteur), **pas de `publishedAt`** (`lastmod` = date d'import, pas de publication).
- **Pages** : payload RSC `pages[]` trié par `position` (le HTML ne contient que les lecteurs vidéo), `@ImageAjax(true)`, `Initialize()` no-op (API JSON publique, aucune fenêtre navigateur), `ValidateMangaURL` accepte `/series/` **et** `/read/` (résolu vers `/series/`).
- ⚠️ **`scripts/website-index.mjs` inutilisable** : régénère un `_index.ts` invalide (exports `registry`/`MangaDramaChapter`, doublon `MyAnimeListManga`, BOM retirée) → ligne insérée **à la main** avant `KomBatch`.

**Intitulés localisés + limite de contenu (décisions utilisateur)** :
- Le site stocke `title` en anglais pour **toutes** les locales ; la localisation n'existe que dans son HTML rendu (« Chapitre 1 VF », « Capítulo 1 en español », et **« Chapter 1 »** pour de/id/pt/ar/tr). → fonction pure exportée **`LocalizeChapterWord(title, locale)`** : `fr → Chapitre`, `es → Capítulo`, **les 5 autres locales restent `Chapter`** (choix explicite : *reproduire le site*, jamais diverger de la source), idempotente, sans effet sur `Start Reading` / `107: Special Forces <4>`.
- **Limite connue** : `pages[].url` est le **même fichier** que l'anglais (`sameUrl: true`, 622 704 o en webp pour GEED ch.1 ; `translationOverlay: null` côté `en` = le fichier EST le chapitre anglais fini). La traduction = `translationOverlay.cleanLayerUrl` (PNG de patch, 45 Ko) + `translation.regions[]` (texte + boîtes + polices), **dessinée en SVG dans le navigateur** par `PageTranslationOverlay` (`<text>`/`<tspan textLength>`, fitting `runtimeFit`). **Aucun composite serveur** : API limitées à `audience`/`views`/`progress`/`comments`, `renderKind: null`, aucun export cbz/zip → HakuNeko ne télécharge que l'octet de `page.url` : **contenu anglais** pour fr/es/de/id/pt/ar/tr, seuls les intitulés sont localisés. Composition via `FetchImage` surchargée = refaire le fitting de texte du site → écartée pour 3.0.8, éventuellement 3.0.9.

**Validations** : `npm run check` **0 erreur / 0 avertissement** · vitest **2232 passed** (+5 `LocalizeChapterWord`) · `KomaScans_e2e` **5/5** (nano-machine, 44,6 s ; titre `Chapter 1 - Start Reading` en `en` inchangé) · `npm run bundle:x64` local ✓ (komascans présent dans le JS buildé) · **validation utilisateur** : « bookmarks ok / affichage viewer ok / téléchargement ok » (recherche « isekai » → 96/8332 titres).

---

## Addendum 29 sept. — v3.0.9 : composition des overlays traduits + drapeaux de langue

**Statut** : **poussé et publié en 3.0.9** (29/09 — commits `8d93aacab` feat + `5bf347a25` release, tag `3.0.9` → CI release verte, artefacts `ChainsmokerNeko-v3.0.9-*`). Validation : `npm run check` **0 erreur / 0 avertissement** · vitest **2285 passed / 37 fichiers** (+9 `GetMangaTags`, +2 `MangaPlugin_test`, +12 invariant i18n) · `bundle:x64` ✓ (zip 145 519 661 o, 29/09 10:57).

**1. Composition des overlays traduits (décision utilisateur : version test en 3.0.9)** — image réellement traduite pour fr/es au lieu de l'image anglaise :
- Transport : `translationOverlay` via `Page.Parameters` ; décorateur `@Common.ImageAjax` **supprimé** ; `FetchImage` **surchargé** : image de base via `Common.FetchImageAjax.call(this, page, priority, signal, true)` puis composition — **tout échec retombe sur l'image de base** (jamais de tâche en erreur, priorité/signal conservés).
- Rendu : canvas 2D `fillText` (pas de SVG), sortie `canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })`. Tout le code reste dans `KomaScans.ts` ; exports publics pour tests : `ComposeTranslatedPage`, `PrepareOverlayTextLayout`, `ParseOverlayFontStacks`.
- **CORS = non-sujet** : le fetch Electron passe par IPC/processus principal (en-têtes `Referer`/`Origin` reformulés via `X-FetchAPI-`) ; `FontFace(arrayBuffer)` ne fait aucune requête réseau.

**2. Trois bugs réels trouvés/corrigés par la validation visuelle** (harnais) :
- La réécriture `url("…")` laissait les guillemets dans l'URL de police → `new Request('"https://…"')` échouait → **aucune police ne se chargeait** (rendu Arial au lieu de Comic Relief) ;
- propriétés CSS personnalisées contenant `_` (`__font`) non reconnues : regex `[a-z0-9-]+` → `[\w-]+` ;
- course entre pages parallèles sur le chargement des polices : `Map<string, Promise<void>>` partagé + garde `if (!keys.size)`.

**3. Harnais de validation** : bundle du code **réel** via **rolldown** (esbuild/rollup absents du dépôt) avec stubs des imports applicatifs, données réelles du site injectées, servi sur `http://127.0.0.1:8137/harness.html` (serveur encore actif). Résultat GEED ch.1 FR : **7 régions composées** (722 316 o webp, ~700 ms), Comic Relief + Koma Patrick Hand SC (9 faces), nettoyage anglais propre, 2 appels concurrents → sorties identiques, polices chargées une fois.

**4. Drapeaux de langue dans la liste (question utilisateur : « comment je différencie les entrées identiques ? »)** :
- `web/src/frontend/classic/lib/flags.ts` (nouveau) : `ExtractUnicodeFlagFromTags` avec regex `^[\p{RI}\p{Extended_Pictographic}\uFE0F]+` (corrige le « 🌐 M » qu'aurait produit `slice(0,4)`) ; affiché devant le titre dans `Media.svelte` (liste des séries), helper partagé réutilisé par `MediaItem.svelte` (suppression du code dupliqué).
- **Bug racine identifié** : au démarrage, `MangaPlugin.Prepare()` recrée les Manga **depuis le cache local** via `CreateEntry(id, title)` → **sans tag de langue** → aucun drapeau jusqu'au 🔄 (qui appelle `FetchMangas()` et remplace la liste). Symptôme constaté par l'utilisateur : « pas de drapeau » sur le build du matin.
- **Correctif additif** (format de cache inchangé) : hook `MangaScraper.GetMangaTags(identifier)` (défaut `[]` → **zéro impact sur les ~900 autres connecteurs**), `MangaPlugin.CreateEntry` propage `...scraper.GetMangaTags(identifier)`, KomaScans surcharge → `[MapLanguageTag(identifier)]`.

**5. Validations** : `check` 0/0 · vitest **2285 passed** · **validation utilisateur en réel** : drapeaux 🇬🇧🇫🇷🇪🇸🇮🇩🇩🇪🇵🇹🇸🇦🇹🇷 affichés **au démarrage, sans refresh** (« parfait ») ; composition embarquée dans le zip 10:57 **et dans la release 3.0.9** (téléchargement FR en réel : toujours à confirmer par l'utilisateur, l'ordre de pousser ayant été donné malgré tout).

---

## Addendum 29 sept. — v3.0.9 publiée : identité « ChainsmokerNeko » + fix auto-update

**Statut** : release **poussée et publiée à la demande de l'utilisateur** — commits `9d6409a23` (rebrand, 18 fichiers) + `5bf347a25` (bump 3.0.9, 6 fichiers), tag léger `3.0.9` → `push-ci.yml` a publié « **ChainsmokerNeko 3.0.9** » (10 artefacts, 29/09 10:06 Z) ; run branche **et** run tag verts ; push uniquement sur `fork/chainsmoker`, `origin`/`master` intacts.

**1. Renommage sans toucher aux locales Crowdin** : `ApplyBrandName()` dans `web/src/i18n/Localization.ts` applique `/\bHakuNeko\b|هاكونيكو/gi → ChainsmokerNeko` **une fois au bind** dans `CreateLocale()` (invariant + variant) — les 13 locales restent intactes (règle Crowdin préservée), la translittération arabe est couverte, et une garde `assistant`/`asistente`/`助理`/`مساعد` (±24 caractères) **préserve l'extension externe « HakuNeko Assistant »** dans toutes les langues (produit réel, documenté dans `docs/user-manual/.../tutorials.md`). 13 assertions `Frontend_Product_Title` mises à jour → `ChainsmokerNeko`.

**2. Chaînes affichées en dur renommées** (hors locales) : `web/index.html` (`<title>`, méta description/author/og, ligne de démarrage « Starting ChainsmokerNeko — fork of HaruNeko »), `static/splash.html`, `document.title` de `AppBar.svelte`, pied `SettingsModal`, page d'accueil `Main.svelte`, modal `StartupGuide`, breadcrumb `ContentPathBar`, `ApplicationWindow.ts` (titre du splash), export favoris (`ChainsmokerNeko (date).bookmarks`), méta `generator` des EPUB, `title` de la build NW.js ; libellé d'import favoris rendu générique (« Import bookmarks from previous version »).

**3. Nom du programme** : `productName: hakuneko → ChainsmokerNeko` (`app/electron/package.json`) → exécutable **`ChainsmokerNeko.exe`** (vérifié dans le zip local, `OriginalFilename` rcedit aussi), zip local renommé `chainsmokerneko-electron-v3.0.9-win32-x64.zip` (`bundle-x64.mjs`). Profil utilisateur **inchangé** (`build/package.json` `name` = `ChainsmokerNeko` depuis toujours). Identifiants internes **conservés** : `window.HakuNeko`, clé de thème `hakuneko`, base IndexedDB `HakuNeko`, chemin RPC `/hakuneko`, CSP des domaines upstream, env `HAKUNEKO_ELECTRON_CACHE`.

**4. Fix auto-update (bug préexistant)** : `AppUpdate.ts` construisait `hakuneko-{platform}.zip` alors que la release publie `ChainsmokerNeko-v{version}-{platform}.zip` → **404 systématique** depuis la bannière ; corrigé (+ User-Agent et répertoire temp `chainsmokerneko-*`), `repository = Endymi0n74/ChainsmokerNeko` déjà juste. Limite : mac/linux n'ont pas d'asset `.zip` en release (dmg/AppImage seulement) → updater inchangé/inopérant hors Windows.

**5. Crédits d'origine** (choix utilisateur : Accueil + Paramètres) : paragraphe `credits` sous le texte d'accueil (fork de **HaruNeko**, rework de **HakuNeko**, liens GitHub) + `og:description` ; pied de la fenêtre Paramètres « ChainsmokerNeko vX ». La **Documentation interne fetch le site upstream** (`https://hakuneko.download/docs/haruneko/`) et les liens guides de `Sidenav` pointent vers `hakuneko.download` : contenu tiers laissé tel quel (pas de docs maison dans le fork). Images de tutoriel (`HakunekoTutorial.avif`) inchangées.

**6. Validation** : `npm run check` EXIT 0 (versions 3.0.9 + ts + eslint + règles de codage) · vitest **2285 passed / 37 fichiers** · `bundle:x64` ✓ (build web 3,26 s, `ChainsmokerNeko.exe`, `<title>ChainsmokerNeko…` dans l'index construit, marque présente dans `FrontendClassic.js` ×8, littéral arabe dans le chunk i18n partagé) · CI release verte (10 artefacts `ChainsmokerNeko-v3.0.9-*`). Zip local : `D:\Codex\haruneko\app\electron\bundle\chainsmokerneko-electron-v3.0.9-win32-x64.zip` (145 520 059 o).

## Addendum 29 sept. — v3.0.10 : menu About fusionné + auto-update verrouillée sur le fork

**Statut** : release **poussée et publiée à la demande de l'utilisateur** — commits `52b162ab1` (sidenav), `0ecb71d27` (verrou auto-update), `23b250038` (bump 3.0.10 : 4 manifests + 2 changelogs), tag léger `3.0.10` → `push-ci.yml` a publié « **ChainsmokerNeko 3.0.10** » (non brouillon, 29/09 10:49 Z, **10 artefacts**) ; run branche **et** run tag vertes. Push uniquement sur `fork/chainsmoker` (jamais `origin`, jamais `master`).

**1. Menu About : une seule ligne** (demande utilisateur, après aller-retours) : les deux entrées « Using version X » (qui ouvrait `https://todo.com`, placeholder) et « Vibe coding with Codebuff (Kumo) 🤖 » sont fondues en **une** : `Using version X — Vibe coding with Codebuff (Kumo) 🤖` → `https://github.com/Endymi0n74/ChainsmokerNeko` (`web/src/frontend/classic/components/Sidenav.svelte`). Le libellé suit `appVersion` → affiche 3.0.10.

**2. Auto-update : fork uniquement** (demande utilisateur) : `AppUpdate` suivait le champ `repository` du manifeste — n'importe quelle valeur aurait redirigé check et téléchargement. La chaîne est désormais bornée par la constante **`UPDATE_REPOSITORY = 'Endymi0n74/ChainsmokerNeko'`** (lecture du manifeste supprimée) ; **3 tests** garantissent que l'URL d'appel API et l'URL d'archive restent celles du fork même si le manifeste vise `manga-download/haruneko` ou ne porte aucun dépôt (`AppUpdate_test.ts`, 30 tests electron). Chaîne complète : `UpdateNotification.svelte` (monté dans `App.svelte`) → `AppWindow.CheckForUpdates` → IPC `AppUpdate.App.Check` → `api.github.com/repos/<fork>/releases/latest` → install via `releases/download/<tag>/ChainsmokerNeko-v<version>-<platform>.zip` (nom identique à ceux publiés par la CI). Aucun `publish`/`owner` upstream n'existe ailleurs dans `app/electron`.

**3. Validation** : `npm run check` EXIT 0 (versions 3.0.10 + ts + eslint + svelte-check 0/0) · electron vitest **30 passed / 9 fichiers** (+3 verrou) · web vitest **2285 passed / 37 fichiers** · CI release verte : `ChainsmokerNeko-v3.0.10-win32-x64.zip` = **145 388 887 o** (cible exacte de l'updater).

**Reste à confirmer** : (a) téléchargement/composition FR en réel — validé depuis la 3.0.9, toujours pas de retour utilisateur ; (b) parcours complet de mise à jour automatique 3.0.9 → 3.0.10 depuis la bannière (canal verrouillé et testé unitairement, mais pas exécuté en local).

## Addendum 29 sept. — v3.0.11 : entrée About affichée en entier (fix troncature)

**Statut** : release **poussée et publiée à la demande de l'utilisateur** (« pour tester l'auto-update ») — commits `8ead44382` (fix) + `78261afd4` (bump 3.0.11 : 4 manifests + 2 changelogs), tag léger `3.0.11` → release « **ChainsmokerNeko 3.0.11** » (non brouillon, 29/09 **12:28 Z**, **10 artefacts**).

**1. Bug remonté par l'utilisateur** : la ligne fusionnée du menu About était **truncée** (« on ne peut pas tout lire »). Cause : Carbon impose `height:2rem` aux liens de menu (`.bx--side-nav__menu a.bx--side-nav__link`) et `white-space:nowrap; overflow:hidden; text-overflow:ellipsis` à leur libellé — 56 caractères ne tiennent pas sur les ~160 px utiles d'un sous-menu de 16 rem.

**2. Correctif** (`Sidenav.svelte`) : le libellé passe par le **slot** de `SideNavLink` (`<span class="about-line">{aboutLabel}</span>`, `aboutLabel` en `$derived` depuis `appVersion`) et **trois règles ciblées** via `:has(.about-line)` (spécificité (0,5,1), supérieure au (0,4,1) de Carbon) remettent `height:auto` + `white-space:normal` **sur cette seule entrée** ; `title` natif donne le texte complet au survol. Les autres entrées ne changent pas.

**3. Validation par harnais de mesure** (`%TEMP%\opencode\sidenav-harness\`, mini-serveur Node port 8177, ouvert via l'outil navigateur) : réplique du DOM Carbon avec les3 règles **extraites du build** → titre de page **`TRUNCATED` sans les règles, `OK` avec** (contrôle : « Maintainers » toujours à 32 px). `npm run check` 0/0 · build web OK (3 règles présentes dans `FrontendClassic.css`) · vitest electron **30** + web **2285**.

**4. CI** : run **tag** vert → release publiée (10 artefacts `ChainsmokerNeko-v3.0.11-*`, dont `win32-x64.zip` 145 389 002 o). Run **branche** rouge sur « Create macOS Bundles » : `hdiutil: couldn't eject "disk7" - Resource busy` (exit 16, `bundle-app-dmg.mjs:80`) — **flakiness du runner macOS**, le même job ayant réussi sur le run tag ; job **relancé** (`gh run rerun --failed`). Correctif possible non appliqué (hors périmètre) : boucle de retry sur `hdiutil detach` (3 essais, `-force`, attentes).

**Reste à confirmer** : (a) **auto-update réelle 3.0.10 → 3.0.11 depuis la bannière** — objectif déclaré de cette release, seul le canal de détection/téléchargement est prouvé unitairement ; (b) ligne About complète dans l'app ; (c) composition/téléchargement FR (depuis 3.0.9).

## Addendum 29 sept. — v3.0.12 : la bannière ne s'affichait jamais + check manuel

**Statut** : release **poussée et publiée** (découpage choisi par l'utilisateur : fix + check manuel en 3.0.12, puis 3.0.13 en déclencheur) — commits `9a43cf83c` (fix bannière), `2c61dc969` (entrée manuelle), `67b3736fc` (bump 3.0.12 : 4 manifests + 2 changelogs), tag léger `3.0.12` → release « **ChainsmokerNeko 3.0.12** » (non brouillon, 29/09 **13:26 Z**, **10 artefacts**, `win32-x64.zip` 145 389 322 o) ; run tag **et** run branche vertes.

**1. Bug racine (depuis toujours, donc aussi en 3.0.9 / 3.0.10 / 3.0.11)** : `Store.WindowController` était assigné **après** `mount(App)` dans `FrontendClassic.ts`, alors que `UpdateNotification` déclenchait son check dans `onMount` → `UI.WindowController` encore `undefined` → la chaîne optionnelle `UI.WindowController?.CheckForUpdates()` **raccourcissait silencieusement** : aucune requête, aucun `catch`, aucun log. Les autres consommateurs passent par `$effect`/`$derived` (Sidenav, AppBar, SettingsModal) qui se ré-exécutent à l'assignation — d'où la version correctement affichée dans le titre, qui masquait le bug. C'est la réponse au reproche « où tu vois une bannière » : elle n'existait pour personne.

**2. Correctif double** : (a) assignation du contrôleur **avant** le montage (`FrontendClassic.ts`) + (b) `$effect` réactif dans `UpdateNotification` (garde `checked` pour ne vérifier qu'une fois) — et **test d'invariant** `FrontendClassic_test.ts` qui lit la source et exige que l'assignation précède `mount(App)` (les `.svelte.ts` ne sont pas testables ici : vitest sans plugin svelte, aucun jsdom/testing-library dans les deps, lock racine intouchable).

**3. Check manuel « Check for updates »** (icône `Renew`, sous l'entrée fusionnée du menu About) : l'état est partagé par le store (`update`, `updateOpen`, `CheckForUpdate()`), si bien que la bannière de démarrage et cette entrée restent synchronisées, et que `pendingUpdateCheck` garantit **une seule requête en vol** — un clic pendant le check automatique attend la même promesse au lieu d'obtenir un `null` prématuré qui afficherait « Up to date » à tort. Quatre libellés : `Check for updates` → `Checking for updates...` → `Up to date — vX` / `Update available — vX`. L'entrée reprend la classe `.about-line` (donc les 3 règles `:has()` de la 3.0.11) pour se retourner sur plusieurs lignes.

**4. Validation** : `npm run check` 0/0 (versions 3.0.12) · web **2286 tests / 38 fichiers** (+1 invariant) · electron **30** · harnais sidenav (port 8177) : **OK, rien de tronqué** — entrée fusionnée 60 px, nouvelle entrée 40 px sur 2 lignes (« Update available — v3.0.13 »), contrôle « Maintainers » 32 px.

**Reste à confirmer** : (a) **le parcours complet d'auto-update depuis la bannière** (objet des releases 3.0.12/3.0.13) → **✅ validé en réel, voir addendum ci-dessous** ; (b) entrée « Check for updates » dans l'app (bannière et ligne About vues en réel) ; (c) composition/téléchargement FR (depuis 3.0.9).

## Addendum 29 sept. — v3.0.13 : retry `hdiutil detach` + déclencheur auto-update

**Statut** : release **poussée et publiée** — commits `9b78d4b76` (retry detach) + `f0e417fc3` (bump 3.0.13 : 4 manifests + 2 changelogs), tag léger `3.0.13` → release « **ChainsmokerNeko 3.0.13** » (non brouillon, 29/09 **13:47 Z**, **10 artefacts**, `win32-x64.zip` 145 389 321 o, marquée **Latest**) ; run tag **et** run branche vertes du premier coup.

**1. Fix CI** (flakiness constatée sur la 3.0.11 : `hdiutil: couldn't eject "disk7" - Resource busy`, exit 16, `bundle-app-dmg.mjs:80`) : le détachement passe par la nouvelle fonction **`detachVolume()`** — 3 tentatives, `-force` dès la seconde, 5 s d'attente entre chacune, et la **dernière erreur est relancée** (jamais de livraison silencieuse d'une image disque corrompue). Syntaxe `node --check` OK ; le chemin macOS lui-même n'est pas exécutable en local, il est validé par la CI.

**2. Rôle de déclencheur** : aucun changement applicatif — la release sert à **éprouver l'auto-update en réel** : installer le zip de la **3.0.12** (seule version corrigée), puis menu About → « Check for updates » → bannière « Update available — v3.0.13 » → Install.

**✅ Confirmé en réel le 29/09 (retour utilisateur, capture à l'appui)** : install du zip **3.0.12** → lancement → bannière « Update available — v3.0.13 » affichée en bas à droite (titre de fenêtre `v3.0.12`, comportement exact attendu) → clic **Install v3.0.13** → l'utilisateur est repassé en **3.0.13** après redémarrage. **Premier test réel de la chaîne complète** : `api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest` → comparaison de versions → téléchargement de `ChainsmokerNeko-v3.0.13-win32-x64.zip` → swap + relance.

**Relevé sur la capture (non corrigé)** : dans la bannière, le lien « Download on GitHub » se coupe **en plein mot** (« Downloa / d on / GitHub ») — `.update-actions` est un flex sans `flex-wrap` et le lien n'a pas de `white-space: nowrap`, d'où un rétrécissement sous la largeur du texte. Correctif minime à glisser dans une prochaine release : `flex-wrap: wrap` + `white-space: nowrap` sur le lien.

**Reste à confirmer** : (a) entrée **« Check for updates »** en conditions réelles (sur la 3.0.13 elle doit afficher `Up to date — v3.0.13` et **ne pas** re-déclencher la bannière) ; (b) composition/téléchargement FR (depuis 3.0.9).

## Addendum 29 sept. — v3.0.14 : fix du lien « Download on GitHub »

**Statut** : release **poussée et publiée à la demande de l'utilisateur** (« tu peux pousser la 3.0.14 avec les corrections ») — commits `50d9b5b95` (memory : validation de l'auto-update en réel + relevé), `febfe797a` (fix du lien), `54fa34f86` (bump 3.0.14 : 4 manifests + 2 changelogs), tag léger `3.0.14`.

**1. Défaut relevé sur la capture de l'utilisateur** : dans la bannière, « Download on GitHub » se cassait **en plein mot** (« Downloa / d on / GitHub »). Cause : `.update-actions` est un flex **sans `flex-wrap`**, le bouton « Install » porte `white-space: nowrap` (donc ne se rétrécit pas) et `.update-notification` n'avait que `max-width` (largeur auto → la boîte se cale sur son contenu ≈ 304 px) : le lien, seul item compressible, passait sous la largeur de son texte et la césure prenait le milieu du mot.

**2. Correctif** (`UpdateNotification.svelte`) : `width: max-content` sur la bannière (plafond `24rem` conservé pour ne jamais déborder une fenêtre étroite), `flex-wrap: wrap` sur la ligne d'actions et `white-space: nowrap` sur le lien → le lien occupe sa propre ligne à sa largeur naturelle.

**3. Validation par harnais avant/après** (`%LOCALAPPDATA%\Temp\opencode\sidenav-harness\toast.html`, servi sur le port 8177, affiché au volet de revue) : réplique du DOM Carbon du toast avec les styles **anciens** et **nouveaux** côte à côte → page **`FIXED (old styles reproduce the bug)`** — avant : texte du lien sur **2 lignes**, boîte du lien **65 px** pour 133 px de largeur naturelle ; après : **1 ligne**, **133 px**, boîte **304 px** sous le plafond de 384 px, titre sur 1 ligne. Leçon : `getClientRects()` d'un item flex ne compte pas les lignes de texte (l'élément est *blockifié*), il faut un `Range.selectNodeContents()`.

**4. Portes** : `npm run check` 0/0 (versions 3.0.14) · web **2286 tests / 38 fichiers** · electron **30 tests**.

**Reste à confirmer** : (a) la bannière corrigée **dans l'app** — elle ne s'affichera que lors de la prochaine mise à jour disponible (la 3.0.14 étant à jour, aucune bannière) ; (b) entrée « Check for updates » en réel ; (c) composition/téléchargement FR (depuis 3.0.9).

## Addendum 30 sept. — v3.0.15 : panneau « What's new » sur la page d'accueil

**Statut** : release **poussée et publiée à la demande de l'utilisateur** — commits `fb9b36e61` (panneau + suppression de la doc amont) et `1edb9e95f` (bump 3.0.15 : 4 manifests + 2 changelogs), tag léger `3.0.15` → release **ChainsmokerNeko 3.0.15** (non brouillon, 30/09 **04:26:15 Z**, **10 artefacts**, `ChainsmokerNeko-v3.0.15-win32-x64.zip` 145 413 351 o) ; run tag **36667981841** et run branche **36667980211** toutes deux vertes.

**1. Constat de l'utilisateur** (« tout ce panneau ne sert a rien, on pourrait en faire quoi ») : le bloc « Guides / Advanced / Support » de la page d'accueil n'était pas du contenu du fork — `stores/Documentation.ts` fetchait `https://hakuneko.download/docs/haruneko/`, une page dite « Temporary documentation » datée du 01/12/2023, composée de « Temporary filler » et de lorem ipsum (« Find your source », « Select a plugin », « Download », « Preview », tout le bloc Support), écrite pour HakuNeko : un appel réseau hebdomadaire avec une semaine de cache en `localStorage` pour afficher du texte mort. Seul « Quickstart » avait un contenu réel.

**2. Remplacement** : nouveau composant `content-pages/WhatsNew.svelte` qui remplace le `Tile id="documentation"` — les notes de la **version courante** sont extraites du `CHANGELOG.en.md` **embarqué dans le bundle par import `?raw`** (hors ligne, aucun serveur tiers, `vite build` compris) et rendues par le helper pur `lib/changelog.ts` : **échappement HTML d'abord** (aucun contenu du changelog ne peut s'injecter), puis gras/code/liens, `## [x.y.z] - date` → `h4` avec la date, `###` → `h5`, et puces imbriquées construites en arbre. Version courante via `UI.WindowController.GetVersion()` (assignée dans un `$effect`, donc réactive), bouton **« Check for updates »** branché sur le store commun (une seule requête en vol avec l'entrée About, la bannière monte dès qu'une release plus récente existe), lien « All releases on GitHub ». Les notes tiennent dans une boîte `max-height: 16em` + `overflow-y: auto` : les sections longues ne poussent jamais la page.

**3. Carte d'accueil réécrite** : « ChainsmokerNeko is a fork of HaruNeko: same interface, same connectors, and its own releases — the application updates itself from them » + philosophie « ad-hoc consumption » reformulée (au lieu du texte amont « was made to help users who download media for circumstances that requires offline usage ») ; crédits HaruNeko/HakuNeko conservés.

**4. Suppressions approuvées par l'utilisateur** : `components/content-pages/Documentation.svelte` et `stores/Documentation.ts` (plus rien ne les importe, grep OK). **Harnais nettoyés avec son accord** : serveurs 8137 et 8177 arrêtés, `overlay-harness/` et `sidenav-harness/` supprimés de `%LOCALAPPDATA%\Temp\opencode`.

**5. Validation** : helper + **14 tests** `lib/changelog_test.ts` — extraction de section sans confusion `3.0.1` / `3.0.10` / `3.0.11`, anti-XSS (aucun `<script>` brut, `&lt;` / `&quot;`), gras/code/liens, listes imbriquées, CRLF/LF, et **un garde-fou qui fait échouer la suite si `CHANGELOG.en.md` ne documente plus la version de `web/package.json`** (bump sans entrée = test rouge). `npm run check` vert · web **2300 tests / 39 fichiers** · nw 1 · electron **30** · `vite build` vert (le changelog est bien présent dans `FrontendClassic.js`). Harnais de mesure généré depuis le helper lui-même : 3.0.14 → titre + contrôles sur la même ligne, boîte 168 px, **0 élément interdit**, aucun débordement horizontal ; section la plus longue **3.0.7** (13 315 caractères) → boîte scrollable 202 px pour 1 746 px de contenu, `scrollTop` OK, **14 puces dont 1 liste imbriquée**.

**✅ Validé en réel le 30/09 (retour utilisateur, capture)** : l'auto-update a porté l'install de **3.0.13 → 3.0.15** en un seul saut (la 3.0.15 étant devenue *Latest*), et la capture montre le panneau **dans l'app** : carte réécrite (logo + crédits), « What's new » avec `3.0.15 — 2026-09-30`, surtitre `ADDED`, puce contenant `CHANGELOG.en.md` en style code, **boîte bornée + barre de défilement** (rien ne déborde, la page reste courte), bouton « Check for updates » en fantôme Carbon aligné sur le titre, lien « All releases on GitHub » en pied. Clic sur **Check for updates** → `Checking for updates...` → **`Up to date — v3.0.15`** et **aucune bannière** : points (a) et (b) clos.

**✅ Point (c) clos le 30/09 à la demande de l'utilisateur** : plus aucun point ouvert — releases **3.0.9 → 3.0.15** publiées, auto-update et panneau « What's new » validés en réel, harnais nettoyés, documentation amont supprimée.

## Addendum 30 sept. — v3.0.16 : fix des timeouts JapScan + sonde de diagnostic

**Statut** : release **poussée et publiée à la demande de l'utilisateur** (« pousse la version ») — commits `5040a864f` (sonde), `544ba5882` (horodatage, jalons, heartbeat), `028d6c09c` (relais console + traces `runScript`), `749c357dd` (récap automatique), `cfb027cff` (fix navigation → re-dispatch), `dee648ec1` (bump 3.0.16 : 4 manifests + 2 changelogs), tag léger `3.0.16` → release **ChainsmokerNeko 3.0.16** (non brouillon, 30/09 **10:55:49 Z**, **10 artefacts**, `ChainsmokerNeko-v3.0.16-win32-x64.zip` 145 416 236 o, **Latest**) ; notes FR éditées après publication (`gh release edit --notes-file`) ; run tag **36704105482** vert du premier coup (13 min), run branche **36704103377** : job macOS en échec (`hdiutil`), relance intégrale → **verte au 2e essai** (macOS 3 min 07 s). Push uniquement sur `fork/chainsmoker`, `origin`/`master` intacts.

**1. Diagnostic des timeouts intermittents JapScan** (captures utilisateur Chapitres 86, 94, 115.5, 116 ; chronologie fournie par la sonde) : signature identique à chaque échec — défi anti-bot `Interactive` résolu → `runScript: executing` → **le site navigue 7 à 13 s après l'injection** (second `DOMReady`, `redirect: None`) → le document disparaît avec le contexte d'exécution → `ExecuteScript` ne se résout jamais → silence total jusqu'au timeout `chapter-update` à 300 001 ms, zéro ligne du lecteur. **Corrélation décisive** : les chapitres qui réussissent (les 10 du dernier lot) se chargent en `redirect: None`, sans navigation ; la navigation n'a lieu qu'après résolution d'un défi (redirection post-clearance) — d'où l'intermittence. Cause racine présumée **confirmée deux fois** avec la même signature.

**2. Correctif** (`FetchProviderCommon.ts`, tests d'intégration dédiés) : l'abonnement `BeforeWindowNavigate` (placé dans `FetchProviderCommon`, commun aux backends et déjà en fil de log) signale toute navigation de la trame principale pendant une injection en vol ; le bloc de récupération en tête du `DOMReady` suivant débloque le flux (détection de challenge, période de grâce, `runScript`) et **ré-injecte le script sur le nouveau document propre**. Chaque tentative porte un jeton `scriptAttempts` : seule la plus récente peut résoudre ou échouer la requête, une tentative abandonnée est écartée avec une trace (`superseded`), et l'échec dû à une navigation **attend** le nouveau document au lieu de faire échouer le chapitre. Jalons `runScript: executing/inject/returned attempt=N after Xms` pour distinguer l'injection réussie d'une exécution qui ne rend jamais la main. Risque connu et borné : si la récupération laisse `settled=false` au déclenchement du minuteur interactif (150 s), la fenêtre est détruite — budgets inchangés, cas pathologique.

**3. Sonde `[probe]`** (`TimeoutProbe.ts`, 20 tests) : 5 frontanches (`chapter-update` 300 s, `page-stall` 15 s, `reader-extract` 300 s, `drm-pages` 30 s, `chapter-list` 30 s) ; fil filtrable horodaté `+M:SS.s` avec jalons d'étape et heartbeat toutes les 30 s ; à chaque timeout, récap automatique du fil depuis le début de l'étape — **marge de 1,5 s en amont** pour inclure la ligne `begin` (imprimée juste avant le démarrage du chrono, tombait hors fenêtre), 30 lignes maximum, exclus pour `page-stall` et les échecs rapides — mêlé aux lignes console relayées (anneau 300 lignes ; préfixes `[KUMO]`, `[ReaderWindow:`, `[JapScan]`, `[DownloadTask]`, `[probe]` ; heartbeats/récaps exclus pour éviter la récursion). Relais de la console du lecteur via `OnConsoleMessage` (`RemoteBrowserWindow`) — c'est lui qui a permis d'attraper `runScript: executing` sans suite, révélateur de la cause racine.

**4. Validation** : `npm run check` 0/0 (versions 3.0.16) · web **2326 tests / 41 fichiers** (+2 intégrations « navigation → ré-injection → résultat livré » et « tentative périmée neutralisée », +1 récap avec marge) · electron **30 tests** · zip local reconstruit avec les hooks vérifiés (`document replaced while attempt=`, `inject/returned attempt=`, `trail since`, relais `[ReaderWindow:`) · **10 chapitres téléchargés par l'utilisateur sans timeout** : run sain observé `redirect: None` → `inject attempt=1 after 2502ms` (affichage 1,5 s + délai 1 s) → `returned attempt=1 after 2810ms` → `10 pages` ; les ~31 s par chapitre proviennent de la période de grâce de 16 s (détection asynchrone du puzzle), comportement voulu.

**Reste à confirmer** : (a) le correctif **exercé en réel** — il s'activera au prochain défi anti-bot (les 10 chapitres OK se sont chargés sans défi, donc sans navigation) : chercher `document replaced while attempt=1 … re-dispatching` → `executing attempt=2` → `returned attempt=2`, sinon le bloc `timeout … trail since` + filtre `runScript` ; (b) composition/téléchargement FR (en attente depuis la 3.0.9) ; (c) **flakiness macOS `hdiutil` toujours ouverte** : sur la run branche de la 3.0.16, les 3 retries de la 3.0.13 ont tous échoué — tentative 1 `Resource busy` (exit 16) puis tentatives 2/3 `No such file or directory` (le volume avait déjà disparu) : à traiter comme **succès** quand le point de montage n'existe plus ; la run **tag** du même code était verte.

## Addendum 30 sept. (2) — paste media link sans effet + résolution Cloudflare des requêtes simples via le plugin

**Statut** : travail en local sur `chainsmoker` — commit `680bfcd88` (**pas de push**, à la demande explicite) ; `npm run check` 0/0 (versions 3.0.16), web **2335 tests / 41 fichiers** (+9), electron **30 tests** ; zip local reconstruit `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip` (145 548 115 o) pour test utilisateur. Demandes initiales : « paste media link de `https://www.japscan.foo/manga/four-knights-of-the-apocalypse/` ne fait rien » + « la résolution cloudflare doit se faire via plugin » (précisé ensuite : garder la résolution par la fenêtre du plugin **et** faire marcher celle qui échoue « dans le fetch au bout de quelques minutes »).

**1. Diagnostic du paste** (`MediaSelect.svelte` → `onMediaPasteURL`) : `ValidateMangaURL` JapScan **accepte** bien l'URL (regex `[a-z]{2,4}` + 2 segments `manga/…`), donc l'échec vient après : `FetchManga` → `Common.FetchMangaCSS` = **fetch HTTP nu sans aucune résolution de défi** → Cloudflare répond 403 / `CF-Mitigated` → `Exception` → le `catch` ne fait que `console.warn` → **aucune erreur à l'écran** = « il ne se passe rien ». Aucun connecteur anime (`AnimePlugin.TryGetEntry` sans garde de validation) n'existe dans le fork — tous les autres plugins échouent proprement sur `ValidateMangaURL`, le parcours arrive bien à JapScan.

**2. Correctif — récupération de challenge dans le fetch** (`FetchProviderCommon.ts`, + electron/nw renommés en `FetchCore`) : `Fetch` devient une méthode à gabarit ; sur exception de type challenge (`Exception<FetchProvider_Fetch_CloudFlareChallenge|Forbidden>`, helper exporté `IsCloudFlareChallengeError`), `RecoverFromChallenge` ouvre la **fenêtre de challenge du plugin** (le flux fork, `FetchWindowScript` sur l'URL faillante, budget 180 s, cachée sauf défi interactif/automatique qui s'affiche de lui-même), puis **relance une seule fois**. Garde-fous : **single-flight par origine** (les requêtes concurrentes rejoignent la fenêtre en cours, une seule fenêtre), **cooldown 60 s** (`CHALLENGE_RECOVERY_COOLDOWN`), `GET` uniquement, et **opt-in** `ShouldUseForkChallengeHandling` (JapScan + sites fork) — les autres sites gardent le comportement amont. `FetchHTML` détecte en plus les pages de challenge servies **avec un statut de succès** (marqueurs structurels seuls : `cdn-cgi/challenge-platform`, `challenges.cloudflare.com`, `id="challenge-form"`, `cf-chl-` — les phrases localisées « Un instant… » sont volontairement exclues) et passe par la même récupération avant de parser.

**3. Correctif — feedback du paste** : la liste medias classique affiche désormais l'écran d'erreur (notification `InlineNotification` dans `#MediaList`, fermable, même motif que l'erreur `loadPlugin`) + un état `isPasting` (bouton désactivé, spinner « ... resolving link ») pendant la résolution, qui peut durer jusqu'à la fenêtre de challenge ; l'erreur reste aussi dans la console.

**4. Tests** (`FetchProviderCommon_test.ts`, 11 → 20) : helpers purs (marqueurs de page de challenge avec garde anti-faux-positif, détection d'exception challenge vs Vercel/`Error`) + 5 intégrations sur `FakeWindow` : récupération → relance réussie (fenêtre `opened=1`, script `() => true` injecté), site non-opt-in sans fenêtre, cooldown (2e échec sans nouvelle fenêtre), join de requêtes concurrentes (une seule fenêtre, 4 appels `FetchCore`), défi en HTTP 200 → récupération dans `FetchHTML` (avec stub `DOMParser` car l'environnement de test n'a pas de DOM). Attention : `Exception.message` passe par `GetLocale()` → le global `HakuNeko` mocké (montage de `Error_test.ts`) est désormais posé en tête du fichier.

**Reste à confirmer** : (a) le paste **en réel** avec Cloudflare actif — chercher dans le F12 `Fetch: retrying after challenge recovery` (relance) ou `FetchHTML: challenge page detected` (défi en 200), et voir la fenêtre du plugin s'ouvrir puis le manga apparaître ; toute autre panne du paste s'affiche maintenant à l'écran (clé `Exception<…>`) ; (b) **point d'attention noté mais non implémenté** : le helper « Cloudflare bypass » des Réglages est **hardcodé à `crunchyscan.org`** (`SettingsModal.svelte` : `let cfHost = $state('crunchyscan.org')`, aucune saisie possible) — si l'utilisateur voulait plutôt que le helper cible le domaine du plugin sélectionné, c'est un correctif distinct à faire ; (c) les points ouverts de l'addendum 3.0.16 restent en l'état.

**5. Suite 30 sept. (soir) — diagnostic sur captures + 3 correctifs complémentaires (non committés)**

- **Bug de clonage IPC corrigé** (root cause du recovery toujours en échec) : le script de recovery `'() => true'` était évalué **brut** par `executeJavaScript` → renvoie un objet `Function` → le pont IPC ne peut pas le cloner (`Error: An object could not be cloned`) → `runScript` échouait à chaque tentative, la recovery « aboutissait » quand même et la relance retombait sur 403. Convention rappelée en commentaire : l'expression doit produire une **valeur clonable** → `'true'`.
- **Analyse des captures utilisateur** : badge « 15 warnings » = exactement 3 fenêtres × 5 traces (`redirect/poll/executing/inject/returned`), **zéro trace de recovery** sur toute la session → le déclin de `RecoverFromChallenge` était **silencieux**. Registre fork vérifié **partagé** dans le bundle construit (les 4 symboles `*ForkChallengeHandling`/`*StalledChallengeReload` ne vivent que dans `DownloadTask.js`, que `HakuNeko.js` importe — piste « registre dupliqué entre chunks » écartée par scan des chunks). Désormais **chaque déclin est journalisé** : `Fetch: challenge recovery not applicable … (method=…, opted-in=…)` en plus du déjà existant `suppressed by cooldown`.
- **Bug B — injection sur la page de défi (Items 0/0)** : le poller déclarait le défi résolu dès le changement de `cf_clearance` **sans vérifier que le document avait été remplacé** — or le changement peut arriver avant que la navigation post-solve ne s'engage (ou provenir d'une fenêtre précédente : chaque fenêtre prend sa baseline à l'ouverture). Le script s'exécutait alors sur l'interstitiel → extraction vide → `Items: 0/0`, et JapScan **mettait cette liste vide en cache 1 h**. Correctif : helper pur exporté `PlanScriptInjection(cleared, clearanceNote, cookieSolvedAt, now)` → **attente bornée** `COOKIE_CLEARANCE_DOM_GRACE = 30 s` (traces `CfClearanceHold` puis `CfClearanceGraceExpired`, injection quand même à la fin pour les solveurs sans navigation), l'injection par clairage DOM (`clr=skipped`) et `widgetGone` restent immédiats ; +5 tests (25 au fichier).
- **JapScan** : `FetchChapters` ne met plus en cache les listes **vides** (`if (chapters.length > 0)`), un extraction ratée ne bloque plus « 0 items » pendant le TTL.
- **Portes** : `npm run check` 0/0 (versions 3.0.16), web **2340 tests / 41 fichiers** (+5), electron **30 tests** ; zip reconstruit `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip` (**145 548 484 o**, hash de bundle `MUO7Y7G9` — l'ancien zip partagé était `MUO6RHAO`, à remplacer intégralement à l'installation).

**6. Suite 30 sept. (nuit) — « le défi ne se termine jamais » après le zip correctif : JapScan manquait à l'opt-in de rechargement**

- **Constat utilisateur** (zip `MUO7Y7G9` bien installé) : clic sur signet → fenêtre de défi Cloudflare (« Nous vérifions que vous êtes humain », gérée, sans widget) **qui ne se termine jamais**, et liste des chapitres **vide**.
- **Cause racine** : Cloudflare émet une nouvelle `cf_clearance` **sans jamais recharger l'interstitiel** (le stall documenté en `CLOUDFLARE.md` §7 pour CrunchyScan — « issue a fresh clearance but never redirects »). JapScan n'était inscrit qu'à `AddForkChallengeHandling`, **pas** à `AddStalledChallengeReload` (contrairement à CrunchyScan, Comix, MangaFire, MangaMoins) → aucun rechargement borné → la fenêtre reste bloquée sur l'interstitiel ; le garde-fou de tenue (`PlanScriptInjection`, 30 s) finit par lancer le script **sur la page de défi** → extraction vide (le cache vide n'est plus épinglé, mais ça reste « du vide »).
- **Correctif** : `JapScan.ts` bascule sur `AddStalledChallengeReload(/^https:\/\/(?:www\.)?japscan\.[a-z]{2,4}/)` (chaîne automatiquement le fork handling — les deux registres restent peuplés) + journal `[KUMO] ReloadStalledCloudFlareChallenge: reload #N/3 (fresh cf_clearance while the challenge page stays) for <url>` ajouté à la boucle de reload (qui n'avait que des `invocations`, aucun log console). Garde-fous inchangés : `isChallenge && !hasRealWidget` + clearance fraîche différant de la baseline de ce document, budget 3 reloads JapScan (1 pour CrunchyScan), re-baseline à chaque `DOMReady` → pas de boucle infinie.
- **Test** : `JapScan_test.ts` 8 → 9 (« JapScan challenge registration » : `ShouldReloadStalledChallenge` **et** `ShouldUseForkChallengeHandling` vrais sur `https://www.japscan.foo/…`, faux sur un hôte tiers — valide aussi le chaînage).
- **Portes** : `npm run check` 0/0, web **2341 tests / 41 fichiers** (+1), electron **30 tests** ; zip reconstruit `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip` (**145 548 510 o**, hash de bundle `MUOEP2H0` — l'ancien `MUO7Y7G9` à remplacer intégralement à l'installation).
- **Trace à chercher après le test** : `ReloadStalledCloudFlareChallenge: reload #1/3` puis, après la navigation, `poll#… cf=false … cleared=true` puis `runScript: returned attempt=1` — si le budget de 3 reloads est épuisé sans que la page passe, c'est que la clearance émise n'est pas acceptée côté Cloudflare (IP/fingerprint) → revenir à l'helper `CLOUDFLARE.md` §3/§8 (warm-up manuel ou import du navigateur).

**7. Suite 30 sept. (nuit, 2) — la case « Vérifiez que vous êtes humain » était visible mais déclarée absente : boucle de rechargement**

- **Constat utilisateur** (captures sur le zip `MUOEP2H0`) : pendant que la case à cocher Cloudflare s'affiche dans la fenêtre de défi, le fil tourne en boucle — `ReloadStalledCloudFlareChallenge: reload #1/3` → `redirect: Interactive` → `poll#N cf=true widget=false site=Interactive clr=changed cleared=true` → `poll: cf_clearance changed but the challenge is still the current document, waiting…`, puis indéfiniment ; `Items: 0/0`. Seconde capture (« et via l'ajout d'url ») : bannière `Exception<FetchProvider_Fetch_CloudFlareChallenge>` sur `https://www.japscan.foo/manga/one-piece/`, catalogue affiché (15589) mais Items 0/0 ; l'utilisateur précise que « le seul moment où les mangas s'affichent c'est en passant par plugin » — c'est le parcours par la fenêtre de défi qui aboutit, le fetch nu qui décline.
- **Cause racine** : `hasRealWidget` ne reposait que sur `document.querySelector(ChallengeWidgetSelectors)` (dont `iframe[src*="challenges.cloudflare.com"]`) — sur cet interstitiel **localisé en FR** aucun de ces sélecteurs ne matche, alors que la case est bien rendue et cliquable → `widget=false` → la garde `isChallenge && !hasRealWidget` de `ReloadStalledCloudFlareChallenge` est satisfaite → `window.location.reload()` **remet à zéro la case que l'utilisateur s'apprête à cocher** ; chaque rechargement fait émettre une nouvelle `cf_clearance` par Cloudflare → faux signal `clr=changed` → `cleared=true` → garde de 30 s (`PlanScriptInjection`) puis injection **sur la page de défi** → extraction vide, budget de 3 reloads dépensé en boucle.
- **Correctif** : expression unique exportée **`CHALLENGE_WIDGET_PROBE`**, injectée dans `checkScript` (boucle de stall) **et** dans `cloudflareDetectionScript` (classification) : descente récursive (frames same-origin imbriquées, shadow roots, profondeur bornée à 4), reconnaissance de la source de frame (`challenges.cloudflare.com`, `turnstile`, `recaptcha`, `hcaptcha`), et **tout checkbox rendu** ou wrapper `[class*="turnstile" i]` visible compte comme widget ; n'exécutée que si `isChallenge` (coût nul sur une page normale). Elle renvoie aussi l'inventaire des frames visibles, journalisé dans la trace : `poll#… cf=true widget=false frames=1600x900 <src>…` — un widget que les sondes manquent encore s'identifie dans la console au lieu de laisser un `widget=false` nu.
- **Interstitiel localisé** : `isChallenge` couvrait déjà les titres FR (`un instant`) mais pas le corps de page → ajout de marqueurs **dépourvus d'accents** (`verifiez que vous etes humain`, `verification de securite en cours`) obtenus par `normalize('NFD')` + suppression des diacritiques, dans les deux scripts — même logique que `just a moment` mais pour le français réellement servi.
- **Effets attendus** : plus aucun `reload #N/3` tant que la case est affichée (la garde devient `widget=true`), classification maintenue `Interactive` (fenêtre visible), et après le clic → navigation → `clr=changed` → `CfClearanceHold` éventuel (30 s) → injection sur le document propre → chapitres. `widgetGone`, le budget de reload et `ShouldReloadStalledChallenge` sont inchangés.
- **Tests** : `FetchProviderCommon_test.ts` 25 → 31 (+6 sur `CHALLENGE_WIDGET_PROBE` avec un DOM factice : frame Turnstile visible, frame 0×0 ni détectée ni listée, frame du widget dans une frame imbriquée same-origin, checkbox hors de tout sélecteur, shadow root, inventaire) ; portes `npm run check` 0/0 (versions 3.0.16), web **2347 tests / 41 fichiers** (+6), electron **30 tests** ; zip reconstruit `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip` (145 549 919 o, hash de bundle `MUOHK475` — l'ancien `MUOEP2H0` à remplacer intégralement à l'installation ; marqueurs `verifiez que vous etes humain`, `shadowRoot`, `frames=` vérifiés dans `DownloadTask.js` construit).
- **Trace à chercher après le test** : `poll#… cf=true widget=true frames=…` et **l'absence** de `ReloadStalledCloudFlareChallenge` tant que la case est affichée ; ensuite, après le clic : `clr=changed` → `poll: cf_clearance changed but the challenge is still the current document, waiting…` (jusqu'à 30 s) → `runScript: returned attempt=1` → chapitres listés. Si `widget=false` subsistait, la ligne `frames=` donne le marquage exact de la case pour l'ajouter aux sélecteurs.

**8. Suite 1 oct. — `widget=false frames=-` : le widget n'est ni une frame ni un contrôle, et le rechargement précède son rendu**

- **Trace sur le zip `MUOHK475`** (la clé `frames=` prouve le nouveau build) : `poll#1 cf=true widget=false frames=- site=Interactive clr=changed cleared=true` répété, chaque bloc séparé d'un `ReloadStalledCloudFlareChallenge: reload #1/3` et **redémarrant à `poll#1`** (le poller est recréé à chaque cycle). Deux informations décisives : (a) **inventaire de frames vide** — aucun iframe, aucune checkbox, aucun wrapper Turnstile dans le document sondé alors que la case est à l'écran ; (b) `site=Interactive` à chaque round vient de la détection **propre à JapScan** (`#jc-overlay` visible ou `window.__captcha.needed`) : le document de défi est la **page de sécurité du site**, dont l'overlay est une couche positionnée sans iframe ni contrôle de formulaire — donc invisible pour tous les sélecteurs du module.
- **Le rechargement précède le rendu du widget** : `poll#1` s'exécute ~4 s après le chargement et `doCheck` tire son premier coup à ~5 s (backoff 5/10/20/40/60 s) — le rechargement a donc lieu **avant** que le contrôle n'existe, ce qui remet la preuve à zéro à chaque cycle et dépense le budget à l'infini (chaque cycle recrée la fenêtre et donc son budget de 3).
- **Correctifs** :
  1. **`CHALLENGE_WIDGET_RENDER_GRACE = 12_000`** (exporté) : aucun rechargement tant que le document a moins de 12 s — âge mesuré dans le probe via `performance.now()` et rapporté sous `age=` ; trace `ReloadStalledCloudFlareChallenge: deferred, challenge document is only Nms old (waiting 12000ms for the widget to render) for <url>`, sans consommer le budget.
  2. **Probe enrichi `{ widget, frames, dom, age }`** : `frames` devient `child=N` (toutes les frames du document, masquées marquées `(hidden)`, sources tronquées) plus `err=` en cas d'échec de sélecteur ; `dom` inventorie les éléments de défi visibles (ids/classes portant cf/chl/captcha/challenge/widget/overlay, contrôles, canvas/svg, sinon structure peu profonde du body) **tant que aucun widget n'est trouvé**.
  3. **Couche de blocage = widget** : un élément *positionné* (`fixed`/`absolute`/`sticky`) couvrant ≥ 40 % du viewport est traité comme le contrôle interactif et se nomme dans la trace (`dom=overlay div#jc-overlay …`). Un wrapper **statique** (le `#cf-wrapper` centré de CrunchyScan) reste ignoré → le rechargement stall §7 de CrunchyScan, lui aussi opt-in, n'est pas dégradé. Testé dans les deux sens.
  4. Sélecteurs élargis : `frame`, `embed`, `object`, `input`, `label`, `[role="checkbox"]`, `[class*="checkbox" i]`, et variantes `id*=` ajoutées à la liste de description.
- **4ᵉ occurrence du piège backtick** : un backtick dans un **commentaire** situé *à l'intérieur* d'un template literal (`CHALLENGE_WIDGET_PROBE`, `checkScript`) ferme la chaîne prématurément → 9 erreurs `tsc` (`',' expected`) — même accident documenté pour `BuildReaderScript`, corrigé en remplaçant les guillemets simples dans ces commentaires.
- **Tests** : `FetchProviderCommon_test.ts` 31 → 34 (+couverture viewport positionnée vs statique, nommage `div#jc-overlay`, forme complète `{widget, frames, dom, age}`) ; portes `npm run check` 0/0 (versions 3.0.16), web **2350 tests / 41 fichiers** (+3), electron **30 tests** ; zip reconstruit `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip` (**145 551 511 o**, hash de bundle **`MUP2HX56`** — remplace intégralement `MUOHK475` ; marqueurs `child=`, `overlay `, `deferred, challenge document`, marqueurs FR vérifiés dans `DownloadTask.js` construit).
- **Trace à chercher après le test** : `poll#… cf=true widget=true frames=child=N … dom=overlay div#jc-overlay …` **sans** aucun `ReloadStalledCloudFlareChallenge` ni `deferred` ; si `widget=false` subsiste, la ligne `dom=` contient le marquage exact de l'élément à ajouter ; si le rechargement est légitime (pas de couche, clearance fraîche, document > 12 s), la trace `deferred`/`reload #N/3` montre le budget réellement consommé.

**9. Suite 1 oct. (2) — trace `MUP3JGTW` : la grâce fait son effet, mais `cf=true` n'a plus de coupable identifiable**

- **Trace sur le zip `MUP2HX56`** (clés `age=`/`dom=` = nouveau build) : `ReloadStalledCloudFlareChallenge: deferred, challenge document is only 7645ms old (waiting 12000ms …)` — **la grâce de 12 s fonctionne** et aucun `reload #1/3` n'apparaît dans la capture. Mais les champs disponibles ne suffisent plus : `frames=child=0` (aucune frame), `dom=div.main-wrapper.1Wx4 1264x914 | div.main-content 960x314 | div.footer 960x70 | div.footer-inner 896x70` = le **squelette de la page JapScan**, sans aucun élément de défi visible ; `site=Interactive` alors qu'aucun `#jc-overlay` n'est listé ; `cf=true` **sans que l'on sache lequel des marqueurs l'a déclenché** ; `clr=changed` à chaque round → `CfClearanceHold` en répétition ; enfin `PollForChallengeResolution: stopping poller … Error: Failed to find window with id 3` → le poller meurt sur une fenêtre déjà détruite (`poll#… cf=- clr=error:… cleared=false`).
- **Trois hypothèses non discriminables** avec les champs existants : (a) **faux positif** — `isChallenge` tenu par un marqueur *caché* (un sélecteur résiduel de `ChallengePageSelectors` sur une page propre) ou par le corps de texte, alors que rien à résoudre n'est à l'écran ; (b) **annonce sans rendu** — `window.__captcha.needed === true` (d'où `site=Interactive`) mais l'overlay n'est jamais rendu → fenêtre Interactive assise jusqu'au timer ; (c) **auto-navigation du site** — `age` repart à zéro, nouvelle `cf_clearance`, `clr=changed` → tenue à chaque round.
- **Instrumentation ajoutée** (`FetchProviderCommon.ts`) :
  1. **`why=`** (les deux scripts) : le marqueur exact qui rend `cf=true` — `title`, `body`, `sel:#challenge-stage`… (`ChallengePageSelectors` testé sélecteur par sélecteur via `split(',').find`). Un `sel:…` **seul** signe un résidu caché = faux positif ; `title+body` = interstitiel réel.
  2. **`announce=`** (probe) : ce que la page déclare *avant tout rendu* — `captcha=<needed>` (`window.__captcha`, annonce JapScan) et `cf-chl=1` (`__cf_chl_opt`/`_cf_chl_opt`, options de démarrage de Cloudflare) → « annoncé, contrôle pas encore rendu » vs « pas de défi ».
  3. **`nav=`** (poller) : un `age` qui **décroît** = document remplacé sans que ce soit nous → compteur des rechargements auto du site, pour ne jamais confondre une boucle qu'il provoque avec la nôtre.
  4. **`dom=` marque les éléments cachés** (`0x0 (hidden)`), les **visibles d'abord** : un conteneur de défi résiduel se voit sans pouvoir expulser le markup rendu du dump (les `input` de formulaire courants, très nombreux en caché, sont justement ce risque).
- **Validé en amont** : fragment généré `why` exécuté sur 4 DOM de contrôle (résidu caché → `sel:#challenge-stage`, interstitiel FR → `title+body`, page propre → `isChallenge=false`, titre seul → `title`) ; `npm run check` 0/0 (versions 3.0.16), web **2352 tests / 41 fichiers** (+2 : flags annoncés, marquage/ordonnancement caché-visible), electron **30 tests** inchangés.
- **Zip reconstruit** : `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip`, **145 552 324 o**, hash de bundle **`MUP3JGTW`** (remplace `MUP2HX56`, à extraire par-dessus le dossier déjà sorti) ; marqueurs `why=`, `announce=`, `nav=`, `captcha=`, `cf-chl=1`, `(hidden)`, `deferred, challenge document` vérifiés dans `web/MUP3JGTW/DownloadTask.js`.
- **Trace à chercher après le test** : `poll#… cf=true widget=… frames=child=N age=… nav=… why=… announce=… dom=… site=… clr=…` — `why=` dit qui a déclenché le défi, `announce=` si la page annonce encore un défi, `nav=` si elle se recharge toute seule. À noter aussi ce que la fenêtre **affiche** (case à cocher ? page de sécurité JapScan ? rien du tout ?) et si elle se ferme seule : `Failed to find window with id N` signe une fenêtre détruite pendant que le poller tournait (timer d'interaction 150 s, fermeture par le flux, ou fermeture manuelle).

**10. Suite 1 oct. (3) — trace `MUP4KESP` : défi Cloudflare confirmé réel, widget jamais rendu, et la tenue ne finissait jamais**

- **Trace sur le zip `MUP3JGTW`** (clés `why=`/`announce=`/`nav=` = nouveau build, 46 warnings) :
  - **`announce=cf-chl=1`** → l'objet d'options `__cf_chl_opt`/`_cf_chl_opt` de Cloudflare est dans la page : le défi est **réel**, l'hypothèse du faux positif (section 9 a) est **écartée**. `why=` montre l'escalade des marqueurs round après round : `title` (« Un instant… ») → `title+body` (phrases FR du corps) → `title+body+sel:[name="cf-turnstile-response"]` (Turnstile a créé son champ de réponse caché) — le nouveau sélecteur mis à nu sort exactement là où on l'attendait.
  - **`widget=false` + `frames=child=0` + `dom=` sans aucun contrôle** : à poll#1/poll#2 le dump ne contient que la structure du site (`div.main-wrapper.WXlV2 | div.main-content | div.footer | div.footer-inner`), donc **ni iframe, ni input, ni label, ni bouton** ; plus tard `input#cf-chl-widget-kaymjj_response 0x0 (hidden)` apparaît → **Turnstile crée sa réponse mais jamais son iframe, rien n'est cliquable**. `nav=1` : un document remplacé une fois.
  - **`site=Interactive`** alors que le probe ne voit ni `#jc-overlay` ni `window.__captcha` dans le même round (branche à identifier, cf. correctif 3).
  - **`clr=changed` à chaque round, y compris poll#1 (7340 ms) → poll#2 (11915 ms) du même document** : la `cf_clearance` tourne pendant que le défi siège.
  - Session terminée par `PollForChallengeResolution: stopping poller … Failed to find window with id 7` (`poll#1 cf=- clr=error … cleared=false`).
- **Correctif 1 — la tenue ne finissait jamais** (`PlanScriptInjection`) : chaque `changed` exécutait `cookieSolvedAt = now`, donc **la grâce de 30 s redémarrait à l'infini** → le `force` n'était jamais atteint → aucune injection → la fenêtre vivait jusqu'à son propre timer (150 s) → exception, jamais de résultat. La deadline est désormais **absolue** : ancrée au *premier* changement, et **appliquée même si le churn continue** (`changed` au-delà de l'échéance → `force`). +2 tests.
- **Correctif 2 — distinguer une nouvelle clearance d'un churn** (`NextClearanceState(previous, raw, seen?)` → `{ baseline, changed, reappeared }`) : la valeur diffère de la baseline mais **a déjà été lue** → `reappeared`. Deux cookies `cf_clearance` portés sur la même URL peuvent s'alterner entre deux lectures CDP (`ReadClearance` prend le premier `find`), ce qui donnait `changed` à chaque round. Le poller note alors `clr=reappeared`, **ne met pas `cleared`** et ne démarre pas de tenue. La trace dira donc si CF **tourne réellement** (`changed` partout) ou si notre lecture **oscille** (`reappeared`) → seule donnée qui décidera si un correctif de sélection du cookie dans `ReadClearance` se justifie. +1 test (39 au fichier).
- **Correctif 3 — `site=Interactive` s'expliquera** : `JAPSCAN_CHALLENGE_DETECTION_SCRIPT` journalise la branche qui a décidé — `[KUMO] JapScanChallenge overlay:visible|overlay:hidden|captcha:needed|captcha:absent -> Interactive|None` — relais par le filtre de préfixe de `RemoteBrowserWindow` (`[JapScan]`/`[KUMO]` → console hôte). Réponses attendues : l'overlay est-il rendu *pendant que le probe ne le voit pas* (trou de diagnostic, et c'est là que vit le contrôle cliquable) ou `window.__captcha` existe-t-il au moment de la détection ?
- **Portes** : `npm run check` 0/0 (versions 3.0.16), web **2355 tests / 41 fichiers** (+3), electron **30/30**.
- **Zip reconstruit** : `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip`, **145 552 729 o**, hash de bundle **`MUP4KESP`** (remplace `MUP3JGTW`) ; marqueurs `reappeared` (DownloadTask.js), `JapScanChallenge` + `reason = 'overlay:'` + `' -> Interactive'` (HakuNeko.js, le connecteur y vit) vérifiés dans le build.
- **Trace à chercher après le test** : `clr=reappeared` **ou** `clr=changed` (les deux cas ne mènent plus à une tenue infinie : l'injection part au bout de 30 s maximum), la ligne `[KUMO] JapScanChallenge …`, l'**absence** de `Failed to find window`, puis `runScript: returned attempt=1`. Deux observations que la trace ne donne pas restent demandées : ce que la fenêtre **affiche** à l'écran, et le **résultat final** (chapitres listés ou bannière `Exception<…>` avec ses lignes `Fetch:`).

**11. Suite 1 oct. (4) — trace `MUP4KESP` : `JapScanChallenge -> None` et `nav=0`, le rechargement stall n'a jamais tiré, `site=Interactive` vient de l'amont**

- **Trace sur le zip `MUP4KESP`** (clés `clr=reappeared` + `JapScanChallenge` = nouveau build), lue du plus ancien au plus récent : **trois fenêtres de défi successives** (`redirect: Interactive url: https://www.japscan.foo/manga/-/`), chacune suivant le même schéma — `poll#1 age=6683 … clr=changed cleared=true` → `poll: cf_clearance changed but the challenge is still the current document, waiting…` → `ReloadStalledCloudFlareChallenge: deferred, challenge document is only 7680ms old (waiting 12000ms …)` → `poll#2 age=11405 … clr=reappeared cleared=false` → `poll#3 age=19990 … clr=reappeared cleared=false`. **`nav=0` partout : aucun `reload #N/3` n'a été déclenché, budget de 3 intact.**
- **`clr=reappeared`** confirme l'oscillation de lecture annoncée en section 10 (correctif 2) : la valeur revient à celle déjà lue, `cleared` repasse à `false`, la tenue ne repart pas. Le bon de contrôle « CF tourne-t-elle la clearance ? » reste donc ouvert côté `clr=changed`.
- **`[KUMO] JapScanChallenge captcha:absent -> None` à chaque round alors que `site=Interactive`** : la détection **propre** de JapScan rend `undefined` (ni `#jc-overlay` rendu, ni `window.__captcha`) → ce document **n'est pas** la page de sécurité du site. C'est le défi Cloudflare servi *par-dessus* le squelette JapScan : `why=title+body`, `announce=cf-chl=1`, `dom=` = `div.main-wrapper.WXlV2 | div.main-content | div.footer | div.footer-inner`, `frames=child=0`, aucun contrôle cliquable (parfois `input#cf-chl-widget-kaymjj_response 0x0 (hidden)` seul).
- **`site=Interactive` : investigation close, pas un bug de notre côté.** `AntiScrapingDetection.js` (obfusqué) exporte `AddAntiScrapingDetection(z, e = /^https?:/)` — motif par défaut qui accepte **toutes les URLs** — et enregistre lui-même **4 détections internes sans motif**, dont une renvoie une `FetchRedirection` selon son script. Le filtre de motifs ne s'applique donc qu'aux connecteurs (CrunchyScan `crunchyscan.org`, JapScan `japscan.[a-z]{2,4}`, …), et `CheckAntiScrapingDetection` préfère `None` puis `Interactive` : JapScan rend `undefined`, l'interne rend `Interactive`. Aucun correctif ; `[KUMO] JapScanChallenge …` sert désormais à prouver que **notre** détection dit `None`.
- **Cause racine du blocage (la vraie) — le rechargement stall n'a jamais tiré** : `doCheck` exigeait une clearance **fraîche** (`clearance !== clearanceBaseline && !== lastReloadedClearance`) ; avec deux cookies qui s'alternent, cette condition ne se vérifie que ~50 % des checks, et le backoff (5 s → 10 s → 20 s) ne donne que ~2 checks dans les 20 s observés → ni l'un ni l'autre n'a coïncidé avec un âge ≥ 12 s → `nav=0`, silence total, fenêtre laissée à son propre timer.
- **Correctif — helper pur exporté `PlanStalledChallengeReload({ isChallenge, hasRealWidget, widgetEverSeen, age, freshClearance, remaining })` → `'reload' | 'defer' | 'wait'`, deux raisons indépendantes toutes deux bornées par la grâce de 12 s** :
  1. **Aucun contrôle n'a *jamais* été rendu ici** → après la grâce, il n'y a rien qu'un rechargement pourrait remettre à zéro → rechargement **déterministe**, sans clearance ; le tour CDP `ReadClearance` est même sauté tant que `widgetEverSeen` est faux.
  2. **Le stall documenté** (clearance fraîche sur le même document) reste valable **quand un contrôle a déjà été vu** — cas CrunchyScan, comportement inchangé.
  - `widgetEverSeen` est **par document** : l'âge du probe (`performance.now()`) qui *décroît* signe un nouveau document et remet le drapeau à zéro (donc aussi après un rechargement que nous avons déclenché). +8 tests.
  - Journal `reload budget exhausted (3/3), the challenge stays for <url>` : le budget parti n'est plus un silence inexplicable.
- **Diagnostic 1 — source des ressources** : le probe liste désormais `[src*="cloudflare" i]`, `[src*="cdn-cgi" i]`, `[href*="cdn-cgi" i]` et **append la source** à chaque entrée (`script 0x0 https://challenges.cloudflare.com/turnstile/v0/api.js (hidden)`) → distingue « l'api.js n'est jamais arrivée » (réseau/CSP) de « demandée mais refusée ». +1 test.
- **Diagnostic 2 — erreurs de la fenêtre lecteur** : `RemoteBrowserWindow` relaie en plus `level === 'error'` (au-delà des préfixes `[JapScan]`/`[KUMO]`) dans la console hôte → échec de chargement de l'api.js ou violation de CSP visible dans le F12 de l'application, pas seulement dans celui de la fenêtre.
- **5ᵉ occurrence du piège backtick** : un backtick dans un commentaire **intérieur** à `CHALLENGE_WIDGET_PROBE` ferme le template literal → `PARSE_ERROR` oxc au transform (retiré). Et 6 warnings `tsdoc-param-tag-with-invalid-name` pour les `@param options.x` du helper → réécrit en prose pour garder `check` 0/0.
- **Portes** : `npm run check` 0/0 (versions 3.0.16), web **2364 tests / 41 fichiers** (+9), electron **30/30**.
- **Zip reconstruit** : `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip`, **145 553 171 o**, hash de bundle **`MUP5YWG1`** (remplace `MUP4KESP`) ; marqueurs `PlanStalledChallengeReload`, `no control rendered for`, `reload budget exhausted`, `[src*="cloudflare" i]` (DownloadTask.js) et `|| level === "error"` (main.js) vérifiés dans le build. **L'ancien dossier extrait `bundle\chainsmokerneko-electron-v3.0.16-win32-x64` doit être supprimé avant l'extraction** (pas de recouvrement).
- **Trace à chercher après le test** : `[KUMO] ReloadStalledCloudFlareChallenge: reload #1/3 (no control rendered for 12xxxms) for <url>` **déterministe** ~12 s après chaque défi sans contrôle (au lieu du `nav=0` silencieux), puis soit `poll#… widget=true` (le widget finit par se rendre), soit `reload budget exhausted (3/3)` ; `dom=script … challenges.cloudflare.com/…` dira si l'api.js est au moins demandée et une ligne relayée en `[error]` si elle échoue. Budget épuisé sans résolution = clearance non acceptée côté CF → repli `CLOUDFLARE.md` §3/§8. Restent toujours demandés : ce que la fenêtre **affiche** à l'écran et le **résultat final** (chapitres ou `Exception<…>`).

**12. Suite 1 oct. (5) — trace `MUP5YWG1` : le rechargement tire enfin, l'api.js est bien chargée, et la fenêtre meurt vers 20 s**

- **Trace sur le zip `MUP5YWG1`** :
  - **`[KUMO] ReloadStalledCloudFlareChallenge: reload #1/3 (no control rendered for 13206ms) for …/manga/centuria/`**, précédé de `deferred, challenge document is only 8191ms old` → **le helper `PlanStalledChallengeReload` a tiré déterministement** là où `MUP4KESP` restait à `nav=0` : le correctif de la section 11 est validé en conditions réelles.
  - **`dom=` avec les sources** (diagnostic 1 de la section 11) : `script 0x0 /cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1?ray=… (hidden) | script 0x0 https://challenges.cloudflare.com/turnstile/v0/b/d76908a69eab/api.js?load=zQFR (hidden) | input#cf-chl-widget-f6qb8_response 0x0 (hidden) | div.main-wrapper.WXlV2 …` → **l'api.js Turnstile est chargée** et son champ de réponse existe : ce n'est donc ni un échec réseau/CSP du bootstrap, ni un script jamais demandé. Le widget, lui, **ne se montre toujours jamais** (`frames=child=0`, aucune iframe).
  - **Un `[error]` relayé** (diagnostic 2) : `%c%d font-size:0;color:transparent NaN` avec pour origine `https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/f/av…` — cette URL de frame **contredit `child=0`** : la frame existe soit dans une shadow root fermée (inatteignable par `querySelector`), soit elle a existé entre deux sondages. Non tranchable avec les champs DOM actuels → d'où `cdpFrames=` plus bas.
  - **`[KUMO] JapScanChallenge captcha:absent -> None`** à chaque round, avec `why=title+body+sel:[name="cf-turnstile-response"]` puis `why=title` : les marqueurs de corps du défi disparaissent entre deux rounds (Cloudflare fait évoluer la page sans navigation), et notre détection propre dit toujours « pas de page de sécurité JapScan ».
  - **Nouveau blocage** : ~4 s après `redirect: Interactive` (donc après le rechargement) → `PollForChallengeResolution: stopping poller … Error: … Failed to find window with id 6!` puis `poll#1 cf=- widget=- site=- clr=error:… cleared=false` → **la fenêtre 6 a disparu** et `Items: 0/0` reste. Tous les chemins de fermeture côté web passent par `destroy()` ; les timers (60 s et 150 s) sont bien réinitialisés par `enterInteractive()`, donc la cause est soit `runScript`, soit une fermeture **externe** (clic sur la fenêtre, crash du renderer) — les deux étaient **indiscernables** dans la trace, et c'est ce point qui bloque à présent.
- **Instrumentation ajoutée** :
  1. **`destroy(reason)`** : les 10 appels (5 upstream + 5 fork) passent leur raison — `fetch timeout`, `interactive timeout (150s)`, `script settled attempt=N`, `script failed attempt=N: <err>`, `classification failed`, `open failed` — journalisée `[KUMO] FetchWindow: closing window (<raison>) for <url>` **avant** toute fermeture.
  2. **Côté electron** : un `closed` **non** provoqué par notre `CloseWindow` → `[ReaderWindow:N] [warning] window closed without CloseWindow (user, crash or OS)` relais dans la console hôte, et `render-process-gone` → `[ReaderWindow:N] [error] renderer gone: <raison>` ; `CloseWindow` marque `closingWindows` pour ne jamais signaler nos propres fermetures.
  3. **`cdpFrames=`** : quand `cf=true && widget=false`, le poller demande `Page.getFrameTree` au débogueur (même canal CDP que `Network.getCookies`) et journalise l'arbre réel des frames. Une frame `challenges.cloudflare.com` visible alors que `frames=child=0` prouverait qu'un widget **existe** et que nos sondes sont aveugles (shadow root fermée) — donc qu'un rechargement remettrait à zéro un contrôle cliquable ; `none` confirmerait qu'il n'y a vraiment rien.
- **Portes** : `npm run check` 0/0 (versions 3.0.16), web **2364 tests / 41 fichiers**, electron **30/30**.
- **Zip reconstruit** : `app/electron/bundle/chainsmokerneko-electron-v3.0.16-win32-x64.zip`, **145 553 676 o**, hash de bundle **`MUP7FWN6`** (remplace `MUP5YWG1`) ; marqueurs `FetchWindow: closing window`, `cdpFrames=`, `Page.getFrameTree`, `script settled attempt=`, `interactive timeout (150s)` (DownloadTask.js) et `closingWindows`, `window closed without CloseWindow`, `renderer gone:`, `level === "error"` (main.js) vérifiés dans le build. L'ancien dossier extrait `bundle\chainsmokerneko-electron-v3.0.16-win32-x64` doit être supprimé avant l'extraction.
- **Trace à chercher après le test** : la ligne **`[KUMO] FetchWindow: closing window (<raison>) for <url>`** qui précède immédiatement `Failed to find window with id N` (c'est elle qui dit *qui* a fermé la fenêtre), `cdpFrames=` à côté de `frames=child=0`, et `window closed without CloseWindow (user, crash or OS)` / `renderer gone:`si la fermeture vient d'ailleurs que l'application.

**13. Décision 1 oct. (6) — arrêt du sujet Cloudflare ; parcours `Plugin Selection` validé, ajout d'URL abandonné**

- **Décision de l'utilisateur** : on arrête de chercher la boucle de défi (aucun résultat reproductible : un run passe avec `cf=false`, le suivant tourne avec l'interstitiel). **Parcours retenu : la boîte `Plugin Selection`**, seul chemin qui liste les mangas, et **l'ajout d'URL est abandonné** — l'utilisateur cherchera le nom dans la liste. Aucun code lié à l'ajout d'URL n'a été écrit ni committé : rien à supprimer, rien à retirer dans les marqueurs d'injection. Le sujet n'est à rouvrir que sur demande explicite.
- **Observation consignée, sans suite** : sur `Four Knights Of The Apocalypse 255 VF`, la fenêtre de défi est passée seule à **`Vérification réussie. En attente de www.japscan.foo…`** — la vérification Cloudflare **peut** se terminer toute seule quand on la laisse vivre. C'est l'argument à retenir si le sujet est rouvert : le rechargement déclenché après `CHALLENGE_WIDGET_RENDER_GRACE` (12 s) peut interrompre une vérification en cours et produire exactement la boucle observée. Aucune modification effectuée pour autant.
- **État figé** : zip **`MUP7FWN6`** (145 553 676 o), `npm run check` 0/0, web 2364 tests / 41 fichiers, electron 30/30 ; 2 commits locaux (`680bfcd88`, `08ff821e8`) et les éditions de session **non committés** sur `chainsmoker` ; push uniquement sur demande explicite, jamais `origin` ni `master`.

**14. Publication de la 3.0.17 (1 oct.)**

- **Poussé sur `fork/chainsmoker` en deux fois** : `2a6c410b2..f7e43a7a1` (`680bfcd88` fix des requêtes simples, `08ff821e8` docs, `e88b1d589` fix du stall de défi, `f7e43a7a1` docs) puis `f7e43a7a1..be93864eb` avec le tag `3.0.17`. Rien sur `origin`, rien sur `master`.
- **Bump** : 4 manifests (`package.json`, `web/`, `app/electron/`, `app/electron/build/`) + sections `## [3.0.17] - 2026-10-01` dans `CHANGELOG.md` **et** `CHANGELOG.en.md`. Vérification faite au passage : `scripts/bump-version.mjs <version>` fait exactement les mêmes écritures (ces 4 manifests + une section du jour dans le seul `CHANGELOG.md`), l'EN se renseigne à la main — donc l'écriture manuelle était équivalente.
- **Portes** : `npm run check` vert (versions 3.0.17), web 2364 tests / 41 fichiers (garde-fou du changelog compris), electron 30/30.
- **CI run `36833494055`** : premier passage vert sur Windows (10m32) et Linux (1m52), **macOS échoué après la création du DMG** — `hdiutil detach` rendu « Resource busy », 3 tentatives, `app/tools.mjs` jette à la dernière → `Publish release` ignoré. **Relance du seul job en échec** (`gh run rerun --failed`) : macOS ✓ 3m15s puis **Publish release ✓ 37s**. Flaky du runner macOS, sans rapport avec le code (la 3.0.16 était passée du premier coup) — l'artefact Windows/Linux du premier passage est conservé par la relance.
- **Release publiée** : <https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.17>, 2026-10-01 08:16 UTC, 10 bundles (`win32-x64`/`ia32`/`arm64` setup + zip, `darwin-x64`/`arm64` .dmg, AppImage x64, .deb amd64), lien *Full Changelog* `3.0.16...3.0.17` automatique. **Aucun zip local** pour cette version : tout passe par la release du dépôt (décision utilisateur).
- **Nettoyage effectué (2,44 Go)** : dossier extrait `bundle\chainsmokerneko-electron-v3.0.16-win32-x64`, les 6 dossiers de staging `.tmp` (hakuneko 3.0.5 / 3.0.7 / 3.0.8, chainsmokerneko 3.0.9 / 3.0.15 / 3.0.16), `probe-install`, `probe-profile`, `probe.log`, `bundle-full.log`. Conservés : `.tmp\electron-zips` (cache du binaire Electron, réutilisé à chaque build), `.tmp\nsis`, les scripts `drm-grep.mjs` et `japscan-http-probe.mjs`, le zip `MUP7FWN6` et `web\build\MUP7FWN6`.
- **Auto-update validée en réel** : passage **3.0.16 → 3.0.17** par l'auto-update de l'application, confirmé par l'utilisateur. Ça valide la boucle complète de cette version en conditions réelles : tag poussé sur `fork` → CI → release publiée avec ses bundles → l'application propose la mise à jour et l'applique (canal = releases du fork, comme depuis la 3.0.10). si la fermeture vient d'ailleurs que l'application.

**15. Fix du connecteur Comix (7 oct.) — `__axios.get is not a function` puis images en `403`**

- **Symptôme** : `Plugin failed to load items — Error invoking remote method 'RemoteBrowserWindowController:ExecuteScript': TypeError: __axios.get is not a function` (Source : *Kamudo* - *Comix*) sur la liste des items, alors que la liste médias affichait encore 92 387 titres (restes du cache d'une session antérieure : les trois scripts partagent le même `ScriptAxios`).
- **Cause racine 1 — le build du site a regroupé ses exports** : dans le chunk `env-*`, l'export `x` qui portait l'instance axios est redevenu un helper `e=>aa(t,e)` — **une fonction**, donc le garde `typeof !== 'function'` passait — mais sans `.get` → exception dans `ScriptMangas`, `ScriptChapters` et `ScriptPages`. La cliente est désormais l'export `T` : `{ get, post, put, patch, delete }` avec `get = async (e,t) => (await ho.get(e,t)).data`, c'est-à-dire une cliente qui **renvoie directement la payload**, pas la réponse axios.
- **Correctif 1 (`ScriptAxios`)** : le client est repéré **par forme** — première valeur d'export (module + `default`) dont `get/post/put/patch/delete` sont des fonctions, sinon instance axios brute (`request` + `interceptors`) — et `__get` désencapsule selon la forme de la réponse (`status` number + `headers` + `config` → `.data`, sinon la valeur telle quelle). Les trois scripts passent à `const data = await __get(...)` ; plus aucun nom d'export en dur → reproductible au prochain déploiement du site.
- **Cause racine 2 — le CDN images refuse tout `Referer`** : hébergeurs tournants (`1xx.softvisualstudio.site` côté Cloudflare, `rnn-d.kkplayer.wtf` côté 31.43.191.33). Sans `Referer` → **200 `image/webp`** ; avec `https://comix.to/`, la page de chapitre, **ou l'origine de l'image elle-même** → **403** (`Attention Required! | Cloudflare`). Or `FetchPages` forçait `Referer: this.URI.href` et `@Common.ImageAjax()` joint toujours `Referer: paramètre ?? origine` → l'application recevait `Exception<FetchProvider_Fetch_Forbidden>` sur chaque image.
- **Correctif 2 (`FetchImage` maison)** : `@Common.ImageAjax()` retiré au profit d'un `FetchImage` avec `referrerPolicy: 'no-referrer'` (aucun `Referer` n'est plus attaché aux `Page`), la façon qu'a le lecteur du site de charger ses images ; `Fetch()` de la plateforme garde la validation (un `403` reste signalé, pas de blob HTML silencieux).
- **Échec e2e qualifié : hôte mort, pas de régression** — le chapitre 66 des fixtures est intégralement servi par `rnn-d.kkplayer.wtf`, injoignable depuis la machine, **le navigateur et curl**, avec une résolution DNS publique (Cloudflare **et** Google) identique à la locale : le site lui-même ne peut plus l'afficher. Sur HEAD propre, 4/5 tests Comix tombaient déjà (le bug API) ; avec le fix, seul le blob échouait. Décision utilisateur : `Comix_e2e` et le flux comix de `CloudflareList_e2e` repointés sur le **chapitre 232** (hôte sain), avec note dans les deux fichiers. Fichier de diagnostic temporaire `ComixProbe_e2e.ts` supprimé après validation.
- **Portes** : `npm run check` **0/0** (versions 3.0.18, `tsc` web + electron, `eslint`, `svelte-check` 0 erreur, `vue-tsc`, `check:rules`) · unitaires **web 2364 / 41 fichiers + nw 1 + electron 30** · e2e `Comix_e2e` **5/5** (avec PornComix 5/5 et GedeComix 5/5), `CloudflareList_e2e` **5 passed / 1 skipped** (crunchyscan skip par conception) dont le **listing comix complet (~93 396 titres, 122 s)** et le flux chapitres → pages → image.
- **État** : version **3.0.18** (4 manifests via `scripts/bump-version.mjs` + sections `## [3.0.18] - 2026-10-07` en FR et EN), fichiers modifiés **non committés** ; push uniquement sur demande explicite, jamais sur `origin` ni `master`.

**16. Fiabilisation du connecteur Comix (8 oct.) — l'aléatoire venait du pool, pas du site**

- **Constat utilisateur** : « c'est encore trop aléatoire pour comix » — `Page fetch from 18.1 timed out after 15000ms` en rafale sur le chapitre 18.1 de *Kamudo*, alors que le même chapitre passe en 3,7 s au banc dès que l'hôte répond (15/15 en 0,9 s avec le throttle corrigé).
- **Relevé de topologie du CDN (sondages via la page du site)** : les jetons `/hi/<jeton>` valent sur **tout hôte de la même famille** (swap `rxn.warmhomemarket` ↔ `rxn.andrewsnotes` : 200, mêmes octets) mais `404` hors famille (`rxn` ↔ `447.*` ↔ `c150.kkplayer.wtf`) — le préfixe d'hôte *est* le cluster de stockage. L'API ne tourne jamais les hôtes (4 appels consécutifs → identiques), aucun frère DNS (`c149/c151.kkplayer.wtf` : NXDOMAIN) : le chapitre 18.1 n'a qu'**un seul hôte**, et le site n'a ni miroir, ni `onerror`, ni champ miroir dans l'API → la résilience ne peut venir que du connecteur. Jetons multi-usage, déterministes, valides **≥ 14 min sans renouvellement** (sondage minuté, 200 constant) : aucun code de renouvellement nécessaire ; les `404` massifs de début de session venaient de jetons retranscrits à la main dans une sonde — toujours prendre les URL depuis la payload de l'API.
- **Bug n°1 reproduit au banc (interception CDP = hôte mort) : la panne se propage** — `FetchImage` s'exécutait sans borne dans `imageTaskPool` (le `WithTimeout` 15 s de `DownloadTask` ne rejette que la promesse, il n'annule jamais la requête) : les 4 requêtes en vol sur le domaine mort gardaient les workers bloqués, et le chapitre suivant — servi par un hôte en pleine santé — mourait **0/20 en attente de worker**, même après rétablissement de l'hôte. C'est la « randomité » : un chapitre tombé sur un hôte mort empoisonne toute la suite de la file d'attente.
- **Bug n°2 reproduit : le plafond des ~57 pages** — le budget de 15 s part au lancement de **toutes** les pages, alors que le throttle `RateLimit(4, 1)` ne démarrait les requêtes qu'à 4/s : au-delà de ~57 pages, la queue meurt en file avec `timed out after 15000ms` sans jamais avoir touché le réseau (mesuré : chapitre 232, 183 pages → **58 récupérées** alors que l'hôte répondait en 50 ms).
- **Correctif (`Comix.ts`, v3.0.19)** : (a) borne **par requête** de 15 s à partir du démarrage réel de la tâche (attemptSignal + `SetTimeout` de `BackgroundTimers`) : la requête est annulée et le worker libéré ; (b) **refroidissement 20 s par hôte** (`imageHostCooldowns`) après un échec réseau : les pages restantes échouent instantanément avec `Image host unreachable` au lieu d'empiler de nouvelles attentes sur un hôte mort, et la reprise est automatique à l'expiration — une erreur `TypeError` passager bénéficie d'une reprise unique à 500 ms, une réponse HTTP non-`ok` n'active **pas** le refroidissement (l'hôte a répondu, il est vivant) ; (c) throttle du pool **4 → 20 req/s** (concurrence inchangée : les 4 workers du `TaskPool` bornent les sockets) ; (d) non-`ok` rejeté avec le statut — fin des trous silencieux où un blob HTML passait pour une image ; (e) `signal` null toléré (`WebsitesFixture` appelle `entry.Fetch(priority, null)` — régression attrapée au premier passage e2e).
- **Banc de non-régression `ComixBench_e2e.ts` (supprimé après validation, décision utilisateur — comme `ComixProbe_e2e`, les chiffres restent ici)** : 3 scénarios — chapitre sain, panne simulée (interception CDP sur `kkplayer.wtf`, la panne **continue** pendant le chapitre suivant), gros chapitre 183 pages. **Avant** : 15/15 en 3,7 s · 0/15 puis **0/20** · **58/183**. **Après** : 15/15 en 0,9 s · 0/15 puis **20/20 en 1,2 s** · **183/183 en 11 s**.
- **Portes** : `npm run check` **0/0** (versions 3.0.19, `tsc` web + electron, `eslint`, `svelte-check` 0 erreur, `vue-tsc`, `check:rules`) · unitaires **web 2364 / 41 fichiers** · e2e zone **5 fichiers / 23 passed + 1 skipped, exit 0** (`Comix_e2e` 5/5, `ComixBench` 3/3, `CloudflareList` 5/1 dont listing comix ~93k titres, `PornComix` 5/5, `GedeComix` 5/5). Un premier passage e2e était sorti en code 1 malgré des tests verts : erreur de teardown intermittente (`Target.closeTarget`), absente du passage suivant (exit 0) — à relancer avant de conclure à une régression.
- **Limite connue (non corrigée, à décider)** : le budget 15 s de l'engine inclut toujours l'attente en file — un chapitre de plusieurs centaines de pages sur un hôte lent (>0,3 s/image) peut encore perdre sa queue ; corriger cela touche `DownloadTask`, partagé par tous les connecteurs, et n'a pas été fait sans instruction explicite.
- **État** : **3.0.19 publiée** — commit `7de443701` (« fix(comix): requetes images bornees, hote mort en refroidissement et throttle du pool », footer `🤖 Generated with Codebuff`) poussé sur `fork` uniquement, tag `3.0.19` poussé, CI tag `37742508029` **verte en 14m43**, release **Latest** avec 10 artefacts le 8 oct. à 07:32 Z ; banc `ComixBench_e2e.ts` supprimé après validation (décision utilisateur). Push uniquement sur demande explicite, jamais sur `origin` ni `master`.
- **Incident de clôture (8 oct., ~07:07→)** : pendant la validation finale, **l'API comix.to a répondu `500` sur toutes ses routes** (~130 ms, erreur immédiate), y compris depuis la page du site avec le client axios **du site** — aucune implication du code de la forge. `Comix_e2e` retombait alors 4/5 en `Error invoking remote method 'RemoteBrowserWindowController::ExecuteScript': AxiosError … status code 500` (liste manga/chapitre/pages + blob), `PornComix` et `GedeComix` verts. Ce n'est **pas une régression** : le code était déjà validé 5/5 et zone complète verte (exit 0) sur ce même build, et la CI de push ne lance **aucun e2e sur site vivant** (typecheck/lint/build/bundles seulement) — la release n'en dépendait pas. Re-tentative de `Comix_e2e` dès le retour de l'API.

**17. Budget horaire de la vérification des mises à jour (8 oct.) — le quota GitHub avait été épuisé**

- **Constat utilisateur** : le panneau « What's new » affiche « Up to date — v3.0.18 » alors que la 3.0.19 est publiée.
- **Cause** : `AppUpdate.Check()` interroge `api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest` **sans token** → quota **60 requêtes/heure par IP**, retrouvé épuisé (`403` + `X-RateLimit-Remaining: 0`, remise à zéro calculée à 08:08:53 Z) ; comme `if (!response.ok) return null`, **l'échec est identique à « pas de mise à jour »** et le panneau affiche « Up to date » par prudence (commentaire explicite dans `WhatsNew.svelte`). Immédiatement après la remise à zéro, le même endpoint (même User-Agent que l'app) a répondu `200 → tag_name: 3.0.19` : mécanisme sain, seul le quota était en cause. L'asset attendu par l'installateur (`ChainsmokerNeko-v3.0.19-win32-x64.zip`) est bien présent dans la release.
- **Ce qui consommait le quota** : chaque clic sur « Check for updates » (Sidenav **et** panneau What's new) = une requête neuve — le store ne dédoublonne que les appels **concurrents** — plus 1 au démarrage (`UpdateNotification`, garde `checked` une fois par session) ; les notes de release du panneau viennent du changelog embarqué (zéro requête) ; `gh` CLI est **authentifié** (quota 5000/h séparé, jamais la cause).
- **Correctif (3.0.20, `app/electron/src/ipc/AppUpdate.ts`)** : `UPDATE_CHECK_INTERVAL_MS = 60 min` revendiqué **avant** l'envoi (`lastCheckAt` / `lastCheckResult` / `pendingCheck` sur l'instance) ; dans l'intervalle, tous les déclencheurs reçoivent le dernier résultat **sans réseau** ; un échec consomme aussi le budget (pas de tempête de re-essais sur service hors ligne ou limité) ; les appels concurrents partagent la requête en vol. Le main electron est le **seul** point réseau (le build nw renvoie `null` statique — rien à faire de ce côté).
- **Portes** : 3 nouveaux tests (budget horaire avec bordure, échec qui consomme le budget, appels concurrents → une seule requête) → electron **33/33** ; `npm run check` **0/0** ; unitaires **web 2364 + nw 1 + electron 33, exit 0**.
- **Reste ouvert** : la passe `Comix_e2e` post-3.0.19 est toujours bloquée — API comix.to en `500 "LOADING Redis is loading the dataset in memory"` (60/60 sondes en 500 de 07:39 à 07:59 Z, toujours 500 à 08:21 Z) ; à retenter dès le rétablissement.
- **Limite connue assumée** : l'état d'échec reste affiché « Up to date » (distinction erreur/à jour proposée, non retenue pour cette version) ; le budget est en mémoire vive — un redémarrage de l'app autorise une nouvelle vérification (1 par démarrage + 1/heure d'exécution).

**18. Retour à la 3.0.20 + Comix « env chunk not loaded » (10 oct.)**

- **Décision utilisateur** : « tu as créé beaucoup trop de régressions, oublie tout ce qui a été fait après la 3.0.20, on reste à utiliser le plugin pour JapScan ». → `git reset --hard 3.0.20` sur `chainsmoker` (HEAD `77a332c1f`). Les 4 commits écartés (refactor ChallengeSession, trace disque + harnais de rejeu, 2 commits docs) restent récupérables : branche **`backup/pre-rollback-3.0.22`** (et `challenge/trace-persistante`), copies de travail dans `.tmp/rollback-3.0.20/`. Rien n'a été poussé.
- **Symptôme après le retour** : `Plugin failed to load items — … ExecuteScript: Error: Comix: env chunk not loaded` (Source : *Kamudo* - *Comix*).
- **Cause** : le connecteur localisait la cliente HTTP du site par le **nom du chunk** — `performance…find(url => url.includes('/env-'))` — or le build du 9 oct. a regroupé ses bundles : il n'y a **plus aucun chunk `env-*.js`** (vérifié dans l'onglet navigateur : 0 match sur `/browse`, fiche titre et lecteur ; le client habite désormais dans `tmonyg-<hash>.js`). Le garde jetait donc l'exception avant même tout essai, sur les 3 scripts (`ScriptMangas`, `ScriptChapters`, `ScriptPages`).
- **Correctif (`web/src/engine/websites/Comix.ts`, seul fichier modifié)** : `ScriptAxios` garde la détection **par forme** (`get/post/put/patch/delete` tous fonctions, sinon instance axios brute) mais remplace le nom de chunk par un **balayage des scripts `.js` déjà chargés** : l'URL `env-` reste le premier candidat (compatible un retour au nom), sinon chaque chunk chargé est importé jusqu'à trouver la cliente. `import()` d'un module déjà évalué renvoie le cache : le balayage ne ré-exécute rien. Les messages d'erreur passent à `http client not found in the loaded scripts`.
- **Validation page réelle** (onglet navigateur, scripts exécuteés tels quels) : listing `/manga` → 100 titres/page, 93 531 au total ; chapitres du titre *The Spark in Your Eyes* → 1032 chapitres ; pages du chapitre 232 → 183 URL ; image → 200, **64 546 o `image/webp`** — exactement la valeur d'attente du fixture `Comix_e2e`.
- **Validation dans l'app** (`.tmp/comix-app-check.mjs` : vrai build, vraie surface `window.HakuNeko.PluginController`) : `{ chapters: 1032, pages: 183, image: { size: 64546, type: image/webp } }`, exit 0. **Confirmation utilisateur** via l'UI : liste 20/20 chapitres, chapitre téléchargé.
- **Portes** : `npm run check --workspace=web` **exit 0** (tsc, eslint, svelte-check 0/0, vue-tsc, check:rules) ; `npm run build:web` et build electron **exit 0** ; aucun e2e relancé (Cloudflare interactif, profil temporaire sans clearance).
- **Piège recontrété au lancement** : deux instances successives sont restées bloquées sur le splash « Loading ... » puis ont quitté, avec `Unable to move the cache: Accès refusé` + `quota database … Failed to reset` — le profil Roaming était encore tenu par l'instance précédente (fermeture non garantie avec `Stop-Process`). Un simple relancement (après libération) a démarré proprement : titre `ChainsmokerNeko v3.0.20`, port **64210**.
- **État** : `chainsmoker` = tag **3.0.20** + **1 seul diff non committé** (`Comix.ts`, +22/-8). JapScan reste sur son flux **plugin** (voie lecteur/préload d'origine, aucune des couches ajoutées après la 3.0.20 n'est active). App relancée sur le build local, profil Roaming, clearance renouvelée en arrière-plan au démarrage.
- **Publication 3.0.21 (10 oct., 13:48 Z)** : commit `16f0a9075` (fix Comix + bump + changelogs FR/EN + addendum 18), **force-push** de `chainsmoker` (`8296e99ab...16f0a9075`, validé par l'utilisateur) — les 5 commits retirés restent joignables sur `challenge/trace-persistante` (tip `fc71d277d`), seul le merge `8296e99ab` n'a plus de référence ; tag `3.0.21` poussé. CI **verte** : run branche `38056234961` (13m16) et run tag `38056259647` (Typecheck & Build + les 3 bundles + Publish release tous `success`). Release **Latest** « ChainsmokerNeko 3.0.21 » avec **10 artefacts** (win32 x64/ia32/arm64 setup+zip, darwin x64/arm64 .dmg, AppImage x64, .deb amd64), lien *Full Changelog* `3.0.20...3.0.21`. Portes locales avant push : `npm run check` 0/0, unitaires **web 2364 + electron 33**, `check:versions` 0. Aucun e2e relancé (Cloudflare interactif) — la validation Comix vient du site réel et de l'app.
- **À surveiller** : la 3.0.21 est la première release sur la base 3.0.20 remise à plat — l'auto-update 3.0.20 → 3.0.21 n'a pas été testée en réel depuis cette session (les runs précédents validaient la chaîne sur 3.0.16 → 3.0.17).

**19. Comix : défi anti-bot visible + e2e vivant passé (12 oct.)**

- **Reprise après coupure** : le travail a démarré depuis les diff Comix/CHANGELOG déjà présents. Vérification de sécurité : branche `chainsmoker`, aucun commit/push ; `app/electron/build/package.json` et les sondes `_probe_*` / `_tmp_*` étaient déjà modifiés ou non suivis et n'ont pas été intégrés aux notes.
- **Correction du test e2e** : `Comix_e2e.ts` avait un temps de test de 15 s alors que le parcours ouvre les fenêtres Comix visibles et dépend d'un chargement vivant pouvant déclencher le contrôle. Les budgets du container, child et entry sont passés à 180 s, cohérents avec la fenêtre `FetchWindow` ; le test reste un e2e réel, pas un mock ni un bypass de challenge.
- **Validation** : `npm run check` exit 0 — contrôle versions 3.0.21, typecheck TS web/electron, ESLint, svelte-check (0 erreur/avertissement), vue-tsc, coding rules. `npm run test:e2e -- web/src/engine/websites/Comix_e2e.ts` a échoué **avant de lancer Vitest** : le script rebuild tous les workspaces et `app/nw` tente un `npm install --omit=dev` dans `app/electron/build`, rejeté par npm `EALLOWSCRIPTS` (erreur connue de la config scripts). Le parcours effectif a ensuite été lancé par `node node_modules/vitest/vitest.mjs run --config=test/vitest.websites.ts web/src/engine/websites/Comix_e2e`; il reconstruit Comix sur `web/build`, démarre l'application Electron locale sur `https://localhost:5000`, et l'e2e cible est passé : initialisation 2,836 ms, fiche titre 34,741 ms, chapitres 20,393 ms, page/blob réussi ; fichier Comix 5/5 (60,003 ms). Vitest a également découvert PornComix et GedeComix dans ce config : **3 fichiers, 15/15, exit 0**. La fenêtre Comix du run a accédé directement aux données, sans puzzle humain demandé ; le CAPTCHA n'a donc pas été éprouvé en résolution réelle, et aucun contournement automatique n'est revendiqué.
- **Limite de reproduction** : l'observation 403 `captcha_required` provient du parcours précédent et peut fluctuer selon le site/session. Le test vivant a passé sans intervention humaine, ce qui valide le chemin sain mais pas le cas défi. Les fenêtres Comix restent visibles pendant extraction et le connecteur rapporte une erreur explicite si aucune donnée décodée n'arrive dans son budget.
- **Docs** : les sections Comix de `CHANGELOG.md` et `CHANGELOG.en.md` sont rectifiées pour décrire le résultat réel : e2e 15/15, aucun CAPTCHA résolu dans ce run.
- **Version 3.0.23 publiée (12 oct., décision utilisateur : « publie une 3.0.23 avec les correctifs, push et commit »)** : bump des 4 manifests via `scripts/bump-version.mjs` (3.0.22 → 3.0.23, le 3.0.22 étant resté une préparation locale jamais committée) ; sections `## [3.0.23] - 2026-10-12` en FR et EN (les notes Comix, d'abord placées sous [3.0.21], ont été **déplacées dans cette section** — [3.0.21] ne garde que son contenu publié le 10 oct.) ; `npm run check` **0/0** (versions 3.0.23) + garde-fou `lib/changelog_test.ts` **14/14** ; bundle local **`app/electron/bundle/chainsmokerneko-electron-v3.0.23-win32-x64.zip`** (**145 558 315 o**, buildID `MV4YE5CR`, sha256 `8e7af3782fbb1251b4e732881f5bf5b89b2180a381d8212e449d0e0a20c0ea44`). Marqueurs vérifiés dans les artefacts : `__comixCapture` (6), `security check is visible; complete it in this window and retry` (3), 4 manifests `3.0.23`. Push et tag `3.0.23` sur `fork/chainsmoker` uniquement (jamais `origin` ni `master`) ; résultat CI/release à compléter ci-dessous.

- **Publication 3.0.23 (12 oct.)** : commit `9f47163e2` (9 fichiers, +200/−104) poussé sur `fork/chainsmoker` + tag léger `3.0.23` → run branche **verte en 10m41s** (`38220386898`), run tag **verte en 9m37s** (`38220388365`) → release **« ChainsmokerNeko 3.0.23 »** publiée (non brouillon) le 12 oct. **08:04:03 Z** avec **10 artefacts** (3 zips + 3 NSIS win32, 2 DMG, AppImage, deb). Push uniquement sur `fork` ; `origin`/`master` intacts.

- **Bug trouvé par l'utilisateur en validation de la 3.0.22 (capture, chapitre 18.1 de *Kamudo*)** : `TypeError: Cannot read properties of undefined (reading 'map')` à `Comix.FetchPages` (pile `Chapter.Update` → `DownloadTask.Run`). Cause : la plateforme **résout la requête avec `undefined`** quand la fenêtre disparaît pendant que le script d'extraction est en vol (`FetchProviderCommon`, chemin anti-crash de `b50842fba` — une promesse rejetée non gérée avait fait planter Electron), et le connecteur appelait `images.map(...)`. **Fix 3.0.24** : helper exporté `RequireWindowResult` appliqué aux 4 méthodes (`FetchMangas`, `FetchManga`, `FetchChapters`, `FetchPages`) → erreur explicite « the <stage> window was closed before the site returned its data — retry, and complete any security check displayed in that window first ». Pour trancher *qui* a fermé la fenêtre en cas de récidive, la ligne `[KUMO] FetchWindow: closing window (<raison>) for <url>` nomme la raison (timeout de défi 150 s, fermeture utilisateur, script settled…).
- **Portes 3.0.24** : `npm run check` **0/0** (4 manifests en 3.0.24) · web **2 367 tests / 43 fichiers** (+3 `Comix_test`) · garde changelog **14/14** · bundle local `app/electron/bundle/chainsmokerneko-electron-v3.0.24-win32-x64.zip` (**145 558 810 o**, buildID `MV4ZG2QY`, sha256 `07e3a48a79f2f17ee2ac537e5a12b74d28c97060fd25f1cdbfd970daa7fdd51c`) avec les marqueurs du fix présents dans `HakuNeko.js` · e2e **15/15** (Comix 5/5 en 84,3 s) sur ce build.
- **Publication 3.0.24 (12 oct.)** : commit `74a39224c` (9 fichiers, +75/−9, `Comix_test.ts` ajouté) poussé sur `fork/chainsmoker` + tag léger `3.0.24` → run branche **verte en 12m44s** (`38227362237`), run tag **verte en 13m02s** (`38227364861`) → release **« ChainsmokerNeko 3.0.24 »** publiée (non brouillon) le 12 oct. **09:15:51 Z** avec **10 artefacts**. Push uniquement sur `fork` ; `origin`/`master` intacts. **À surveiller** : la reprise du téléchargement du chapitre 18.1 de *Kamudo* doit afficher le message explicite (« window was closed … retry ») au lieu du `TypeError` si la fenêtre disparaît à nouveau ; la ligne `[KUMO] FetchWindow: closing window (<raison>)` dira alors qui l'a fermée.
- **✅ Validé en réel le 12 oct. par l'utilisateur** : « parfait le chapitre se télécharge ! » — le chapitre **18.1 de *Kamudo***, celui du `TypeError` sur la 3.0.22, se télécharge désormais sur la **3.0.24** : correctif confirmé en conditions réelles, aucune récidive du plantage dans ce run. Incident clos ; la question « qui a fermé la fenêtre » reste sans objet tant qu'il ne se reproduit pas (trace `[KUMO] FetchWindow: closing window (<raison>)` prête si besoin).

**20. JapScan + Comix : optimisation des connecteurs et e2e live bloqués (13 oct.)**

- **Modifications (non committées)** : `web/src/engine/websites/JapScan.ts` — liste `/mangas/` et `/bds/` parcourues en parallèle (`Promise.all`) ; liste des chapitres partagée entre appels concurrents via `ShareChapterList` (une seule fenêtre visible par manga), en plus du cache d'une heure existant. `web/src/engine/websites/Comix.ts` — même partage concurrent pour `FetchChapters` (`#pendingChapters`), cache d'une heure conservé et non rempli si la liste est vide. Tests : `JapScan_test.ts` (parallélisme des listings) et `Comix_test.ts` (`RequireWindowResult`).
- **Portes** : `npm run check --workspace=web` exit 0 ; tests unitaires web complets **2371 passés / 5 sautés / 1 todo** (42 fichiers) ; `npm run build:web` exit 0, marqueurs présents dans `web/build/MV72INL2/HakuNeko.js`.
- **Gain de temps non mesuré** : le parallélisme JapScan n'est pas chiffré. Aucune mesure live n'a été faite, donc aucune accélération n'est revendiquée.
- **E2e live bloqués (environnement, pas le code)** : `JapScan_e2e` échoue à l'initialisation (25 s, challenge Cloudflare interactif qui exige une fenêtre visible). Le même échec se produit sur HEAD (contrôle fait avec sauvegarde/restauration des fichiers). `Comix_e2e` passe l'initialisation mais « timed out waiting for chapter page 2 » après 173 s ; même échec sur HEAD. Ce message vient de `ExtractChapters`, partie non modifiée.
- **À faire** : valider JapScan et Comix dans l'app (fenêtre visible) avec une session Cloudflare réelle, puis relancer les e2e.

**21. Préparation 3.0.25 (14 oct.) — non publiée**

- **Contenu** : import `cf_clearance` avec diagnostic DOM rendu (`CheckRenderedPage` / `JudgeRendered` dans `CloudFlareImport.ts`, détection du puzzle `#jc-overlay`), nettoyage de la valeur collée, champ « Domain » dans `SettingsModal.svelte` (défaut `japscan.foo`, domaine réel d'après les listes de filtres) ; JapScan et Comix : liste de chapitres partagée entre appels concurrents (entrée 20).
- **Portes** : `tsc --noEmit` web et electron exit 0 · `check:versions` « All manifests share version 3.0.25 » · tests web complets 42 fichiers OK (1 ignoré) · tests electron complets 10 fichiers OK.
- **Non validé** : e2e JapScan et Comix (entrée 20) ; validation live de l'import Cloudflare dans l'app ; gain de temps JapScan.
- **Publication** : commits locaux sur `chainsmoker`, **sans push ni tag**. Le tag `3.*` ne doit être poussé qu'après validation live ci-dessus.

**22. Préparation 3.0.26 (17 oct.) — JapScan sans DRM + ReadComicsOnline `.lol`**

- **JapScan** : le connecteur principal `japscan` lit désormais les pages **sans DRM** (variante validée le 14 oct. : 3 volumes de 200 pages + 3 chapitres normaux) et porte lui-même la détection anti-bot du site (registres `AntiScrapingDetection` / `StalledChallengeReload`). L'ancien connecteur DRM devient `japscan-secours` (« JapScan (secours) », `web/src/engine/websites/JapScanSecours.ts`) et conserve les helpers DRM. `JapScanLite` (id `japscan-lite`) est supprimé : les favoris en `japscan` pointent vers la version sans DRM, `japscan-lite` n'existe plus. Tests répartis : `JapScan_test.ts` 9 (principal + challenge + enregistrement), `JapScanSecours_test.ts` 8 (helpers DRM).
- **ReadComicsOnline** : `readcomicsonline.ru` → **`readcomicsonline.lol`** (site Next.js réécrit : catalogue `/comics?sort=az`, titres en `h3`, chapitres `a[data-smartlink="strong"]`, titres de chapitre dans le premier `span`). Le lecteur ne garde **qu'une page à la fois** dans le DOM → la liste complète est extraite du payload Next.js (`self.__next_f`) via `PagesSinglePageJS` (motif `/pages/`), 28 pages sur `Action-Comics-2016/1103`.
- **Retrait de `ReadComicOnline`** (`rcostation.xyz`, domaine injoignable) : fichiers `ReadComicOnline.ts` / `.webp` / `_e2e.ts` supprimés (le `.ts` était non committé, copie de sauvegarde dans `%TEMP%\opencode\readcomic-backup`), export retiré de `_index.ts`. `BookmarkConverter` : `kisscomic` → `readcomicsonline` (au lieu de `readcomiconline`).
- **Portes** : `tsc --noEmit` 0 · `eslint` 0 · `check:rules` 0 · unitaires web **2379 réussis / 5 ignorés / 1 todo** (2385 ; −2 liés au retrait du plugin) · e2e **`ReadComicsOnline_e2e` 5/5** contre le site live (après `vite build` web + `app/electron`).
- **Publication** : bump `3.0.26` (4 manifests + `CHANGELOG.md`/`CHANGELOG.en.md` FR/EN), commits `a2195c14b` (fonctionnel) et `222483e12` (release) poussés sur `fork/chainsmoker` (branche `46c6745d7..222483e12`) + tag `3.0.26` — à la demande explicite de l'utilisateur.
- **Release publiée** : <https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.26>, 2026-10-17 07:12:46 Z, **10 artefacts** (3 zips + 3 NSIS Windows, AppImage x64, .deb amd64, 2 DMG), `Latest` (`releases/latest` = 3.0.26 → auto-update opérationnelle). CI : run tag `39012008135` **vert** (12m28s), run branche `39011996558` **vert** (9m23s).
- **Note** : e2e live limités à `ReadComicsOnline_e2e` (5/5) ; `JapScan_e2e`/`Comix_e2e` non relancés (défi Cloudflare interactif en profil de test, état connu).

**23. Correctif JapScan 3.0.27 (17 oct.) — retour à l'implémentation validée**

- **Régression signalée par l'utilisateur** (capture, favori *Dreamland*) : sur la **3.0.26 publiée**, le catalogue ne remontait que **123 médias** (au lieu de ~15 600) et la liste des chapitres restait **vide** (`Items: 0/0` après `FetchChapters`).
- **Cause** : dans la 3.0.26, l'id `japscan` ne portait pas la variante validée (`JapScanLite`) mais une **réécriture de zéro** — scripts DOM maison (`mangasBody`, `chaptersBody`, `pagesBody`) plus une file `Navigate()`. Deux erreurs de conception : pagination sur `/mangas/{page}/` (au lieu de `/mangas/?p={page}`), et extraction des chapitres par sélecteur `a[href*='/lecture-en-ligne/']` dans le HTML brut — **ces liens n'y sont pas**, le site les injecte (c'est la fenêtre du fournisseur DRM qui les rend). Le script tournait bien 10 s puis renvoyait `[]` (trace `[KUMO] runScript: returned attempt=1 after 11755ms`, aucun `redirect`) : d'où `Items: 0/0` sans aucune erreur.
- **Correctif** : `web/src/engine/websites/JapScan.ts` revient à **l'implémentation de `JapScanLite.ts` (3.0.25), à l'identique** — catalogue CSS (`div.mangas-list div.manga-block a` sur `/mangas/?p={page}` et `/bds/?p={page}`), fiche `#main div.card-body h1`, **chapitres via `#drm.CreateChapterList`**, pages via `ExtractPagesFromReader` **sans repli DRM** — en gardant l'id `japscan`/titre `JapScan`, le drapeau `RequiresVisibleBrowserWindow` et les enregistrements (`JAPSCAN_CHALLENGE_DETECTION_SCRIPT`, `AddAntiScrapingDetection`, `AddStalledChallengeReload`). `ValidateMangaURL` revient aux sections réellement servies (`manga`, `manhwa`, `bd`) — le test qui acceptait `manhua`/`comic` (invention de la 3.0.26) est scindé en un test d'acceptation et un test de refus.
- **Portes** : `tsc --noEmit` 0 · `eslint` 0 · `check:rules` 0 · unitaires web **2380 réussis / 5 ignorés / 1 todo (2386)** (`JapScan_test` 10, `JapScanSecours_test` 8).
- **Statut** : bump `3.0.27` + `CHANGELOG.md`/`CHANGELOG.en.md` FR/EN ; commits `75b2ab233` (fonctionnel) et `chore(release)` ; zip local `app/electron/bundle/chainsmokerneko-electron-v3.0.27-win32-x64.zip` (**145 566 121 o**, sha256 `938E5FA0CD975CCEDE4F7C1DD5E5BDB5D47A3BDCF560F15EF83F8818C30B63C8`) pour validation. Marqueurs du build : implémentation cassée absente (`chapters_list a[href`, `select#pages option`, `single-reader` = 0), chemin validé présent (`#main div.card-body h1`, `man[gh][wu]?a`, `/mangas/?p=`, `/bds/?p=`).
- **✅ Validé en réel par l'utilisateur (17 oct.)** : « parfait c'est totalement fonctionnel » — catalogue et chapitres chargés sur `japscan`, et **viewer réparé par la même occasion**.
- **Publication 3.0.27 (17 oct., 08:31 Z)** : push `fork/chainsmoker` (`f2cd2f72d..240da735d`) + tag annoté `3.0.27`. CI **verte** : run tag `39017716524` (5/5 jobs — Typecheck & Build 1m43, macOS DMG 3m01, Windows x64 10m14, Linux AppImage/deb 1m50, Publish release 26s) et run branche `39017714460` (`success`). Release **« ChainsmokerNeko 3.0.27 »** publiée (non brouillon) le 17 oct. **08:44:26 Z**, **10 artefacts** : <https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.27> ; API `releases/latest` = **3.0.27** → auto-update opérationnelle. `origin`/`master` intacts. Règle confirmée : le tag n'a été poussé **qu'après** la validation live.
- **Leçon / outillage** : la validation live JapScan est impossible depuis l'environnement de l'agent (le navigateur de diagnostic se fait jeter par Cloudflare : page « Un instant… »). Installé le 17 oct. **`stealth-browser-mcp`** (<https://github.com/vibheksoni/stealth-browser-mcp>, nodriver + CDP, MIT) comme serveur MCP **de diagnostic**, jamais embarqué dans l'app : clone `C:\Users\endymion\tools\stealth-browser-mcp`, venv Python 3.11, `Edge` comme exécutable (`STEALTH_BROWSER_EXECUTABLE`), entrée `stealth-browser` dans `~/.config/opencode/opencode.json`. Objectif : vérifier les sélecteurs et le flux de défi **en live** avant de livrer. Copies de travail : `%TEMP%\opencode\JapScan.3.0.25.ts` (connecteur DRM d'origine) et `JapScanLite.3.0.25.ts` (variante validée).

**24. Comix : le site affiche son refus explicite des applications tierces (21 oct.)**

- **Contexte récent** : le connecteur communautaire Keiyoushi a basculé catalogue/détails/chapitres/pages en WebView le 19 oct. après les changements de signature, mais l'issue #20166 rapporte déjà des difficultés de découverte de l'API chapitre et un refus HTTP 503 du client d'application. Sources : [PR #20159](https://github.com/keiyoushi/extensions-source/pull/20159), [issue #20166](https://github.com/keiyoushi/extensions-source/issues/20166).
- **Vérification directe du 21 oct.** : `/browse` s'est d'abord chargé dans une session navigateur puis, après navigation, une requête de page a reçu le document « Third-party apps are not supported » (texte du site : « We don't support third-party apps or extensions for this site »). L'e2e Electron sur le profil de test reproduit le refus à la fiche manga ; il n'est donc pas justifié d'affirmer que le connecteur peut encore récupérer du contenu, et aucun mécanisme de contournement n'a été ajouté.
- **Changement 3.0.28** : détection des formulations « Third-party apps are not supported » / « We don't support third-party apps » dans la page. Le guard optionnel du `FetchProvider` s'exécute au premier DOMReady, avant classification challenge et injection du script d'extraction; en cas de refus, il ferme la fenêtre et rejette immédiatement avec un message clair d'accès refusé. Tests du cycle de fenêtre vérifient que l'extraction n'est pas injectée et que la fenêtre est fermée.
- **Portes locales** : `npm run check` exit 0 (versions, TS web/NW/Electron, ESLint, Svelte, Vue, règles); suite web 2383 passés / 5 ignorés / 1 todo (44 fichiers, 43 réussis + 1 ignoré); Electron 42/42; `npm run build:web` exit 0. Test ciblé FetchProvider+Comix : 54/54. L'e2e Comix antérieur au guard recevait le refus et expirait à l'étape titre; pas relancé après cette modification. GedeComix/PornComix 10/10 avaient passé avant le guard.
- **Zip local de validation (21 oct.)** : `app/electron/bundle/chainsmokerneko-electron-v3.0.28-win32-x64.zip` — 145 566 938 o (139 Mo), sha256 `4CDB8D0F219354877F84EBBF9C571866C2058B5197D8AD4409A8A049DFF3A3B7`, 104 fichiers, `7z t` sans erreur. Contenu = mémoire Electron 43.3.0 + `resources/app` (manifeste `3.0.28`, `main.js`, `preload.js`, `web/`), sans userdata.
- **Smoke du bundle** : `ChainsmokerNeko.exe` lancé depuis `app/electron/.tmp/chainsmokerneko-electron-v3.0.28-win32-x64` → serveur local `[LocalServer] … → http://127.0.0.1:64211` et fenêtre « Loading ... » sans crash ; e2e contre `app/electron/build` : GedeComix **5/5**, PornComix **5/5**. Comix **4/5** : un run a échoué en 33 s (échec rapide du conteneur), le suivant a expiré à 180 s (187 s au total) sur une page comix.to sans texte de refus → le guard couvre la page de refus explicite, pas une page de challenge qui ne se résout jamais. Aucun message « does not support third-party » dans ce run.
- **Pour tester** : fermer toute instance 3.0.27 déjà ouverte (une instance lancée depuis `D:\Documents\Compressed\ChainsmokerNeko_DONT` tenait le cache et provoquait des `Unable to move the cache: Accès refusé` dans le nouveau build), dézipper puis lancer `ChainsmokerNeko.exe`.
- **✅ Validé en réel par l'utilisateur (21 oct., capture)** : la build 3.0.28 du zip tourne en réel — en-tête « ChainsmokerNeko v3.0.28 », bibliothèque 122/122 médias, 20/20 items sur *The Sweet Sixty Princess*, téléchargement du chapitre 20 lancé avec barre verte pleine et lecteur affichant les pages. Le build packagé est donc sain (catalogue, chapitres, téléchargement, viewer).
- **Publication 3.0.28 (21 oct., 19:30:42 Z)** : commits `826e8d6b6` (fix) et `60324a916` (release) poussés sur `fork/chainsmoker` (`cfdfa8a9a..60324a916`) + tag annoté `3.0.28` → `60324a916`. CI run tag `39659875987` **verte** (Typecheck & Build, Windows x64, Linux, macOS, Publish release) ; run branche `39659872589` également lancé. API `releases/latest` = **3.0.28**, release non brouillon, **10 artefacts** (3 zips + 3 NSIS Windows, AppImage x64, .deb amd64, 2 DMG). Zip x64 publié téléchargé et contrôlé : `resources/app/package.json` = `3.0.28`, `DownloadTask.js` contient le précontrôle, `HakuNeko.js` les deux formulations de refus et le message d'erreur ; sha256 du zip livré `FD6588181CA78D50C6502AA6C107A9637EC58E7D342BDE6EA5C5C74EEF7920E4`. `origin`/`master` intacts.
- **Retour utilisateur du 21 oct. après publication** : « j'ouvre comix avec cette version » — sur la 3.0.28 publiée, comix.to s'ouvre normalement dans sa session (capture : bookmarks 122/122, panneau `What's new` 3.0.28). **Conclusion corrigée** : le refus « Third-party apps are not supported » n'est pas global, il vise le profil e2e automatisé (user-data neuf, CDP, sans cookies ni session) ; le précontrôle ne s'est pas déclenché sur la session réelle et ne bloque donc pas Comix. Libellés corrigés dans `CHANGELOG.md` / `CHANGELOG.en.md` (l'entrée 3.0.28 déjà publiée garde l'ancienne formulation dans `What's new` jusqu'à la prochaine version).

---

## Addendum 25 — 23 octobre 2026 : sync amont (111 commits) et preparation de la 3.0.30

### Piege de branche (a ne pas repeter)

- `master` (local + fork) = **snapshot squashe** (`4dd09da7`, PR #1, version **3.0.4**) ; la ligne produit est `chainsmoker` (`a52c7ea4`, **3.0.28**). Le tag `3.0.29` avait ete pose sur `master` : release publiee, `latest`, **0 artefact**, arbre en 3.0.4. A supprimer en publiant la 3.0.30.
- Le checkout principal porte ~40 fichiers non commites (harnais e2e host-guard / local-only / pre-commit) absents de `chainsmoker` : travail unique a preserver. Le merge a donc ete fait dans un **worktree** `haruneko/.worktrees/3.0.30` (exclu par `.git/info/exclude`), sans toucher a l'arbre sale.

### Merge

- `git merge origin/master` : **111 commits**, **37 conflits**, 225 fichiers changes.
- Politique appliquee : plugins en conflit -> **amont** (domaines et API plus recents : JManga, KLManga(.sh), Raw18, Raw FREE, MiuRaw, Syosetu, Toonkor, Voratoon, DuaLeoTruyen **V5**, CatharsisWorld reecrit) ; couche plateforme (`FetchProviderCommon`) et CI (`push-ci.yml`) -> **fork** ; dependances, versions et lockfile -> **fork** (Electron 43.3.0, NW.js 0.116.0-sdk). Les workflows amont `create-release`, `continuous-deployment` et `pull-request-deploy` ne sont pas repris.
- Fichiers supprimes par l'amont mais maintenus par le fork -> restaures depuis HEAD : `CrunchyScan*` (5 fichiers) et `YaoiScanFR.ts` **avec `YaoiScanFR.webp` et `YaoiScanFR_e2e.ts`**. Le webp oublie fait echouer `vite build` (`Could not resolve './YaoiScanFR.webp'`) alors que `tsc` passe : restaurer l'icone AVEC le connecteur.
- Rename/rename `MangaKiss` -> `HentaiScantrad` (fork) contre `NonaFansub` (amont) : les deux connecteurs coexistent. `git checkout --ours/--theirs` **ne resout pas** ce cas (les deux fichiers gardent des marqueurs `<<<<<<<<` a huit caracteres, styles rename/rename) -> reecrire chaque fichier depuis `HEAD:<path>` / `MERGE_HEAD:<path>` puis `git add`.
- `_index.ts` : union des deux cotes, purge des exports dont la cible n'existe plus (6 : ManhwaList, MgJinx, MerlinShoujo, NoraNoFansub, PhenixScans, PhiliaScans), puis reajout de `CrunchyScan` et `YaoiScanFR`. **Ne pas lancer `web/scripts/website-index.mjs`** : il reexporte `registry` (cycle d'import avec `_index`) et ~20 connecteurs que le fork garde volontairement non enregistres.
- `decorators/WordPressMadara_e2e.ts` importait `../ArthurScan_e2e` et `../BarManga_e2e`, supprimes par l'amont -> deux imports retires (sinon `tsc` TS2882).

### Chaine locale (pieges)

- Node local **26.7.0**, hors du `engines` de `@fluentui/web-components` (`^22 || ^24`) -> `--engine-strict=false`.
- npm **11.19.0** casse l'installation des dependances git (`EALLOWSCRIPTS` : `--allow-scripts is not allowed in project-scoped installs`, pendant la preparation de `pdfkit`/`websocket-rpc`) -> installer avec `npx -y npm@11.6.0 ci --engine-strict=false` (version de la CI). `ELECTRON_CACHE=D:/Codex/haruneko/.electron-cache` reutilise le zip Electron 43.3.0.

### Portes

- `check:versions` 3.0.30 - `tsc --noEmit` web 0 / Electron 0 / NW 0 - `eslint .` 0 - `svelte-check` 0 erreur 0 avertissement - `vue-tsc` 0 - `check:rules` 0.
- Unitaires : web **2402 reussis / 5 ignores / 1 todo (2408)**, Electron **42/42**, package nw **1/1**.
- `npm run build --workspace=web` et `--workspace=app/electron` OK (main.js 283,66 ko, preload.js 0,26 ko).

### Publication 3.0.30 (23 oct., 05:25:00 Z)

- Commits `bab03167` (merge, 225 fichiers) et `ae3a5c54` (`chore(release): version 3.0.30`) pousses sur `fork/chainsmoker` (`a52c7ea4..ae3a5c54`) + tag annote `3.0.30` -> `ae3a5c54`.
- **Nettoyage prealable** : release `3.0.29` supprimee (`gh release delete --cleanup-tag`), son tag distant et son tag local retires ; il pointait sur `master` (3.0.4, 0 artefact). `master` local et distant inchanges (`4dd09da7`).
- CI run tag `39904064226` **verte 5/5** (Typecheck & Build 2m02, Windows x64 10m09, Linux AppImage/deb 1m58, macOS DMG 3m12, Publish release 4m47) ; run branche `39904045403` verte aussi.
- Release **« ChainsmokerNeko 3.0.30 »** : <https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.30>, non brouillon, publiee le 23 oct. **05:25:00 Z**, **10 artefacts** (3 zips, 3 NSIS Windows, AppImage x64, .deb amd64, 2 DMG) ; API `releases/latest` = **3.0.30** -> auto-update operationnelle.
- Zip win32-x64 publie telecharge et controle : **145 447 936 o**, sha256 `77BA05F70E21F68D6F1380333AE0EE4CE74C22D75A6D6818218F8EFF312F5DE1` ; `resources/app/package.json` = **3.0.30** ; `DownloadTask.js` contient le nouveau parseur flight (`self.__next_f.push(`), `HakuNeko.js` les connecteurs `MangaDusleri`, `TopToonJP`, `Niadd`, ainsi que `CrunchyScan`, `HentaiScantrad`, `NonaFansub`, `YaoiScanFR` ; `FrontendClassic.js` embarque le `What's new` 3.0.30.
- **Validation live non faite** : les connecteurs synchronises n'ont pas ete ouverts en reel depuis cet environnement ; a confirmer par l'utilisateur (Priorite : un site corrige dans le lot, p. ex. JManga / Toonkor / DuaLeoTruyen).

### Validation live du 23 oct. (apres publication)

- **JManga** (connecteur corrige, domaine `jmanga.voto`) : `JManga_e2e` **5/5** — catalogue, fiche, chapitre et premiere page (`image/jpeg`, 144 913 o). Le connecteur amont fonctionne en reel avec le nouveau domaine.
- **Aniverse** (nouveau connecteur, rebrand de RaijinScans) : `Aniverse_e2e` **5/5** — fiche, chapitre 183 et premiere page (`image/jpeg`, 239 931 o). Il passe par `FetchNextJS` : la reecriture des helpers Next.js de l'amont est donc **validee en reel**.
- **MangaDusleri** (nouveau connecteur) : **echec reproductible 2/2** (`Should get initialized website plugin` en timeout 25 s, puis `RemoteBrowserWindowController::LoadURL` -> `ERR_FAILED (-2) loading 'https://mangadusleri.mom/'`). Le reseau n'est pas en cause : `curl` 200, `net.fetch` Electron 200 (139 524 o en 0,8 s), et aucune marqueur Cloudflare dans la page (`cdn-cgi/challenge-platform`, `challenges.cloudflare.com`, `challenge-form`, `cf-chl-` : 0 occurrence) -> pas de faux positif de `IsCloudFlareChallengePage`. Mais la **navigation Electron** du site est instable **hors application aussi** (fenetre Electron nue : `https://mangadusleri.mom/` ne commite pas, `/latest.php?page=1` -> `ERR_FAILED`) -> limite cote site / anti-automatisation ; connecteur **non valide**, sans regression du fork.
- Harnais : worktree sur `chainsmoker` (`50ff10d3`), `npm ci` via `npx npm@11.6.0`, `npm run build --workspace=web` et `--workspace=app/electron`, puis `node node_modules/vitest/vitest.mjs run --config test/vitest.websites.ts <Site>_e2e` (tuer `electron.exe` et le port 5000 avant chaque run).

---

## Addendum 26 — 23 octobre 2026 : `master` réaligné sur l'upstream (zéro commit fork)

### Ce qui bloquait

- `master` (local et fork) portait `4dd09da7` (« chore(dead-code): remove 7 unused artifacts (knip+tsc) (#1) »), qui n'était pas un petit commit : `git show --stat` liste **tout l'arbre du fork** (CHANGELOG, AGENTS.md, MEMORY.md, CLOUDFLARE.md, docs, connecteurs 3.0.4…) posé sur un upstream de septembre. Divergence mesurée : *ahead 1, behind 202* -> `git pull` en `ff-only` refusait et SYNC.md §2 était inapplicable.
- Le checkout principal portait **55 fichiers non commités** du harnais e2e host-guard / local-only / pre-commit (`scripts/e2e-hosts.mjs` 425 l., `scripts/e2e-hosts-fixtures.mjs`, `test/WebsitesHostGuard.ts` 279 l., `test/LocalOnlyGuard.ts`, `test/SignalShutdown.ts`, `test/E2EExitCode_test.ts`, `.githooks/pre-commit`, `scripts/pre-commit.mjs`, `scripts/install-hooks.mjs`, `web/vite.assets.ts`, `web/static/sample-websites/**`, `PuppeteerGlobal.ts` +498 l.…). Vérifié : **absents de tout commit, de toute ref et de tout stash**, et absents de `chainsmoker` (0 octet). Réaligner `master` imposait de les sortir de l'arbre sans les perdre — d'où l'accord utilisateur explicite avant d'agir.

### Ce qui a été fait

- Travail parqué dans la branche locale **`wip/host-guard-e2e` = `a2f29a5c`** (53 fichiers, +4565/−45) commitée **telle quelle** par-dessus `4dd09da7` : aucun contenu réécrit. Branche **locale seule, non poussée** ; à rebaser sur `chainsmoker` quand le harnais sera repris (il entrera en conflit : `PuppeteerGlobal.ts`, `WebsitesFixture.ts`, `vite.config.ts`, `MEMORY.md` ont divergé depuis).
- Tag d'archive **`archive/master-fork-snapshot`** = `4dd09da7`, poussé sur le fork : l'ancien snapshot reste récupérable même si la branche est réécrite.
- `master` local remis sur `origin/master` (`f00b48e4`, 22 oct.) ; `fork/master` réécrit par `push --force-with-lease` (`+ 4dd09da7...f00b48e4 master -> master (forced update)`). Contrôlé juste après : `git pull --ff-only` -> « Already up to date », `git push fork master` -> « Everything up-to-date ». La procédure SYNC.md §2 s'applique désormais sans force.
- `chainsmoker` (`17f89b80`) **non touché**.

### Conséquences à connaître

- Le checkout principal étant sur `master` (= upstream pur), les docs fork-only (`MEMORY.md`, `AGENTS.md`, `SYNC.md`, `LESSONS.md`, `CLOUDFLARE.md`, `ROADMAP.md`, `BENCHMARKS.md`) **n'existent plus que sur `chainsmoker`** : pour travailler, `git checkout chainsmoker` (ou un worktree comme `.worktrees/<nom>`).
- Le `.gitignore` d'`origin/master` ne couvre pas les artefacts du fork : `app/electron/.user-data/`, `app/electron/.tmp/`, `app/electron/.npmrc` et `.tmp/` apparaissent désormais en untracked sur `master`.
- `node_modules` et le lockfile du checkout restent ceux du fork (Electron 43.3.0…) : rebâtir (`npx npm@11.6.0 ci --engine-strict=false`) avant tout build lancé depuis `master`.
- Retenu : un commit de type « snapshot de fork » sur `master` coûte 202 commits de retard et une réécriture de branche ; tout travail fork va sur `chainsmoker`, `master` ne reçoit que des fast-forwards puis `git push fork master`.

## Addendum 27 — 23 octobre 2026 : rien à réintégrer depuis la 3.0.30, portes re-passées

- **Écart upstream nul** : `git merge-base --is-ancestor origin/master chainsmoker` → vrai. Le tip amont est toujours `f00b48e4` (« fix : CatharsisWorld » , 22 oct. 20:06) et il est déjà contenu par le merge `bab03167` de la 3.0.30 (23 oct. 06:56). Aucun commit, donc aucune fusion à refaire : ne pas relancer `git merge origin/master` « pour vérifier », il ne produirait qu'un merge vide.
- **Portes re-passées sur `chainsmoker` = `7d2cb57f`** (3.0.30 + commits de doc) : `check:versions` 3.0.30 - `tsc --noEmit` web 0 / Electron 0 / NW 0 - `eslint` web+Electron+NW 0 - `svelte-check` 0 erreur 0 avertissement - `vue-tsc` 0 - `check:rules` 0.
- **Tests** : web **2402 réussis / 5 ignorés / 1 todo (2408)**, Electron **42/42**, NW **1/1** — identiques au relevé de la 3.0.30.
- **Builds** : `vite build` web OK (`web/build` 9,2 Mo) puis `build-app.mjs` + main/preload Electron OK (`main.js` 284 020 o, `preload.js` 261 o).
- **Effet de bord à connaître** : le build réécrit `app/electron/build/package.json` (fins de ligne), qui est **suivi par git** → il apparaît modifié après chaque build sans qu'aucun contenu ne change ; `git checkout -- app/electron/build/package.json` le remet propre (ne pas le commiter).
- **✅ Validé en réel par l'utilisateur (23 oct.)** : la build **3.0.30 dans son ensemble** — catalogue, lecture et téléchargement — fonctionne. Validation globale, **pas site par site** : les connecteurs du lot resynchronisé (Toonkor, DuaLeoTruyen V5, CatharsisWorld) n'ont pas été ouverts nommément en réel ; seul le lot précédent l'avait été (JManga, Aniverse OK ; MangaDusleri KO, limite côté site). La réserve « validation live non faite » de la section publication 3.0.30 est donc levée pour le produit, pas pour chaque connecteur.
- **Trois connecteurs resteront non validés — par choix, pas par manque** : l'utilisateur **ne les utilise pas** (Toonkor, DuaLeoTruyen V5, CatharsisWorld) et ne fera donc pas la vérification réelle. Ne pas re-proposer de les tester à chaque session : la seule couverture possible est le harnais `_e2e` (qui dépend du réseau et du site), et une éventuelle casse ne se verra que si quelqu'un les ouvre un jour. Les considérer comme « repris de l'amont, non éprouvés » plutôt que comme un défaut à combler.
- **Un push de doc ne lance pas la CI** : `push-ci.yml` déclare `paths-ignore: *.md`, `docs/**`, `MEMORY.md`. Les commits `3f37f10c`/`a028e3c1`/`66bf42ea` (MEMORY.md seul) ont été poussés sans créer de run (`gh run list --repo Endymi0n74/ChainsmokerNeko --branch chainsmoker` reste au run `39904045403`), et aucun artefact n'est à republier. Ne pas annoncer un build après un push purement documentaire — et pour vérifier l'état CI du fork, toujours passer `--repo Endymi0n74/ChainsmokerNeko`, sinon `gh` répond sur `origin` (l'amont).

---

## Addendum 28 — 23 octobre 2026 : 3.0.31 (fix KuManga amont)

- **Écart amont** : `f00b48e4..5d627bc2`, **un seul commit** (« fix : KuManga - fix getting pages », MikeZeDev, 23 oct. 09:46) touchant uniquement `web/src/engine/websites/KuManga.ts` (+15/−65). Le fork n'avait jamais modifié ce fichier depuis la base de fusion (`git log base..chainsmoker -- KuManga.ts` vide) → **fusion sans conflit** (`f909c605`, 1 fichier).
- **Ce que le correctif change** : la liste des pages ne lit plus la globale `pUrl` du lecteur (le site ne l'alimente plus), mais `imageGallery().images` sur l'URL où le lien de chapitre redirige (`/c/…` → `/leer/…`), avec `Referer` du site joint aux images ; chapitres en un seul passage (`a.media-chapter__link`) ; `Initialize()` charge `/mangalist` pour déclencher le défi Cloudflare.
- **Régression assumée côté utilisateur** : `@Common.MangasNotSupported()` — **le catalogue KuManga disparaît** (l'API `searchengine_master2.php` et son jeton ne servent plus). Accès par URL/favoris seulement. C'est dans la note de release ; à mentionner si l'utilisateur signale un catalogue manquant.
- **Portes** : `npm run check` (web + Electron) 0, `npm --workspace=app/nw run check` 0, `check:versions` 3.0.31, svelte-check 0/0, vue-tsc 0, `check:rules` 0. Tests : web **2402/2408** (5 ignorés, 1 todo), Electron **42**, NW **1**. Builds web + Electron OK ; `app/electron/build/package.json` réécrit par le build puis restauré **avant** le bump (le bump le réécrit ensuite légitimement avec la version).
- **Piège du script de bump** : `node scripts/bump-version.mjs 3.0.31` met à jour les **quatre** manifests et n'insère un **stub FR que dans `CHANGELOG.md`**. `CHANGELOG.en.md` doit être écrit à la main — c'est lui que lit le panneau « What's new », et un test de garde exige que la version courante y soit documentée : oublier l'entrée EN casse la suite unitaire.
- **Publication 3.0.31 (23 oct., 08:18:27 Z)** : commits `f909c605` (merge) et `0e74ed21` (`chore(release): version 3.0.31`) poussés sur `fork/chainsmoker` (`cdac26fd..0e74ed21`) + tag annoté `3.0.31` → `0e74ed21` (`05ef23c6` côté tag). Run tag `39922237297` **vert 5/5** (Typecheck & Build 1m53, macOS 2m12, Windows 9m46, Linux 2m01, Publish release 57 s) ; run branche `39922197916` vert aussi.
- Release **« ChainsmokerNeko 3.0.31 »** : non brouillon, publiée 23 oct. **08:18:27 Z**, **10 artefacts** (3 zips, 3 NSIS Windows, AppImage x64, .deb amd64, 2 DMG) ; API `releases/latest` = **3.0.31** → auto-update opérationnelle.
- Zip win32-x64 livré téléchargé et contrôlé : **145 447 977 o**, sha256 `1094DA9D5012016B887C585F6DA69FEAE67457BE501C036726C65F6DAF4AAE89` ; `resources/app/package.json` = **3.0.31** ; `resources/app/web/MVKOSVOB/HakuNeko.js` contient `imageGallery().images` et `media-chapter__link` (nouveau KuManga) et **zéro** occurrence de `searchengine_master2` (ancienne API retirée) — le correctif amont est bien dans le binaire publié.- **Non testé en réel** : KuManga n'a pas été ouvert dans l'application (défi Cloudflare du site + e2e réseau). Le correctif est celui de l'amont, vérifié jusqu'au bundle livré, pas jusqu'au site vivant.

---

## Addendum 29 — 23 octobre 2026 : ménage du fork et README fr/en

- **Workflows inutiles désactivés sur le fork** (réglage GitHub, pas de divergence de code) : `continuous-deployment.yml` (`disabled_manually`) qui échouait à chaque push sur `master`, et `website-metrics.yml` (cron lundi/vendredi) qui échouait dès qu'un site du catalogue était mort (`ConnectTimeoutError: yawaspi.com`). Les runs en échec de ces deux workflows ont été supprimés : l'onglet Actions ne contient plus que `Push (CI)`. `create-release.yml` (dispatch) et `pull-request-deploy.yml` (label `Deploy PR`) restent actifs car inertes.
- **Réglage non versionné** : une désactivation `gh workflow disable` survit aux pushs et aux merges ; un `gh api` la montre en `disabled_manually`. Si un jour les runs `Continuous Deployment` réapparaissent en échec, c'est qu'on a réactivé le workflow, pas qu'on a cassé la CI.
- **Releases : seule la 3.0.31 subsiste** (décision utilisateur). Les releases 3.0.20, 3.0.21, 3.0.23 à 3.0.28 et 3.0.30 ont été supprimées — **sans `--cleanup-tag`** : leurs tags existent toujours, leurs binaires sont perdus (non reconstruits par une simple republication). La page Releases ne montre plus qu'un artefact par version future.
- **Caches Actions purgés** : 4 entrées créées les 23 sept. et 17 oct. (~773 Mio) supprimées → 40 entrées / 9,3 Gio (le quota est de 10 Gio, d'où l'éviction automatique des plus vieilles).
- **Local** : `git fetch --all --prune`, `master` fast-forward `f00b48e4..3596a577` (2 correctifs amont : KuManga + FalcoScan) puis `git push fork master` ; `.tmp/` (scratch de débogage, ignoré) supprimé ; `git gc --prune=now` a retiré un objet orphelin (`garbage found: .git/objects/08/tmp_obj_…`) → `fsck` propre, pack 42,4 Mio.
- **Deux branches conservées volontairement** : `wip/host-guard-e2e` (locale, 2 commits dont le retrait de code mort, non fusionnée) et `fork/challenge/trace-persistante` (distante). Cette dernière est déclarée fusionnée par la PR #2 mais ses 4 commits ne sont **pas** ancêtres de `chainsmoker` (le merge `8296e99` n'y est pas) : l'historique a été reconstruit depuis. Ne pas la supprimer sans avoir comparé le contenu de `ChallengeReload.ts`.
- **README fr/en réécrits** : lien `releases/latest` au lieu du tag figé `3.0.4`, tableau des plateformes avec l'état réel (Windows validé, Linux/macOS `.untested`), suite Cloudflare, connecteurs maintenus, commandes de dev et de contrôle, liens vers `CHANGELOG`/`SYNC`/`ROADMAP`. Commit `77b6a076`, poussé sur `fork/chainsmoker` ; aucun run CI (`push-ci.yml` ignore `*.md`).
- **Branche par défaut du fork = `chainsmoker`** (basculée le 23 oct. via `PATCH /repos/…/ChainsmokerNeko {default_branch}`) : la page d'accueil GitHub rend `README.md` (3778 o) et non plus le `README.asciidoc` de l'amont, qui reste sur `master`. Conséquences : les PR s'ouvrent désormais sur `chainsmoker`, le clone par défaut prend la ligne produit, et `master` doit toujours être mis à jour explicitement (`git pull` puis `git push fork master`) puisqu'il n'est plus la branche affichée. Vérification utile : `gh api repos/Endymi0n74/ChainsmokerNeko/readme --jq .name` doit répondre `README.md`.
- **Description et topics du fork réécrits** (23 oct., réglages repo, rien dans le code) : la description était encore « Prototype of HakuNeko based on TypeScript + Electron / NW.js ». Nouvelle description bilingue (212 car. sur 350) : « Fork autonome de HaruNeko : téléchargeur de mangas desktop (Windows, Linux, macOS) avec sa propre suite Cloudflare. · Autonomous HaruNeko fork: desktop manga downloader with its own Cloudflare challenge suite. » Topics (18, ils étaient vides) : cbz, cloudflare, cloudflare-bypass, comic-downloader, desktop-app, downloader, electron, hakuneko, haruneko, linux, macos, manga, manga-downloader, nwjs, pdf, svelte, typescript, windows. Pose : `gh api -X PATCH repos/… -f description=…` puis `PUT repos/…/topics --input -` (tableau JSON `{"names":[…]}`).
- **Dernier reste incohérent sur la page** : le champ `homepage` pointe toujours sur `https://docs.hakuneko.download` (doc de l'amont) — à changer si l'utilisateur le souhaite, sinon il continue d'envoyer les visiteurs chez HaruNeko.
- **Piège Git Bash (Windows)** : un argument `origin/master:fichier` passé à `git show` est converti en `origin\master;fichier` par MSYS (`fatal: ambiguous argument`). Préfixer la commande par `export MSYS2_ARG_CONV_EXCL='*'` — même piège pour les chemins contenant `:` dans `gh api`.

---

## Addendum 30 — 2 novembre 2026 : intégration amont (34 commits) et release 3.0.32

- **Écart amont** : `5d627bc2..b96aa115`, **34 commits** (23 oct. → 1er nov.), dont 29 de connecteurs. Le `origin/master` local était figé à `3596a577` : **toujours `git fetch origin --prune` avant de conclure à un écart nul** — un `origin/master` non rafraîchi donne un faux « rien à réintégrer » (cf. addendum 27).
- **Fusion fork-first** (`SYNC.md` §3) : 6 conflits (`package.json`, `web/package.json`, `app/nw/package.json`, `app/electron/package.json`, `platform/BloatGuard.ts`, `decorators/Common.ts`) plus `_index.ts`. **Aucun commit de la plage ne touche `platform/**` ni `app/electron/src/**`** : la boucle §3.3 n'a pas servi, une première.
- **Résolution** : manifests, `BloatGuard.ts` et `Common.ts` restaurés depuis HEAD (le fork gagne) ; **dépendances non reprises** (`e17b2b39` écarté, `package-lock.json` intact) ; `_index.ts` reconstruit depuis HEAD + 7 exports upstream (Bacami, DesireScans, HentaiTeca, Mgread, Ritto, XComic, YuriOnline).
- **Sites retirés par l'amont, conservés** (`AGENTS.md` §2, aucune suppression) : KomikIndo, SamuraiScan, OrigamiOrpheans, StarlightScan, plus les fichiers LikeManga. **Une seule dé-registration volontaire** : `LikeManga` n'est plus exporté par `_index.ts` — l'amont a migré le site vers `Mgread` (`mgread.io`) et garder les deux aurait listé le même site deux fois.
- **Piège évité — la paire link generators** : `31063d1a` (« more expressive link generators ») puis `b96aa115` (revert partiel, #1901). Le fork avait **déjà** la forme reverted (`isExhaustive`, zéro `isStoppable`) et sa version ajoute `maxPages` : la paire se neutralise, `Common.ts` du fork conservé tel quel.
- **Régression réelle attrapée par `tsc`** : la fusion renomme `isMissingLastItemFrom` → `isLastItemDifferentFromNonEmpty` dans `ArrayExtensions.ts`, alors que `Common.ts` (fork) appelait encore l'ancien nom (2 erreurs TS2339). Correction : les 2 appels renommés, sémantique identique (corps de l'extension vérifié).
- **Piège du changelog (confirme l'addendum 28)** : `web/src/frontend/classic/lib/changelog_test.ts` lit **`CHANGELOG.en.md`** et exige la version courante — bump 3.0.32 sans entrée EN = 2 tests rouges. Entrées FR **et** EN écrites à la main (`bump-version.mjs` n'aurait fait que le stub FR).
- **Portes** : `check:versions` 3.0.32 · `tsc` web 0 / Electron 0 / NW 0 · `eslint` 0 · `svelte-check` 0/0 · `vue-tsc` 0 · `check:rules` 0 · suite web **2413 réussis / 5 ignorés / 1 todo (2419)** · `vite build` web OK.
- **e2e** : `web/build` doit être **rebâti avant** tout e2e — le harnais sert le bundle existant, pas la source ; lancé sur un build périmé, `MangaDex_e2e` échoue sur le fixture (`remoteEntry` undefined), ce qui n'a rien à voir avec le connecteur. Après `npm run build:web` : **MangaDex 5/5, FalcoScan 10/10, TopManhua 5/5, Atsumaru 5/5, Okutoon 5/5**. Le contournement PoW de MangaDex est donc validé sur le site vivant (défi `mangadex.org/edge/challenge` déclenché puis franchi).
- **Non poussé, non tagué** : 3.0.32 commitée sur `chainsmoker` local uniquement, release et CI à déclencher quand demandé.

---

## Addendum 31 — 1er décembre 2026 : reprise amont ciblée et préparation de la 3.0.34

- **Écart amont mesuré** : `b96aa115` (dernier merge, 3.0.32) → `c222a707` (1er déc.) = **133 commits** (28 entre le 1er et le 10 nov. + 105 entre le 10 nov. et le 1er déc.). `git fetch origin --prune` indispensable : le ref local `origin/master` était figé à `1fbe055c`.
- **Méthode** : reprise ciblée, pas de merge global. Branche `upstream-3.0.34` créée depuis `chainsmoker` (le travail reste sur le checkout principal pour garder `node_modules`). Le commit `538e2f5f` (réécriture d'AGENTS.md) a été posé avant de commencer.
- **Couche moteur reprise** : `Random.ts` + `Random_test.ts` amont (XorShift32, Mulberry32, LCG, FisherYates), moins `RandomUTF8` (supprimé par le fork) ; `FetchProviderCommon.ts` porté à la main — validation 429 avec la clé `FetchProvider_Fetch_TooManyRequests` (ILocale + en_US) et stabilité des scripts de fenêtre (minuteur nettoyé, fenêtre fermée, promesse rejetée) dans la variante « upstream » du fichier ; `DecryptXOR` renommé `XOR` (CatharsisWorld suit).
- **Connecteurs** : import en bloc de `web/src/engine/websites` depuis l'amont, puis restauration de la liste fork — `_index.ts`, `decorators/Common.ts`, `templates/NovelDexTheme.ts`, `_mocks_/registry.ts`, `JapScan*`, `CatharsisWorld.ts`, `TempleScan.ts`, `Comix.ts`, `MangaFire.ts`, `ScanManga.ts`, `ReadComicsOnline.ts`. Les fichiers dont la seule divergence fork était le hook de challenge (Alphapolis, MangaLink, MangaTilkisi, MangaTR, MangaTube, RainDropFansub, TruyenQQ) ont pris la version amont **avec** `AddForkChallengeHandling` réappliqué, et `RequiresVisibleBrowserWindow` a été remis sur MangaLink, MangaTilkisi, MangaTR et RainDropFansub (sinon `BookmarkPlugin_test` échoue).
- **Registre** : 18 exports ajoutés (AlphaManga, EShadow, GoodToon, KaktusToon, MangaGoku, Okuscans, OtakuAngel, RenaScans, ToonGrab, YaoiMe + DoujinLC, EcchiDoujin, GodDoujin, LeerManhwas, MangaNeko, NetTruyenGG, RinkoComics, ToonJai). Sites retirés par l'amont conservés ; MangaGoku ajouté à côté de Mangakakalot ; KomikIndoId et les autres ajouts amont hors périmètre laissés non déclarés.
- **Piège check:rules** : la règle compare les 13 locales Crowdin à `origin/master` amont. Après une reprise partielle elle échoue donc sur toutes les locales : la version conforme est celle de l'amont, prise telle quelle (aucune clé fork n'y est perdue, elles vivent dans `en_US.ts`).
- **Portes** : `check:versions` 3.0.34 · `tsc` web 0 / Electron 0 / NW 0 · `eslint` 0 · `svelte-check` 0/0 · `vue-tsc` 0 · `check:rules` 0 · suite web **2462 réussis / 5 ignorés / 1 todo (2468)** · `vite build` web OK.
- **Non fait** : Lot D (UI classic carbon 0.114) reporté en 3.0.35 — il touche le viewer et les réglages personnalisés du fork et exige le bump `carbon-components-svelte` 0.112 → 0.114. Les dépendances amont ne sont pas reprises, `package-lock.json` intact.
- **État** : `CHANGELOG.md` et `CHANGELOG.en.md` en 3.0.34 (l'entrée EN 3.0.33 manquante a été comblée). Aucun e2e lancé, aucun commit de la reprise, aucun push, aucun tag, aucune release.

---

## Addendum 32 — 1er décembre 2026 : validation en exécution de la reprise 3.0.34

- **Harnais** : `node node_modules/vitest/vitest.mjs run --config test/vitest.websites.ts <Filtre>_e2e`, après `vite build` dans `web/` (le preview sert `web/build`). Electron `node_modules/electron`, app `app/electron/build`, port 5000, HTTPS auto-signé : normal.
- **Verts en conditions réelles** : MangaDex 5/5 (proxy trap + défi `mangadex.org/edge/challenge` franchi), AlphaManga 5/5, RinkoComics, DoujinLC, EShadow, ToonGrab, Alphapolis, Onisaga 10/10, MangaTilkisi 2/2, CatharsisWorld (initialisation ; chapitres commentés en amont à cause du captcha), WitchScans 4/5.
- **Correctif réel trouvé par l'e2e** : `decorators/Grouple.ts` lisait `page.Parameters.Mirrors` sans garde alors que le lecteur Next.js d'Onisaga crée des pages sans paramètres (« Cannot read properties of undefined (reading 'Mirrors') »). Garde ajouté sur `Mirrors` et `Referer` : Onisaga passe de 7/10 à 10/10.
- **Fixtures obsolètes corrigées** (pas des bugs produit) : MangaTilkisi_e2e attendait `/manga/...` alors que le connecteur (et le site) utilisent `/seri/...` ; Onisaga_e2e attendait « The Boy of Death » et « One Room TA », renommés « Hero Ticket » et « One-Room TA » sur le site.
- **Bloqués par l'environnement, pas par la reprise** : JapScan (403 `cf-mitigated: challenge` sur les pages `/manga/`, la fenêtre ne résout pas le défi interactif ; `JapScan.ts`/`_e2e`/`_test` sont **identiques** à HEAD, et `JapScan_test` + `JapScan.Extract_test` passent 48/48) ; TruyenQQ (Turnstile managé ; initialisation OK, la fenêtre s'ouvre mais le défi exige un humain) ; DomalFansub (domaine mort : `ERR_SSL_PROTOCOL_ERROR` sur `dom4lfansub.online`) ; WitchScans (le CDN d'images signé répond 403 au client de test, même avec le Referer du site).
- **Registre vérifié** : `_index.ts` = 845 exports, 0 fichier absent, 0 doublon, tous les sites fork-only conservés présents (JapScan, JapScanSecours, CrunchyScan, KomikIndo, HentaiScantrad, SamuraiScan, StarlightScan, OrigamiOrpheans, WitchScans, ComickFan, WebtoonScan, Mangazure, HarmonyScan, LELScan, HentaiVN, FavComic, ManhwaNex, RuyaMangaNet, DomalFansub, TwentyFourHNovel, YaoiScanFR, SushiScansFR, MangaEsp, MangaDrama, NoIndexScan, PornComix, RawXZ, Migudm, KomaScans, KomikLovers, LamiManga).
- **Portes finales** : `tsc` web 0 · `check:rules` 0 · vitest web 2462 réussis / 5 ignorés / 1 todo.

### Run consolidé (arbre final, correctif Grouple inclus)

- **Une seule session** : `MangaDex_e2e AlphaManga_e2e RinkoComics_e2e DoujinLC_e2e EShadow_e2e ToonGrab_e2e Alphapolis_e2e Onisaga_e2e MangaTilkisi_e2e CatharsisWorld_e2e SamuraiScan_e2e` → **11 fichiers verts, 57 tests réussis, 8 ignorés**, avec `⚠️ Detected Proxy Trap @ https://mangadex.org → ✅ Restored` (défi PoW franchi).
- **Site fork-only retenu** : SamuraiScan 5/5 (manga + chapitre + page + blob réels). HentaiScantrad et TwentyFourHNovel, essayés d'abord, échouent sur un sélecteur de page (`textContent` d'un nœud null) : connecteurs fork-only non maintenus, hors périmètre de la reprise.
- **TruyenQQ** désormais couvert par `TruyenQQ_test.ts` (2 tests : hook `ShouldUseForkChallengeHandling` sur truyenqqko.com uniquement + identité). JapScan reste couvert par `JapScan_test.ts` + `JapScan.Extract_test.ts`.
- **Portes finales** : `tsc` web 0 · `check:rules` 0 · vitest web **2464 réussis / 5 ignorés / 1 todo (2470)** · registre 845 exports, 0 absent, 0 doublon, tous les sites fork-only présents.

---

## Addendum 33 — 2 décembre 2026 : publication 3.0.34 et fiabilisation de la CI

- **Commit et push** : `ccf1d0dc` (reprise amont complète, 280 fichiers) puis `631ae3e3` (correctif lint Grouple). Branche poussée sur `fork/chainsmoker` (fast-forward depuis le tag 3.0.33), tag annoté `3.0.34` poussé à son tour.
- **Run rouge n°1** : `eslint` refusait le spread parenthésé de `Grouple.ts` (`@stylistic/no-extra-parens`). Le garde des pages sans miroirs passe désormais par une variable locale, comportement identique.
- **Run rouge n°2 (Windows)** : `deploy-app.mjs` extrayait l'archive Electron avec `Expand-Archive` ; sur le runner PowerShell 7 cela échoue (`Cannot find an overload for ExtractToDirectory and the argument count: 3`), `electron.exe` n'existait pas et le renommage levait `ENOENT`. Cause racine, pas un aléa.
- **Correctifs moteur de build** : nouveau helper `app/electron/scripts/zip-extract.mjs` (extraction via bsdtar `System32\tar.exe`, repli `.NET ZipFile`, adm-zip sur macOS/Linux), utilisé par `deploy-app.mjs` et `bundle-x64.mjs`.
- **Cache et téléchargement durcis** : `isZipArchive()` exige l'en-tête `PK` **et** l'enregistrement de fin de répertoire central (une archive tronquée en cache ne peut plus casser les builds suivants) ; `download()` réessaie 3 fois, vérifie le statut HTTP et écrit via `.part` puis renomme.
- **Zips Windows** : le repli `Compress-Archive` (qui tronque silencieusement les chemins longs) est remplacé par bsdtar en mode `-a -c -f`, avec erreur explicite si aucun outil n'est disponible.
- **Garde-fou local** : `.githooks/pre-push` rejoue les portes de `push-ci.yml` avant tout push (`SKIP_PREFLIGHT=1` pour un contournement ponctuel) ; `core.hooksPath` réglé sur `.githooks`. Objectif : qu'un push ou un tag ne puisse plus laisser un run rouge.
- **Vérifications locales** : `eslint` 0, `tsc` 0, `svelte-check` 0/0, `vue-tsc` 0, Electron 0, NW 0, `check:rules` 0, `check:versions` 3.0.34, vitest 2464 réussis / 5 ignorés / 1 todo.

---

## Addendum 34 — 4 décembre 2026 : version des exécutables Windows (3.0.35)

- **Symptôme** : `ChainsmokerNeko.exe` du bundle 3.0.34 affichait `FileVersion` et `ProductVersion` = `43.3.0`, la version d'Electron. Les propriétés Windows ne portaient pas la version de l'application.
- **Cause** : `app/electron/scripts/bundle-app-zip.mjs` passait à `rcedit` les chaînes (`ProductName`, `FileDescription`, `OriginalFilename`…) mais jamais `--set-file-version` ni `--set-product-version`. Le même oubli était commenté dans `app/nw/scripts/bundle-app-zip.mjs` (lignes 49-50).
- **Correctif** : version du manifeste normalisée en quatre segments (`3.0.35.0`) puis passée à `rcedit` via les deux options. L'installeur NSIS réutilisant le binaire déjà estampillé (`deploy-app.mjs` appelle `portable.bundle` puis `installer.bundle` sur le même dossier), le zip portable et l'exe installé sont couverts par le même changement.
- **Portée** : un seul fichier de build modifié ; aucun changement applicatif, aucune dépendance, lockfile intact.
- **Vérifications** : `npm run check` vert, `npm run bundle:x64` vert, `ChainsmokerNeko.exe` extrait du zip en `3.0.35.0` (`FileVersion` et `ProductVersion`), suite web verte.
- **Publication** : commit `e59385eb2` sur `chainsmoker`, tag annoté `3.0.35`, push `fork` (hook pre-push vert). Run tag `47277627679` vert 5/5, run branche `47277627313` vert ; release « ChainsmokerNeko 3.0.35 » publiée le 4 déc. à 06:08:36 Z, **10 artefacts**, `Latest`.
- **Vérification des artefacts publiés** (téléchargés depuis la release) : `ChainsmokerNeko-v3.0.35-win32-x64.zip` → `ChainsmokerNeko.exe` = `3.0.35.0` ; `ChainsmokerNeko-v3.0.35-win32-x64-setup.exe` → exe embarqué = `3.0.35.0` (le setup lui-même affiche `FileVersion`/`ProductVersion` `3.0.35`).

---

## Addendum 35 — 4 décembre 2026 : 3.0.36 (JapScan : un favori valide Cloudflare, `japscan-secours` retiré)

- **Constat de départ** : le défi Cloudflare de JapScan ne se résolvait qu'en passant par la liste des plugins (la mise à jour de son catalogue ouvre la fenêtre de défi, dont le `cf_clearance` reste dans la session partagée). Un clic sur un favori n'ouvrait aucune fenêtre visible : la liste des chapitres revenait vide (403 `cf-mitigated: challenge`). C'est le blocage « JapScan » relevé en e2e depuis la 3.0.32 (les connecteurs étaient identiques à HEAD, seul le parcours différait).
- **Correctif — points d'entrée** : `web/src/engine/websites/JapScan.ts` ouvre la fenêtre de défi visible depuis `Initialize()` (même convention que CrunchyScan et KuManga : c'est l'initialisation qui déclenche la validation), `FetchManga` (ajout d'une URL, seul autre chemin de lecture sans liste de chapitres) et `FetchChapters` (clic sur un favori : `Manga.Update → MangaPlugin.Initialize → FetchChapters`). Une résolution réussie vaut 30 min (`SESSION_WARMUP_TTL_MS`), un échec n'est pas bloquant et n'est retenté qu'après 60 s (`SESSION_WARMUP_RETRY_MS`), les appels concurrents partagent la même fenêtre (`#warmUpInFlight`). Journal : `[JapScan] session warm-up …`.
- **Paramètres conformes à la signature réelle** : `FetchWindowScript(request, script, delay, timeout, show)` → requête sur `/mangas/?p=1`, script `"true"`, `delay` 3 s, `timeout` 180 s, `show = true`. La fenêtre est volontairement **visible** : Cloudflare ne délivre `cf_clearance` qu'à une fenêtre affichée, et l'interstitiel JapScan n'apparaît qu'après le chargement — une fenêtre cachée se refermait avant lui (c'est le mécanisme de `manga-downloader` : fenêtre Chromium visible, puis cookies réutilisés). Le `timeout` de 180 s (identique à `CHALLENGE_RECOVERY_BUDGET`) ne borne que la phase de classification : dès qu'un défi est classé Interactive, le moteur remplace le minuteur par sa propre fenêtre de résolution (150 s). **Fermer la fenêtre n'émet aucun événement** : la promesse ne se dénoue qu'à ce minuteur, d'où le `catch` — la liste des chapitres et le lecteur ont chacun leur propre fenêtre et retentent.
- **Suppression** : `JapScanSecours.ts` et `JapScanSecours_test.ts` retirés, export retiré de `_index.ts`, commentaires de `JapScan.ts` réécrits. Le doublon n'apportait que les helpers DRM (`MergePageLinks`, `ShouldCompleteWithDRM`, `IsIncompleteReaderResult`, `IsVolumeChapter`), inutilisés par `japscan` — aucun orphelin, aucun import cassé (seuls `EnterStage`/`LeaveStage` subsistent, via `JapScan.Extract.ts`).
- **Favoris existants** : un favori enregistré sous `japscan-secours` serait devenu orphelin (`MissingWebsite`). `BookmarkConverter` porte désormais la paire `japscan-secours` → `japscan` et exporte `ResolveWebsiteIdentifier()`, appliqué par `BookmarkPlugin.Deserialize` : la migration vaut pour le stockage local comme pour l'import, et pour tous les identifiants renommés déjà listés.
- **Tests** : `JapScan.WarmUp_test.ts` (9 : planification `ShouldWarmUp`, fenêtre visible à l'initialisation, au premier chapitre, pas de réouverture pendant la validité, échec non bloquant, fenêtre partagée entre appels concurrents) ; `BookmarkConverter_test` (+3 : cas de migration, résolution d'un identifiant courant ou inconnu) ; `BookmarkPlugin_test` (+1 : favori `japscan-secours` résolu vers le plugin `japscan`).
- **Portes** : `tsc --noEmit` 0 · `eslint .` (web, complet) 0 · `check:versions` 3.0.36 · suite web **2467 réussis / 5 ignorés / 1 todo (2473)** · `vite build` web OK. Bundle : le moteur ne contient plus le titre `JapScan (secours)` ; les seules occurrences de l'identifiant sont la table de migration et l'historique `CHANGELOG.en.md` embarqué dans l'interface « What's new ».
- **Non fait** : aucune validation en réel (le défi Cloudflare interactif exige un humain, impossible depuis l'environnement de l'agent), aucun commit, aucun push, aucune release.

## Addendum 36 — 4 décembre 2026 : 3.0.37 (le warm-up Japon attend la vraie page)

- **Symptôme rapporté en réel (3.0.36, bundle Electron)** : clic sur un favori JapScan → la fenêtre de défi Cloudflare s'ouvre bien, l'utilisateur clique pour valider, « ça revient » et la lecture ne fonctionne toujours que par la liste des plugins.
- **Preuve côté profil** (`%APPDATA%\ChainsmokerNeko`) : la clearance `.japscan.foo` est **restaurée** au lancement (création 15:13:55Z = `CloudFlareSession.Restore`), l'interstitiel est chargé à 15:15:38Z (`cf_clearance` + `cf_chl_rc_ni`), puis **plus aucune requête japscan** : la fenêtre s'est fermée sur le défi et rien n'a été retenté.
- **Cause** : le warm-up s'appuyait sur `FetchWindowScript(..., 'true', ...)`. Le moteur injecte ce script dès qu'un `cf_clearance` **change**, ou de toute façon après `COOKIE_CLEARANCE_DOM_GRACE` (30 s) alors que l'interstitiel est encore affiché (`PlanScriptInjection`, branche `force`). La fenêtre se refermait donc pendant la validation, et le connecteur enregistrait un **succès** pour une session toujours bloquée : la liste des chapitres (`DRMProvider.CreateChapterList`, fenêtre cachée) retombait sur le défi, sans possibilité de le résoudre. Le parcours par la liste des plugins, lui, refait un `fetch` et **attend** la résolution avant de réessayer — d'où la différence ressentie.
- **Correctif** : `SESSION_WARMUP_SCRIPT` (exporté, testé) boucle **dans la page** jusqu'à ce que l'interstitiel ait disparu (`#challenge-form`, `cf-chl-*`, iframe Turnstile absents) et que le gabarit réel soit là (`#main` ou `div.mangas-list`), borné par `SESSION_WARMUP_PAGE_TIMEOUT_MS` (120 s) ; si le script rend `false`, le warm-up lève et **n'enregistre pas** de résolution (`#warmFailedAt` → retenté après 60 s). Une validation réussie remplace le document : le moteur ré-injecte le script au `DOMReady` suivant (`redispatchOnNextDomReady`), donc la boucle ne coûte rien et garde la fenêtre ouverte exactement le temps du défi.
- **Diagnostic durable** : les lignes `[JapScan]`/`[KUMO]` des fenêtres distantes sont désormais écrites dans `userData/diagnostics.log` (`RemoteBrowserWindow.ts`), en plus de la console F12 — un défi qui ne se résout pas reste analysable après la fermeture de l'app.
- **Portes** : `JapScan.WarmUp_test` 10/10 (dont « fenêtre fermée sur l'interstitiel n'est pas une résolution »), `tsc` web + Electron, ESLint, suite web, `check:versions` 3.0.37. **Toujours non validé en réel** : la résolution du défi exige un humain.

## Addendum 37 — 4 décembre 2026 : 3.0.38 (le warm-up du favori fait la requête du plugin)

- **Ce que les traces du dernier essai disent, sans ambiguïté** : `userData/diagnostics.log` n'a **pas** été réécrit (mtime 10 octobre) → le build lancé n'était **pas** 3.0.37 mais **3.0.36** ; `cloudflare-clearance.json` inchangé depuis 15:13:59Z (restauration au lancement) ; cookie `cf_clearance` `.japscan.foo` accédé à **15:15:38Z** (chargement de l'interstitiel) puis **plus rien** vers le site. Conclusion : la fenêtre s'est fermée sur le défi, et rien n'a été rejoué.
- **Erreur de conception de 3.0.37, corrigée ici** : faire porter la validation au connecteur via un script injecté dans *sa* fenêtre. Le moteur injecte ce script dès le premier changement de `cf_clearance` (cookie que Cloudflare fait tourner pendant le défi) et de toute façon après 30 s (`PlanScriptInjection`, branche `force`) : la fenêtre se refermait sur l'interstitiel, et le connecteur enregistrait un succès. Empiler une vérification de page (ce que faisait 3.0.37) ne faisait que déplacer le problème.
- **Décision : converger sur la mécanique qui fonctionne déjà** — celle de la liste des plugins. `RunWarmUp()` fait désormais `FetchHTML('/mangas/?p=1')`, exactement l'appel de `FetchMangas` : quand Cloudflare rejette, `Fetch` → `RecoverFromChallenge` ouvre la fenêtre de défi, attend la clearance puis **rejoue la requête**. Plus de script maison, plus de `show`, plus de divergence possible entre les deux parcours : le connecteur n'a plus qu'un `ShouldWarmUp` (TTL 30 min, retry 60 s). Le succès exige la preuve que le catalogue a été servi (`div.mangas-list`), sinon échec.
- **Identifiabilité du build** : `Main.ts` écrit `[startup] ChainsmokerNeko <version>` dans `diagnostics.log` au démarrage (les traces `[JapScan]`/`[KUMO]` y étaient déjà depuis 3.0.37), et la version reste affichée par l'UI (`GetVersion` : barre latérale, en-tête, réglages) — plus de test attribué au mauvais binaire.
- **Vérifié** : `tsc` web 0 · `tsc` Electron 0 · ESLint web 0 · ESLint Electron 0 · suite web **2468 réussis / 0 échec** · `JapScan.WarmUp_test` 10/10 (dont « un interstitiel n'est pas une résolution ») · `check:versions` 3.0.38 · `bundle:x64` exit 0.
- **Reste** : la validation humaine du défi dans la fenêtre du build 3.0.38 (aucune autre action attendue).

## Addendum 38 — 4 décembre 2026 : 3.0.39 (la trace du moteur arrive enfin sur disque)

- **Constat** : `[JapScan]`/`[KUMO]` du moteur (poller, warm-up) n'apparaissaient pas dans `userData/diagnostics.log`. Le moteur s'exécute dans le **renderer principal** ; seul `RemoteBrowserWindow` écrivait sur disque, donc seules les lignes des fenêtres distantes étaient capturées. Un essai laissait au mieux les traces de la fenêtre de défi, jamais les décisions du poller qui expliquent l'échec.
- **Correctif** : nouveau helper `app/electron/src/ipc/DiagnosticsTrace.ts` (`IsChallengeTrace`, `AppendTrace` asynchrone qui n'échoue jamais) utilisé par **les deux** côtés : `Main.ts` branche `console-message` du renderer principal (source `App`) et `RemoteBrowserWindow.ts` (source `Window:<id>`). Le filtre est commun : préfixes `[JapScan]`/`[KUMO]` et niveau `error`.
- **Amorçage** : `renderer console capture armed for <version>` est écrit au démarrage, à côté de `[startup] ChainsmokerNeko <version>` : un essai sans aucune ligne de moteur derrière indique un échec survenu avant tout travail de défi, pas une capture cassée.
- **Vérifié** : `DiagnosticsTrace_test` 5/5 (filtre, format `[ISO] [niveau] [source] message`, absorption ENOENT), suite Electron **47/47**, suite web **2468**, `tsc` web/Electron 0, ESLint web/Electron 0, `check:versions` 3.0.39, `bundle:x64` exit 0.
- **Reste** : la validation humaine du défi dans la fenêtre du 3.0.39 ; en cas d'échec, `diagnostics.log` contient désormais le déroulé complet (réouverture, `cf=`, `clr=`, `cleared=`, timeouts).
## Addendum 39 — 4 décembre 2026 : 3.0.40 (la session validée sert enfin aux requêtes du moteur)

- **Ce qui manquait dans le code, pas seulement à l'écran** : `PollForChallengeResolution` observait `cleared=true` dès que la détection Cloudflare ne voyait plus d'interstitiel (`isChallenge !== true`) et que `CheckAntiScrapingDetection` rendait `None` — mais aucune étape ne transférait la session de la fenêtre vers celle des requêtes du moteur. La copie était **implicite** : `OpenWindow` force `session.defaultSession`, donc une clearance validée y est déjà. Toute divergence de session (partition, autre runtime, jar distinct) laissait la clearance dans la fenêtre et le rejeu suivant retombait sur le défi : exactement le symptôme « ça ne marche que par le plugin ».
- **Correctif** : `FetchProviderCommon.AdoptChallengeCookies(win, url)` est appelée dans `runScript()`, donc à chaque résolution (document déjà débloqué, poller, grace de 30 s), **avant** l'injection du script ; elle délègue à `IRemoteBrowserWindow.AdoptChallengeCookies?()`. Côté Electron, le renderer envoie le nouveau canal `RemoteBrowserWindowController::AdoptChallengeCookies(windowID, url)` ; le process principal lit les cookies de la session de la fenêtre et les réécrit dans `session.defaultSession` (nom, valeur, domaine, chemin, `secure`, `httpOnly`, expiration à 30 jours), un échec par cookie n'arrêtant pas les autres. Aucune copie quand les sessions coïncident : pas de régression.
- **Trace** : `[KUMO] challenge session: N cookie(s) handed to the request session (…)` (renderer) et `challenge session: copied N cookie(s) from window <id> to the request session for <url>` (Main) dans `diagnostics.log` ; une adoption impossible écrit `adoption failed, continuing with the shared session` et n'interrompt jamais l'extraction.
- **Preuve** : `FetchProviderCommon_test` (51) contient le scénario complet sur le chemin réel — interstitiel → `poll#1 … cleared=false`, `adopted=[]`, script non injecté, fenêtre ouverte → validation (clearance neuve + page réelle) → `cleared=true`, clearance de la fenêtre adoptée, script injecté, **puis** rejeu réussi (200), l'ordre adoption → rejeu étant vérifié. `RemoteBrowserWindowSession_test` (4) couvre la copie inter-sessions côté process principal.
- **Reste non prouvé** : la validation réelle du défi (geste humain), donc l'arrivée effective de la requête suivante sur le site ; le 3.0.40 écrit l'adoption dans `diagnostics.log`, qui dira si la fenêtre et la session du moteur divergeaient réellement.
## Addendum 40 — 4 décembre 2026 : 3.0.41 (la résolution s'appuie sur des preuves de la fenêtre)

- **Ce qui bloquait réellement, dans le code** : `cleared` valait `widgetGone || (isChallenge !== true && antiScraping === None)`, et la branche CDP pouvait le passer à `true` sur un simple changement de `cf_clearance`. D'où deux défauts opposés, tous deux observables : (1) la détection anti-scraping du site peut rester `Interactive` alors que la page réelle est affichée (JapScan annonce son puzzle avant de le rendre, et l'état peut rester périmé), donc `cleared=false` à perpétuité ; (2) Cloudflare fait tourner `cf_clearance` **pendant** le défi, donc la branche CDP refermait la fenêtre sous le clic de validation — le « je valide, ça revient ».
- **Correctif** : nouvelle fonction pure exportée `EvaluateChallengeRound({ isChallenge, widgetGone, siteState, clearanceFresh, documentReplacedOnRelease })` ; chaque entrée est une observation de la fenêtre. Règles : widget disparu → résolu ; clearance fraîche sur un site à sous-frame (`INTERSTITIAL_REPLACED_ON_RELEASE` faux, ex. CrunchyScan) → résolu ; interstitiel encore affiché → **bloqué** (`blocked=interstitial`) même avec clearance fraîche ; page réelle + site `None` → résolu ; page réelle + site bloquant + clearance fraîche → résolu en surchargeant le veto du site (`clr=site-overridden:<état>`) ; sinon `blocked=site`.
- **Conséquence directe sur le symptôme** : la fenêtre n'est plus fermée pendant la validation (`clr=changed-dom-pending`, pas de force-hold) et un état anti-scraping périmé ne peut plus l'empêcher de conclure. Une fois résolu, l'adoption de session de 3.0.40 s'exécute avant l'extraction, donc la requête rejouée du connecteur part avec la clearance validée.
- **Trace** : `poll#N … cleared=<bool> blocked=<interstitial|site|none|error>` à chaque tour, `poll: cf_clearance changed while the Cloudflare interstitial is still displayed, keeping the window open` sur rotation pendant le défi, `poll: site detection still reports <état> but the interstitial is gone and the session is unlocked, resolving` sur surcharge, puis `poll#N resolved: clr=… site=… blocked=none` avant l'extraction.
- **Preuve** : `FetchProviderCommon_test` 60 tests, dont trois sur le chemin réel (fenêtre factice + IPC simulé uniquement) : interstitiel → `cleared=false` + `blocked=interstitial` ; rotation de clearance pendant l'interstitiel → fenêtre gardée ouverte, rien d'adopté, rien d'injecté, puis validation → résolu + clearance adoptée + rejeu 200 ; page réelle + site `Interactive` sans clearance → `blocked=site`, puis clearance fraîche → résolu + adoption + rejeu 200. Plus 7 tests unitaires de `EvaluateChallengeRound`/`INTERSTITIAL_REPLACED_ON_RELEASE`.
- **Reste non prouvé** : le clic de validation réel (impossible sans humain). Le build 3.0.41 écrit désormais `blocked=` et `resolved:` dans `diagnostics.log`, ce qui désignera le blocage s'il en reste un.


## Addendum 41 — 4 décembre 2026 : 3.0.42 (la preuve de contenu juge, le DOM n'observe plus)

- **Ce qui n'allait pas dans la conception** : la résolution reposait sur des *heuristiques* (document interstitiel, inventaire des frames, rotation de `cf_clearance`, verdict anti-scraping du site), plus une échappatoire non prouvée (`PlanScriptInjection` : injecter quand même 30 s après un changement de cookie). Chaque correction ajoutait une observation de plus, et chaque site exigeait sa dérogation (`INTERSTITIAL_REPLACED_ON_RELEASE`, exclusion `crunchyscan|japscan` sur `widgetGone`, budget de reload ternaire sur un hostname).
- **Correctif** : `ProbeChallengeContent(url)` rejoue la requête cible via `FetchCore` (session partagée) et rend `clean | challenge | unknown` — 403, `cf-mitigated: challenge`, interstitiel (`IsCloudFlareChallengePage`) et rejet de plateforme valent `challenge` ; une erreur non-rejet vaut `unknown`, qui ne peut jamais conclure. `EvaluateChallengeRound({ isChallenge, content })` n'a plus que ces deux entrées : `clean` résout (même si l'interstitiel est encore affiché : c'est le stall Cloudflare sans redirection — **règle corrigée en 3.0.43, voir addendum 42**), `challenge` bloque (`blocked=content`), `unknown` nomme `interstitial` ou `probe`. La sonde tourne une ronde sur deux (`CONTENT_PROBE_PERIOD = 2`) et immédiatement sur accélérateur (clearance changée, site passé à `None`, document sorti de l'interstitiel).
- **Reprise patiente** : `Fetch` et `FetchHTML` rejouent jusqu'à `CHALLENGE_REPLAY_ATTEMPTS = 3` avec backoff 250 ms → 1 s. `FetchHTML` lève l'exception de défi après le dernier rejeu au lieu de parser l'interstitiel (la liste de chapitres vide mise en cache une heure). Un rejeu tombé sur l'interstitiel juste après la clearance n'est plus un échec, donc plus de quarantaine 60 s ni de seconde fenêtre.
- **Nettoyage** : `AdoptChallengeCookies` (méthode, interface, canal IPC, 4 tests) supprimé — `OpenWindow` force déjà `session.defaultSession`, la copie réécrivait les mêmes valeurs ; la persistance utile de `cf_clearance` est assurée dans le processus principal (`PersistClearance`, expiration 30 j, sans IPC). `AddStalledChallengeReload(hostname, reloads = 3)` + `StalledChallengeReloadBudget(url)` remplacent le ternaire ; CrunchyScan (maintenance) ne déclare plus rien.
- **Vérifié** : `tsc` web 0 · `tsc` Electron 0 · ESLint web 0 · ESLint Electron 0 · suite web **2476 réussis / 5 ignorés / 1 todo** · suite Electron **47/47** · `FetchProviderCommon_test` 58 (dont 6 `ProbeChallengeContent` réels et le scénario interstitiel → page réelle en < 30 s) · `check:versions` 3.0.42 · `bundle:x64` exit 0.
- **Reste** : le clic de validation réel (humain). La trace `poll#N … proof=… cleared=… blocked=…` désignera tout blocage restant, et `FetchHTML` échoue désormais franchement au lieu de rendre une page vide.

## Addendum 42 — 4 décembre 2026 : 3.0.43 (règle par défaut, sans exception câblée dans la couche générique)

- **Ce qui restait faux** : l'addendum 41 laissait une preuve `clean` gagner sur un interstitiel encore affiché *dans la couche générique*, au nom d'un comportement observé sur un site précis. Une décision générique justifiée par une observation de site ne tient pas : elle fige ce site dans le code partagé et ne dit rien des autres.
- **Correctif** : `EvaluateChallengeRound({ isChallenge, content, interstitialRetained })`. Règle par défaut : `isChallenge && !interstitialRetained` ne résout jamais (`blocked=content` si la cible répond encore le défi, sinon `blocked=interstitial`). L'exception est une capacité déclarée : `AddInterstitialRetainedAfterRelease(hostname)` / `IsInterstitialRetainedAfterRelease(url)` (`ChallengeReload.ts`), appelée par le seul connecteur concerné. `ChallengeReload.ts` ne cite plus aucun site, et `git diff` sur `FetchProviderCommon.ts` n'ajoute aucune occurrence de nom de site (les 28 restantes sont des commentaires d'historique déjà présents dans HEAD, laissés intacts).
- **Troisième cause du symptôme « je valide et ça revient »** : `#challengeRecoveryStamps` n'était jamais levé après une résolution. Un défi rencontré dans la minute suivante était refusé sans fenêtre (`suppressed by cooldown`) — un échec invincible pour l'utilisateur, indistinguable du bug d'origine. `ForgetChallengeCooldown(url)` le supprime dès qu'une requête prouve la session débloquée : document réel de `FetchHTML`, sonde `clean`. Un défi non résolu garde le cooldown, donc aucune fenêtre ne s'empile.
- **Preuve de bout en bout** (session partagée, fausse fenêtre, IPC simulé) : (a) interstitiel encore affiché après le clic + sonde propre → résolution < 30 s, une seule fenêtre, aucune quarantaine ; (b) rejeu qui retombe une fois sur l'interstitiel juste après la clearance → succès au rejeu suivant, une seule fenêtre, journal `challenge page served again, replay 1/3` ; (c) après résolution, aucune seconde fenêtre, et le défi suivant ouvre la sienne immédiatement (le test échoue si le cooldown est encore posé).
- **Leçon de test** : une fausse fenêtre qui reste bloquée sur l'interstitiel ne rend jamais la main à `FetchWindowScript` (la récupération attend la résolution de la fenêtre) ; pour rejouer la course d'après clearance, la fenêtre doit se débloquer et c'est le *rejeu* qui retombe sur l'interstitiel.
- **Vérifié** : `tsc` web 0 · `tsc` Electron 0 · ESLint web 0 · ESLint Electron 0 · suite web **2480 réussis / 5 ignorés / 1 todo** · Electron **47/47** · `FetchProviderCommon_test` 62 · `check:versions` 3.0.43 · bundle x64 reconstruit et inspecté.
- **Reste** : le clic réel (humain). En cas d'échec, `proof=` et `blocked=` de `diagnostics.log` séparent « session non débloquée » de « fenêtre refusée par le cooldown ».

## Addendum 43 — 4 décembre 2026 : 3.0.44 (le favori va jusqu'au lecteur)

- **Symptôme** : « je clique sur le favori, le défi s'ouvre, je valide, ça revient » — et seul le parcours plugin fonctionnait.
- **Cause** : le poller résout sur la preuve de contenu (juste : la session est débloquée) mais la fenêtre affichait encore l'interstitiel (stall déclaré par le connecteur). `runScript()` était ensuite exécuté dans cette fenêtre, donc l'extraction du lecteur lisait l'interstitiel : `links: []`, chapitre vide, relance, défi à nouveau. Le warm-up du catalogue ne dépendait pas du document, d'où l'impression que seul le plugin marchait.
- **Correctif** : état `releaseNavigation` partagé entre `PollForChallengeResolution` et le handler `DOMReady`. Tour résolu + fenêtre encore sur l'interstitiel → `window.location.reload()` (une fois par fenêtre) ; le `DOMReady` du document cible lance le script directement, sans re-classifier ni repayer la grâce de 16 s. Échec du reload → ancien chemin (extraction sur place).
- **Preuve** : test `Favourite → challenge window → validation → reader content` (même appel qu'`ExtractPagesFromReader`) : `links: []` avant le correctif, image du lecteur après ; 63 tests dans `FetchProviderCommon_test`, suite web 2481, tsc/ESLint 0.
- **Reste** : validation réelle (clic humain). Trace de succès : `poll#N released:` puis `target document loaded after the challenge release`.

## Addendum 44 — 4 décembre 2026 : 3.0.45 / 3.0.46 (favori JapScan à froid)

- **Cause du « le défi s'accroche »** : `Initialize()` appelait `#drm.Initialize(this.URI)` avant `WarmUpSession()`. Le module DRM (obfusqué) ouvre une fenêtre sur `https://www.japscan.foo/manga/-/` — slug bidon constant — pour amorcer la session, avec un script vide. En session froide, c'est donc cette page factice qui recevait le défi ; son échec faisait échouer toute l'initialisation, la liste des chapitres n'était jamais demandée, et l'appelant retentait en boucle.
- **Preuve de l'origine de l'URL** : le module livré exécuté avec un stub de `FetchWindowScript` montre `Initialize → GET /manga/-/`, `CreateChapterList(manga) → GET <manga>` et `CreateImageLinks → FetchWindowPreloadScript(<chapitre>)`. Rien à voir avec le warm-up (`/mangas/?p=1`), la clé du favori (IndexedDB `EntryID` corrects) ni `BookmarkConverter` (qui ne réécrit que l'identifiant du site).
- **Correctif 3.0.45** : warm-up d'abord, puis `PrimeDRM()` (trace `[JapScan] DRM priming window: …`, `try/catch` + `[JapScan] DRM priming failed…`). Mesure : `CreateChapterList` réussit sans l'amorçage.
- **Preuve en session froide (3.0.45, profil copié sans cookies japscan)** : 7 fenêtres, toutes sur `/mangas/?p=1`, **zéro** sur `/manga/-/` ; `session warm-up` avant tout. Blocage restant : Cloudflare ne rend plus de widget sur cette machine (vérifié aussi dans un Chromium indépendant : `Ignored message from unexpected source for event: interactiveEnd`, `Cannot find Widget cf-chl-widget-…`, 403) — impossible à franchir, même à la main.
- **Preuve en session valide** : 6 chapitres, `/manga/everdark/volume-6/`, **172 pages**, première image 648 467 o `image/jpeg`. La ligne `-> N pages` n'arrivait jamais : la fenêtre du lecteur est fermée dès que son script rend la main, donc ses dernières lignes de console sont perdues → **3.0.46** émet le résumé depuis le renderer de l'app (`[JapScan] <chemin> -> N pages (reader)`).

## Addendum 45 — 4 décembre 2026 : 3.0.47 (le défi validé n'est plus annulé)

- **Le vrai coupable du « je valide et ça revient »** : `ReloadStalledCloudFlareChallenge` rechargeait la page de défi toutes les 12 s parce que le widget japscan est monté dans un **shadow root fermé** (`querySelectorAll("iframe")` vide, `element.shadowRoot === null`, seul l'`input` caché `cf-turnstile-response` reste). Le `cf_clearance` n'était relu que si un widget avait déjà été aperçu : la validation du clic n'était donc jamais vue, et le rechargement suivant l'effaçait. Preuve : `diagnostics.log` du profil réel (3.0.41, 16:10) — `cf_clearance changed … keeping the window open` puis `reload #1/3 (no control rendered for 12761ms)`.
- **Ce qui est écarté par la mesure** : réseau/DNS/TLS normaux (certificat Cloudflare, pas de proxy), plateforme de défi joignable (`api.js` 302→200, orchestrateur 200, POST `fo` 200), Turnstile fonctionnel (démo officielle : jeton émis), UA Electron non fautif, et **un simple clic valide le défi sur cette machine** (page passée à `Liste Des Titres | JapScan`, 11 816 titres). Les « aucun widget » des tours précédents venaient de mon instrumentation, pas du site.
- **Correctifs 3.0.47** : `AddConclusiveClearanceRotation` (rotation du `cf_clearance` par le document = défi résolu, plus jamais de rechargement) ; `AddClosedShadowRootWidget` (cadre `…/turnstile/f/…` de la chronologie des ressources = contrôle rendu) ; relevé du `cf_clearance` à chaque contrôle ; `CloudFlareRenewal` classe le défi (`cType`, textes de case) et n'ouvre plus de fenêtre cachée pour un défi interactif ; `CloudFlareSession.Restore` n'écrase plus une clairance déjà présente.
- **Étanchéité** : les deux premières corrections ne s'appliquent qu'aux URL couvertes par une déclaration de site (`ChallengeReload.ts`), japscan est le seul déclarant ; les deux autres ne changent que les domaines qui servent réellement un défi interactif ou qui ont une clairance plus fraîche que l'instantané.

## Addendum 46 — 15 décembre 2026 : 3.0.51 (port local occupé = EACCES sous Windows)

- **Symptôme** : « l'application ne démarre plus suite mise à jour Windows » (portable 3.0.50, Desktop). Le processus écrit `[startup] ChainsmokerNeko 3.0.50` dans `diagnostics.log` puis quitte sans fenêtre.
- **Cause mesurée** : `Error: listen EACCES: permission denied 127.0.0.1:64210` dans le stdout de l'exe. Le port 64210 est tenu par un autre programme (`mms_mini.exe`, PID 13336, socket `0.0.0.0:64210`) ; sous Windows, un port déjà lié sur `0.0.0.0` ou réservé renvoie `EACCES` et non `EADDRINUSE`. `startLocalServer` ne réessayait que sur `EADDRINUSE`, donc `OpenWindow()` attrapait l'erreur et faisait `app.quit()`. Test node : 64210 → EACCES, 64211 → OK, 64212 → EACCES, 64213 → OK.
- **Correctif** : `startLocalServer` considère `EACCES` comme un port occupé, journalise `[LocalServer] port … unavailable (EACCES), trying next` et passe au port suivant (64210–64225, puis port système).
- **Note** : le repli change l'origine (`http://127.0.0.1:<port>`) ; retrouver le port 64210 exige de libérer le port (fermer le programme qui le tient). Aucune donnée utilisateur n'existait dans le profil Roaming créé pendant l'échec.
- **Vérifié** : tsc Electron 0, check:versions 3.0.51, build web + Electron, lancement réel du build avec le port 64210 occupé → serveur sur 64211 et fenêtre ouverte.

## Addendum 47 — 15 décembre 2026 : 3.0.52 (port local hors plage dynamique Windows)

- **Constat après redémarrage du service Acronis** : `mms_mini.exe` ne tient pas un port fixe, il réserve des ports éphémères dans la plage dynamique Windows (49152–65535) : au boot il avait 64199–64212 dont 64210, après `Start-Service mmsminisrv` il a pris 60877–61000 et 58091. Le port 64210 n'est donc pas réservé à Acronis : n'importe quel processus éphémère peut le prendre à un boot. Le repli 64211 de 3.0.51 changeait l'origine selon le boot.
- **Correctif 3.0.52** : `LocalServerPort = 39876` dans `app/electron/src/Main.ts`, sous la plage dynamique, avec le même repli automatique `39876–39891` puis port système. Origine stable `http://127.0.0.1:39876` quel que soit l'état d'Acronis.
- **Vérifié** : `mmsminisrv` Running/Automatic et `mms_mini.exe` actif pendant le lancement de 3.0.52 ; le serveur écoute sur `127.0.0.1:39876`, `HTTP 200`, renderer armé dans `diagnostics.log`, aucune erreur de bind.
