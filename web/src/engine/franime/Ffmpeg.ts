import { Ffmpeg as FfmpegChannels } from '../../../../app/src/ipc/Channels';
import { ErrorMessage, FranimeError } from './Types';

export interface FfmpegStatus {
    available: boolean;
    path?: string;
    version?: string;
    downloadDirectory: string;
    error?: string;
}

export interface FfmpegProgress {
    id: string;
    bytes?: number;
    timeSeconds?: number;
    speed?: string;
}

export interface FfmpegCompletion {
    id: string;
    ok: boolean;
    cancelled: boolean;
    outputPath?: string;
    error?: string;
    retryable?: boolean;
}

export interface FfmpegStartResult {
    id: string;
    outputPath: string;
}

export interface FfmpegFolderResult {
    cancelled: boolean;
    downloadDirectory: string;
}

export interface FfmpegMediaFile {
    path: string;
    name: string;
    size: number;
    folder: string;
}

interface IpcRendererLike {
    invoke(channel: string, ...args: unknown[]): Promise<unknown>;
    on?(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
}

function GetIpc(): IpcRendererLike | null {
    const candidate = (globalThis as unknown as { ipcRenderer?: IpcRendererLike }).ipcRenderer;
    return candidate && typeof candidate.invoke === 'function' ? candidate : null;
}

export function HasFfmpegBridge(): boolean {
    return GetIpc() !== null;
}

function RequireIpc(): IpcRendererLike {
    const ipc = GetIpc();
    if (!ipc) {
        throw new FranimeError('Le téléchargement ffmpeg nécessite la variante Rust de ChainsmokerNeko.', 'FFMPEG_UNAVAILABLE');
    }
    return ipc;
}

async function InvokeIpc<T>(channel: string, errorCode: string, failurePrefix: string, ...args: unknown[]): Promise<T> {
    const ipc = RequireIpc();
    try {
        return await ipc.invoke(channel, ...args) as T;
    } catch (error) {
        if (error instanceof FranimeError) {
            throw error;
        }
        const message = typeof error === 'string' ? error : ErrorMessage(error);
        throw new FranimeError(`${failurePrefix}${message}`, errorCode);
    }
}

export async function CheckFfmpeg(): Promise<FfmpegStatus> {
    const result = await InvokeIpc<unknown>(FfmpegChannels.App.Check, 'FFMPEG_UNAVAILABLE', 'Statut ffmpeg indisponible : ');
    if (!result || typeof result !== 'object') {
        throw new FranimeError('Réponse ffmpeg invalide.', 'FFMPEG_UNAVAILABLE');
    }
    return result as FfmpegStatus;
}

export async function StartFfmpegDownload(id: string, url: string, folder: string, fileName: string): Promise<FfmpegStartResult> {
    const result = await InvokeIpc<unknown>(
        FfmpegChannels.App.Download,
        'FFMPEG_ERROR',
        'ffmpeg : ',
        id,
        url,
        folder,
        fileName
    );
    if (!result || typeof result !== 'object' || typeof (result as FfmpegStartResult).outputPath !== 'string') {
        throw new FranimeError('Réponse de téléchargement invalide.', 'FFMPEG_ERROR');
    }
    return result as FfmpegStartResult;
}

export async function CancelFfmpegDownload(id: string): Promise<void> {
    const ipc = GetIpc();
    if (!ipc) {
        return;
    }
    try {
        await ipc.invoke(FfmpegChannels.App.Cancel, id);
    } catch {
        // nothing to cancel when the variant has no handler
    }
}

export async function OpenFfmpegFolder(folder = ''): Promise<void> {
    await InvokeIpc<unknown>(FfmpegChannels.App.OpenFolder, 'FFMPEG_ERROR', 'Ouverture du dossier : ', folder);
}

export async function ChooseFfmpegFolder(): Promise<FfmpegFolderResult> {
    const result = await InvokeIpc<unknown>(FfmpegChannels.App.ChooseFolder, 'FFMPEG_ERROR', 'Choix du dossier : ');
    if (!result || typeof result !== 'object') {
        throw new FranimeError('Réponse du choix de dossier invalide.', 'FFMPEG_ERROR');
    }
    const folder = result as Partial<FfmpegFolderResult>;
    if (typeof folder.cancelled !== 'boolean' || typeof folder.downloadDirectory !== 'string') {
        throw new FranimeError('Réponse du choix de dossier invalide.', 'FFMPEG_ERROR');
    }
    return folder as FfmpegFolderResult;
}

export async function ListFfmpegMedia(): Promise<FfmpegMediaFile[]> {
    const result = await InvokeIpc<unknown>(FfmpegChannels.App.ListMedia, 'FFMPEG_ERROR', 'Liste des vidéos : ');
    const files = result && typeof result === 'object' ? (result as { files?: unknown }).files : undefined;
    if (!Array.isArray(files)) {
        throw new FranimeError('Réponse de liste des vidéos invalide.', 'FFMPEG_ERROR');
    }
    const valid = files.every(entry => {
        if (!entry || typeof entry !== 'object') {
            return false;
        }
        const file = entry as Partial<FfmpegMediaFile>;
        return typeof file.path === 'string'
            && typeof file.name === 'string'
            && typeof file.folder === 'string'
            && typeof file.size === 'number'
            && Number.isFinite(file.size)
            && file.size >= 0;
    });
    if (!valid) {
        throw new FranimeError('Réponse de liste des vidéos invalide.', 'FFMPEG_ERROR');
    }
    return files as FfmpegMediaFile[];
}

export async function LoadFfmpegQueue(): Promise<string | null> {
    const result = await InvokeIpc<unknown>(FfmpegChannels.App.LoadQueue, 'FFMPEG_ERROR', 'Lecture de la file de téléchargement : ');
    if (result === null || result === undefined) {
        return null;
    }
    if (typeof result !== 'string') {
        throw new FranimeError('Réponse de file de téléchargement invalide.', 'FFMPEG_ERROR');
    }
    return result;
}

export async function SaveFfmpegQueue(data: string): Promise<void> {
    await InvokeIpc<unknown>(FfmpegChannels.App.SaveQueue, 'FFMPEG_ERROR', 'Enregistrement de la file de téléchargement : ', data);
}

const progressListeners = new Set<(progress: FfmpegProgress) => void>();
const completionListeners = new Set<(completion: FfmpegCompletion) => void>();
let installedIpc: IpcRendererLike | null = null;

/**
 * Subscribes to ffmpeg events. The underlying IPC listeners are installed once
 * per bridge and fan out to the current subscribers, so leaving and opening the
 * FRAnime page again never stacks duplicate Tauri listeners.
 */
export function SubscribeFfmpegEvents(onProgress: (progress: FfmpegProgress) => void, onCompleted: (completion: FfmpegCompletion) => void): () => void {
    const ipc = GetIpc();
    if (!ipc?.on) {
        return () => undefined;
    }
    if (installedIpc !== ipc) {
        installedIpc = ipc;
        ipc.on(FfmpegChannels.Web.Progress, (_event, payload) => {
            if (!payload) {
                return;
            }
            for (const listener of [ ...progressListeners ]) {
                listener(payload as FfmpegProgress);
            }
        });
        ipc.on(FfmpegChannels.Web.Completed, (_event, payload) => {
            if (!payload) {
                return;
            }
            for (const listener of [ ...completionListeners ]) {
                listener(payload as FfmpegCompletion);
            }
        });
    }
    progressListeners.add(onProgress);
    completionListeners.add(onCompleted);
    return () => {
        progressListeners.delete(onProgress);
        completionListeners.delete(onCompleted);
    };
}
