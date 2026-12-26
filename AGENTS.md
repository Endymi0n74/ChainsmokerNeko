# AGENTS.md — Règles durables (fork ChainsmokerNeko / Haruneko)

## Canary
- Commence chaque réponse par « Stephane, ». Sans exception, y compris pour les réponses courtes et les résumés d'outils.
- Si le contexte te semble dégradé ou la session très longue, dis-le en tête de réponse et propose une nouvelle session.
- Avant une nouvelle session, écris `HANDOFF.md` : objectif, fait, reste à faire, fichiers clés, questions ouvertes. Lis-le en premier dans la session suivante.

Ce fichier ne contient que des règles invariantes. L'état du projet (version, statut, historique) reste dans `MEMORY.md`.

## 1. Langue et communication
- Réponds toujours en français, quel que soit le modèle.
- Demande une précision seulement si le blocage ne peut pas être levé par une hypothèse raisonnable. Énonce alors l'hypothèse en une ligne et avance. Une seule question par réponse au maximum.

## 2. Mémoire et régressions
- Lis `MEMORY.md` et `AGENTS.md` au début de chaque session et à chaque bascule de modèle.
- Mets `MEMORY.md` à jour après chaque changement significatif. Ne le fais pas plus souvent que nécessaire : une mise à jour par étape utile suffit.
- Avant de déclarer une tâche terminée, vérifie qu'il n'y a pas de régression : typecheck, tests unitaires, puis e2e selon la zone modifiée (voir § 7).
- Ne supprime jamais de fichier, branche, release ou tag sans approbation explicite de l'utilisateur.

## 3. Git et commits
- Ne fais jamais `git add -A`. Ajoute uniquement les fichiers liés à la tâche.
- Format de commit : description concise, suivie de `🤖 Generated with Codebuff` et `Co-Authored-By: Codebuff <noreply@codebuff.com>`.
- Ne pousse pas sans demande explicite.
- Avant chaque push, `.githooks/pre-push` rejoue les portes de la CI (versions, tsc, eslint, svelte-check, vue-tsc, règles, tests) et bloque en cas d'échec ; `SKIP_PREFLIGHT=1 git push` pour un contournement ponctuel.
- Ne pousse jamais sur `master` : c'est l'upstream, qui doit rester vierge. La ligne produit est la branche `chainsmoker`. Une release se déclenche en poussant un tag `3.*` sur `chainsmoker`.

## 4. Versioning et release
- Pour tout correctif fonctionnel : incrémente la version avec `scripts/bump-version.mjs` (les quatre `package.json`, les manifests Rust/Tauri, `README.md` et `README.en.md`) et ajoute une entrée au `CHANGELOG.md` et au `CHANGELOG.en.md`. La CI publie le corps de la release à partir des sections FR/EN des CHANGELOG (`scripts/release-notes.mjs`), au lieu du corps par défaut.
- Ne touche pas au lockfile racine : il garde la version upstream.
- Nom de release : « ChainsmokerNeko <version> », sans `v`, en français et en anglais.
- Artefacts d'une release : 1 fichier, le zip portable Rust/Tauri Windows x64
  `ChainsmokerNeko-Rust-v<version>-win32-x64.zip` construit par le job `bundles-rust`. La
  variante Rust/Tauri est la seule cible des évolutions et la seule publiée : la variante
  Electron est gelée (plus de nouvelles fonctionnalités ni de correctifs dans `app/electron/src`
  et ses scripts d'empaquetage, sauf demande explicite de l'utilisateur) et ses jobs CI de
  paquets (`bundles-windows`, `bundles-linux`) ont été retirés de `.github/workflows/push-ci.yml` ;
  les paquets Electron ne sont plus construits ni publiés (la 3.0.56 reste la dernière release
  qui les contient). `release` n'attend que `bundles-rust`, ne télécharge que l'artefact
  `rust-bundles` et vérifie qu'il contient uniquement
  `ChainsmokerNeko-Rust-v<tag>-win32-x64.zip` ; le job `ci` ne construit plus l'application
  Electron (seul le front web est compilé et publié en artefact `web-build` pour `bundles-rust`). Les DMG macOS ne sont plus construits : le job
  `bundles-macos` a été retiré de `.github/workflows/push-ci.yml`. Ne pas réintroduire la
  promesse de DMG dans la documentation sans rétablir ce job ; `app/electron/scripts/deploy-app.mjs`
  reste inchangé.
- Aucune donnée utilisateur (`userdata`) dans les bundles distribués.

