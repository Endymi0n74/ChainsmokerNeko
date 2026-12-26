import { describe, expect, it } from 'vitest';
import { FranimeDownloadQueue } from './FranimeQueue';
import type { FranimeQueueItem, FranimeQueueOptions, FranimeQueueRequest, FranimeQueueStorage } from './FranimeQueue';

interface RecordedStart {
    id: string;
    url: string;
    folder: string;
    fileName: string;
}

class MemoryStorage implements FranimeQueueStorage {

    public data: string | null = null;
    public saves = 0;

    public Load(): string | null {
        return this.data;
    }

    public Save(data: string): void {
        this.data = data;
        this.saves += 1;
    }
}

async function Flush(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

async function NextTurn(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

function Request(overrides: Partial<FranimeQueueRequest> = {}): FranimeQueueRequest {
    return {
        animeId: 42,
        animeTitle: 'Naruto',
        seasonIndex: 0,
        episodeIndex: 0,
        episodeTitle: 'Épisode 1',
        lang: 'vf',
        playerIndex: 0,
        playerName: 'filemoon',
        folder: 'FRAnime/Naruto/Saison 1',
        fileName: 'S01E01 - VF - filemoon.mp4',
        ...overrides
    };
}

function CreateQueue<T extends FranimeQueueStorage = MemoryStorage>(overrides: Partial<FranimeQueueOptions> = {}, storage: T = new MemoryStorage() as unknown as T) {
    const starts: RecordedStart[] = [];
    const cancels: string[] = [];
    const snapshots: FranimeQueueItem[][] = [];
    let resolutions = 0;
    let jobs = 0;
    const queue = new FranimeDownloadQueue({
        resolveEpisode: async () => {
            resolutions += 1;
            return { url: `https://cdn.example/fresh-${resolutions}.m3u8`, sizeBytes: 5000 };
        },
        startJob: async (id, url, folder, fileName) => {
            starts.push({ id, url, folder, fileName });
            return { outputPath: `D:/Downloads/${folder}/${fileName}` };
        },
        cancelJob: async id => {
            cancels.push(id);
        },
        storage,
        maxAttempts: 2,
        now: () => 1700000000000,
        createJobId: () => {
            jobs += 1;
            return `job-${jobs}`;
        },
        onUpdate: items => {
            snapshots.push(items);
        },
        ...overrides
    });
    return {
        queue,
        storage,
        starts,
        cancels,
        snapshots,
        resolutions: () => resolutions
    };
}

describe('FRAnime download queue', () => {

    it('processes queued items one after another and keeps each result', async () => {
        const { queue, starts, storage } = CreateQueue();
        const added = await queue.Enqueue([
            Request({ url: 'https://cdn.example/first.m3u8', sizeBytes: 100 }),
            Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4', url: 'https://cdn.example/second.m3u8' })
        ]);
        expect(added).toBe(2);
        await Flush();
        expect(starts).toHaveLength(1);
        expect(starts[0]).toEqual({
            id: 'job-1',
            url: 'https://cdn.example/first.m3u8',
            folder: 'FRAnime/Naruto/Saison 1',
            fileName: 'S01E01 - VF - filemoon.mp4'
        });
        expect(queue.Items().map(item => item.status)).toEqual([ 'downloading', 'queued' ]);
        queue.HandleProgress({ id: 'job-1', bytes: 50, speed: '1x' });
        expect(queue.Items()[0].progress).toEqual({ id: 'job-1', bytes: 50, speed: '1x' });
        queue.HandleCompleted({ id: 'job-1', ok: true, cancelled: false, outputPath: 'D:/out/first (1).mp4' });
        await Flush();
        expect(queue.Items()[0]).toMatchObject({
            status: 'done',
            outputPath: 'D:/out/first (1).mp4',
            error: '',
            progress: null
        });
        expect(starts).toHaveLength(2);
        expect(starts[1]).toMatchObject({ id: 'job-2', url: 'https://cdn.example/second.m3u8' });
        expect(queue.Items()[1].status).toBe('downloading');
        queue.HandleCompleted({ id: 'job-2', ok: true, cancelled: false, outputPath: 'D:/out/second.mp4' });
        await Flush();
        expect(queue.Items().map(item => item.status)).toEqual([ 'done', 'done' ]);
        expect(storage.saves).toBeGreaterThan(2);
        expect(JSON.parse(storage.data ?? '{}').items).toHaveLength(2);
    });

    it('resolves an item lazily and moves to the next one when resolution fails', async () => {
        let resolveFirst: (stream: { url: string; sizeBytes?: number }) => void = () => undefined;
        let calls = 0;
        const { queue, starts } = CreateQueue({
            resolveEpisode: item => {
                calls += 1;
                if (item.episodeIndex === 0) {
                    return new Promise(resolve => {
                        resolveFirst = resolve;
                    });
                }
                return Promise.reject(new Error('flux introuvable'));
            }
        });
        await queue.Enqueue([
            Request({ episodeIndex: 0 }),
            Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4' })
        ]);
        await Flush();
        expect(queue.Items()[0].status).toBe('resolving');
        expect(starts).toHaveLength(0);
        resolveFirst({ url: 'https://cdn.example/resolved.m3u8', sizeBytes: 2000 });
        await Flush();
        expect(queue.Items()[0]).toMatchObject({
            status: 'downloading',
            totalBytes: 2000,
            attempt: 1
        });
        expect(starts).toHaveLength(1);
        expect(starts[0]).toMatchObject({ id: 'job-1', url: 'https://cdn.example/resolved.m3u8' });
        queue.HandleCompleted({ id: 'job-1', ok: true, cancelled: false, outputPath: 'D:/out/1.mp4' });
        await Flush();
        await Flush();
        expect(calls).toBe(2);
        expect(queue.Items()[1]).toMatchObject({
            status: 'failed',
            error: 'flux introuvable'
        });
        expect(queue.Items()[0].status).toBe('done');
    });

    it('retries an active item with a freshly resolved URL', async () => {
        const { queue, starts, resolutions } = CreateQueue();
        await queue.Enqueue([ Request({ url: 'https://cdn.example/initial.m3u8' }) ]);
        await Flush();
        expect(starts).toHaveLength(1);
        queue.HandleCompleted({ id: 'job-1', ok: false, cancelled: false, error: 'HTTP 403', retryable: true });
        await Flush();
        expect(resolutions()).toBe(1);
        expect(starts).toHaveLength(2);
        expect(starts[1]).toMatchObject({ id: 'job-1-2', url: 'https://cdn.example/fresh-1.m3u8' });
        expect(queue.Items()[0]).toMatchObject({ status: 'downloading', attempt: 2 });
        queue.HandleCompleted({ id: 'job-1-2', ok: true, cancelled: false, outputPath: 'D:/out/retry.mp4' });
        await Flush();
        expect(queue.Items()[0]).toMatchObject({ status: 'done', outputPath: 'D:/out/retry.mp4' });
    });

    it('restores queued and interrupted items at restart and resumes them', async () => {
        const storage = new MemoryStorage();
        const first = CreateQueue({}, storage);
        await first.queue.Enqueue([
            Request({ url: 'https://cdn.example/one.m3u8', episodeIndex: 0 }),
            Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4' })
        ]);
        await Flush();
        expect(first.starts).toHaveLength(1);
        expect(storage.data).not.toBeNull();
        expect(storage.data).not.toContain('http');
        const second = CreateQueue({}, storage);
        await second.queue.Restore();
        expect(second.queue.Items().map(item => item.status)).toEqual([ 'resolving', 'queued' ]);
        expect(second.queue.Items()[0].progress).toBeNull();
        await Flush();
        expect(second.queue.Items()[0].status).toBe('downloading');
        expect(second.starts).toHaveLength(1);
        expect(second.starts[0].url).toBe('https://cdn.example/fresh-1.m3u8');
        second.queue.HandleCompleted({ id: second.starts[0].id, ok: true, cancelled: false, outputPath: 'D:/out/1.mp4' });
        await Flush();
        await Flush();
        expect(second.starts).toHaveLength(2);
        second.queue.HandleCompleted({ id: second.starts[1].id, ok: true, cancelled: false, outputPath: 'D:/out/2.mp4' });
        await Flush();
        expect(second.queue.Items().map(item => item.status)).toEqual([ 'done', 'done' ]);
        const third = CreateQueue({}, storage);
        await third.queue.Restore();
        expect(third.queue.Items().map(item => item.status)).toEqual([ 'done', 'done' ]);
        expect(third.queue.Items()[0].outputPath).toBe('D:/out/1.mp4');
        expect(third.starts).toHaveLength(0);
    });

    it('keeps restored items paused until ffmpeg is confirmed available', async () => {
        const storage = new MemoryStorage();
        storage.data = JSON.stringify({
            version: 1,
            items: [ {
                id: 'q-paused',
                animeId: 1,
                animeTitle: 'Titre',
                seasonIndex: 0,
                episodeIndex: 0,
                lang: 'vf',
                playerIndex: 0,
                playerName: 'uqload',
                folder: 'FRAnime/Titre/Saison 1',
                fileName: 'S01E01 - VF - uqload.mp4',
                status: 'queued',
                progress: null,
                attempt: 0,
                maxAttempts: 2,
                outputPath: '',
                error: '',
                createdAt: 1
            } ]
        });
        const { queue, starts } = CreateQueue({}, storage);
        await queue.Restore(false);
        expect(queue.Items()[0].status).toBe('queued');
        await Flush();
        expect(starts).toHaveLength(0);
        queue.Resume();
        await Flush();
        expect(starts).toHaveLength(1);
        expect(queue.Items()[0].status).toBe('downloading');
    });

    it('turns a stored downloading item back into a queued one and ignores malformed entries', async () => {
        const storage = new MemoryStorage();
        storage.data = JSON.stringify({
            version: 1,
            items: [
                {
                    id: 'q-old',
                    animeId: 1,
                    animeTitle: 'Titre',
                    seasonIndex: 0,
                    episodeIndex: 0,
                    lang: 'vf',
                    playerIndex: 0,
                    playerName: 'uqload',
                    folder: 'FRAnime/Titre/Saison 1',
                    fileName: 'S01E01 - VF - uqload.mp4',
                    status: 'downloading',
                    progress: { id: 'old', bytes: 10 },
                    totalBytes: 1000,
                    attempt: 2,
                    maxAttempts: 3,
                    outputPath: 'D:/tmp/partiel.mp4',
                    error: '',
                    createdAt: 1
                },
                { id: 42 },
                'invalid'
            ]
        });
        const { queue, starts } = CreateQueue({}, storage);
        await queue.Restore();
        expect(queue.Items()).toHaveLength(1);
        expect(queue.Items()[0]).toMatchObject({
            id: 'q-old',
            status: 'resolving',
            progress: null,
            attempt: 1,
            maxAttempts: 2,
            outputPath: ''
        });
        await Flush();
        expect(queue.Items()[0].status).toBe('downloading');
        expect(queue.Items()[0].totalBytes).toBe(5000);
        expect(starts).toHaveLength(1);
    });

    it('cancels the active download and starts the next queued item', async () => {
        const { queue, starts, cancels } = CreateQueue();
        await queue.Enqueue([
            Request({ url: 'https://cdn.example/one.m3u8' }),
            Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4', url: 'https://cdn.example/two.m3u8' })
        ]);
        await Flush();
        await queue.CancelActive();
        expect(cancels).toEqual([ 'job-1' ]);
        queue.HandleCompleted({ id: 'job-1', ok: false, cancelled: true });
        await Flush();
        expect(queue.Items()[0].status).toBe('cancelled');
        expect(starts).toHaveLength(2);
        expect(queue.Items()[1].status).toBe('downloading');
    });

    it('cancels while the initial resolution is still pending', async () => {
        let resolvePending: (stream: { url: string }) => void = () => undefined;
        let calls = 0;
        const { queue, starts } = CreateQueue({
            resolveEpisode: () => {
                calls += 1;
                if (calls === 1) {
                    return new Promise(resolve => {
                        resolvePending = resolve;
                    });
                }
                return Promise.resolve({ url: 'https://cdn.example/second.m3u8' });
            }
        });
        await queue.Enqueue([
            Request({ episodeIndex: 0 }),
            Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4' })
        ]);
        await Flush();
        expect(queue.Items()[0].status).toBe('resolving');
        await queue.CancelActive();
        expect(queue.Items()[0].status).toBe('cancelled');
        await Flush();
        expect(queue.Items()[1].status).toBe('downloading');
        resolvePending({ url: 'https://cdn.example/late.m3u8' });
        await Flush();
        expect(starts).toHaveLength(1);
        expect(starts[0].url).toBe('https://cdn.example/second.m3u8');
    });

    it('keeps the selected quality through persistence and fresh resolutions', async () => {
        const seen: Array<number | undefined> = [];
        const { queue, starts, storage } = CreateQueue({
            resolveEpisode: async item => {
                seen.push(item.qualityHeight);
                return { url: `https://cdn.example/fresh-${seen.length}.m3u8`, sizeBytes: 4000 };
            }
        });
        await queue.Enqueue([ Request({ qualityHeight: 720, qualityLabel: '720p' }) ]);
        await Flush();
        expect(seen).toEqual([ 720 ]);
        expect(starts[0].url).toBe('https://cdn.example/fresh-1.m3u8');
        queue.HandleCompleted({ id: starts[0].id, ok: false, cancelled: false, error: 'HTTP 403', retryable: true });
        await Flush();
        expect(seen).toEqual([ 720, 720 ]);
        expect(queue.Items()[0]).toMatchObject({ qualityHeight: 720, qualityLabel: '720p', attempt: 2 });
        const second = CreateQueue({}, storage);
        await second.queue.Restore(false);
        expect(second.queue.Items()[0]).toMatchObject({ qualityHeight: 720, qualityLabel: '720p' });
        expect(await queue.Enqueue([ Request({ qualityHeight: 1080, qualityLabel: '1080p' }) ])).toBe(1);
        expect(await queue.Enqueue([ Request({ qualityHeight: 720, qualityLabel: '720p' }) ])).toBe(0);
    });

    it('deduplicates pending requests, removes, retries and clears finished items', async () => {
        const { queue, starts } = CreateQueue();
        expect(await queue.Enqueue([ Request({ url: 'https://cdn.example/one.m3u8' }) ])).toBe(1);
        expect(await queue.Enqueue([ Request({ url: 'https://cdn.example/one.m3u8' }) ])).toBe(0);
        await Flush();
        await queue.Enqueue([ Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4' }) ]);
        const queued = queue.Items()[1];
        const active = queue.Items()[0];
        expect(queue.Remove(queued.id)).toBe(true);
        expect(queue.Remove(active.id)).toBe(false);
        queue.HandleCompleted({ id: 'job-1', ok: false, cancelled: false, error: 'HTTP 403', retryable: false });
        await Flush();
        expect(queue.Items()[0]).toMatchObject({ status: 'failed', error: 'HTTP 403' });
        expect(queue.Retry(queue.Items()[0].id)).toBe(true);
        await Flush();
        expect(queue.Items()[0].status).toBe('downloading');
        expect(starts).toHaveLength(2);
        queue.HandleCompleted({ id: starts[1].id, ok: true, cancelled: false, outputPath: 'D:/out/retry.mp4' });
        await Flush();
        expect(queue.Items()[0].status).toBe('done');
        expect(await queue.Enqueue([ Request({ url: 'https://cdn.example/again.m3u8' }) ])).toBe(1);
        expect(queue.ClearFinished()).toBe(1);
        expect(queue.Items()).toHaveLength(1);
        expect(queue.Items()[0].status).toBe('downloading');
    });

    it('loads and saves through an asynchronous storage', async () => {
        const writes: string[] = [];
        const stored = JSON.stringify({
            version: 1,
            items: [ {
                id: 'q-saved',
                animeId: 1,
                animeTitle: 'Titre',
                seasonIndex: 0,
                episodeIndex: 0,
                lang: 'vf',
                playerIndex: 0,
                playerName: 'uqload',
                folder: 'FRAnime/Titre/Saison 1',
                fileName: 'S01E01 - VF - uqload.mp4',
                status: 'queued',
                progress: null,
                attempt: 0,
                maxAttempts: 2,
                outputPath: '',
                error: '',
                createdAt: 1
            } ]
        });
        let releaseLoad: () => void = () => undefined;
        const loadGate = new Promise<void>(resolve => {
            releaseLoad = resolve;
        });
        const asyncStorage: FranimeQueueStorage = {
            Load: async () => {
                await loadGate;
                return stored;
            },
            Save: async data => {
                writes.push(data);
            }
        };
        const { queue } = CreateQueue({}, asyncStorage);
        let enqueueSettled = false;
        const enqueuePromise = queue.Enqueue([ Request({ episodeIndex: 1, fileName: 'S01E02 - VF - filemoon.mp4' }) ]);
        void enqueuePromise.then(() => {
            enqueueSettled = true;
        });
        await NextTurn();
        expect(enqueueSettled).toBe(false);
        expect(queue.Items()).toHaveLength(0);
        releaseLoad();
        const added = await enqueuePromise;
        expect(added).toBe(1);
        expect(queue.Items().map(item => item.id)).toEqual([ 'q-saved', `q-${(1700000000000).toString(36)}-1` ]);
        await NextTurn();
        expect(writes.length).toBeGreaterThan(0);
        const saved = JSON.parse(writes.at(-1) ?? '{}') as { items?: unknown[] };
        expect(saved.items).toHaveLength(2);
        expect(writes.at(-1)).not.toContain('http');
    });
});
