import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, session } from 'electron';
import { StorageDatabaseName, StorageDatabaseVersion, StoragePersistentStores, StorageSchemaStores } from '../../../src/engine/StorageSchema';

/** Origins used by ChainsmokerNeko before 3.0.53, ordered newest first. */
export const LegacyOrigins = [
    'http://127.0.0.1:39876', // 3.0.52
    'http://127.0.0.1:64210', // up to 3.0.51
];

/** File in `userData` that records which destination origins were already migrated. */
export const MigrationMarkerFileName = 'origin-storage-migration.json';

const MigrationTimeout = 15_000;

export type IdbRecord = {
    key: string | number;
    value: unknown;
};

export type CollectedStore = {
    name: string;
    records: IdbRecord[];
};

export type CollectedOriginData = {
    databaseFound: boolean;
    stores: CollectedStore[];
    localStorage: Record<string, string>;
    omittedHandles: string[];
    error?: string;
};

export type MigrationRecord = IdbRecord & {
    /** Merge this record with the existing destination object instead of replacing it. */
    merge?: boolean;
};

export type MigrationStorePlan = {
    name: string;
    records: MigrationRecord[];
};

export type MigrationPlan = {
    stores: MigrationStorePlan[];
    localStorage: Record<string, string>;
    omittedHandles: string[];
};

export type MigrationMarkerEntry = {
    status: 'migrated' | 'no-legacy-data';
    migratedAt: string;
    sources: string[];
    summary?: Record<string, number>;
};

export type MigrationMarker = Record<string, MigrationMarkerEntry>;

export type OriginMigrationResult = {
    status: 'migrated' | 'no-legacy-data';
    sources: string[];
    target: string;
    summary: Record<string, number>;
    omittedHandles: string[];
};

function HasOwn(target: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(target, key);
}

function IsPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function RecordKey(key: string | number): string {
    return `${typeof key}:${String(key)}`;
}

function IsPersistentStore(name: string): boolean {
    return StoragePersistentStores.includes(name);
}

/**
 * Returns the legacy origins to migrate when the target is another local origin
 * used by the desktop app. Non-local targets (for example a development server)
 * and the target origin itself are left untouched.
 */
export function ResolveLegacyOrigins(targetOrigin: string): string[] {
    let target: URL;
    try {
        target = new URL(targetOrigin);
    } catch {
        return [];
    }
    if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') {
        return [];
    }
    return LegacyOrigins.filter(origin => origin !== target.origin);
}

export function ParseCollectedOriginData(raw: unknown): CollectedOriginData {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
    if (!IsPlainObject(parsed)) {
        throw new Error('invalid origin storage payload');
    }
    if (typeof parsed.error === 'string' && parsed.error.length > 0) {
        throw new Error(parsed.error);
    }
    const stores: CollectedStore[] = [];
    if (Array.isArray(parsed.stores)) {
        for (const store of parsed.stores) {
            if (!IsPlainObject(store) || typeof store.name !== 'string' || !Array.isArray(store.records)) {
                continue;
            }
            const records: IdbRecord[] = [];
            for (const record of store.records) {
                if (!IsPlainObject(record)) continue;
                if (typeof record.key !== 'string' && typeof record.key !== 'number') continue;
                records.push({ key: record.key, value: record.value });
            }
            stores.push({ name: store.name, records });
        }
    }
    const localStorage: Record<string, string> = {};
    if (IsPlainObject(parsed.localStorage)) {
        for (const [ key, value ] of Object.entries(parsed.localStorage)) {
            if (typeof value === 'string') {
                localStorage[key] = value;
            }
        }
    }
    const omittedHandles = Array.isArray(parsed.omittedHandles)
        ? parsed.omittedHandles.filter((entry): entry is string => typeof entry === 'string')
        : [];
    return {
        databaseFound: parsed.databaseFound === true,
        stores,
        localStorage,
        omittedHandles,
    };
}

