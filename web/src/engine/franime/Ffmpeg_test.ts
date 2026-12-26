import { afterEach, describe, expect, it } from 'vitest';
import { CancelFfmpegDownload, CheckFfmpeg, ChooseFfmpegFolder, HasFfmpegBridge, ListFfmpegMedia, LoadFfmpegQueue, OpenFfmpegFolder, SaveFfmpegQueue, StartFfmpegDownload, SubscribeFfmpegEvents } from './Ffmpeg';
import { Ffmpeg as FfmpegChannels } from '../../../../app/src/ipc/Channels';

type Listener = (event: unknown, ...args: unknown[]) => void;

function SetIpc(value: unknown): void {
    (globalThis as unknown as Record<string, unknown>).ipcRenderer = value;
}

afterEach(() => {
    delete (globalThis as unknown as Record<string, unknown>).ipcRenderer;
});

describe('ffmpeg IPC bridge', () => {

    it('detects the absence of the Rust bridge', async () => {
        expect(HasFfmpegBridge()).toBe(false);
        await expect(CheckFfmpeg()).rejects.toMatchObject({ code: 'FFMPEG_UNAVAILABLE' });
        await expect(CancelFfmpegDownload('id')).resolves.toBeUndefined();
        const unsubscribe = SubscribeFfmpegEvents(() => undefined, () => undefined);
        expect(() => unsubscribe()).not.toThrow();
    });

    it('checks ffmpeg status through the IPC channel', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        const status = { available: true, path: 'D:/app/ffmpeg.exe', version: 'ffmpeg version 6.0', downloadDirectory: 'D:/Downloads/ChainsmokerNeko' };
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                return status;
            },
            on: () => undefined
        });
        expect(HasFfmpegBridge()).toBe(true);
        await expect(CheckFfmpeg()).resolves.toEqual(status);
        expect(invocations).toEqual([ { channel: FfmpegChannels.App.Check, args: [] } ]);
    });

    it('starts and cancels downloads with the expected arguments', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                if (channel === FfmpegChannels.App.Download) {
                    return { id: args[0], outputPath: 'D:/Downloads/ChainsmokerNeko/FRAnime/x.mp4' };
                }
                return null;
            },
            on: () => undefined
        });
        const started = await StartFfmpegDownload('fr-1', 'https://cdn/video.mp4', 'FRAnime/Naruto/Saison 1', 'S01E01 - VF - sendvid.mp4');
        expect(started).toEqual({ id: 'fr-1', outputPath: 'D:/Downloads/ChainsmokerNeko/FRAnime/x.mp4' });
        await CancelFfmpegDownload('fr-1');
        expect(invocations).toEqual([
            { channel: FfmpegChannels.App.Download, args: [ 'fr-1', 'https://cdn/video.mp4', 'FRAnime/Naruto/Saison 1', 'S01E01 - VF - sendvid.mp4' ] },
            { channel: FfmpegChannels.App.Cancel, args: [ 'fr-1' ] }
        ]);
    });

    it('wraps IPC errors as FranimeError', async () => {
        SetIpc({
            invoke: async () => {
                throw new Error('ffmpeg introuvable');
            },
            on: () => undefined
        });
        await expect(CheckFfmpeg()).rejects.toMatchObject({ code: 'FFMPEG_UNAVAILABLE', message: 'Statut ffmpeg indisponible : ffmpeg introuvable' });
        await expect(StartFfmpegDownload('fr-1', 'https://cdn/video.mp4', 'FRAnime/x', 'x.mp4')).rejects.toMatchObject({ code: 'FFMPEG_ERROR' });
        await expect(CancelFfmpegDownload('fr-1')).resolves.toBeUndefined();
        await expect(OpenFfmpegFolder('')).rejects.toMatchObject({ code: 'FFMPEG_ERROR' });
    });

    it('opens the download folder through the IPC channel', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                return null;
            },
            on: () => undefined
        });
        await OpenFfmpegFolder('FRAnime/Naruto/Saison 1');
        await OpenFfmpegFolder();
        expect(invocations).toEqual([
            { channel: FfmpegChannels.App.OpenFolder, args: [ 'FRAnime/Naruto/Saison 1' ] },
            { channel: FfmpegChannels.App.OpenFolder, args: [ '' ] }
        ]);
    });

    it('chooses the download folder through the IPC channel', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                return { cancelled: false, downloadDirectory: 'D:/Videos/Anime' };
            },
            on: () => undefined
        });
        await expect(ChooseFfmpegFolder()).resolves.toEqual({ cancelled: false, downloadDirectory: 'D:/Videos/Anime' });
        expect(invocations).toEqual([ { channel: FfmpegChannels.App.ChooseFolder, args: [] } ]);
        SetIpc({
            invoke: async () => ({ cancelled: true }),
            on: () => undefined
        });
        await expect(ChooseFfmpegFolder()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Réponse du choix de dossier invalide.' });
        SetIpc({
            invoke: async () => {
                throw new Error('dialogue indisponible');
            },
            on: () => undefined
        });
        await expect(ChooseFfmpegFolder()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Choix du dossier : dialogue indisponible' });
    });

    it('lists saved videos through the IPC channel', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        const files = [
            { path: 'D:/Videos/FRAnime/Naruto/Saison 1/S01E01.mp4', name: 'S01E01.mp4', size: 1234, folder: 'D:/Videos/FRAnime/Naruto/Saison 1' }
        ];
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                return { files };
            },
            on: () => undefined
        });
        await expect(ListFfmpegMedia()).resolves.toEqual(files);
        expect(invocations).toEqual([ { channel: FfmpegChannels.App.ListMedia, args: [] } ]);
        SetIpc({
            invoke: async () => ({ files: [ { path: 1 } ] }),
            on: () => undefined
        });
        await expect(ListFfmpegMedia()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Réponse de liste des vidéos invalide.' });
        SetIpc({
            invoke: async () => {
                throw new Error('lecture impossible');
            },
            on: () => undefined
        });
        await expect(ListFfmpegMedia()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Liste des vidéos : lecture impossible' });
    });

    it('loads and saves the download queue through the IPC channel', async () => {
        const invocations: { channel: string; args: unknown[] }[] = [];
        const payload = '{"version":1,"items":[]}';
        SetIpc({
            invoke: async (channel: string, ...args: unknown[]) => {
                invocations.push({ channel, args });
                if (channel === FfmpegChannels.App.LoadQueue) {
                    return payload;
                }
                return null;
            },
            on: () => undefined
        });
        await expect(LoadFfmpegQueue()).resolves.toBe(payload);
        await SaveFfmpegQueue(payload);
        expect(invocations).toEqual([
            { channel: FfmpegChannels.App.LoadQueue, args: [] },
            { channel: FfmpegChannels.App.SaveQueue, args: [ payload ] }
        ]);
        SetIpc({
            invoke: async () => null,
            on: () => undefined
        });
        await expect(LoadFfmpegQueue()).resolves.toBeNull();
        SetIpc({
            invoke: async () => 42,
            on: () => undefined
        });
        await expect(LoadFfmpegQueue()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Réponse de file de téléchargement invalide.' });
        SetIpc({
            invoke: async () => {
                throw new Error('disque plein');
            },
            on: () => undefined
        });
        await expect(LoadFfmpegQueue()).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Lecture de la file de téléchargement : disque plein' });
        await expect(SaveFfmpegQueue(payload)).rejects.toMatchObject({ code: 'FFMPEG_ERROR', message: 'Enregistrement de la file de téléchargement : disque plein' });
    });

    it('dispatches progress and completion events until unsubscribed', () => {
        const listeners = new Map<string, Listener>();
        SetIpc({
            invoke: async () => null,
            on: (channel: string, listener: Listener) => {
                listeners.set(channel, listener);
            }
        });
        const progress: unknown[] = [];
        const completions: unknown[] = [];
        const unsubscribe = SubscribeFfmpegEvents(
            event => progress.push(event),
            event => completions.push(event)
        );
        listeners.get(FfmpegChannels.Web.Progress)?.({}, { id: 'fr-1', bytes: 1024, speed: '2x' });
        listeners.get(FfmpegChannels.Web.Completed)?.({}, { id: 'fr-1', ok: true, cancelled: false, outputPath: 'D:/out.mp4' });
        expect(progress).toEqual([ { id: 'fr-1', bytes: 1024, speed: '2x' } ]);
        expect(completions).toEqual([ { id: 'fr-1', ok: true, cancelled: false, outputPath: 'D:/out.mp4' } ]);
        unsubscribe();
        listeners.get(FfmpegChannels.Web.Progress)?.({}, { id: 'fr-1', bytes: 2048 });
        expect(progress).toHaveLength(1);
    });

    it('installs IPC listeners once and removes only the unsubscribed callback', () => {
        const listeners = new Map<string, Listener>();
        let registrations = 0;
        SetIpc({
            invoke: async () => null,
            on: (channel: string, listener: Listener) => {
                registrations++;
                listeners.set(channel, listener);
            }
        });
        const first: unknown[] = [];
        const second: unknown[] = [];
        const unsubscribeFirst = SubscribeFfmpegEvents(event => first.push(event), () => undefined);
        const unsubscribeSecond = SubscribeFfmpegEvents(event => second.push(event), () => undefined);
        expect(registrations).toBe(2);
        listeners.get(FfmpegChannels.Web.Progress)?.({}, { id: 'fr-1', bytes: 1 });
        expect(first).toHaveLength(1);
        expect(second).toHaveLength(1);
        unsubscribeFirst();
        listeners.get(FfmpegChannels.Web.Progress)?.({}, { id: 'fr-1', bytes: 2 });
        expect(first).toHaveLength(1);
        expect(second).toHaveLength(2);
        unsubscribeSecond();
    });
});
