# ChainsmokerNeko 🚬🐱

[![Push (CI)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml/badge.svg)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml)
![Release](https://img.shields.io/github/v/release/Endymi0n74/ChainsmokerNeko?display_name=tag)
![Downloads](https://img.shields.io/github/downloads/Endymi0n74/ChainsmokerNeko/latest/total)
![License](https://img.shields.io/github/license/Endymi0n74/ChainsmokerNeko)

Fork autonome de [HaruNeko](https://github.com/manga-download/haruneko) (ex-HakuNeko) :
application desktop de téléchargement de mangas, d'animes et de romans.

La ligne produit **`3.0.x`** vit sur la branche `chainsmoker` ; `master` reste un miroir
pristine de l'amont. Une variante Windows Rust/Tauri est publiée depuis la 3.0.55 ; c'est
désormais la seule cible des évolutions et la seule variante publiée. La CI ne construit plus
les paquets Electron : les jobs `bundles-windows` et `bundles-linux` ont été retirés et les
prochaines releases ne contiennent plus que le zip Rust/Tauri (la 3.0.56 reste la dernière
release avec les paquets Electron). Le zip Rust/Tauri installé se met à jour lui-même depuis
les releases.

> **Statut** : projet abouti, mis en pause. La dernière release est la **3.0.60**.

🇫🇷 Français · 🇬🇧 [English](README.en.md)

## 📥 Télécharger

👉 **[Dernière release](https://github.com/Endymi0n74/ChainsmokerNeko/releases/latest)**

La **3.0.60** est la dernière release publiée.

| Plateforme | Paquet | État |
|---|---|---|
| Windows 10/11 x64 · variante Rust/Tauri | `ChainsmokerNeko-Rust-v3.0.60-win32-x64.zip` portable | seule cible des évolutions et seule variante publiée ; mise à jour automatique dans l'application à partir de la 3.0.56 |

Les paquets Electron Windows et Linux ne sont plus construits ni publiés : la 3.0.56 reste
disponible avec ses neuf artefacts (les huit paquets Electron et le zip Rust) et les
installations Electron restent en 3.0.56, leur mise à jour automatique n'ayant plus d'archive
Electron à télécharger dans les prochaines releases.

La variante Rust/Tauri (`ChainsmokerNeko-Rust-v3.0.60-win32-x64.zip`, Tauri 2 et WebView2,
exécutable `ChainsmokerNeko-Rust.exe` avec le dossier `web/` à côté) a la mise à jour
automatique : elle interroge la dernière release GitHub (une requête par heure au maximum),
télécharge le nouveau zip, remplace ses fichiers puis redémarre. Les mises à jour depuis la
3.0.56 se font dans l'application ; seule la 3.0.55, qui n'a pas encore l'updater, demande un
téléchargement manuel une fois. La
variante Rust garde un profil séparé (`%APPDATA%\ChainsmokerNeko-Rust`) et ne migre pas les
données Electron ; son mode portable dépend d'une option de compilation (`--features portable`)
et le dossier `web/index.html` est vérifié avant de créer le profil. La page **FRAnime** de la
variante Rust résout les lecteurs `uqload`, `filemoon`, `sendvid` et `vidmoly` et télécharge les
vidéos avec le `ffmpeg.exe` embarqué dans le zip ; quand un lecteur expose plusieurs variantes (1080p, 720p, 480p, etc.), la page propose le choix de la qualité avec la taille estimée. Le dossier de destination se choisit dans la page (« Choisir le dossier… », mémorisé dans le profil) et les vidéos enregistrées se lisent dans l'application (bouton « Lire », lecteur intégré).

macOS n'est plus distribué : les DMG x64 et arm64 ne sont plus construits depuis la 3.0.49.

## 📸 Aperçu

![Accueil](docs/screenshots/home.png)
![Plugins](docs/screenshots/plugins.png)
![Paramètres](docs/screenshots/settings-general.png)

> Les captures se régénèrent avec `node scripts/take-screenshots.mjs` (lance
> l'application Electron sur un `vite preview` local).

## ✨ Ce que ce fork apporte

- **Suite Cloudflare** (le différenciateur) : fenêtre visible uniquement quand un
  widget de défi est réellement rendu, poller de rechargement des défis « managés »,
  persistance du `cf_clearance` entre les redémarrages, import du cookie depuis
  Chrome/Edge (déchiffrement v10/v20 + DPAPI), bouton « Clear Cloudflare cache ».
- **Navigation de site unifiée** : play, titre, chapitres, favoris, liens collés et
  boutons globe ouvrent ou réutilisent la fenêtre du site. Une page où le défi vient
  d'être validé n'est plus rechargée ; une seule modale guide la validation.
- **Ajout d'un favori avec Ctrl+V** : hors d'un champ de saisie, coller l'URL d'une
  œuvre reconnue l'ajoute directement aux favoris (Classic et FluentCore), sans doublon ;
  les sites à validation passent par leur fenêtre et la modale dédiée.
- **Favoris réactifs et listes fluides** : le badge « non lus » suit les mises à jour
  des chapitres, et les longues listes ne rendent que les lignes visibles, à leur
  hauteur réelle.
- **Connecteurs maintenus alors que l'amont les lâche** : CrunchyScan, YaoiScanFR,
  HentaiScantrad, MangaDrama (compte, prix en coins, chapitres achetés) et
  MangaFire / Comix.
- **Téléchargements** : exports PDF / CBZ / omnibus, timeouts de téléchargement
  (stall 15 s, watchdog de tâche), progression affichée dès le démarrage d'une tâche.
- **Démarrage fiable sous Windows** : le serveur local écoute sur le port préféré
  `127.0.0.1:64211`, avec repli automatique `64211–64226` puis port système si ce port est
  occupé. Les anciennes origines `127.0.0.1:64210` et `127.0.0.1:39876` sont migrées
  automatiquement au premier démarrage.
- **Releases bilingues** : `CHANGELOG.md` / `CHANGELOG.en.md`, versions alignées
  dans les manifests (dont le manifeste Electron généré et les manifests Rust/Tauri) et vérifiées par la CI.

## 🔧 Développement

Node.js 24 requis. Le front web est partagé ; la variante publiée est Rust/Tauri
(`app/rust/README.md`, script `app/rust/run.ps1`).

```bash
npm ci
npm run build:web
npm run build --workspace=app/electron   # prépare aussi app/electron/build/web (développement seulement ; bundles-rust consomme l'artefact web-build)
./node_modules/electron/dist/electron.exe ./app/electron/build   # variante Electron gelée, développement seulement
```

Autres commandes utiles :

```bash
npm run check        # versions des manifests + typecheck/lint de chaque workspace
npm test             # suites unitaires (web, Electron, NW)
npm run test:e2e     # parcours de bout en bout
npm run bundle:x64   # bundle Electron Windows x64 local (développement)
```

## 📚 Documentation

- [CHANGELOG.md](CHANGELOG.md) · [CHANGELOG.en.md](CHANGELOG.en.md) — notes de version
  (toute version publiée doit y être documentée dans les deux journaux).
- [SYNC.md](SYNC.md) — politique de branches et procédure de fusion amont.
- [ROADMAP.md](ROADMAP.md) — périmètre et vision.
- [app/rust/README.md](app/rust/README.md) — variante Rust/Tauri (Windows, seule variante publiée).
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md).

## 📄 Licence

[Unlicense](UNLICENSE) — domaine public.

---

*Développé en vibe coding avec [Codebuff](https://codebuff.com).*
