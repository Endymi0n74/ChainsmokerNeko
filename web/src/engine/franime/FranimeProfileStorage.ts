import type { FranimeQueueStorage } from './FranimeQueue';

export const LegacyFranimeQueueKey = 'chainsmokerneko.franime.queue.v1';

export interface LegacyQueueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export interface FranimeProfileQueueOptions {
    bridgeAvailable: () => boolean;
    loadProfile: () => Promise<string | null>;
    saveProfile: (data: string) => Promise<void>;
    legacyStorage?: LegacyQueueStorage | null;
}

/**
 * FRAnime queue storage backed by the Rust profile (`<profil>/franime-queue.json`), which is
 * not tied to the local port like browser storage. A queue still saved under the legacy
 * localStorage key (older versions, current origin) is moved into the profile on first load
 * and the legacy entry is removed once the profile copy succeeded. Without the Rust bridge
 * (browser development) the legacy localStorage storage is used as before.
 */
export function CreateFranimeProfileQueueStorage(options: FranimeProfileQueueOptions): FranimeQueueStorage {
    const legacy = options.legacyStorage ?? null;
    const readLegacy = (): string | null => {
        try {
            return legacy ? legacy.getItem(LegacyFranimeQueueKey) : null;
        } catch {
            return null;
        }
    };
    const removeLegacy = (): void => {
        try {
            legacy?.removeItem(LegacyFranimeQueueKey);
        } catch {
            // legacy storage unavailable: nothing to clean up
        }
    };
    const saveLegacy = (data: string): void => {
        try {
            legacy?.setItem(LegacyFranimeQueueKey, data);
        } catch {
            // storage unavailable: the queue still works for this session
        }
    };
    return {
        Load: async () => {
            if (!options.bridgeAvailable()) {
                return readLegacy();
            }
            let stored: string | null;
            try {
                stored = await options.loadProfile();
            } catch {
                return readLegacy();
            }
            if (stored !== null) {
                return stored;
            }
            const previous = readLegacy();
            if (previous !== null) {
                try {
                    await options.saveProfile(previous);
                    removeLegacy();
                } catch {
                    // keep the legacy entry for the next start and use it now
                }
                return previous;
            }
            return null;
        },
        Save: async data => {
            if (!options.bridgeAvailable()) {
                saveLegacy(data);
                return;
            }
            await options.saveProfile(data);
        }
    };
}
