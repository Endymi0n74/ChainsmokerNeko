import path from 'node:path';
import fs from 'node:fs/promises';
import { run } from '../../tools.mjs';
import { createZipArchive as createZipArchiveFromShared } from '../../zip-archive.mjs';

const pkgFile = 'package.json';
const pkgConfig = JSON.parse(await fs.readFile(pkgFile));
// Windows version resources are 4-part numeric strings (x.y.z.w); a missing
// segment makes rcedit reject the value, so pad the manifest version.
const fileVersion = pkgConfig.version.split('-')[0].split('.').slice(0, 4);
while(fileVersion.length < 4) fileVersion.push('0');
const versionString = fileVersion.join('.');

export async function bundle(blinkApplicationSourceDirectory, blinkApplicationResourcesDirectory, blinkDeploymentTemporaryDirectory, blinkDeploymentOutputDirectory) {
    await bundleApp(blinkApplicationSourceDirectory, blinkDeploymentTemporaryDirectory);
    await updateBinary(blinkApplicationResourcesDirectory, blinkDeploymentTemporaryDirectory);
    await createZipArchive(blinkDeploymentTemporaryDirectory, blinkDeploymentOutputDirectory);
}

async function bundleApp(blinkApplicationSourceDirectory, blinkDeploymentTemporaryDirectory) {
    const target = path.join(blinkDeploymentTemporaryDirectory, 'resources', 'app');
    await fs.rm(target, { force: true, recursive: true });
    await fs.cp(blinkApplicationSourceDirectory, target, { recursive: true });
}

async function updateBinary(blinkApplicationResourcesDirectory, blinkDeploymentTemporaryDirectory) {
    const binary = path.join(blinkDeploymentTemporaryDirectory, 'electron.exe');
    const icon = path.join(blinkApplicationResourcesDirectory, process.platform, 'app.ico');
    const rcedit = path.join(blinkApplicationResourcesDirectory, process.platform, 'rcedit64.exe');
    
    try {
        const command = [
            rcedit,
            `"${binary}"`,
            `--set-version-string "ProductName" "${pkgConfig.title}"`,
            `--set-version-string "CompanyName" ""`,
            `--set-version-string "LegalCopyright" "${new Date().getFullYear()}"`,
            `--set-version-string "FileDescription" "${pkgConfig.description}"`,
            `--set-version-string "InternalName" ""`,
            `--set-version-string "OriginalFilename" "${pkgConfig.productName ?? pkgConfig.name}.exe"`,
            `--set-file-version "${versionString}"`,
            `--set-product-version "${versionString}"`,
            `--set-icon "${icon}"`
        ].join(' ');
        await run(command);
        console.log('  [rcedit] OK — icône et métadonnées appliquées');
    } catch (e) {
        console.warn('  [rcedit] Ignoré (permission) —', e.message);
    }
    
    await fs.rename(binary, binary.replace(/electron\.exe$/i, `${pkgConfig.productName ?? pkgConfig.name}.exe`));
}

async function createZipArchive(blinkDeploymentTemporaryDirectory, blinkDeploymentOutputDirectory) {
    const artifact = path.resolve(blinkDeploymentOutputDirectory, path.basename(blinkDeploymentTemporaryDirectory).replace(/^electron/i, pkgConfig.name) + '.zip');
    // Electron resolves resources/app/package.json relative to the executable.
    // Keep the generated package manifest inside the packaged app; the source
    // distribution's default_app.asar must remain untouched.
    await createZipArchiveFromShared(blinkDeploymentTemporaryDirectory, artifact);
}
