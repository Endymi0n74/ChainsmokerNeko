import type { FfmpegCompletion, FfmpegProgress } from './Ffmpeg';
import { DefaultMaxDownloadAttempts, FranimeDownloadSession } from './FranimeDownload';
import type { FranimeDownloadSnapshot, FranimeDownloadStream } from './FranimeDownload';
import { ErrorMessage } from './Types';

export type FranimeQueueStatus = 'queued' | 'resolving' | 'downloading' | 'done' | 'cancelled' | 'failed';

export interface FranimeQueueRequest {
    animeId: number;
    animeTitle: string;
    seasonIndex: number;
    episodeIndex: number;
    episodeTitle?: string;
    lang: string;
    playerIndex: number;
    playerName: string;
    folder: string;
    fileName: string;
    url?: string;
    sizeBytes?: number;
    qualityHeight?: number;
    qualityLabel?: string;
}

export interface FranimeQueueItem {
    id: string;
    animeId: number;
    animeTitle: string;
    seasonIndex: number;
    episodeIndex: number;
    episodeTitle?: string;
    lang: string;
    playerIndex: number;
    playerName: string;
    folder: string;
    fileName: string;
    status: FranimeQueueStatus;
    progress: FfmpegProgress | null;
    totalBytes?: number;
    attempt: number;
    maxAttempts: number;
    outputPath: string;
    error: string;
    createdAt: number;
    qualityHeight?: number;
    qualityLabel?: string;
    /** Signed stream URL from the initial resolution, kept in memory only. */
    url?: string;
}

export interface FranimeQueueStorage {
    Load(): string | null | Promise<string | null>;
    Save(data: string): void | Promise<void>;
}

export interface FranimeQueueOptions {
    resolveEpisode: (item: FranimeQueueItem) => Promise<FranimeDownloadStream>;
    startJob: (id: string, url: string, folder: string, fileName: string) => Promise<{ outputPath: string }>;
    cancelJob: (id: string) => Promise<void>;
    onUpdate: (items: FranimeQueueItem[]) => void;
    storage?: FranimeQueueStorage;
    maxAttempts?: number;
    now?: () => number;
    createJobId?: () => string;
}

const QueueStorageVersion = 1;
const QueueStatuses: ReadonlyArray<FranimeQueueStatus> = [ 'queued', 'resolving', 'downloading', 'done', 'cancelled', 'failed' ];

function StoredString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function StoredNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function NormalizeStoredItem(value: unknown): FranimeQueueItem | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Record<string, unknown>;
    if (typeof raw.id !== 'string' || !raw.id) {
        return null;
    }
    if (typeof raw.folder !== 'string' || typeof raw.fileName !== 'string' || typeof raw.lang !== 'string') {
        return null;
    }
    if (typeof raw.animeId !== 'number' || typeof raw.seasonIndex !== 'number' || typeof raw.episodeIndex !== 'number' || typeof raw.playerIndex !== 'number') {
        return null;
    }
    const storedStatus = typeof raw.status === 'string' && QueueStatuses.includes(raw.status as FranimeQueueStatus)
        ? raw.status as FranimeQueueStatus
        : 'queued';
    const interrupted = storedStatus === 'resolving' || storedStatus === 'downloading';
    const status: FranimeQueueStatus = interrupted ? 'queued' : storedStatus;
    const item: FranimeQueueItem = {
        id: raw.id,
        animeId: raw.animeId,
        animeTitle: StoredString(raw.animeTitle, 'Inconnu'),
        seasonIndex: raw.seasonIndex,
        episodeIndex: raw.episodeIndex,
        lang: raw.lang,
        playerIndex: raw.playerIndex,
        playerName: StoredString(raw.playerName, 'flux'),
        folder: raw.folder,
        fileName: raw.fileName,
        status,
        progress: null,
        attempt: status === 'queued' ? 0 : StoredNumber(raw.attempt, 0),
        maxAttempts: Math.max(1, StoredNumber(raw.maxAttempts, DefaultMaxDownloadAttempts)),
        outputPath: status === 'queued' ? '' : StoredString(raw.outputPath),
        error: status === 'queued' ? '' : StoredString(raw.error),
        createdAt: StoredNumber(raw.createdAt, 0)
    };
    if (typeof raw.episodeTitle === 'string') {
        item.episodeTitle = raw.episodeTitle;
    }
    if (typeof raw.totalBytes === 'number' && Number.isFinite(raw.totalBytes)) {
        item.totalBytes = raw.totalBytes;
    }
    if (typeof raw.qualityHeight === 'number' && Number.isFinite(raw.qualityHeight)) {
        item.qualityHeight = raw.qualityHeight;
    }
    if (typeof raw.qualityLabel === 'string' && raw.qualityLabel.trim()) {
        item.qualityLabel = raw.qualityLabel.trim();
    }
    return item;
}

