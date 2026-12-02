import path from 'node:path';
import fs from 'node:fs/promises';
import { run } from '../../tools.mjs';

/**
 * bsdtar ships with Windows (System32\tar.exe) and reads zip archives reliably.
 * PowerShell 7's Expand-Archive fails on the official Electron archives with
 * "Cannot find an overload for ExtractToDirectory and the argument count: 3",
 * which left the extracted directory empty and broke the Windows release job.
 */
export function systemTar() {
    return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
}

/**
 * Check that the given file is a complete zip archive: "PK" header plus the End
 * Of Central Directory record in the last 64 KiB. A truncated download or a
 * cache poisoned by an interrupted run fails this test.
 */
export async function isZipArchive(file) {
    try {
        const handle = await fs.open(file, 'r');
        try {
            const { size } = await handle.stat();
            if (size < 1024) {
                return false;
            }
            const header = Buffer.alloc(4);
            await handle.read(header, 0, 4, 0);
            if (header[0] !== 0x50 || header[1] !== 0x4b) {
                return false;
            }
            const tailSize = Math.min(size, 65536);
            const tail = Buffer.alloc(tailSize);
            await handle.read(tail, 0, tailSize, size - tailSize);
            return tail.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
        } finally {
            await handle.close();
        }
    } catch {
        return false;
    }
}

/**
 * Extract a zip archive into the given (already existing) directory.
 */
export async function extractZip(archive, destination) {
    if (process.platform === 'win32') {
        const bsdtar = systemTar();
        try {
            await fs.access(bsdtar);
            await run(`"${bsdtar}" -xf "${archive}" -C "${destination}"`);
            return;
        } catch (error) {
            console.warn('  [extract] bsdtar en échec, repli sur .NET ZipFile —', error.message);
            await fs.rm(destination, { force: true, recursive: true });
            await fs.mkdir(destination, { recursive: true });
            await run(`powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archive}', '${destination}', $true)"`);
            return;
        }
    }
    // macOS/Linux : adm-zip (pas de bsdtar garanti sur les runners CI).
    // Import lazy : sur Windows le module n'existe pas (le job CI bundles
    // réutilise l'artefact sans npm ci) et bsdtar est utilisé à la place.
    const { default: AdmZip } = await import('adm-zip');
    // keepOriginalPermission (3rd arg): restores the unix exec bits (electron, chrome-sandbox...)
    new AdmZip(archive).extractAllTo(destination, true, true);
}
