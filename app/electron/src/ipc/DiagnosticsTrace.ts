import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';

/** Trace lines the engine tags for the challenge diagnostics (`FetchProviderCommon`, connectors). */
const TracePrefixes = [ '[JapScan]', '[KUMO]' ];

/**
 * Whether a renderer console message belongs to the challenge diagnostics: the engine prefixes
 * its own trace lines with `[JapScan]` / `[KUMO]`, and a page error is exactly what a Cloudflare
 * widget which never mounts looks like.
 * @param message - The console message as reported by the renderer
 * @param level - Its level (`info`, `warning`, `error`, ...)
 */
export function IsChallengeTrace(message: string, level?: string): boolean {
    return TracePrefixes.some(prefix => message.startsWith(prefix)) || level === 'error';
}

/**
 * Appends one line to `userData/diagnostics.log`, the trace which survives the session.
 *
 * The engine's own trace (challenge poller, connector warm-up) is emitted in the renderer, so it
 * only exists in the DevTools console and disappears with the window — precisely when a
 * challenge that never resolved has to be explained. Both the application renderer and the
 * remote challenge windows write here through this helper, so the whole attempt is in one file.
 * Diagnostics must never break the app.
 * @param source - Where the line came from (`App` or a remote window id)
 * @param message - The console message
 * @param level - Its level, written as-is to keep the file searchable
 * @returns Resolved once the line is written, or once the failure was swallowed
 */
export async function AppendTrace(source: string, message: string, level?: string): Promise<void> {
    try {
        const line = `[${ new Date().toISOString() }] [${ level ?? 'info' }] [${ source }] ${ message }`;
        await fs.appendFile(path.join(app.getPath('userData'), 'diagnostics.log'), line + '\n', 'utf-8');
    } catch (error) {
        console.warn('[Diagnostics] trace not written:', error);
    }
}