/**
 * Sequential FRAnime download queue. Items are resolved lazily when their turn
 * comes, then handed to a download session (fresh URL retries, cancellation).
 * The queue state is stored through the injected storage and restored when the
 * application starts again: unfinished items are queued again, finished items
 * keep their final status.
 */
export class FranimeDownloadQueue {

    private readonly options: FranimeQueueOptions;
    private readonly maxAttempts: number;
    private items: FranimeQueueItem[] = [];
    private activeItemId: string | null = null;
    private activeSession: FranimeDownloadSession | null = null;
    private activeToken = 0;
    private processing = false;
    private restorePromise: Promise<void> | null = null;
    private saveChain: Promise<void> = Promise.resolve();
    private sequence = 0;
    private jobSequence = 0;

    public constructor(options: FranimeQueueOptions) {
        this.options = options;
        this.maxAttempts = Math.max(1, options.maxAttempts ?? DefaultMaxDownloadAttempts);
    }

    public Restore(autoStart = true): Promise<void> {
        this.restorePromise ??= this.LoadStoredItems();
        if (autoStart) {
            void this.restorePromise.then(() => this.ProcessNext());
        }
        return this.restorePromise;
    }

    public Resume(): void {
        void this.Restore(false).then(() => this.ProcessNext());
    }

    private async LoadStoredItems(): Promise<void> {
        let raw: string | null = null;
        try {
            const stored = await this.options.storage?.Load();
            raw = stored ?? null;
        } catch {
            raw = null;
        }
        let restored: FranimeQueueItem[] = [];
        if (raw) {
            try {
                const parsed = JSON.parse(raw) as { version?: unknown; items?: unknown };
                if (parsed && Array.isArray(parsed.items)) {
                    restored = parsed.items
                        .map(NormalizeStoredItem)
                        .filter((item): item is FranimeQueueItem => item !== null);
                }
            } catch {
                restored = [];
            }
        }
        this.items = restored;
        for (const item of this.items) {
            item.maxAttempts = this.maxAttempts;
        }
        if (this.items.length > 0) {
            this.Emit(false);
        }
    }

    public Items(): FranimeQueueItem[] {
        return this.items.map(item => ({
            ...item,
            progress: item.progress ? { ...item.progress } : null
        }));
    }

    public async Enqueue(requests: FranimeQueueRequest[]): Promise<number> {
        await this.Restore(false);
        const now = this.options.now ? this.options.now() : Date.now();
        let added = 0;
        for (const request of requests) {
            if (this.IsPending(request)) {
                continue;
            }
            const item: FranimeQueueItem = {
                id: this.NextItemId(now),
                animeId: request.animeId,
                animeTitle: request.animeTitle,
                seasonIndex: request.seasonIndex,
                episodeIndex: request.episodeIndex,
                lang: request.lang,
                playerIndex: request.playerIndex,
                playerName: request.playerName,
                folder: request.folder,
                fileName: request.fileName,
                status: 'queued',
                progress: null,
                attempt: 0,
                maxAttempts: this.maxAttempts,
                outputPath: '',
                error: '',
                createdAt: now
            };
            if (request.episodeTitle) {
                item.episodeTitle = request.episodeTitle;
            }
            if (request.sizeBytes !== undefined) {
                item.totalBytes = request.sizeBytes;
            }
            if (request.qualityHeight !== undefined) {
                item.qualityHeight = request.qualityHeight;
            }
            if (request.qualityLabel) {
                item.qualityLabel = request.qualityLabel;
            }
            if (request.url) {
                item.url = request.url;
            }
            this.items.push(item);
            added += 1;
        }
        if (added > 0) {
            this.Emit(true);
        }
        void this.ProcessNext();
        return added;
    }

