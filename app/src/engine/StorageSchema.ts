/**
 * Single source of truth for the IndexedDB schema of the application's local
 * storage. The web storage controller and the Electron origin migration both
 * use these definitions so a future schema version cannot make the migration
 * open an outdated database.
 */

/** IndexedDB database name used for persistent application data. */
export const StorageDatabaseName = 'HakuNeko';

/** Object stores in version-upgrade order (each version adds one store). */
export const StorageSchemaStores = [ 'Settings', 'Bookmarks', 'MediaLists', 'TemporaryData', 'Itemflags' ] as const;

/** Object stores holding persistent user data (excludes transient TemporaryData). */
export const StoragePersistentStores: readonly string[] = StorageSchemaStores.filter(name => name !== 'TemporaryData');

/** Current IndexedDB version, equal to the number of schema upgrades. */
export const StorageDatabaseVersion = StorageSchemaStores.length;