/**
 * Builds the records to write into the new origin. Existing data on the new
 * origin always wins, and old records missing from the new origin are added.
 * Settings are stored once per scope, so scopes already present are merged key
 * by key; the saved download directory handle cannot cross origins and is
 * therefore omitted by the collector.
 */
export function BuildMigrationPlan(legacy: CollectedOriginData, destination: CollectedOriginData): MigrationPlan {
    const destinationStores = new Map<string, Map<string, IdbRecord>>();
    for (const store of destination.stores) {
        if (!IsPersistentStore(store.name)) continue;
        destinationStores.set(store.name, new Map(store.records.map(record => [ RecordKey(record.key), record ])));
    }

    const stores: MigrationStorePlan[] = [];
    for (const legacyStore of legacy.stores) {
        if (!IsPersistentStore(legacyStore.name)) continue;
        const existing = destinationStores.get(legacyStore.name) ?? new Map<string, IdbRecord>();
        if (legacyStore.name === 'Settings') {
            const records: MigrationRecord[] = [];
            for (const record of legacyStore.records) {
                const current = existing.get(RecordKey(record.key));
                if (!current) {
                    records.push({ key: record.key, value: record.value });
                    continue;
                }
                if (IsPlainObject(record.value) && IsPlainObject(current.value)) {
                    const missing = Object.keys(record.value).filter(key => !HasOwn(current.value as Record<string, unknown>, key));
                    if (missing.length > 0) {
                        // Let the apply script read the real destination record so its
                        // FileSystemDirectoryHandle (media-directory) is preserved.
                        records.push({ key: current.key, value: record.value, merge: true });
                    }
                }
            }
            if (records.length > 0) {
                stores.push({ name: legacyStore.name, records });
            }
            continue;
        }
        const records = legacyStore.records.filter(record => !existing.has(RecordKey(record.key)));
        if (records.length > 0) {
            stores.push({ name: legacyStore.name, records });
        }
    }

    const localStorage: Record<string, string> = {};
    for (const [ key, value ] of Object.entries(legacy.localStorage)) {
        if (!HasOwn(destination.localStorage, key)) {
            localStorage[key] = value;
            continue;
        }
        if (key === 'reading-position') {
            try {
                const legacyPositions = JSON.parse(value) as unknown;
                const currentPositions = JSON.parse(destination.localStorage[key]) as unknown;
                if (IsPlainObject(legacyPositions) && IsPlainObject(currentPositions)) {
                    const missing = Object.keys(legacyPositions).filter(entry => !HasOwn(currentPositions, entry));
                    if (missing.length > 0) {
                        const merged: Record<string, unknown> = { ...currentPositions };
                        for (const entry of missing) {
                            merged[entry] = legacyPositions[entry];
                        }
                        localStorage[key] = JSON.stringify(merged);
                    }
                }
            } catch {
                // Keep the newer destination value when either entry is malformed.
            }
        }
    }

    return { stores, localStorage, omittedHandles: [ ...legacy.omittedHandles ] };
}

/**
 * Replays a migration plan over collected destination data so the next legacy
 * source is planned against the state produced by the previous ones.
 */
function ApplyPlanToCollected(destination: CollectedOriginData, plan: MigrationPlan): CollectedOriginData {
    const storeMap = new Map<string, Map<string | number, IdbRecord>>();
    for (const store of destination.stores) {
        storeMap.set(store.name, new Map(store.records.map(record => [ record.key, record ])));
    }
    for (const storePlan of plan.stores) {
        let records = storeMap.get(storePlan.name);
        if (!records) {
            records = new Map();
            storeMap.set(storePlan.name, records);
        }
        for (const record of storePlan.records) {
            const existing = records.get(record.key);
            if (record.merge && existing && IsPlainObject(existing.value) && IsPlainObject(record.value)) {
                records.set(record.key, { key: record.key, value: { ...record.value, ...existing.value } });
            } else {
                records.set(record.key, { key: record.key, value: record.value });
            }
        }
    }
    return {
        databaseFound: destination.databaseFound || plan.stores.length > 0 || Object.keys(plan.localStorage).length > 0,
        stores: [ ...storeMap.entries() ].map(([ name, records ]) => ({ name, records: [ ...records.values() ] })),
        localStorage: { ...destination.localStorage, ...plan.localStorage },
        omittedHandles: [ ...destination.omittedHandles ],
    };
}

