import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createZipArchive, listZipEntries } from '../../zip-archive.mjs';

/**
 * Portable Windows x64 bundle for the Rust/Tauri variant.
 *
 * Layout of the zip:
 *   ChainsmokerNeko-Rust-v<version>-win32-x64/
 *     ChainsmokerNeko-Rust.exe   release binary built from app/rust/src-tauri
 *     ffmpeg.exe                 FFmpeg binary used by the FRAnime downloader
 *     FFMPEG-LISEZMOI.txt        FFmpeg license/notice
 *     web/                       built front (web/build)
 *     LISEZMOI.txt               short French/English usage notes
 *
 * At runtime the binary serves the `web` folder next to the executable, looks
 * for `ffmpeg.exe` next to itself, and stores its data in %APPDATA%\ChainsmokerNeko-Rust.
 *
 * Usage: node app/rust/scripts/bundle-x64.mjs [--binary <path>] [--web <dir>] [--output <dir>] [--ffmpeg <path>] [--prepare-ffmpeg]
 * Default binary: app/rust/src-tauri/target/release/chainsmokerneko-rust.exe
 * (or CHAINSMOKERNEKO_RUST_BINARY); default web: web/build (run `npm run build --workspace=web`).
 * FFmpeg: by default a pinned FFmpeg 6.0 essentials build is downloaded into
 * .tmp/ffmpeg and verified with SHA-256. Use --ffmpeg or CHAINSMOKERNEKO_FFMPEG
 * to provide a local ffmpeg.exe instead. --prepare-ffmpeg only prepares the cache.
 */

const FfmpegReleaseUrl = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz';
const FfmpegArchiveSha256 = '450d66226c79405c724e821f291cab0911e934bfa9fa2231adcab587f3e07b50';
const FfmpegBinarySha256 = 'e9fd5e711debab9d680955fc1e38a2c1160fd280b144476cc3f62bc43ef49db1';

const FfmpegNotice = `ffmpeg.exe — FFmpeg 6.0 essentials build (www.gyan.dev)
================================================================

Binaire autonome fourni avec ChainsmokerNeko Rust pour télécharger les vidéos
(page FRAnime) : ffmpeg.exe est lancé comme programme séparé par l'application.

Licence : GNU General Public License version 3 (GPL v3), car ce build active
notamment x264/x265.

Correspondance des sources :
- archive distribuée par ffmpeg-static b6.0 :
  https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.0
- sources FFmpeg 6.0 : https://ffmpeg.org/releases/ffmpeg-6.0.tar.xz
- scripts et sources du build essentials de gyan.dev :
  https://github.com/GyanD/codexffmpeg
- texte de la licence : https://www.gnu.org/licenses/gpl-3.0.html

FFmpeg is a trademark of Fabrice Bellard, originator of the FFmpeg project.
ffmpeg.exe is a standalone FFmpeg 6.0 essentials build (GPL v3), bundled next to
ChainsmokerNeko-Rust.exe and invoked as a separate process for video downloads.
`;

const WindowsSeparator = String.fromCharCode(92);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..', '..');

function parseOption(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index !== -1 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
}

function hasFlag(name) {
    return process.argv.includes(`--${name}`);
}

function sha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function readIfExists(filePath) {
    try {
        return await fs.readFile(filePath);
    } catch {
        return null;
    }
}

const ffmpegCacheDir = path.join(repoRoot, '.tmp', 'ffmpeg');
const ffmpegArchivePath = path.join(ffmpegCacheDir, 'ffmpeg-win32-x64.gz');
const ffmpegCachePath = path.join(ffmpegCacheDir, 'ffmpeg.exe');

