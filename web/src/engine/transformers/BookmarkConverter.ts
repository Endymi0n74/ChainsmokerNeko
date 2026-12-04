import { VariantResourceKey as R } from '../../i18n/ILocale';
import { Exception } from '../Error';
import type { BookmarkSerialized } from '../providers/Bookmark';

/**
 * __DO NOT USE!__
 * @remarks Only exported for testing
 */
export const legacyWebsiteIdentifierMap = new Map([
    [ 'allanimesite', 'allmanga' ],
    [ 'azoramanga', 'azoraworld' ],
    [ 'apolltoons', 'mundomanhwa' ],
    [ 'bananascan', 'harmonyscan' ],
    [ 'comicbushi', 'comicgrowl' ],
    [ 'comicwalker', 'kadocomi' ],
    [ 'flamescans-org', 'flamecomics' ],
    [ 'instamanhwa', 'xmanhwa' ],
    // Connector retired by the fork (the site is served by `japscan`): bookmarks saved under
    // this identifier must resolve to the surviving plugin instead of becoming orphans.
    [ 'japscan-secours', 'japscan' ],
    [ 'kissaway', 'klmanga' ],
    [ 'kisscomic', 'readcomicsonline' ],
    [ 'komikav', 'apkomik' ],
    [ 'lovehug', 'welovemanga' ],
    [ 'lyrascans', 'quantumscans' ],
    [ 'mangacross', 'championcross' ],
    [ 'mangamx', 'mangaoni' ],
    [ 'manganel', 'manganato' ],
    [ 'mangaproz', 'mangapro' ],
    [ 'mangaraw', 'mangageko' ],
    [ 'mangatale', 'ikiru' ],
    [ 'neteasecomic', 'bilibilimanhua' ],
    [ 'reaperscansid', 'shinigamiid' ],
    [ 'scanhentaimenu', 'xmanga' ],
    [ 'shonenmagazine-pocket', 'shonenmagazine' ],
    [ 'siyahmelek', 'grimelek' ],
    [ 'suryatoon', 'genztoon' ],
    [ 'sushiscanfr', 'animesama' ],
    [ 'vermanhwas', 'vermanhwa' ],
    [ 'visualikigai', 'ikigaimangas' ],
]);

type BookmarkLegacy = {
    title: {
        connector: string;
        manga: string;
    };
    key: {
        connector: string;
        manga: string;
    };
};

class BookmarkFormatError extends Exception { }

function GetKeys(data: unknown, prefix = ''): string {
    return Object.keys(data ?? {}).map(key => {
        const value = data[key];
        const isObject = typeof value === 'object' && !Array.isArray(value) && value !== null;
        return isObject ? GetKeys(value, key + '.') : prefix + key;
    }).sort().join(', ');
}

function IsSerializedBookmarkFormat(data: unknown): data is BookmarkSerialized {
    return GetKeys(data) === 'Created, Info.EntryID, Info.ProviderID, Media.EntryID, Media.ProviderID, Title, Updated';
}

function IsLegacyBookmarkFormat(data: unknown): data is BookmarkLegacy {
    return GetKeys(data) === 'key.connector, key.manga, title.connector, title.manga';
}

/**
 * Resolves a website identifier to the connector which serves that website today: a renamed
 * legacy identifier (see {@link legacyWebsiteIdentifierMap}) or the identifier of a connector
 * retired by the fork resolves to its replacement, every current identifier stays untouched.
 * @param identifier - The website identifier stored in a bookmark
 */
export function ResolveWebsiteIdentifier(identifier: string): string {
    return legacyWebsiteIdentifierMap.get(identifier) ?? identifier;
}

export function ConvertToSerializedBookmark(data: unknown): BookmarkSerialized {
    if (IsSerializedBookmarkFormat(data)) {
        return data;
    }

    const bookmark: BookmarkSerialized = {
        Created: 0,
        Updated: 0,
        Title: '',
        Media: {
            ProviderID: '',
            EntryID: '',
        },
        Info: {
            ProviderID: null,
            EntryID: null,
        }
    };

    if (IsLegacyBookmarkFormat(data)) {
        bookmark.Media.ProviderID = ResolveWebsiteIdentifier(data.key.connector);
        bookmark.Media.EntryID = data.key.manga;
        bookmark.Title = data.title.manga;
        return bookmark;
    }

    throw new BookmarkFormatError(R.BookmarkPlugin_ConvertToSerializedBookmark_UnsupportedFormatError);
}