/**
 * Plans the migration from several legacy origins ordered newest first. The
 * destination always wins; when a record is missing from the destination, the
 * newest legacy origin that contains it wins over older ones.
 */
export function BuildCombinedMigrationPlan(legacySources: CollectedOriginData[], destination: CollectedOriginData): MigrationPlan {
    let current = destination;
    const combined: MigrationPlan = { stores: [], localStorage: {}, omittedHandles: [] };
    for (const legacy of legacySources) {
        const plan = BuildMigrationPlan(legacy, current);
        combined.stores.push(...plan.stores);
        Object.assign(combined.localStorage, plan.localStorage);
        combined.omittedHandles.push(...plan.omittedHandles);
        current = ApplyPlanToCollected(current, plan);
    }
    combined.omittedHandles = [ ...new Set(combined.omittedHandles) ];
    return combined;
}

export async function ReadMigrationMarker(file: string): Promise<MigrationMarker> {
    try {
        const parsed = JSON.parse(await fs.readFile(file, 'utf-8')) as unknown;
        return IsPlainObject(parsed) ? parsed as MigrationMarker : {};
    } catch {
        return {};
    }
}

export async function HasMigrationMarker(file: string, targetOrigin: string): Promise<boolean> {
    const marker = await ReadMigrationMarker(file);
    return HasOwn(marker, targetOrigin) && Boolean(marker[targetOrigin]);
}

export async function WriteMigrationMarkerEntry(file: string, targetOrigin: string, entry: MigrationMarkerEntry): Promise<void> {
    const marker = await ReadMigrationMarker(file);
    marker[targetOrigin] = entry;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(marker, null, 2), 'utf-8');
    await fs.rename(temporary, file);
}

export const CollectOriginScript = `(async () => {
    const databaseName = ${JSON.stringify(StorageDatabaseName)};
    const persistentStores = ${JSON.stringify(StoragePersistentStores)};
    const result = { databaseFound: false, stores: [], localStorage: {}, omittedHandles: [] };
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key !== null) result.localStorage[key] = localStorage.getItem(key);
        }
    } catch (error) { /* ignore unreadable localStorage */ }
    const request = req => new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    const isHandle = value => {
        if (!value || typeof value !== 'object') return false;
        if (typeof FileSystemHandle !== 'undefined' && value instanceof FileSystemHandle) return true;
        return typeof value.queryPermission === 'function' && typeof value.kind === 'string';
    };
    const sanitize = (value, path) => {
        if (value === null) return null;
        const type = typeof value;
        if (type === 'string' || type === 'number' || type === 'boolean') return value;
        if (type !== 'object') return undefined;
        if (isHandle(value)) { result.omittedHandles.push(path); return undefined; }
        if (typeof Blob !== 'undefined' && value instanceof Blob) { result.omittedHandles.push(path); return undefined; }
        if (Array.isArray(value)) {
            const items = [];
            for (let i = 0; i < value.length; i++) {
                const item = sanitize(value[i], path + '[' + i + ']');
                items.push(item === undefined ? null : item);
            }
            return items;
        }
        if (value instanceof Date) return value.toISOString();
        const copy = {};
        for (const key of Object.keys(value)) {
            const item = sanitize(value[key], path ? path + '.' + key : key);
            if (item !== undefined) copy[key] = item;
        }
        return copy;
    };
    try {
        const databases = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
        const found = databases.some(db => db && db.name === databaseName);
        if (!found) return JSON.stringify(result);
        result.databaseFound = true;
        const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open(databaseName);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        for (const storeName of persistentStores) {
            if (!db.objectStoreNames.contains(storeName)) continue;
            const tx = db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const keys = await request(store.getAllKeys());
            const values = await request(store.getAll());
            const records = [];
            for (let i = 0; i < keys.length; i++) {
                const key = sanitize(keys[i], storeName + '.<key>');
                if (key === undefined) continue;
                const value = sanitize(values[i], storeName + '.' + String(keys[i]));
                if (value === undefined) continue;
                records.push({ key, value });
            }
            result.stores.push({ name: storeName, records });
        }
        db.close();
    } catch (error) {
        result.error = String(error && error.message || error);
    }
    return JSON.stringify(result);
})()`;

