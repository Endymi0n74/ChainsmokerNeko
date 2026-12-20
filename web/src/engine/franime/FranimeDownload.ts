import type { FfmpegCompletion, FfmpegProgress } from './Ffmpeg';
import { ErrorMessage } from './Types';

/** One initial attempt plus one retry with a freshly resolved URL. */
export const DefaultMaxDownloadAttempts = 2;

export interface FranimeDownloadStream {
    url: string;
    sizeBytes?: number;
}

export interface FranimeDownloadSnapshot {
    id: string;
    folder: string;
    fileName: string;
    totalBytes?: number;
    progress: FfmpegProgress | null;
    outputPath: string;
    error: string;
    cancelled: boolean;
    running: boolean;
    attempt: number;
    maxAttempts: number;
    resolving: boolean;
}

export interface FranimeDownloadSessionOptions {
    id: string;
    folder: string;
    fileName: string;
    url: string;
    sizeBytes?: number;
    resolveFresh: () => Promise<FranimeDownloadStream>;
    startJob: (id: string, url: string, folder: string, fileName: string) => Promise<{ outputPath: string }>;
    cancelJob: (id: string) => Promise<void>;
    onUpdate: (state: FranimeDownloadSnapshot) => void;
    maxAttempts?: number;
}

/**
 * Drives one FRAnime download: starts ffmpeg, mirrors progress and completion,
 * retries with a freshly resolved URL when ffmpeg fails because the stream
 * broke or its signed URL expired, and stops cleanly when the user cancels.
 */
export class FranimeDownloadSession {

    private readonly options: FranimeDownloadSessionOptions;
    private readonly maxAttempts: number;
    private snapshot: FranimeDownloadSnapshot;
    private activeJobId: string | null = null;
    private attempt = 0;
    private cancelRequested = false;
    private finished = false;
    private started = false;
    private pending: Promise<void> | null = null;

    public constructor(options: FranimeDownloadSessionOptions) {
        this.options = options;
        this.maxAttempts = Math.max(1, options.maxAttempts ?? DefaultMaxDownloadAttempts);
        this.snapshot = {
            id: options.id,
            folder: options.folder,
            fileName: options.fileName,
            totalBytes: options.sizeBytes,
            progress: null,
            outputPath: '',
            error: '',
            cancelled: false,
            running: false,
            attempt: 0,
            maxAttempts: this.maxAttempts,
            resolving: false
        };
    }

    public Current(): FranimeDownloadSnapshot {
        return { ...this.snapshot };
    }

    public async Start(): Promise<void> {
        if (this.started) {
            return;
        }
        this.started = true;
        await this.StartAttempt(1, this.options.url, this.options.sizeBytes);
    }

    public HandleProgress(progress: FfmpegProgress): void {
        if (this.finished || progress.id !== this.activeJobId) {
            return;
        }
        this.Update({ progress });
    }

    public HandleCompleted(completion: FfmpegCompletion): void {
        if (this.finished || completion.id !== this.activeJobId) {
            return;
        }
        this.activeJobId = null;
        if (completion.cancelled) {
            this.FinalizeCancelled();
            return;
        }
        if (completion.ok) {
            this.FinalizeSuccess(completion.outputPath);
            return;
        }
        if (this.cancelRequested) {
            this.FinalizeCancelled();
            return;
        }
        const failure = completion.error?.trim() || 'Échec du téléchargement.';
        if (completion.retryable === false || this.attempt >= this.maxAttempts) {
            this.FinalizeError(this.AttemptsError(failure, this.attempt));
            return;
        }
        this.pending = this.Retry();
    }

    public async Cancel(): Promise<void> {
        if (this.finished || !this.snapshot.running) {
            return;
        }
        this.cancelRequested = true;
        if (!this.activeJobId) {
            this.FinalizeCancelled();
            return;
        }
        await this.CancelJob(this.activeJobId);
    }

    /** Resolves once any pending retry (resolution or new start) has settled. */
    public async WhenIdle(): Promise<void> {
        while (this.pending) {
            const task = this.pending;
            await task;
            if (this.pending === task) {
                this.pending = null;
            }
        }
    }

    private async StartAttempt(attempt: number, url: string, sizeBytes?: number): Promise<void> {
        const jobId = attempt === 1 ? this.options.id : `${this.options.id}-${attempt}`;
        this.attempt = attempt;
        this.activeJobId = jobId;
        this.Update({
            id: jobId,
            totalBytes: sizeBytes ?? this.snapshot.totalBytes,
            progress: null,
            outputPath: '',
            error: '',
            cancelled: false,
            running: true,
            attempt,
            maxAttempts: this.maxAttempts,
            resolving: false
        });
        try {
            const result = await this.options.startJob(jobId, url, this.options.folder, this.options.fileName);
            if (this.finished || this.activeJobId !== jobId) {
                return;
            }
            this.Update({ outputPath: result.outputPath });
            if (this.cancelRequested) {
                await this.CancelJob(jobId);
            }
        } catch (error) {
            if (this.finished || this.activeJobId !== jobId) {
                return;
            }
            this.activeJobId = null;
            if (this.cancelRequested) {
                this.FinalizeCancelled();
                return;
            }
            this.FinalizeError(ErrorMessage(error));
        }
    }

    private async Retry(): Promise<void> {
        const nextAttempt = this.attempt + 1;
        this.Update({
            progress: null,
            outputPath: '',
            error: '',
            cancelled: false,
            running: true,
            attempt: nextAttempt,
            resolving: true
        });
        let fresh: FranimeDownloadStream;
        try {
            fresh = await this.options.resolveFresh();
        } catch (error) {
            if (this.finished) {
                return;
            }
            if (this.cancelRequested) {
                this.FinalizeCancelled();
                return;
            }
            this.FinalizeError(`Nouvelle résolution impossible : ${ErrorMessage(error)}`);
            return;
        }
        if (this.finished) {
            return;
        }
        if (this.cancelRequested) {
            this.FinalizeCancelled();
            return;
        }
        await this.StartAttempt(nextAttempt, fresh.url, fresh.sizeBytes);
    }

    private async CancelJob(id: string): Promise<void> {
        try {
            await this.options.cancelJob(id);
        } catch {
            // cancellation failures must not block local state updates
        }
    }

    private AttemptsError(error: string, attempts: number): string {
        return attempts > 1 ? `${error} (échec après ${attempts} tentatives)` : error;
    }

    private Finalize(patch: Partial<FranimeDownloadSnapshot>): void {
        this.finished = true;
        this.activeJobId = null;
        this.Update({ running: false, resolving: false, ...patch });
    }

    private FinalizeSuccess(outputPath?: string): void {
        this.Finalize({
            cancelled: false,
            error: '',
            outputPath: outputPath ?? this.snapshot.outputPath
        });
    }

    private FinalizeCancelled(): void {
        this.Finalize({ cancelled: true, error: '' });
    }

    private FinalizeError(message: string): void {
        this.Finalize({ cancelled: false, error: message });
    }

    private Update(patch: Partial<FranimeDownloadSnapshot>): void {
        this.snapshot = { ...this.snapshot, ...patch };
        this.options.onUpdate({ ...this.snapshot });
    }
}
