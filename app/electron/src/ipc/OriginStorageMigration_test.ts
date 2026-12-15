import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageDatabaseName, StorageDatabaseVersion, StoragePersistentStores, StorageSchemaStores } from '../../../src/engine/StorageSchema';
import {
    ApplyPlanFunction,
    BuildCombinedMigrationPlan,
    BuildMigrationPlan,
    CollectOriginScript,
    HasMigrationMarker,
    LegacyOrigins,
    MigrateLegacyOriginStorage,
    ParseCollectedOriginData,
    ReadMigrationMarker,
    ResolveLegacyOrigins,
    WriteMigrationMarkerEntry,
    type CollectedOriginData,
} from './OriginStorageMigration';

const electron = vi.hoisted(() => ({
    getPath: vi.fn(),
    protocolHandle: vi.fn(),
    protocolUnhandle: vi.fn(),
    windowConstructor: vi.fn(),
    loadURL: vi.fn(),
    executeJavaScript: vi.fn(),
    destroy: vi.fn(),
}));

vi.mock('electron', () => ({
    app: { getPath: electron.getPath },
    BrowserWindow: class {
        public readonly webContents = { executeJavaScript: electron.executeJavaScript };
        public readonly loadURL = electron.loadURL;
        public readonly destroy = electron.destroy;
        constructor(options: unknown) {
            electron.windowConstructor(options);
        }
        public isDestroyed() { return false; }
    },
    session: {
        defaultSession: {
            protocol: {
                handle: electron.protocolHandle,
                unhandle: electron.protocolUnhandle,
            },
        },
    },
}));

const TestTempRoot = path.resolve(import.meta.dirname, '../../../../.tmp');
const createdDirectories: string[] = [];

async function CreateTempDirectory(): Promise<string> {
    await fs.mkdir(TestTempRoot, { recursive: true });
    const directory = await fs.mkdtemp(path.join(TestTempRoot, 'origin-migration-test-'));
    createdDirectories.push(directory);
    return directory;
}

function EmptyOrigin(overrides: Partial<CollectedOriginData> = {}): CollectedOriginData {
    return {
        databaseFound: false,
        stores: [],
        localStorage: {},
        omittedHandles: [],
        ...overrides,
    };
}

type FakeRequest = {
    result: unknown;
    error: unknown;
    onsuccess: (() => void) | null;
    onerror: (() => void) | null;
};

function CreateFakeBrowserStorage(initial: Record<string, Array<[ string, unknown ]>>) {
    const objectStores = new Map<string, Map<string | number, unknown>>();
    for (const [ name, entries ] of Object.entries(initial)) {
        objectStores.set(name, new Map(entries));
    }
    const createRequest = (): FakeRequest => ({ result: undefined, error: null, onsuccess: null, onerror: null });
    const database = {
        objectStoreNames: { contains: (name: string) => objectStores.has(name) },
        createObjectStore: (name: string) => {
            objectStores.set(name, new Map());
            return {};
        },
        close: () => undefined,
        transaction: (name: string) => {
            const records = objectStores.get(name) ?? new Map<string | number, unknown>();
            const tx = {
                oncomplete: null as (() => void) | null,
                onerror: null as (() => void) | null,
                onabort: null as (() => void) | null,
                error: null as unknown,
                objectStore: () => ({
                    get: (key: string | number) => {
                        const request = createRequest();
                        queueMicrotask(() => {
                            request.result = records.get(key);
                            request.onsuccess?.();
                        });
                        return request;
                    },
                    put: (value: unknown, key: string | number) => {
                        const request = createRequest();
                        queueMicrotask(() => {
                            records.set(key, value);
                            request.onsuccess?.();
                        });
                        return request;
                    },
                }),
            };
            setTimeout(() => tx.oncomplete?.(), 20);
            return tx;
        },
    };
    const indexedDB = {
        open: () => {
            const request = {
                result: database,
                onupgradeneeded: null as (() => void) | null,
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null,
            };
            setTimeout(() => {
                if (!objectStores.has('Settings')) {
                    request.onupgradeneeded?.();
                }
                request.onsuccess?.();
            }, 0);
            return request;
        },
    };
    const storage = new Map<string, string>();
    const localStorage = {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value); },
    };
    return {
        indexedDB,
        localStorage,
        records: (name: string) => objectStores.get(name) ?? new Map<string | number, unknown>(),
    };
}

afterEach(async () => {
    vi.clearAllMocks();
    for (const directory of createdDirectories.splice(0)) {
        await fs.rm(directory, { recursive: true, force: true });
    }
});

