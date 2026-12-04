import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { AppendTrace, IsChallengeTrace } from './DiagnosticsTrace';

vi.mock('electron', () => ({
    app: {
        getPath: vi.fn(() => '/tmp/hakuneko-userdata'),
    },
}));

let userDataDir: string;
let logFile: string;

beforeEach(async () => {
    userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hakuneko-trace-'));
    vi.mocked(app.getPath).mockReturnValue(userDataDir);
    logFile = path.join(userDataDir, 'diagnostics.log');
});

afterEach(async () => {
    await fs.rm(userDataDir, { recursive: true, force: true });
});

describe('DiagnosticsTrace', () => {

    describe('IsChallengeTrace()', () => {

        it('Should keep the trace lines the engine emits for the challenge handling', () => {
            expect(IsChallengeTrace('[KUMO] poll#1 cf=true widget=false cleared=false', 'warning')).toBe(true);
            expect(IsChallengeTrace('[JapScan] session warm-up resolved in 4210ms', 'info')).toBe(true);
        });

        it('Should keep page errors, which is what a challenge widget that never mounts looks like', () => {
            expect(IsChallengeTrace('Uncaught ReferenceError: turnstile is not defined', 'error')).toBe(true);
        });

        it('Should ignore the rest of the console', () => {
            expect(IsChallengeTrace('some ordinary site log', 'info')).toBe(false);
            expect(IsChallengeTrace('[KUMOISH] not the engine prefix', 'warning')).toBe(false);
        });
    });

    describe('AppendTrace()', () => {

        it('Should append the line with its source and level to diagnostics.log', async () => {
            await AppendTrace('App', '[KUMO] redirect: Interactive', 'warning');
            await AppendTrace('Window:12', '[JapScan] session warm-up: opening the window', 'info');

            const content = await fs.readFile(logFile, 'utf-8');
            const lines = content.trimEnd().split('\n');
            expect(lines).toHaveLength(2);
            expect(lines[0]).toMatch(/^\[\d{4}-\d{2}-\d{2}T[\d:.]+Z\] \[warning\] \[App\] \[KUMO\] redirect: Interactive$/);
            expect(lines[1]).toContain('[info] [Window:12] [JapScan] session warm-up');
        });

        it('Should never throw when the trace cannot be written', async () => {
            vi.mocked(app.getPath).mockReturnValue(path.join(userDataDir, 'missing-directory'));
            await expect(AppendTrace('App', '[KUMO] poll#1', 'warning')).resolves.toBeUndefined();
        });
    });
});