## 5. i18n
- Ne modifie jamais les 13 locales gérées par Crowdin (ar_SA, de_DE, es_ES, fil_PH, fr_FR, hi_IN, id_ID, ja_JP, pt_PT, th_TH, tr_TR, zh_CN, zu_ZA). `check:rules` compare ces fichiers aux modifications de la branche (merge-base avec son upstream configuré, ou master upstream sans upstream) et refuse toute modification ; une locale identique au master upstream (synchronisation) est tolérée.
- Les clés propres au fork vont uniquement dans `en_US.ts`.

## 6. Build et CI
- Ordre de build : `vite build` (web), puis `build-app.mjs`, puis `vite build` pour main et preload (config `vite.preload.config.ts`), puis copie de `web/build` vers `build/web`.
- `npm run bundle` ne reconstruit pas le web : lance toujours `npm run build:web` avant.
- Vérifie un correctif dans l'artefact final, pas seulement dans le source : esbuild minifie les constantes (`300000` devient `3e5`).
- Dans les fichiers YAML de CI : pas d'Unicode dans les commentaires, et pas de `${{ runner.* }}` dans un bloc `env:` de job.
- Validation CI : `check:versions` et `npm run check --workspaces` (versions, eslint, svelte-check, vue-tsc, coding-rules).

## 7. Tests
- Typecheck web : `tsc --noEmit` depuis `web/`.
- Typecheck electron : `node node_modules/typescript/bin/tsc --noEmit -p app/electron/tsconfig.json` depuis la racine.
- ESLint : `eslint .` depuis `web/`. N'utilise pas `--ext .ts,.svelte,.vue` : la config flat casse sur `.svelte` et `.vue`.
- E2E d'un site (depuis la racine) : `node node_modules/vitest/vitest.mjs run --config test/vitest.websites.ts <Site>_e2e`. Avant de lancer, arrête Electron et le process qui occupe le port 5000. Le serveur preview sert du HTTPS : c'est normal.
- Timeout CDP : 300 s dans `PuppeteerFixture.ts`, pour les listings longs.
- `page.evaluate` : passe un string de script, pas une fonction, à cause de la sérialisation.

## 8. Pratiques agent (outils)
- `str_replace` et `write_file` peuvent échouer sur un fichier modifié ou en CRLF : relis le fichier avant de réessayer.
- `suggest_prompts` attend un tableau JSON, pas une chaîne.
- Après une coupure réseau, les fichiers sont conservés : reprends avec `git status`.
- Ne fais jamais `.then` sur le retour d'un wrapper de `setTimeout` sans vérifier son type. Un mock vitest renvoie un objet Timeout, pas une Promise.
- Les astuces Windows / Git Bash (PATH obsolète, `taskkill`, `powershell -NoProfile`, chemins avec `//`) ne sont pas des règles du projet : elles vont dans un fichier séparé, `ENV-WINDOWS.md`, lu seulement si la commande échoue.

## Références
- `MEMORY.md` : état du projet, version, historique de sessions.
- `LESSONS.md` : leçons techniques (plateforme, Cloudflare, sites, CI/CD).
- `SYNC.md` : procédure de synchronisation upstream (fork-first, politique de fusion).
- `CLOUDFLARE.md` : architecture Cloudflare.
- `CHANGELOG.md` : historique des releases.


## Règle immuable — installation et emplacements (priorité maximale)

<!-- regle-immuable-installation -->

Cette règle prime sur tout le reste de ce fichier et sur les habitudes par défaut des outils.

- **Toute installation va dans `D:\codex`** : paquets, dépendances, modèles, binaires, outils, SDK,
  environnements virtuels, caches de téléchargement, builds. Créer si besoin un sous-dossier dédié
  (`D:\codex\<projet>` ou `D:\codex\tools\<outil>`).
- **Aucun fichier créé, modifié, téléchargé, déplacé ou supprimé sous `C:\` sans accord explicite** de
  l'utilisateur. En cas de besoin : s'arrêter, expliquer pourquoi, proposer un emplacement sous
  `D:\codex`, attendre la réponse.
- Rediriger les défauts des outils vers `D:\codex` (`PIP_TARGET`, `NPM_CONFIG_PREFIX`, `HF_HOME`,
  `CARGO_HOME`, `GOPATH`, `TMP`/`TEMP`, caches divers) au lieu de `~`, `%LOCALAPPDATA%`, `%APPDATA%`,
  `%USERPROFILE%` ou `/tmp`.
- **Lecture seule sous `C:\`** : autorisée sans accord (lire, lister, inspecter).
- Seule exception pré-approuvée : le dossier temporaire d'OpenCode
  `C:\Users\endymion\AppData\Local\Temp\opencode` (déjà validé par l'utilisateur).
- Déplacer une installation existante de `C:\` vers `D:\codex` compte comme une modification sous
  `C:\` : demander avant.
