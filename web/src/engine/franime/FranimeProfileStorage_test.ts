import { describe, expect, it } from 'vitest';
import { CreateFranimeProfileQueueStorage, LegacyFranimeQueueKey } from './FranimeProfileStorage';
import type { LegacyQueueStorage } from './FranimeProfileStorage';

interface LegacyStorageFixture {
    storage: LegacyQueueStorage;
    get(key: string): string | null;
    set(key: string, value: string): void;
}

function CreateLegacyStorage(): LegacyStorageFixture {
    const values = new Map<string, string>();
    return {
        storage: {
            getItem: key => values.get(key) ?? null,
            setItem: (key, value) => {
                values.set(key, value);
            },
            removeItem: key => {
                values.delete(key);
            }
        },
        get: key => values.get(key) ?? null,
        set: (key, value) => {
            values.set(key, value);
        }
    };
}

describe('FRAnime profile queue storage', () => {

    it('reads and writes the queue through the Rust profile when the bridge is available', async () => {
        const legacy = CreateLegacyStorage();
        legacy.set(LegacyFranimeQueueKey, 'legacy');
        const saved: string[] = [];
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => true,
            loadProfile: async () => '{"version":1,"items":[]}',
            saveProfile: async data => {
                saved.push(data);
            },
            legacyStorage: legacy.storage
        });
        await expect(storage.Load()).resolves.toBe('{"version":1,"items":[]}');
        await storage.Save('{"version":1,"items":[1]}');
        expect(saved).toEqual([ '{"version":1,"items":[1]}' ]);
        expect(legacy.get(LegacyFranimeQueueKey)).toBe('legacy');
    });

    it('migrates a legacy localStorage queue into the profile and removes the legacy entry', async () => {
        const legacy = CreateLegacyStorage();
        const payload = '{"version":1,"items":[{"id":"q-1"}]}';
        legacy.set(LegacyFranimeQueueKey, payload);
        const saved: string[] = [];
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => true,
            loadProfile: async () => null,
            saveProfile: async data => {
                saved.push(data);
            },
            legacyStorage: legacy.storage
        });
        await expect(storage.Load()).resolves.toBe(payload);
        expect(saved).toEqual([ payload ]);
        expect(legacy.get(LegacyFranimeQueueKey)).toBeNull();
    });

    it('keeps the legacy entry and still returns it when migrating fails', async () => {
        const legacy = CreateLegacyStorage();
        const payload = '{"version":1,"items":[]}';
        legacy.set(LegacyFranimeQueueKey, payload);
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => true,
            loadProfile: async () => null,
            saveProfile: async () => {
                throw new Error('disque plein');
            },
            legacyStorage: legacy.storage
        });
        await expect(storage.Load()).resolves.toBe(payload);
        expect(legacy.get(LegacyFranimeQueueKey)).toBe(payload);
    });

    it('falls back to the legacy queue when the profile cannot be read', async () => {
        const legacy = CreateLegacyStorage();
        legacy.set(LegacyFranimeQueueKey, 'legacy');
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => true,
            loadProfile: async () => {
                throw new Error('IPC indisponible');
            },
            saveProfile: async () => undefined,
            legacyStorage: legacy.storage
        });
        await expect(storage.Load()).resolves.toBe('legacy');
    });

    it('returns null when neither the profile nor the legacy storage holds a queue', async () => {
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => true,
            loadProfile: async () => null,
            saveProfile: async () => undefined,
            legacyStorage: CreateLegacyStorage().storage
        });
        await expect(storage.Load()).resolves.toBeNull();
    });

    it('uses the legacy localStorage storage without the Rust bridge', async () => {
        const legacy = CreateLegacyStorage();
        const saved: string[] = [];
        const storage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => false,
            loadProfile: async () => {
                saved.push('unexpected load');
                return 'profile';
            },
            saveProfile: async data => {
                saved.push(data);
            },
            legacyStorage: legacy.storage
        });
        await storage.Save('{"version":1,"items":[]}');
        await expect(storage.Load()).resolves.toBe('{"version":1,"items":[]}');
        expect(saved).toEqual([]);
        expect(legacy.get(LegacyFranimeQueueKey)).toBe('{"version":1,"items":[]}');
    });

    it('tolerates missing or throwing legacy storage', async () => {
        const throwing: LegacyQueueStorage = {
            getItem: () => {
                throw new Error('refus');
            },
            setItem: () => {
                throw new Error('refus');
            },
            removeItem: () => {
                throw new Error('refus');
            }
        };
        const withoutStorage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => false,
            loadProfile: async () => null,
            saveProfile: async () => undefined,
            legacyStorage: null
        });
        await expect(withoutStorage.Load()).resolves.toBeNull();
        await expect(withoutStorage.Save('data')).resolves.toBeUndefined();
        const withThrowingStorage = CreateFranimeProfileQueueStorage({
            bridgeAvailable: () => false,
            loadProfile: async () => null,
            saveProfile: async () => undefined,
            legacyStorage: throwing
        });
        await expect(withThrowingStorage.Load()).resolves.toBeNull();
        await expect(withThrowingStorage.Save('data')).resolves.toBeUndefined();
    });
});
