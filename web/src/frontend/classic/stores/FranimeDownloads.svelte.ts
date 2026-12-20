import {
    CancelFfmpegDownload,
    CheckFfmpeg,
    ErrorMessage,
    HasFfmpegBridge,
    StartFfmpegDownload,
    SubscribeFfmpegEvents
} from '../../../engine/franime';
import type { FfmpegProgress, FfmpegStatus } from '../../../engine/franime';

export interface FranimeDownloadState {
    id: string;
    folder: string;
    fileName: string;
    totalBytes?: number;
    progress: FfmpegProgress | null;
    outputPath: string;
    error: string;
    cancelled: boolean;
    running: boolean;
}

/**
 * Download state shared across page navigation: a running ffmpeg job keeps
 * reporting its progress and stays cancellable even if the user leaves the
 * FRAnime page or picks another episode while it runs.
 */
class FranimeDownloadStore {

    public status: FfmpegStatus | null = $state(null);
    public checked: boolean = $state(false);
    public bridgeAvailable: boolean = $state(false);
    public download: FranimeDownloadState | null = $state(null);
    private initialized = false;

    public Initialize(): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;
        SubscribeFfmpegEvents(
            progress => {
                if (!this.download || progress.id !== this.download.id) {
                    return;
                }
                this.download = { ...this.download, progress };
            },
            completion => {
                if (!this.download || completion.id !== this.download.id) {
                    return;
                }
                if (completion.cancelled) {
                    this.download = { ...this.download, running: false, cancelled: true, error: '' };
                } else if (completion.ok) {
                    this.download = {
                        ...this.download,
                        running: false,
                        cancelled: false,
                        error: '',
                        outputPath: completion.outputPath ?? this.download.outputPath
                    };
                } else {
                    this.download = {
                        ...this.download,
                        running: false,
                        cancelled: false,
                        error: completion.error ?? 'Échec du téléchargement.'
                    };
                }
            }
        );
        void this.RefreshStatus();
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
    }

    public async Start(url: string, folder: string, fileName: string, totalBytes?: number): Promise<void> {
        if (this.download?.running) {
            return;
        }
        if (!HasFfmpegBridge()) {
            this.download = {
                id: '',
                folder,
                fileName,
                totalBytes,
                progress: null,
                outputPath: '',
                error: 'Le téléchargement ffmpeg nécessite la variante Rust de ChainsmokerNeko.',
                cancelled: false,
                running: false
            };
            return;
        }
        const id = `fr-${Date.now().toString(36)}`;
        this.download = { id, folder, fileName, totalBytes, progress: null, outputPath: '', error: '', cancelled: false, running: true };
        try {
            const result = await StartFfmpegDownload(id, url, folder, fileName);
            if (this.download && this.download.id === id && this.download.running) {
                this.download = { ...this.download, outputPath: result.outputPath };
            }
        } catch (error) {
            if (this.download && this.download.id === id) {
                this.download = { ...this.download, running: false, error: ErrorMessage(error) };
            }
        }
    }

    public async Cancel(): Promise<void> {
        if (!this.download?.running) {
            return;
        }
        await CancelFfmpegDownload(this.download.id);
    }
}

export const FranimeDownloads = new FranimeDownloadStore();