async function ensureCachedFfmpeg() {
    const cached = await readIfExists(ffmpegCachePath);
    if (cached) {
        if (sha256(cached) !== FfmpegBinarySha256) {
            throw new Error(`Cached ffmpeg.exe has an unexpected SHA-256: ${ffmpegCachePath}. Delete it and retry.`);
        }
        return ffmpegCachePath;
    }
    await fs.mkdir(ffmpegCacheDir, { recursive: true });
    let archive = await readIfExists(ffmpegArchivePath);
    if (archive && sha256(archive) !== FfmpegArchiveSha256) {
        archive = null;
        await fs.rm(ffmpegArchivePath, { force: true });
    }
    if (!archive) {
        console.log(`[bundle:rust] Downloading FFmpeg from ${FfmpegReleaseUrl}`);
        const response = await fetch(FfmpegReleaseUrl);
        if (!response.ok) {
            throw new Error(`FFmpeg download failed: HTTP ${response.status}`);
        }
        archive = Buffer.from(await response.arrayBuffer());
        if (sha256(archive) !== FfmpegArchiveSha256) {
            throw new Error('Downloaded FFmpeg archive SHA-256 mismatch.');
        }
        await fs.writeFile(ffmpegArchivePath, archive);
    }
    let binary;
    try {
        binary = gunzipSync(archive);
    } catch (error) {
        throw new Error(`Unable to decompress FFmpeg archive: ${error.message}`);
    }
    if (sha256(binary) !== FfmpegBinarySha256) {
        throw new Error('Decompressed FFmpeg binary SHA-256 mismatch.');
    }
    await fs.writeFile(ffmpegCachePath, binary);
    return ffmpegCachePath;
}

async function resolveFfmpegBinary() {
    const envOverride = process.env.CHAINSMOKERNEKO_FFMPEG ? path.resolve(process.env.CHAINSMOKERNEKO_FFMPEG) : null;
    const explicit = parseOption('ffmpeg', envOverride);
    if (explicit) {
        try {
            await fs.access(explicit);
        } catch {
            throw new Error(`FFmpeg binary not found: ${explicit}`);
        }
        const stat = await fs.stat(explicit);
        if (!stat.isFile() || stat.size < 1024 * 1024) {
            throw new Error(`FFmpeg binary is invalid or too small: ${explicit}`);
        }
        return explicit;
    }
    return ensureCachedFfmpeg();
}

if (hasFlag('prepare-ffmpeg')) {
    const ffmpegPath = await resolveFfmpegBinary();
    const stat = await fs.stat(ffmpegPath);
    console.log(`[bundle:rust] FFmpeg ready -> ${ffmpegPath} (${stat.size} bytes)`);
    process.exit(0);
}

const pkg = JSON.parse(await fs.readFile(path.join(repoRoot, 'package.json'), 'utf8'));
const version = pkg.version;
const arch = 'x64';
const folderName = `ChainsmokerNeko-Rust-v${version}-win32-${arch}`;

const defaultBinary = process.env.CHAINSMOKERNEKO_RUST_BINARY
    ? path.resolve(process.env.CHAINSMOKERNEKO_RUST_BINARY)
    : path.join(repoRoot, 'app', 'rust', 'src-tauri', 'target', 'release', 'chainsmokerneko-rust.exe');
const binary = parseOption('binary', defaultBinary);
const webDir = parseOption('web', path.join(repoRoot, 'web', 'build'));
const outputDir = parseOption('output', path.join(repoRoot, 'app', 'rust', 'bundle'));

try {
    await fs.access(binary);
} catch {
    throw new Error(`Rust binary not found: ${binary} (build it first: cargo build --release --features portable --manifest-path app/rust/src-tauri/Cargo.toml)`);
}
const binaryContent = await fs.readFile(binary);
if (!binaryContent.includes(Buffer.from('chainsmokerneko-portable-build'))) {
    throw new Error(`Rust binary was not built with the portable feature: ${binary} (use: powershell -File app/rust/run.ps1 -Release -BuildOnly -Portable, or cargo build --release --features portable --manifest-path app/rust/src-tauri/Cargo.toml)`);
}
try {
    await fs.access(path.join(webDir, 'index.html'));
} catch {
    throw new Error(`Web build not found: ${webDir} (run: npm run build --workspace=web)`);
}
const ffmpeg = await resolveFfmpegBinary();

const stagingRoot = path.join(repoRoot, 'app', 'rust', '.tmp');
const stagingDir = path.join(stagingRoot, folderName);
await fs.rm(stagingDir, { recursive: true, force: true });
await fs.mkdir(stagingDir, { recursive: true });
await fs.copyFile(binary, path.join(stagingDir, 'ChainsmokerNeko-Rust.exe'));
await fs.copyFile(ffmpeg, path.join(stagingDir, 'ffmpeg.exe'));
await fs.writeFile(path.join(stagingDir, 'FFMPEG-LISEZMOI.txt'), FfmpegNotice, 'utf8');
await fs.cp(webDir, path.join(stagingDir, 'web'), { recursive: true });

