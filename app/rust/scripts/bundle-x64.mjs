import path from 'node:path';
import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run } from '../../tools.mjs';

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
    throw new Error(`Rust binary not found: ${binary} (build it first: cargo build --release --manifest-path app/rust/src-tauri/Cargo.toml)`);
}
try {
    await fs.access(path.join(webDir, 'index.html'));
} catch {
    throw new Error(`Web build not found: ${webDir} (run: npm run build --workspace=web)`);
}

const stagingDir = path.join(repoRoot, 'app', 'rust', '.tmp', folderName);
await fs.rm(stagingDir, { recursive: true, force: true });
await fs.mkdir(stagingDir, { recursive: true });
await fs.copyFile(binary, path.join(stagingDir, 'ChainsmokerNeko-Rust.exe'));
await fs.cp(webDir, path.join(stagingDir, 'web'), { recursive: true });

const readme = `ChainsmokerNeko Rust v${version} (Windows x64, portable)
================================================================

1. Decompresse ce dossier ou tu veux, puis lance ChainsmokerNeko-Rust.exe.
2. Garde le dossier web/ a cote de l'executable : il contient l'interface.
3. Donnees et profil WebView2 : %APPDATA%\\ChainsmokerNeko-Rust (separes de la version Electron).
4. Pas de mise a jour automatique : telecharge la nouvelle version depuis
   https://github.com/Endymi0n74/ChainsmokerNeko/releases
5. Les donnees de la version Electron (%APPDATA%\\ChainsmokerNeko) ne sont pas migrees.
6. Electron et la version Rust peuvent tourner en meme temps : le second choisit un autre port
   local (64212 a 64226) si 64211 est deja pris.

English
-------
1. Extract this folder where you want, then start ChainsmokerNeko-Rust.exe.
2. Keep the web/ folder next to the executable: it holds the user interface.
3. Data and WebView2 profile: %APPDATA%\\ChainsmokerNeko-Rust (separate from the Electron build).
4. No automatic update: download the next version from the releases page above.
5. Electron data (%APPDATA%\\ChainsmokerNeko) is not migrated.
6. Electron and the Rust build can run at the same time: the second one picks another local port
   (64212 to 64226) when 64211 is already in use.
`;
await fs.writeFile(path.join(stagingDir, 'LISEZMOI.txt'), readme, 'utf8');

await fs.mkdir(outputDir, { recursive: true });
const artifact = path.join(outputDir, `${folderName}.zip`);
await fs.rm(artifact, { force: true });
await createZipArchive(stagingDir, artifact);
const { size } = await fs.stat(artifact);
console.log(`[bundle:rust] DONE -> ${artifact} (${size} bytes)`);

async function createZipArchive(sourceDirectory, targetArchive) {
    const sevenZip = await findExecutable(['7z', '7za', '7zz'], [
        'C:/Program Files/7-Zip/7z.exe',
        'C:/Program Files (x86)/7-Zip/7z.exe',
    ]);
    if (sevenZip) {
        await run(`"${sevenZip}" a -tzip -mx5 "${targetArchive}" *`, sourceDirectory);
        return;
    }
    if (process.platform !== 'win32') {
        await run(`zip -r -9 "${targetArchive}" .`, sourceDirectory);
        return;
    }
    const bsdtar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    try {
        await fs.access(bsdtar);
    } catch {
        throw new Error('No zip tool available: install 7-Zip or provide System32\\tar.exe.');
    }
    await run(`"${bsdtar}" -a -c -f "${targetArchive}" *`, sourceDirectory);
}

async function findExecutable(names, fallbackPaths) {
    for (const candidate of fallbackPaths) {
        try {
            await fs.access(candidate);
            return candidate;
        } catch {/**/ }
    }
    for (const name of names) {
        try {
            const probe = process.platform === 'win32' ? `where ${name}` : `which ${name}`;
            execSync(probe, { stdio: 'ignore' });
            return name;
        } catch {/**/ }
    }
    return null;
}