describe('OriginStorageMigration', () => {

    describe('ResolveLegacyOrigins', () => {

        it('Should order the legacy origins newest first for a local HTTP target origin', () => {
            expect(ResolveLegacyOrigins('http://127.0.0.1:64211')).toEqual([ 'http://127.0.0.1:39876', 'http://127.0.0.1:64210' ]);
            expect(ResolveLegacyOrigins('http://127.0.0.1:64212')).toEqual(LegacyOrigins);
            expect(ResolveLegacyOrigins('http://127.0.0.1:64210')).toEqual([ 'http://127.0.0.1:39876' ]);
        });

        it('Should skip non-local origins and invalid URLs', () => {
            expect(ResolveLegacyOrigins('https://localhost:3000')).toEqual([]);
            expect(ResolveLegacyOrigins('https://app.hakuneko.download')).toEqual([]);
            expect(ResolveLegacyOrigins('not a url')).toEqual([]);
        });
    });

    describe('ParseCollectedOriginData', () => {

        it('Should parse a JSON payload and keep persistent records', () => {
            const payload = ParseCollectedOriginData(JSON.stringify({
                databaseFound: true,
                stores: [ { name: 'Bookmarks', records: [ { key: 'site :: manga', value: { Title: 'Manga' } } ] } ],
                localStorage: { 'reading-position': '{"chapter":1}' },
                omittedHandles: [ 'Settings.*.media-directory' ],
            }));
            expect(payload.databaseFound).toBe(true);
            expect(payload.stores).toHaveLength(1);
            expect(payload.stores[0].records[0].key).toBe('site :: manga');
            expect(payload.localStorage['reading-position']).toBe('{"chapter":1}');
            expect(payload.omittedHandles).toEqual([ 'Settings.*.media-directory' ]);
        });

        it('Should reject a collector error', () => {
            expect(() => ParseCollectedOriginData(JSON.stringify({ databaseFound: true, stores: [], localStorage: {}, omittedHandles: [], error: 'boom' }))).toThrow('boom');
        });
    });

    describe('BuildMigrationPlan', () => {

        it('Should copy every persistent record and localStorage entry into an empty origin', () => {
            const legacy = EmptyOrigin({
                databaseFound: true,
                stores: [
                    { name: 'Settings', records: [ { key: '*', value: { language: 'fr_FR', frontend: 'classic' } } ] },
                    { name: 'Bookmarks', records: [ { key: 'site :: one', value: { Title: 'One' } }, { key: 'site :: two', value: { Title: 'Two' } } ] },
                    { name: 'MediaLists', records: [ { key: 'site', value: [ { Title: 'Item' } ] } ] },
                    { name: 'Itemflags', records: [ { key: 'site :: one', value: [ { IdentifierHash: 'a' } ] } ] },
                    { name: 'TemporaryData', records: [ { key: 'tmp', value: 'transient' } ] },
                ],
                localStorage: { HideSplashScreen: 'true', 'reading-position': '{"chapter-1":{"imageIndex":3}}' },
            });
            const plan = BuildMigrationPlan(legacy, EmptyOrigin());
            expect(plan.stores.find(store => store.name === 'Settings')?.records).toHaveLength(1);
            expect(plan.stores.find(store => store.name === 'Bookmarks')?.records).toHaveLength(2);
            expect(plan.stores.find(store => store.name === 'MediaLists')?.records).toHaveLength(1);
            expect(plan.stores.find(store => store.name === 'Itemflags')?.records).toHaveLength(1);
            expect(plan.stores.find(store => store.name === 'TemporaryData')).toBeUndefined();
            expect(plan.localStorage).toEqual({ HideSplashScreen: 'true', 'reading-position': '{"chapter-1":{"imageIndex":3}}' });
        });

        it('Should preserve newer destination records and add only missing legacy bookmarks', () => {
            const legacy = EmptyOrigin({
                databaseFound: true,
                stores: [ { name: 'Bookmarks', records: [ { key: 'site :: old', value: { Title: 'Old' } }, { key: 'site :: shared', value: { Title: 'Old shared' } } ] } ],
            });
            const destination = EmptyOrigin({
                databaseFound: true,
                stores: [ { name: 'Bookmarks', records: [ { key: 'site :: shared', value: { Title: 'New shared' } }, { key: 'site :: new', value: { Title: 'New' } } ] } ],
            });
            const plan = BuildMigrationPlan(legacy, destination);
            const bookmarks = plan.stores.find(store => store.name === 'Bookmarks');
            expect(bookmarks?.records).toEqual([ { key: 'site :: old', value: { Title: 'Old' } } ]);
        });

        it('Should plan a merge for settings scopes already present on the destination', () => {
            const legacy = EmptyOrigin({
                databaseFound: true,
                stores: [
                    {
                        name: 'Settings',
                        records: [
                            { key: '*', value: { language: 'fr_FR', frontend: 'classic' } },
                            { key: 'plugin', value: { quality: 'high' } },
                        ],
                    },
                ],
            });
            const destination = EmptyOrigin({
                databaseFound: true,
                stores: [
                    {
                        name: 'Settings',
                        records: [
                            { key: '*', value: { language: 'en_US' } },
                        ],
                    },
                ],
            });
            const plan = BuildMigrationPlan(legacy, destination);
            const settings = plan.stores.find(store => store.name === 'Settings');
            expect(settings?.records).toEqual([
                { key: '*', value: { language: 'fr_FR', frontend: 'classic' }, merge: true },
                { key: 'plugin', value: { quality: 'high' } },
            ]);
        });

        it('Should merge reading positions and keep destination priority for other localStorage keys', () => {
            const legacy = EmptyOrigin({
                databaseFound: true,
                localStorage: {
                    'reading-position': '{"old-chapter":{"imageIndex":2},"shared":{"imageIndex":1}}',
                    HideSplashScreen: 'false',
                },
            });
            const destination = EmptyOrigin({
                databaseFound: true,
                localStorage: {
                    'reading-position': '{"new-chapter":{"imageIndex":4},"shared":{"imageIndex":9}}',
                    HideSplashScreen: 'true',
                },
            });
            const plan = BuildMigrationPlan(legacy, destination);
            expect(JSON.parse(plan.localStorage['reading-position'])).toEqual({
                'new-chapter': { imageIndex: 4 },
                'shared': { imageIndex: 9 },
                'old-chapter': { imageIndex: 2 },
            });
            expect(plan.localStorage.HideSplashScreen).toBeUndefined();
        });

        it('Should keep omitted download handles for logging', () => {
            const legacy = EmptyOrigin({ databaseFound: true, omittedHandles: [ 'Settings.*.media-directory' ] });
            const plan = BuildMigrationPlan(legacy, EmptyOrigin());
            expect(plan.omittedHandles).toEqual([ 'Settings.*.media-directory' ]);
        });

        it('Should keep destination priority and prefer the newest legacy source over older ones', () => {
            const newer = EmptyOrigin({
                databaseFound: true,
                stores: [
                    {
                        name: 'Bookmarks',
                        records: [
                            { key: 'site :: shared', value: { Title: 'From 39876' } },
                            { key: 'site :: newer', value: { Title: 'Newer' } },
                        ],
                    },
                    { name: 'Settings', records: [ { key: '*', value: { language: 'fr_FR', frontend: 'fluent' } } ] },
                ],
                localStorage: { 'reading-position': '{"newer":1,"shared":1}', theme: 'dark' },
            });
            const older = EmptyOrigin({
                databaseFound: true,
                stores: [
                    {
                        name: 'Bookmarks',
                        records: [
                            { key: 'site :: shared', value: { Title: 'From 64210' } },
                            { key: 'site :: newer', value: { Title: 'Older newer' } },
                            { key: 'site :: older', value: { Title: 'Older' } },
                        ],
                    },
                    { name: 'Settings', records: [ { key: '*', value: { language: 'de_DE', frontend: 'classic', quality: 'high' } } ] },
                ],
                localStorage: { 'reading-position': '{"older":3,"shared":0}', theme: 'light', 'legacy-only': 'yes' },
            });
            const destination = EmptyOrigin({
                databaseFound: true,
                stores: [
                    { name: 'Bookmarks', records: [ { key: 'site :: shared', value: { Title: 'Destination' } } ] },
                    { name: 'Settings', records: [ { key: '*', value: { language: 'en_US' } } ] },
                ],
                localStorage: { 'reading-position': '{"shared":9}', theme: 'blue' },
            });
            const plan = BuildCombinedMigrationPlan([ newer, older ], destination);
            const bookmarks = plan.stores.filter(store => store.name === 'Bookmarks').flatMap(store => store.records);
            expect(bookmarks).toEqual([
                { key: 'site :: newer', value: { Title: 'Newer' } },
                { key: 'site :: older', value: { Title: 'Older' } },
            ]);
            const settings = plan.stores.filter(store => store.name === 'Settings').flatMap(store => store.records);
            expect(settings).toHaveLength(2);
            expect(settings.every(record => record.merge === true)).toBe(true);
            expect(settings.map(record => record.key)).toEqual([ '*', '*' ]);
            expect(JSON.parse(plan.localStorage['reading-position'])).toEqual({ shared: 9, newer: 1, older: 3 });
            expect(plan.localStorage.theme).toBeUndefined();
            expect(plan.localStorage['legacy-only']).toBe('yes');
        });
    });

    describe('Embedded origin scripts and shared schema', () => {

        it('Should use the shared schema and keep both browser scripts syntactically valid', () => {
            expect(StorageDatabaseVersion).toBe(StorageSchemaStores.length);
            expect(StoragePersistentStores).toEqual([ 'Settings', 'Bookmarks', 'MediaLists', 'Itemflags' ]);
            expect(() => new Function(`return (${CollectOriginScript})`)).not.toThrow();
            expect(() => new Function(`return (${ApplyPlanFunction})`)).not.toThrow();
            expect(CollectOriginScript).toContain(JSON.stringify(StorageDatabaseName));
            expect(CollectOriginScript).toContain(JSON.stringify(StoragePersistentStores));
            expect(ApplyPlanFunction).toContain(JSON.stringify(StorageDatabaseName));
            expect(ApplyPlanFunction).toContain(String(StorageDatabaseVersion));
            expect(ApplyPlanFunction).toContain(JSON.stringify(StorageSchemaStores));
        });

        it('Should merge a settings scope in place without dropping the destination download handle', async () => {
            const handle = { name: 'Downloads', kind: 'directory' };
            const fake = CreateFakeBrowserStorage({
                Settings: [ [ '*', { language: 'en_US', 'media-directory': handle } ] ],
                Bookmarks: [],
                MediaLists: [],
                TemporaryData: [],
                Itemflags: [],
            });
            const globals = globalThis as unknown as { indexedDB: unknown; localStorage: unknown };
            const previousIndexedDB = globals.indexedDB;
            const previousLocalStorage = globals.localStorage;
            try {
                globals.indexedDB = fake.indexedDB;
                globals.localStorage = fake.localStorage;
                const apply = new Function(`return (${ApplyPlanFunction})`)() as (planJson: string) => Promise<string>;
                const result = JSON.parse(await apply(JSON.stringify({
                    stores: [
                        { name: 'Settings', records: [ { key: '*', value: { language: 'fr_FR', frontend: 'classic' }, merge: true } ] },
                    ],
                    localStorage: { HideSplashScreen: 'false' },
                }))) as { stores: Record<string, number>; localStorage: number };
                expect(result.stores.Settings).toBe(1);
                expect(result.localStorage).toBe(1);
                expect(fake.records('Settings').get('*')).toEqual({
                    language: 'en_US',
                    frontend: 'classic',
                    'media-directory': handle,
                });
                expect(fake.localStorage.getItem('HideSplashScreen')).toBe('false');
            } finally {
                globals.indexedDB = previousIndexedDB;
                globals.localStorage = previousLocalStorage;
            }
        });
    });

    describe('Migration marker', () => {

        it('Should record migration per destination origin and preserve other entries', async () => {
            const directory = await CreateTempDirectory();
            const file = path.join(directory, 'origin-storage-migration.json');
            expect(await HasMigrationMarker(file, 'http://127.0.0.1:64211')).toBe(false);

            await WriteMigrationMarkerEntry(file, 'http://127.0.0.1:64211', {
                status: 'migrated',
                migratedAt: '2026-12-15T10:00:00.000Z',
                sources: LegacyOrigins,
                summary: { Bookmarks: 2 },
            });
            await WriteMigrationMarkerEntry(file, 'http://127.0.0.1:64212', {
                status: 'no-legacy-data',
                migratedAt: '2026-12-15T10:05:00.000Z',
                sources: LegacyOrigins,
            });

            expect(await HasMigrationMarker(file, 'http://127.0.0.1:64211')).toBe(true);
            expect(await HasMigrationMarker(file, 'http://127.0.0.1:64212')).toBe(true);
            expect(await HasMigrationMarker(file, 'http://127.0.0.1:64213')).toBe(false);
            const marker = await ReadMigrationMarker(file);
            expect(marker['http://127.0.0.1:64211'].summary?.Bookmarks).toBe(2);
            expect(marker['http://127.0.0.1:64212'].status).toBe('no-legacy-data');
        });

        it('Should recover from a missing or corrupt marker file', async () => {
            const directory = await CreateTempDirectory();
            const file = path.join(directory, 'origin-storage-migration.json');
            await fs.writeFile(file, '{ broken', 'utf-8');
            expect(await ReadMigrationMarker(file)).toEqual({});
            expect(await HasMigrationMarker(file, 'http://127.0.0.1:64211')).toBe(false);
        });
    });

    describe('Failure handling', () => {

        it('Should log a migration failure in diagnostics.log and never throw', async () => {
            const directory = await CreateTempDirectory();
            electron.getPath.mockReturnValue(directory);
            electron.protocolHandle.mockResolvedValue(undefined);
            electron.protocolUnhandle.mockResolvedValue(undefined);
            electron.windowConstructor.mockImplementationOnce(() => {
                throw new Error('window creation failed');
            });

            await expect(MigrateLegacyOriginStorage('http://127.0.0.1:64211')).resolves.toBeUndefined();

            const log = await fs.readFile(path.join(directory, 'diagnostics.log'), 'utf-8');
            expect(log).toContain('origin migration failed');
            expect(log).toContain('window creation failed');
            expect(electron.protocolUnhandle).toHaveBeenCalledWith('http');
        });
    });
});
