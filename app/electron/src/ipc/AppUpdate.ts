import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { app, shell } from 'electron';
import type { IPC, Callback } from './InterProcessCommunication';
import { AppUpdate as Channels } from '../../../src/ipc/Channels';

const execFileAsync = promisify(execFile);

/**
 * The one and only repository this application may update from — this fork.
 * The update channel is a constant, not a manifest value: neither the `repository`
 * field of `package.json` nor any other configuration can ever redirect an update
 * check or an archive download to the upstream project (manga-download/*).
 */
export const UPDATE_REPOSITORY = 'Endymi0n74/ChainsmokerNeko';

/**
 * Minimum delay between two queries against the update service. The GitHub API allows
 * unauthenticated clients (this check carries no token) only 60 requests per hour per IP,
 * and every trigger of the application — the automatic startup check and both manual
 * "Check for updates" entries — shares that single budget. Within the interval the outcome
 * of the previous query is served from memory, failed attempts included: a rate-limited or
 * offline service must never be hammered by repeated checks.
 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** Update descriptor returned to the renderer when a newer release exists. */
export type IUpdateInfo = {
    version: string;
    url: string;
    notes: string;
} & JSONObject;

/**
 * Compares two dotted version strings (an optional leading `v` is ignored).
 * Returns a negative number when `left < right`, zero when equal, positive when `left > right`.
 */
