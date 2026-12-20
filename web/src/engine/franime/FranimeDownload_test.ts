import { describe, expect, it } from 'vitest';
import { DefaultMaxDownloadAttempts, FranimeDownloadSession } from './FranimeDownload';
import type { FranimeDownloadSessionOptions, FranimeDownloadSnapshot } from './FranimeDownload';

interface RecordedStart {
    id: string;
    url: string;
    folder: string;
    fileName: string;
}

function CreateSession(overrides: Partial<FranimeDownloadSessionOptions> = {}) {
    const starts: RecordedStart[] = [];
    const cancels: string[] = [];
    const updates: FranimeDownloadSnapshot[] = [];
    let resolutions = 0;
    const session = new FranimeDownloadSession({
        id: 'fr-base',
        folder: 'FRAnime/Naruto/Saison 1',
        fileName: 'S01E01 - VF - filemoon.mp4',
        url: 'https://cdn.example/old.m3u8',
        sizeBytes: 1000,
        resolveFresh: async () => {
            resolutions += 1;
            return { url: 'https://cdn.example/fresh.m3u8', sizeBytes: 2000 };
        },
        startJob: async (id, url, folder, fileName) => {
            starts.push({ id, url, folder, fileName });
            return { outputPath: `D:/Downloads/ChainsmokerNeko/FRAnime/${fileName}` };
        },
        cancelJob: async id => {
            cancels.push(id);
        },
        onUpdate: state => {
            updates.push(state);
        },
        ...overrides
    });
    return {
        session,
        starts,
        cancels,
        updates,
        resolutions: () => resolutions
    };
}