const readme = `ChainsmokerNeko Rust v${version} (Windows x64, portable)
================================================================

1. Décompresse ce dossier où tu veux, puis lance ChainsmokerNeko-Rust.exe.
2. Garde le dossier web/ et ffmpeg.exe à côté de l'exécutable : web/ contient l'interface et ffmpeg.exe sert au téléchargement des vidéos (page FRAnime).
3. Données et profil WebView2 : %APPDATA%${WindowsSeparator}ChainsmokerNeko-Rust (séparés de la version Electron).
4. Téléchargements FRAnime : les vidéos sont enregistrées dans Téléchargements${WindowsSeparator}ChainsmokerNeko, ou dans le dossier choisi dans la page FRAnime avec « Choisir le dossier… » (mémorisé dans le profil), sinon dans le dossier défini par CHAINSMOKERNEKO_DOWNLOAD_DIR. Les vidéos enregistrées se lisent dans l'application (bouton « Lire »).
5. Mise à jour automatique : l'application vérifie les nouvelles versions sur
   https://github.com/Endymi0n74/ChainsmokerNeko/releases et propose de les installer
   (téléchargement, remplacement des fichiers du dossier puis redémarrage automatique).
   Le profil ChainsmokerNeko-Rust (%APPDATA%) est conservé.
6. Les données de la version Electron (%APPDATA%${WindowsSeparator}ChainsmokerNeko) ne sont pas migrées.
7. Electron et la version Rust peuvent tourner en même temps : le second choisit un autre port
   local (64212 à 64226) si 64211 est déjà pris.
8. ffmpeg.exe est un binaire FFmpeg 6.0 autonome (GPL v3, voir FFMPEG-LISEZMOI.txt).

English
-------
1. Extract this folder where you want, then start ChainsmokerNeko-Rust.exe.
2. Keep the web/ folder and ffmpeg.exe next to the executable: web/ holds the user interface and ffmpeg.exe is used for video downloads (FRAnime page).
3. Data and WebView2 profile: %APPDATA%${WindowsSeparator}ChainsmokerNeko-Rust (separate from the Electron build).
4. FRAnime downloads are saved in Downloads${WindowsSeparator}ChainsmokerNeko, or in the folder chosen on the FRAnime page with “Choisir le dossier…” (remembered in the profile), otherwise in the folder set by CHAINSMOKERNEKO_DOWNLOAD_DIR. Saved videos can be played inside the app (Lire button).
5. Automatic update: the app checks for new versions on the releases page above and
   offers to install them (download, replace the files of this folder, automatic restart).
   The ChainsmokerNeko-Rust profile (%APPDATA%) is kept.
6. Electron data (%APPDATA%${WindowsSeparator}ChainsmokerNeko) is not migrated.
7. Electron and the Rust build can run at the same time: the second one picks another local port
   (64212 to 64226) when 64211 is already in use.
8. ffmpeg.exe is a standalone FFmpeg 6.0 build (GPL v3, see FFMPEG-LISEZMOI.txt).
`;
await fs.writeFile(path.join(stagingDir, 'LISEZMOI.txt'), readme, 'utf8');

await fs.mkdir(outputDir, { recursive: true });
const artifact = path.join(outputDir, `${folderName}.zip`);
await createZipArchive(stagingDir, artifact);

const entries = new Set((await listZipEntries(artifact)).map(entry => entry.replace(/\\/g, '/').replace(/^\.\//, '')));
const requiredEntries = [
    'ChainsmokerNeko-Rust.exe',
    'ffmpeg.exe',
    'FFMPEG-LISEZMOI.txt',
    'web/index.html',
    'LISEZMOI.txt'
];
const missingEntries = requiredEntries.filter(entry => !entries.has(entry));
const { size } = await fs.stat(artifact);
if (missingEntries.length > 0 || size < 1024 * 1024) {
    await fs.rm(artifact, { force: true });
    await fs.rm(stagingDir, { recursive: true, force: true });
    throw new Error(`Rust archive is incomplete (missing: ${missingEntries.join(', ') || 'none'}, size: ${size})`);
}

await fs.rm(stagingDir, { recursive: true, force: true });
await fs.rmdir(stagingRoot).catch(() => {});
console.log(`[bundle:rust] DONE -> ${artifact} (${size} bytes, ${entries.size} entries)`);
