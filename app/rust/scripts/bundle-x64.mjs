import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createZipArchive, listZipEntries } from '../../zip-archive.mjs';

/**
 * Portable Windows x64 bundle for the Rust/Tauri variant.
 *
 * Layout of the zip:
 *   ChainsmokerNeko-Rust-v<version>-win32-x64/
 *     ChainsmokerNeko-Rust.exe   release binary built from app/rust/src-tauri
 *     web/                       built front (web/build)
 *     LISEZMOI.txt               short French/English usage notes
 *
 * At runtime the binary serves the `web` folder next to the executable and stores
 * its data in %APPDATA%\ChainsmokerNeko-Rust.
 *
 * Usage: node app/rust/scripts/bundle-x64.mjs [--binary <path>] [--web <dir>] [--output <dir>]
 * Default binary: app/rust/src-tauri/target/release/chainsmokerneko-rust.exe
 * (or CHAINSMOKERNEKO_RUST_BINARY); default web: web/build (run `npm run build --workspace=web`).
 */

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..', '..');

function parseOption(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index !== -1 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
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

const stagingRoot = path.join(repoRoot, 'app', 'rust', '.tmp');
const stagingDir = path.join(stagingRoot, folderName);
await fs.rm(stagingDir, { recursive: true, force: true });
await fs.mkdir(stagingDir, { recursive: true });
await fs.copyFile(binary, path.join(stagingDir, 'ChainsmokerNeko-Rust.exe'));
await fs.cp(webDir, path.join(stagingDir, 'web'), { recursive: true });

const readme = `ChainsmokerNeko Rust v${version} (Windows x64, portable)
================================================================

1. Décompresse ce dossier où tu veux, puis lance ChainsmokerNeko-Rust.exe.
2. Garde le dossier web/ à côté de l'exécutable : il contient l'interface.
3. Données et profil WebView2 : %APPDATA%\\ChainsmokerNeko-Rust (séparés de la version Electron).
4. Mise à jour automatique : l'application vérifie les nouvelles versions sur
   https://github.com/Endymi0n74/ChainsmokerNeko/releases et propose de les installer
   (téléchargement, remplacement des fichiers du dossier puis redémarrage automatique).
   Le profil ChainsmokerNeko-Rust (%APPDATA%) est conservé.
5. Les données de la version Electron (%APPDATA%\\ChainsmokerNeko) ne sont pas migrées.
6. Electron et la version Rust peuvent tourner en même temps : le second choisit un autre port
   local (64212 à 64226) si 64211 est déjà pris.

English
-------
1. Extract this folder where you want, then start ChainsmokerNeko-Rust.exe.
2. Keep the web/ folder next to the executable: it holds the user interface.
3. Data and WebView2 profile: %APPDATA%\\ChainsmokerNeko-Rust (separate from the Electron build).
4. Automatic update: the app checks for new versions on the releases page above and
   offers to install them (download, replace the files of this folder, automatic restart).
   The ChainsmokerNeko-Rust profile (%APPDATA%) is kept.
5. Electron data (%APPDATA%\\ChainsmokerNeko) is not migrated.
6. Electron and the Rust build can run at the same time: the second one picks another local port
   (64212 to 64226) when 64211 is already in use.
`;
await fs.writeFile(path.join(stagingDir, 'LISEZMOI.txt'), readme, 'utf8');

await fs.mkdir(outputDir, { recursive: true });
const artifact = path.join(outputDir, `${folderName}.zip`);
await createZipArchive(stagingDir, artifact);

const entries = new Set((await listZipEntries(artifact)).map(entry => entry.replace(/\\/g, '/').replace(/^\.\//, '')));
const requiredEntries = ['ChainsmokerNeko-Rust.exe', 'web/index.html', 'LISEZMOI.txt'];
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
