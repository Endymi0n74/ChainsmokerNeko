import {
    CancelFfmpegDownload,
    CheckFfmpeg,
    ChooseFfmpegFolder,
    ErrorMessage,
    FranimeDownloadQueue,
    HasFfmpegBridge,
    ListFfmpegMedia,
    OpenFfmpegFolder,
    ResolveEpisodeStream,
    SelectStreamVariant,
    StartFfmpegDownload,
    SubscribeFfmpegEvents
} from '../../../engine/franime';
import type {
    FfmpegFolderResult,
    FfmpegMediaFile,
    FfmpegStatus,
    FranimeQueueItem,
    FranimeQueueRequest,
    FranimeQueueStorage
} from '../../../engine/franime';

const QueueStorageKey = 'chainsmokerneko.franime.queue.v1';

const queueStorage: FranimeQueueStorage = {
    Load: () => {
        try {
            return typeof localStorage === 'undefined' ? null : localStorage.getItem(QueueStorageKey);
        } catch {
            return null;
        }
    },
    Save: data => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(QueueStorageKey, data);
            }
        } catch {
            // storage unavailable: the queue still works for this session
        }
    }
};

/**
 * FRAnime download queue shared across pages and restarts. The queue state is
 * stored in localStorage; unfinished items are queued again when the
 * application starts, finished items keep their final status. ffmpeg keeps
 * reporting progress and cancellation while the user browses elsewhere.
 */
class FranimeDownloadStore {

    public status: FfmpegStatus | null = $state(null);
    public checked: boolean = $state(false);
    public bridgeAvailable: boolean = $state(false);
    public items: FranimeQueueItem[] = $state([]);
    public mediaFiles: FfmpegMediaFile[] = $state([]);
    private initialized = false;
    private queue: FranimeDownloadQueue | null = null;
    private mediaGeneration = 0;

    public Initialize(): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;
        const queue = new FranimeDownloadQueue({
            resolveEpisode: async item => {
                const stream = await ResolveEpisodeStream(
                    item.animeId,
                    item.seasonIndex,
                    item.episodeIndex,
                    item.lang,
                    item.playerIndex
                );
                const selected = SelectStreamVariant(stream, item.qualityHeight, item.qualityLabel);
                return { url: selected.url, sizeBytes: selected.sizeBytes };
            },
            startJob: (id, url, folder, fileName) => StartFfmpegDownload(id, url, folder, fileName),
            cancelJob: id => CancelFfmpegDownload(id),
            storage: queueStorage,
            onUpdate: items => {
                this.items = items;
            }
        });
        this.queue = queue;
        SubscribeFfmpegEvents(
            progress => this.queue?.HandleProgress(progress),
            completion => {
                this.queue?.HandleCompleted(completion);
                if (completion.ok) {
                    void this.RefreshMedia();
                }
            }
        );
        queue.Restore(false);
        void this.RefreshStatus();
        void this.RefreshMedia();
    }

    public async RefreshMedia(): Promise<void> {
        if (!HasFfmpegBridge()) {
            this.mediaFiles = [];
            return;
        }
        const generation = ++this.mediaGeneration;
        try {
            const files = await ListFfmpegMedia();
            if (generation === this.mediaGeneration) {
                this.mediaFiles = files;
            }
        } catch {
            // the saved-video list is auxiliary: keep the previous entries on transient errors
        }
    }

    public async RefreshStatus(): Promise<void> {
        if (!HasFfmpegBridge()) {
            this.bridgeAvailable = false;
            this.status = null;
            this.checked = true;
            return;
        }
        this.bridgeAvailable = true;
        try {
            this.status = await CheckFfmpeg();
        } catch (error) {
            this.status = { available: false, downloadDirectory: '', error: ErrorMessage(error) };
        } finally {
            this.checked = true;
        }
        if (this.bridgeAvailable && this.status?.available === true) {
            this.queue?.Resume();
        }
    }

    public Enqueue(requests: FranimeQueueRequest[]): number {
        return this.queue ? this.queue.Enqueue(requests) : 0;
    }

    public Remove(id: string): boolean {
        return this.queue?.Remove(id) ?? false;
    }

    public Retry(id: string): boolean {
        return this.queue?.Retry(id) ?? false;
    }

    public ClearFinished(): number {
        return this.queue?.ClearFinished() ?? 0;
    }

    public async CancelActive(): Promise<void> {
        await this.queue?.CancelActive();
    }

    public async OpenFolder(folder = ''): Promise<void> {
        await OpenFfmpegFolder(folder);
    }

    public async ChooseFolder(): Promise<FfmpegFolderResult> {
        const result = await ChooseFfmpegFolder();
        if (this.status) {
            this.status = { ...this.status, downloadDirectory: result.downloadDirectory };
        }
        void this.RefreshMedia();
        return result;
    }
}

export const FranimeDownloads = new FranimeDownloadStore();