    public Remove(id: string): boolean {
        const index = this.items.findIndex(item => item.id === id);
        if (index < 0) {
            return false;
        }
        const status = this.items[index].status;
        if (status === 'resolving' || status === 'downloading') {
            return false;
        }
        this.items.splice(index, 1);
        this.Emit(true);
        return true;
    }

    public Retry(id: string): boolean {
        const item = this.items.find(entry => entry.id === id);
        if (!item || item.status !== 'failed' && item.status !== 'cancelled') {
            return false;
        }
        item.status = 'queued';
        item.progress = null;
        item.attempt = 0;
        item.outputPath = '';
        item.error = '';
        delete item.url;
        this.Emit(true);
        void this.ProcessNext();
        return true;
    }

    public ClearFinished(): number {
        const remaining = this.items.filter(item => item.status !== 'done' && item.status !== 'cancelled' && item.status !== 'failed');
        const removed = this.items.length - remaining.length;
        if (removed > 0) {
            this.items = remaining;
            this.Emit(true);
        }
        return removed;
    }

    public HandleProgress(progress: FfmpegProgress): void {
        this.activeSession?.HandleProgress(progress);
    }

    public HandleCompleted(completion: FfmpegCompletion): void {
        this.activeSession?.HandleCompleted(completion);
    }

    public async CancelActive(): Promise<void> {
        if (this.activeSession) {
            await this.activeSession.Cancel();
            return;
        }
        if (!this.activeItemId) {
            return;
        }
        const item = this.GetItem(this.activeItemId);
        if (!item || item.status !== 'resolving' && item.status !== 'downloading') {
            return;
        }
        item.status = 'cancelled';
        item.progress = null;
        item.error = '';
        this.activeToken += 1;
        this.activeItemId = null;
        this.processing = false;
        this.Emit(true);
        void this.ProcessNext();
    }

    private async ProcessNext(): Promise<void> {
        if (this.processing) {
            return;
        }
        const next = this.items.find(item => item.status === 'queued');
        if (!next) {
            return;
        }
        this.processing = true;
        this.activeItemId = next.id;
        this.activeToken += 1;
        const token = this.activeToken;
        let initial: FranimeDownloadStream;
        if (next.url) {
            initial = { url: next.url, sizeBytes: next.totalBytes };
        } else {
            next.status = 'resolving';
            next.attempt = 1;
            next.maxAttempts = this.maxAttempts;
            next.progress = null;
            next.error = '';
            next.outputPath = '';
            this.Emit(true);
            try {
                initial = await this.options.resolveEpisode(this.CopyItem(next));
            } catch (error) {
                if (this.activeToken !== token || this.activeItemId !== next.id) {
                    return;
                }
                next.status = 'failed';
                next.progress = null;
                next.error = ErrorMessage(error);
                this.FinishActive();
                return;
            }
            if (this.activeToken !== token || this.activeItemId !== next.id) {
                return;
            }
            next.url = initial.url;
            if (initial.sizeBytes !== undefined) {
                next.totalBytes = initial.sizeBytes;
            }
        }
        const session = new FranimeDownloadSession({
            id: this.NextJobId(),
            folder: next.folder,
            fileName: next.fileName,
            url: initial.url,
            sizeBytes: initial.sizeBytes ?? next.totalBytes,
            maxAttempts: this.maxAttempts,
            resolveFresh: () => this.options.resolveEpisode(this.CopyItem(next)),
            startJob: (id, url, folder, fileName) => this.options.startJob(id, url, folder, fileName),
            cancelJob: id => this.options.cancelJob(id),
            onUpdate: snapshot => this.HandleSessionUpdate(next.id, token, snapshot)
        });
        this.activeSession = session;
        await session.Start();
    }