export const ApplyPlanFunction = `async (planJson) => {
    const plan = JSON.parse(planJson);
    const result = { stores: {}, localStorage: 0 };
    const databaseName = ${JSON.stringify(StorageDatabaseName)};
    const databaseVersion = ${StorageDatabaseVersion};
    const schemaStores = ${JSON.stringify(StorageSchemaStores)};
    const openRequest = indexedDB.open(databaseName, databaseVersion);
    openRequest.onupgradeneeded = () => {
        const db = openRequest.result;
        for (const name of schemaStores) {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
    };
    const db = await new Promise((resolve, reject) => {
        openRequest.onsuccess = () => resolve(openRequest.result);
        openRequest.onerror = () => reject(openRequest.error);
    });
    try {
        for (const storePlan of plan.stores || []) {
            if (!storePlan.records || storePlan.records.length === 0) continue;
            const tx = db.transaction(storePlan.name, 'readwrite');
            const store = tx.objectStore(storePlan.name);
            for (const record of storePlan.records) {
                if (record.merge) {
                    const getRequest = store.get(record.key);
                    getRequest.onsuccess = () => {
                        const current = getRequest.result;
                        const value = current && typeof current === 'object' && !Array.isArray(current)
                            ? { ...record.value, ...current }
                            : record.value;
                        store.put(value, record.key);
                    };
                } else {
                    store.put(record.value, record.key);
                }
            }
            await new Promise((resolve, reject) => {
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error);
            });
            result.stores[storePlan.name] = (result.stores[storePlan.name] || 0) + storePlan.records.length;
        }
    } finally {
        db.close();
    }
    for (const [ key, value ] of Object.entries(plan.localStorage || {})) {
        localStorage.setItem(key, value);
        result.localStorage++;
    }
    return JSON.stringify(result);
}`;

function InlineOriginPage(): Response {
    return new Response('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>', {
        status: 200,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
        },
    });
}

