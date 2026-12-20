# ChainsmokerNeko 🚬🐱

[![Push (CI)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml/badge.svg)](https://github.com/Endymi0n74/ChainsmokerNeko/actions/workflows/push-ci.yml)
![Release](https://img.shields.io/github/v/release/Endymi0n74/ChainsmokerNeko?display_name=tag)
![Downloads](https://img.shields.io/github/downloads/Endymi0n74/ChainsmokerNeko/latest/total)
![License](https://img.shields.io/github/license/Endymi0n74/ChainsmokerNeko)

Fork autonome de [HaruNeko](https://github.com/manga-download/haruneko) (ex-HakuNeko) :
application desktop de téléchargement de mangas, d'animes et de romans.

La ligne produit **`3.0.x`** vit sur la branche `chainsmoker` ; `master` reste un miroir
pristine de l'amont. Les paquets Windows et Linux sont construits par la CI à chaque tag,
et l'application installée se met à jour elle-même depuis les releases. Depuis la 3.0.55, une
variante Windows Rust/Tauri est publiée en parallèle des paquets Electron ; c'est désormais la
seule cible des évolutions, les paquets Electron restant publiés à l'identique.

> **Statut** : projet abouti, mis en pause. La dernière release est la **3.0.56**.

🇫🇷 Français · 🇬🇧 [English](README.en.md)

## 📥 Télécharger

👉 **[Dernière release](https://github.com/Endymi0n74/ChainsmokerNeko/releases/latest)**

La **3.0.56** est la dernière release publiée.

| Plateforme | Paquets | État |
|---|---|---|
| Windows 10/11 x64 · ia32 · arm64 | `.zip` portable ou `setup.exe` (NSIS) | zip portable x64 validé en usage réel (3.0.52) et contrôlé sur une copie du profil (3.0.54, 3.0.55) ; autres non testés |
| Windows 10/11 x64 · variante Rust/Tauri | `ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip` portable | variante publiée en parallèle, seule cible des évolutions ; zip 3.0.56 contrôlé en sandbox (démarrage, profil séparé, sans migration) ; mise à jour automatique à partir de la 3.0.56 |
| Linux x64 | `.AppImage`, `.deb` (amd64) | non testé |

La 3.0.56 embarque neuf artefacts : les huit paquets Electron habituels et un zip portable
pour la variante Rust/Tauri (`ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip`, Tauri 2 et WebView2,
exécutable `ChainsmokerNeko-Rust.exe` avec le dossier `web/` à côté). La variante Rust a
désormais la mise à jour automatique : elle interroge la dernière release GitHub (une requête
par heure au maximum), télécharge le nouveau zip, remplace ses fichiers puis redémarre. À noter
pour le zip Rust 3.0.55 → 3.0.56 : la 3.0.55 n'a pas encore l'updater, donc télécharge la
3.0.56 une fois à la main ; les mises à jour suivantes vers 3.0.57 et au-delà se font dans
l'application. La variante Rust garde un profil séparé (`%APPDATA%\ChainsmokerNeko-Rust`) et ne
migre pas les données Electron ; son mode portable dépend d'une option de compilation
(`--features portable`) et le dossier `web/index.html` est vérifié avant de créer le profil.
Côté Electron, les arguments du script de relance de l'updater sont toujours entre guillemets
(un argument contenant `&` ou `|` ne casse plus la relance) ; le redémarrage automatique après
mise à jour intégrée reste celui corrigé en 3.0.55. La variante Rust/Tauri est désormais la
seule cible des évolutions ; la variante Electron est gelée et ses paquets restent publiés à
l'identique. Le zip portable Electron x64 a été contrôlé sur une copie
du profil réel en 3.0.54 et 3.0.55 et validé en usage réel en 3.0.52 (auparavant 3.0.49) :
le `setup.exe`, les autres builds Windows et Linux sont produits par la CI mais n'ont pas été
exercés — les artefacts Linux portent `.untested` dans leur nom.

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

Node.js 24 requis.

```bash
npm ci
npm run build:web
npm run build --workspace=app/electron
./node_modules/electron/dist/electron.exe ./app/electron/build
```

Autres commandes utiles :

```bash
npm run check        # versions des manifests + typecheck/lint de chaque workspace
npm test             # suites unitaires (web, Electron, NW)
npm run test:e2e     # parcours de bout en bout
npm run bundle:x64   # bundle Windows x64 local
```

## 📚 Documentation

- [CHANGELOG.md](CHANGELOG.md) · [CHANGELOG.en.md](CHANGELOG.en.md) — notes de version
  (toute version publiée doit y être documentée dans les deux journaux).
- [SYNC.md](SYNC.md) — politique de branches et procédure de fusion amont.
- [ROADMAP.md](ROADMAP.md) — périmètre et vision.
- [app/rust/README.md](app/rust/README.md) — variante Rust/Tauri (Windows, seule cible des évolutions).
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md).

## 📄 Licence

[Unlicense](UNLICENSE) — domaine public.

---

*Développé en vibe coding avec [Codebuff](https://codebuff.com).*
