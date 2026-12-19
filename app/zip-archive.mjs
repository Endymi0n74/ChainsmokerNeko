import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { run } from './tools.mjs';

const execFileAsync = promisify(execFile);

/**
 * Creates a zip archive from the contents of a directory (entries at archive root).
 * Prefers 7-Zip, then the native `zip` CLI, then Windows System32 bsdtar. PowerShell
 * Compress-Archive is never used: it silently truncates deep paths.
 *
 * @param {string} sourceDirectory - Directory whose contents are archived.
 * @param {string} targetArchive - Zip file path to create (overwritten).
 */
export async function createZipArchive(sourceDirectory, targetArchive) {
    const source = path.resolve(sourceDirectory);
    const artifact = path.resolve(targetArchive);
    try {
        await fs.unlink(artifact);
    } catch {/**/ }
    const sevenZip = await findExecutable(['7z', '7za', '7zz'], [
        'C:/Program Files/7-Zip/7z.exe',
        'C:/Program Files (x86)/7-Zip/7z.exe',
    ]);
    if (sevenZip) {
        await run(`"${sevenZip}" a -tzip -mx5 "${artifact}" *`, source);
        return;
    }
    if (process.platform !== 'win32') {
        await run(`zip -r -9 "${artifact}" .`, source);
        return;
    }
    const bsdtar = systemTar();
    try {
        await fs.access(bsdtar);
    } catch {
        throw new Error('No zip tool available: install 7-Zip or provide System32\\tar.exe.');
    }
    await run(`"${bsdtar}" -a -c -f "${artifact}" *`, source);
}

/**
 * Lists the entry names of a zip archive with bsdtar (Windows) or unzip.
 *
 * @param {string} archive - Zip file path.
 * @returns {Promise<string[]>} Entry paths as stored in the archive.
 */
export async function listZipEntries(archive) {
    if (process.platform === 'win32') {
        const { stdout } = await execFileAsync(systemTar(), ['-tf', path.resolve(archive)], { maxBuffer: 16 * 1024 * 1024 });
        return stdout.split(/\r?\n/).filter(Boolean);
    }
    const { stdout } = await execFileAsync('unzip', ['-Z1', path.resolve(archive)], { maxBuffer: 16 * 1024 * 1024 });
    return stdout.split(/\r?\n/).filter(Boolean);
}

function systemTar() {
    return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
}

async function findExecutable(names, fallbackPaths) {
    for (const candidate of fallbackPaths) {
        try {
            await fs.access(candidate);
            return candidate;
        } catch {/**/}
    }
    for (const name of names) {
        try {
            const probe = process.platform === 'win32' ? `where ${name}` : `which ${name}`;
            execSync(probe, { stdio: 'ignore' });
            return name;
        } catch {/**/}
    }
    return null;
}
