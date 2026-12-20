import { afterEach, describe, expect, it } from 'vitest';
import { CancelFfmpegDownload, CheckFfmpeg, HasFfmpegBridge, StartFfmpegDownload, SubscribeFfmpegEvents } from './Ffmpeg';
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