export function CompareVersions(left: string, right: string): number {
    const parse = (version: string): number[] => version
        .replace(/^v/i, '')
        .split('.')
        .map(part => {
            const value = parseInt(part, 10);
            return Number.isNaN(value) ? 0 : value;
        });
    const a = parse(left);
    const b = parse(right);
    for (let index = 0; index < Math.max(a.length, b.length); index++) {
        const diff = (a[index] ?? 0) - (b[index] ?? 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

/** Directory holding the downloaded archive and its extraction for one update. */
export function UpdateTempDirectory(tempRoot: string, version: string): string {
    return path.join(tempRoot, `chainsmokerneko-update-${version}`);
}

/**
 * Path of the script which installs the update and restarts the application.
 * It lives directly in the temp root, OUTSIDE {@link UpdateTempDirectory}: the
 * Windows script removes that directory before restarting the application, and
 * cmd.exe aborts a running batch file as soon as the file itself disappears.
 */
export function UpdateScriptPath(tempRoot: string, version: string, platform: NodeJS.Platform = process.platform): string {
    return path.join(tempRoot, `chainsmokerneko-update-${version}.${platform === 'win32' ? 'bat' : 'sh'}`);
}

/**
 * Quotes one argument for a Windows command line (CommandLineToArgvW rules), so the
 * restarted application receives the same switches, for example `--user-data-dir=...`.
 * Every argument is quoted, even without spaces: an unquoted `&`, `|`, `<`, `>` or `^`
 * would be parsed as a cmd.exe operator in the generated batch line.
 *
 * @param argument - Raw argument of the current process command line.
 * @returns The argument wrapped in double quotes.
 */
export function QuoteWindowsArgument(argument: string): string {
    let quoted = '"';
    let backslashes = 0;
    for (const char of argument) {
        if (char === '\\') {
            backslashes++;
            continue;
        }
        if (char === '"') {
            quoted += '\\'.repeat(backslashes * 2 + 1) + '"';
            backslashes = 0;
            continue;
        }
        quoted += '\\'.repeat(backslashes) + char;
        backslashes = 0;
    }
    quoted += '\\'.repeat(backslashes * 2) + '"';
    return quoted;
}

/**
 * Quotes one argument for a POSIX shell script using single quotes.
 *
 * @param argument - Raw argument of the current process command line.
 * @returns The argument wrapped in single quotes, safe for `/bin/sh` and bash.
 */
export function QuotePosixArgument(argument: string): string {
    return `'${argument.replace(/'/g, `'\\''`)}'`;
}

/**
 * Escapes one literal value for a Windows batch file: cmd.exe expands `%NAME%` even
 * inside double quotes, so every percent sign must be doubled to reach the command
 * line literally. Without this, an argument such as `--foo=100%TEMP%` would arrive
 * with the variable expanded.
 *
 * @param value - Literal text inserted into the script.
 * @returns The text with each `%` replaced by `%%`.
 */
export function EscapeWindowsBatch(value: string): string {
    return value.replace(/%/g, '%%');
}

/**
 * Builds the Windows batch file which replaces the application directory and restarts
 * the executable. The script itself must be stored outside `tmpDir` and removed through
 * {@link UpdateScriptPath}.
 *
 * @param appDir - Directory holding the extracted release.
 * @param appRoot - Installed application directory to replace.
 * @param tmpDir - Update temporary directory removed before the restart.
 * @param execPath - Executable to start after the copy.
 * @param args - Arguments of the running process, passed to the restarted instance.
 * @returns The batch script content, with CRLF line endings.
 */
export function CreateWindowsUpdateScript(appDir: string, appRoot: string, tmpDir: string, execPath: string, args: string[]): string {
    const tail = args.length > 0 ? ` ${args.map(argument => EscapeWindowsBatch(QuoteWindowsArgument(argument))).join(' ')}` : '';
    const lines = [
        '@echo off',
        'timeout /t 2 /nobreak > nul',
        `xcopy /E /I /Y "${EscapeWindowsBatch(appDir)}" "${EscapeWindowsBatch(appRoot)}"`,
        `rmdir /S /Q "${EscapeWindowsBatch(tmpDir)}"`,
        `start "" "${EscapeWindowsBatch(execPath)}"${tail}`,
        '(goto) 2>nul & del "%~f0"',
    ];
    return `${lines.join('\r\n')}\r\n`;
}

/**
 * Builds the POSIX shell script which replaces the application directory and restarts
 * the executable. The script itself must be stored outside `tmpDir` and removed through
 * {@link UpdateScriptPath}.
 *
 * @param appDir - Directory holding the extracted release.
 * @param appRoot - Installed application directory to replace.
 * @param tmpDir - Update temporary directory removed before the restart.
 * @param execPath - Executable to start after the copy.
 * @param args - Arguments of the running process, passed to the restarted instance.
 * @returns The shell script content.
 */
export function CreatePosixUpdateScript(appDir: string, appRoot: string, tmpDir: string, execPath: string, args: string[]): string {
    const tail = args.length > 0 ? ` ${args.map(QuotePosixArgument).join(' ')}` : '';
    const lines = [
        '#!/bin/bash',
        'sleep 2',
        `cp -r "${appDir}/"* "${appRoot}/"`,
        `rm -rf "${tmpDir}"`,
        `"${execPath}"${tail} &`,
        'rm -- "$0"',
    ];
    return `${lines.join('\n')}\n`;
}

/**
 * Updater: checks the latest GitHub release, notifies the renderer, and optionally
 * downloads + installs the update by replacing the app directory and restarting.
 */
export class AppUpdate {

    /** Timestamp of the last query against the update service — see {@link UPDATE_CHECK_INTERVAL_MS}. */
    private lastCheckAt = 0;
    /** Outcome of the last query, served from memory to every caller inside the interval. */
    private lastCheckResult: IUpdateInfo | null = null;
    /** The query currently in flight, so concurrent callers await one single request. */
    private pendingCheck: Promise<IUpdateInfo | null> | null = null;

    constructor(private readonly ipc: IPC<Channels.Web, Channels.App>) {
        ipc.Listen(Channels.App.Check, this.Check.bind(this) as Callback<IUpdateInfo | null>);
        ipc.Listen(Channels.App.DownloadAndInstall, this.DownloadAndInstall.bind(this) as Callback<string>);
    }

    /**
     * Enforces the hourly budget: at most one query per {@link UPDATE_CHECK_INTERVAL_MS},
     * whatever the number of triggers. The timestamp is claimed *before* the request is
     * sent, so even a failed attempt consumes the budget instead of inviting an
     * immediate retry against a service that is down or rate-limiting us.
     */
    private Check(): Promise<IUpdateInfo | null> {
        if (this.pendingCheck) return this.pendingCheck;
        if (this.lastCheckAt > 0 && Date.now() - this.lastCheckAt < UPDATE_CHECK_INTERVAL_MS) {
            return Promise.resolve(this.lastCheckResult);
        }
        this.lastCheckAt = Date.now();
        this.pendingCheck = this.QueryUpdateService().then(result => {
            this.lastCheckResult = result;
            return result;
        }).finally(() => {
            this.pendingCheck = null;
        });
        return this.pendingCheck;
    }

    private async QueryUpdateService(): Promise<IUpdateInfo | null> {
        try {
            const response = await fetch(`https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`, {
                headers: {
                    Accept: 'application/vnd.github+json',
                    'User-Agent': 'chainsmokerneko-update-checker',
                },
                signal: AbortSignal.timeout(15000),
            });
            if (!response.ok) return null;
            const release = await response.json() as { tag_name?: string, html_url?: string, body?: string };
            const latest = release.tag_name;
            if (!latest || CompareVersions(latest, app.getVersion()) <= 0) return null;
            return {
                version: latest.replace(/^v/i, ''),
                url: release.html_url || `https://github.com/${UPDATE_REPOSITORY}/releases/tag/${latest}`,
                notes: release.body ?? '',
            };
        } catch {
            return null;
        }
    }

    /**
     * Download the platform-specific zip from GitHub releases and install it.
     * Uses native OS tools (PowerShell on Windows, unzip on macOS/Linux) — zero npm deps.
     * @param version - Target release version, without leading `v`.
     * @returns A status or error message shown by the update notification.
     */
    private async DownloadAndInstall(version: string): Promise<string> {
        const platformMap: Record<string, string> = {
            win32: 'win32-x64',
            darwin: 'darwin-x64',
            linux: 'linux-x64',
        };
        const platform = platformMap[process.platform];
        if (!platform) return `Error: unsupported platform ${process.platform}`;

        const zipName = `ChainsmokerNeko-v${version}-${platform}.zip`;
        const downloadUrl = `https://github.com/${UPDATE_REPOSITORY}/releases/download/${version}/${zipName}`;

        try {
            const response = await fetch(downloadUrl, {
                headers: { 'User-Agent': 'chainsmokerneko-updater' },
                signal: AbortSignal.timeout(300_000),
            });
            if (!response.ok) return `Error: download failed (${response.status})`;

            const buffer = Buffer.from(await response.arrayBuffer());
            const tempRoot = app.getPath('temp');
            const tmpDir = UpdateTempDirectory(tempRoot, version);
            const zipFile = path.join(tmpDir, zipName);

            await fs.mkdir(tmpDir, { recursive: true });
            await fs.writeFile(zipFile, buffer);

            const extractDir = path.join(tmpDir, 'extracted');
            await fs.mkdir(extractDir, { recursive: true });

            // Platform-native zip extraction (no npm dependency)
            if (process.platform === 'win32') {
                await execFileAsync('powershell', ['-NoProfile', '-Command',
                    `Expand-Archive -Path "${zipFile}" -DestinationPath "${extractDir}" -Force`]);
            } else {
                await execFileAsync('unzip', ['-o', zipFile, '-d', extractDir]);
            }

            // Find the extracted app directory
            const entries = await fs.readdir(extractDir);
            const appDir = entries.length === 1 ? path.join(extractDir, entries[0]) : extractDir;

            const appDirPath = app.getAppPath();
            const appRoot = process.resourcesPath ? path.resolve(process.resourcesPath, '..') : path.dirname(appDirPath);

            const args = process.argv.slice(1);
            const isWindows = process.platform === 'win32';
            const scriptPath = UpdateScriptPath(tempRoot, version, process.platform);
            const scriptContent = isWindows
                ? CreateWindowsUpdateScript(appDir, appRoot, tmpDir, process.execPath, args)
                : CreatePosixUpdateScript(appDir, appRoot, tmpDir, process.execPath, args);
            // Remove a stale script from an interrupted run, then create the new one
            // exclusively so a pre-existing link at this predictable path is never followed.
            await fs.rm(scriptPath, { force: true });
            const writeOptions = isWindows ? { encoding: 'utf-8' as const, flag: 'wx' as const } : { encoding: 'utf-8' as const, flag: 'wx' as const, mode: 0o755 };
            await fs.writeFile(scriptPath, scriptContent, writeOptions);
            if (!isWindows) await fs.chmod(scriptPath, 0o755);
            const openError = await shell.openPath(scriptPath);
            if (openError) return `Error: ${openError}`;

            setTimeout(() => app.quit(), 1000);
            return 'Updating... The app will restart automatically.';
        } catch (error) {
            return `Error: ${error instanceof Error ? error.message : 'unknown error'}`;
        }
    }
}