describe('FRAnime download session', () => {

    it('starts the initial job and reports success', async () => {
        const { session, starts, updates } = CreateSession();
        await session.Start();
        expect(starts).toEqual([
            {
                id: 'fr-base',
                url: 'https://cdn.example/old.m3u8',
                folder: 'FRAnime/Naruto/Saison 1',
                fileName: 'S01E01 - VF - filemoon.mp4'
            }
        ]);
        expect(session.Current()).toMatchObject({
            id: 'fr-base',
            running: true,
            attempt: 1,
            maxAttempts: 2,
            resolving: false,
            progress: null
        });
        session.HandleProgress({ id: 'fr-base', bytes: 500, speed: '2x' });
        expect(session.Current().progress).toEqual({ id: 'fr-base', bytes: 500, speed: '2x' });
        session.HandleCompleted({
            id: 'fr-base',
            ok: true,
            cancelled: false,
            outputPath: 'D:/Downloads/ChainsmokerNeko/FRAnime/S01E01 - VF - filemoon (1).mp4'
        });
        expect(session.Current()).toMatchObject({
            running: false,
            cancelled: false,
            resolving: false,
            error: '',
            outputPath: 'D:/Downloads/ChainsmokerNeko/FRAnime/S01E01 - VF - filemoon (1).mp4'
        });
        expect(updates.length).toBeGreaterThan(2);
        expect(updates.some(state => state.running && state.attempt === 1)).toBe(true);
    });

    it('retries with a freshly resolved URL when the stream fails', async () => {
        const { session, starts, resolutions } = CreateSession();
        await session.Start();
        session.HandleProgress({ id: 'fr-base', bytes: 100 });
        session.HandleCompleted({ id: 'fr-base', ok: false, cancelled: false, error: 'HTTP 403' });
        expect(session.Current()).toMatchObject({ running: true, resolving: true, attempt: 2 });
        await session.WhenIdle();
        expect(resolutions()).toBe(1);
        expect(starts).toHaveLength(2);
        expect(starts[1]).toEqual({
            id: 'fr-base-2',
            url: 'https://cdn.example/fresh.m3u8',
            folder: 'FRAnime/Naruto/Saison 1',
            fileName: 'S01E01 - VF - filemoon.mp4'
        });
        expect(session.Current()).toMatchObject({
            id: 'fr-base-2',
            running: true,
            attempt: 2,
            resolving: false,
            progress: null,
            totalBytes: 2000,
            error: ''
        });
        session.HandleProgress({ id: 'fr-base-2', bytes: 800 });
        session.HandleCompleted({ id: 'fr-base-2', ok: true, cancelled: false, outputPath: 'D:/out/final.mp4' });
        expect(session.Current()).toMatchObject({
            running: false,
            cancelled: false,
            error: '',
            outputPath: 'D:/out/final.mp4'
        });
    });

    it('retries only once with a fresh URL and gives up after two attempts', async () => {
        const { session, starts, resolutions } = CreateSession();
        await session.Start();
        session.HandleCompleted({ id: 'fr-base', ok: false, cancelled: false, error: 'flux interrompu' });
        await session.WhenIdle();
        expect(starts).toHaveLength(2);
        expect(resolutions()).toBe(1);
        session.HandleCompleted({ id: 'fr-base-2', ok: false, cancelled: false, error: 'flux interrompu' });
        await session.WhenIdle();
        expect(starts).toHaveLength(2);
        expect(resolutions()).toBe(1);
        expect(session.Current()).toMatchObject({
            running: false,
            resolving: false,
            cancelled: false,
            attempt: 2,
            error: 'flux interrompu (échec après 2 tentatives)'
        });
    });

    it('uses two attempts by default and reports a start error without retrying', async () => {
        const { session } = CreateSession({
            startJob: async () => {
                throw new Error('ffmpeg introuvable');
            }
        });
        await session.Start();
        expect(DefaultMaxDownloadAttempts).toBe(2);
        expect(session.Current()).toMatchObject({
            running: false,
            attempt: 1,
            maxAttempts: 2,
            error: 'ffmpeg introuvable'
        });
    });

    it('ignores progress and completion events from another job', async () => {
        const { session, starts, resolutions } = CreateSession();
        await session.Start();
        session.HandleProgress({ id: 'fr-other', bytes: 1 });
        session.HandleCompleted({ id: 'fr-other', ok: false, cancelled: false, error: 'boom' });
        await session.WhenIdle();
        expect(session.Current()).toMatchObject({
            id: 'fr-base',
            running: true,
            progress: null,
            error: ''
        });
        expect(starts).toHaveLength(1);
        expect(resolutions()).toBe(0);
    });

    it('cancels a running job and never retries after cancellation', async () => {
        const { session, cancels, starts, resolutions } = CreateSession();
        await session.Start();
        await session.Cancel();
        expect(cancels).toEqual([ 'fr-base' ]);
        expect(session.Current().cancelled).toBe(false);
        session.HandleCompleted({ id: 'fr-base', ok: false, cancelled: false, error: 'boom' });
        await session.WhenIdle();
        expect(session.Current()).toMatchObject({
            running: false,
            resolving: false,
            cancelled: true,
            error: ''
        });
        expect(starts).toHaveLength(1);
        expect(resolutions()).toBe(0);
    });

    it('cancels while a fresh URL is resolving without starting another job', async () => {
        let resolvePending: (stream: { url: string }) => void = () => undefined;
        let resolutions = 0;
        const { session, starts, cancels } = CreateSession({
            resolveFresh: () => {
                resolutions += 1;
                return new Promise(resolve => {
                    resolvePending = resolve;
                });
            }
        });
        await session.Start();
        session.HandleCompleted({ id: 'fr-base', ok: false, cancelled: false, error: 'expiré' });
        expect(session.Current()).toMatchObject({ running: true, resolving: true, attempt: 2 });
        await session.Cancel();
        expect(session.Current()).toMatchObject({ running: false, resolving: false, cancelled: true });
        resolvePending({ url: 'https://cdn.example/late.m3u8' });
        await session.WhenIdle();
        expect(resolutions).toBe(1);
        expect(starts).toHaveLength(1);
        expect(cancels).toEqual([]);
    });

    it('stops with an explicit error when the fresh resolution fails', async () => {
        const { session, starts } = CreateSession({
            resolveFresh: async () => {
                throw new Error('HTTP 429');
            }
        });
        await session.Start();
        session.HandleCompleted({ id: 'fr-base', ok: false, cancelled: false, error: 'HTTP 403' });
        await session.WhenIdle();
        expect(starts).toHaveLength(1);
        expect(session.Current()).toMatchObject({
            running: false,
            resolving: false,
            cancelled: false,
            error: 'Nouvelle résolution impossible : HTTP 429'
        });
    });

    it('does not retry a local failure that a fresh URL cannot fix', async () => {
        const { session, starts, resolutions } = CreateSession();
        await session.Start();
        session.HandleCompleted({
            id: 'fr-base',
            ok: false,
            cancelled: false,
            error: 'av_interleaved_write_frame(): No space left on device',
            retryable: false
        });
        await session.WhenIdle();
        expect(resolutions()).toBe(0);
        expect(starts).toHaveLength(1);
        expect(session.Current()).toMatchObject({
            running: false,
            resolving: false,
            cancelled: false,
            error: 'av_interleaved_write_frame(): No space left on device'
        });
    });

    it('reports success when ffmpeg finishes after a cancel request', async () => {
        const { session, cancels } = CreateSession();
        await session.Start();
        await session.Cancel();
        expect(cancels).toEqual([ 'fr-base' ]);
        session.HandleCompleted({ id: 'fr-base', ok: true, cancelled: false, outputPath: 'D:/out/done.mp4' });
        expect(session.Current()).toMatchObject({
            running: false,
            cancelled: false,
            error: '',
            outputPath: 'D:/out/done.mp4'
        });
    });
});