    private HandleSessionUpdate(itemId: string, token: number, snapshot: FranimeDownloadSnapshot): void {
        if (this.activeToken !== token) {
            return;
        }
        const item = this.GetItem(itemId);
        if (!item || this.activeItemId !== itemId) {
            return;
        }
        item.progress = snapshot.progress;
        item.attempt = snapshot.attempt;
        item.maxAttempts = snapshot.maxAttempts;
        if (snapshot.totalBytes !== undefined) {
            item.totalBytes = snapshot.totalBytes;
        }
        if (snapshot.outputPath) {
            item.outputPath = snapshot.outputPath;
        }
        if (snapshot.running) {
            item.status = snapshot.resolving ? 'resolving' : 'downloading';
            item.error = '';
            this.Emit(false);
            return;
        }
        this.activeSession = null;
        this.activeItemId = null;
        this.processing = false;
        item.progress = null;
        if (snapshot.cancelled) {
            item.status = 'cancelled';
            item.error = '';
        } else if (snapshot.error) {
            item.status = 'failed';
            item.error = snapshot.error;
        } else {
            item.status = 'done';
            item.error = '';
            item.outputPath = snapshot.outputPath ?? item.outputPath;
        }
        this.Emit(true);
        void this.ProcessNext();
    }

    private FinishActive(): void {
        this.activeSession = null;
        this.activeItemId = null;
        this.processing = false;
        this.Emit(true);
        void this.ProcessNext();
    }

    private GetItem(id: string): FranimeQueueItem | undefined {
        return this.items.find(item => item.id === id);
    }

    private CopyItem(item: FranimeQueueItem): FranimeQueueItem {
        const current = this.GetItem(item.id) ?? item;
        return { ...current };
    }

    private IsPending(request: FranimeQueueRequest): boolean {
        return this.items.some(item =>
            (item.status === 'queued' || item.status === 'resolving' || item.status === 'downloading')
            && item.animeId === request.animeId
            && item.seasonIndex === request.seasonIndex
            && item.episodeIndex === request.episodeIndex
            && item.lang === request.lang
            && item.playerName === request.playerName
            && item.folder === request.folder
            && item.fileName === request.fileName
            && item.qualityHeight === request.qualityHeight
            && item.qualityLabel === request.qualityLabel
        );
    }

    private NextItemId(now: number): string {
        let id: string;
        do {
            this.sequence += 1;
            id = `q-${now.toString(36)}-${this.sequence}`;
        } while (this.items.some(item => item.id === id));
        return id;
    }

    private NextJobId(): string {
        if (this.options.createJobId) {
            return this.options.createJobId();
        }
        this.jobSequence += 1;
        const now = this.options.now ? this.options.now() : Date.now();
        return `fr-${now.toString(36)}-${this.jobSequence}`;
    }

    private Emit(persist: boolean): void {
        this.options.onUpdate(this.Items());
        if (persist) {
            this.Save();
        }
    }

    private Save(): void {
        const storage = this.options.storage;
        if (!storage) {
            return;
        }
        const items = this.items.map(item => {
            const copy: FranimeQueueItem = { ...item };
            delete copy.url;
            copy.progress = null;
            return copy;
        });
        let payload: string;
        try {
            payload = JSON.stringify({ version: QueueStorageVersion, items });
        } catch {
            return;
        }
        this.saveChain = this.saveChain.then(async () => {
            try {
                await storage.Save(payload);
            } catch {
                // storage failures must not stop the queue
            }
        });
    }
}