function WithTimeout<T>(promise: Promise<T>, milliseconds: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${label} timed out after ${milliseconds}ms`)), milliseconds);
        promise.then(
            value => {
                clearTimeout(timer);
                resolve(value);
            },
            error => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });
}

/**
 * Copies persistent application data from the previous local origins
 * (`http://127.0.0.1:64210` and `http://127.0.0.1:39876`) to the new local origin
 * before the application loads.
 *
 * Chromium scopes IndexedDB and localStorage by origin (including the port), so
 * changing the port hides the previous data. The migration uses temporary hidden
 * windows at every origin, served in memory by an HTTP protocol handler: old
 * origins can be read even when their ports are already occupied by another
 * program. Existing data on the new origin is preserved; when a record is missing
 * there, the newest legacy origin that contains it wins. Any failure is logged
 * and never blocks startup.
 */
export async function MigrateLegacyOriginStorage(targetOrigin: string): Promise<OriginMigrationResult | undefined> {
    const sources = ResolveLegacyOrigins(targetOrigin);
    if (sources.length === 0) return undefined;
    const target = new URL(targetOrigin).origin;
    const sourceLabel = sources.join(', ');
    const userDataDir = app.getPath('userData');
    const markerFile = path.join(userDataDir, MigrationMarkerFileName);
    if (await HasMigrationMarker(markerFile, target)) return undefined;

    const targetUrl = new URL('/', target).href;
    let handlerInstalled = false;
    let win: BrowserWindow | undefined;
    try {
        const defaultSession = session.defaultSession;
        await defaultSession.protocol.handle('http', request => {
            const url = new URL(request.url);
            if (url.origin === target || sources.includes(url.origin)) {
                return InlineOriginPage();
            }
            return new Response('Not found', { status: 404 });
        });
        handlerInstalled = true;
        win = new BrowserWindow({
            show: false,
            width: 1,
            height: 1,
            webPreferences: {
                sandbox: false,
                contextIsolation: true,
                nodeIntegration: false,
            },
        });
        const collected: { origin: string; data: CollectedOriginData }[] = [];
        for (const source of sources) {
            await WithTimeout(win.loadURL(new URL('/', source).href), MigrationTimeout, `load legacy origin ${source}`);
            const data = ParseCollectedOriginData(await WithTimeout(win.webContents.executeJavaScript(CollectOriginScript, true), MigrationTimeout, `collect legacy origin ${source}`));
            if (data.databaseFound || Object.keys(data.localStorage).length > 0) {
                collected.push({ origin: source, data });
            }
        }
        if (collected.length === 0) {
            await WriteMigrationMarkerEntry(markerFile, target, {
                status: 'no-legacy-data',
                migratedAt: new Date().toISOString(),
                sources,
            });
            console.log(`[OriginMigration] no data at ${sourceLabel} for ${target}`);
            return { status: 'no-legacy-data', sources, target, summary: { localStorage: 0 }, omittedHandles: [] };
        }

        await WithTimeout(win.loadURL(targetUrl), MigrationTimeout, 'load target origin');
        const destination = ParseCollectedOriginData(await WithTimeout(win.webContents.executeJavaScript(CollectOriginScript, true), MigrationTimeout, 'collect target origin'));
        const plan = BuildCombinedMigrationPlan(collected.map(entry => entry.data), destination);
        const planJson = JSON.stringify(plan);
        const applied = JSON.parse(await WithTimeout(win.webContents.executeJavaScript(`(${ApplyPlanFunction})(${JSON.stringify(planJson)})`, true), MigrationTimeout, 'apply origin migration')) as {
            stores: Record<string, number>;
            localStorage: number;
        };
        const summary: Record<string, number> = { ...applied.stores, localStorage: applied.localStorage };
        const migratedSources = collected.map(entry => entry.origin);
        await WriteMigrationMarkerEntry(markerFile, target, {
            status: 'migrated',
            migratedAt: new Date().toISOString(),
            sources: migratedSources,
            summary: { ...summary, omittedHandles: plan.omittedHandles.length },
        });
        const skipped = plan.omittedHandles.length > 0 ? ` (skipped handles: ${plan.omittedHandles.join(', ')})` : '';
        console.log(`[OriginMigration] migrated ${migratedSources.join(', ')} -> ${target}: ${JSON.stringify(summary)}${skipped}`);
        return { status: 'migrated', sources: migratedSources, target, summary, omittedHandles: plan.omittedHandles };
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[OriginMigration] failed to migrate ${sourceLabel} -> ${target}:`, error);
        try {
            await fs.appendFile(path.join(userDataDir, 'diagnostics.log'), `[${new Date().toISOString()}] [startup] origin migration failed: ${sourceLabel} -> ${target}: ${reason}\n`, 'utf-8');
        } catch { /* Diagnostics must never break startup. */ }
        return undefined;
    } finally {
        if (win && !win.isDestroyed()) {
            win.destroy();
        }
        if (handlerInstalled) {
            try {
                await session.defaultSession.protocol.unhandle('http');
            } catch (error) {
                console.warn('[OriginMigration] failed to restore http protocol handler:', error);
            }
        }
    }
}
