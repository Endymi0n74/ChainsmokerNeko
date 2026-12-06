import { describe, beforeEach, it, expect } from 'vitest';
import { TestFixture } from './FrontendClassic_fixture';

describe('Front-End (Classic)', { concurrent: false, timeout: 60_000 }, () => {

    const fixture = new TestFixture();

    beforeEach(() => fixture.Reset('classic'));

    describe('SmokeTests', async () => {

        it('Should render basic layout', async () => {
            await fixture.WaitForSelectors(5000,
                'div#app > header > a.bx--header__name',
                'div#app > nav.bx--side-nav__navigation',
                'div#app > main#hakunekoapp > div#Media > div#MediaList',
                'div#app > main#hakunekoapp > div#Item > div#ItemList',
                'div#app > main#hakunekoapp > div#Content > main > div#Home',
                'div#app > main#hakunekoapp > div#Bottom div.downloads',
            );
            await fixture.CloseStartupGuide();
        });
    });

    describe('Bookmarks', async () => {

        it('Should bookmark a manga that is not yet bookmarked', async () => {
            await fixture.CloseStartupGuide();
            await fixture.SetWebsiteFilter('Dex');
            await fixture.SelectWebsite('mangadex');
            await fixture.UpdateWebsiteMangaList(7500);
            await fixture.SetMangaFilter('Apple');
            await fixture.BookmarkManga('Apple Collection');
            await fixture.SetWebsiteFilter('Bookmarks');
            await fixture.SelectWebsite('bookmarks');
            await fixture.SetMangaFilter('Apple');
            await fixture.SelectManga('Apple Collection');
        });

        it('Should add a bookmark from the clipboard with Ctrl+V', async () => {
            await fixture.CloseStartupGuide();
            await fixture.BookmarkMangaFromClipboard('https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/', 'Apple Collection');
            await fixture.SetWebsiteFilter('Bookmarks');
            await fixture.SelectWebsite('bookmarks');
            await fixture.SetMangaFilter('Apple');
            await fixture.SelectManga('Apple Collection');
        });

        it('Should update the star and avoid duplicates when Ctrl+V bookmarks a visible manga', async () => {
            await fixture.CloseStartupGuide();
            await fixture.SetWebsiteFilter('Dex');
            await fixture.SelectWebsite('mangadex');
            await fixture.UpdateWebsiteMangaList(7500);
            await fixture.SetMangaFilter('Apple');
            await fixture.BookmarkMangaFromClipboard('https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/', 'Apple Collection');
            await fixture.WaitForMangaBookmarked('Apple Collection');
            const page = await fixture.GetPage();
            // The bookmark entry appears before its persistence completes; wait for the first paste
            // to be fully handled so the second shortcut is not ignored while it is still running.
            await page.waitForFunction(
                () => document.querySelector('#MediaList .notice')?.textContent?.includes('Added to bookmarks'),
                { timeout: 5000 },
            );
            await fixture.PressClipboardShortcut();
            await page.waitForFunction(
                () => document.querySelector('#MediaList .notice')?.textContent?.includes('Already in bookmarks'),
                { timeout: 5000 },
            );
            const count = await page.evaluate(() =>
                window.HakuNeko.BookmarkPlugin.Entries.Value.filter(bookmark => bookmark.Title === 'Apple Collection').length
            );
            expect(count).toBe(1);
        });

        it('Should ignore Ctrl+V while a modal is open', async () => {
            const page = await fixture.GetPage();
            const url = 'https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/';
            await page.evaluate(link => navigator.clipboard.writeText(link), url);
            await page.waitForSelector('#startupGuide .bx--modal-footer button');
            await page.evaluate(() => (document.querySelector('#startupGuide .bx--modal-footer button') as HTMLElement)?.focus());
            await fixture.PressClipboardShortcut(false);
            await fixture.Delay(1000);
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should report an unsupported URL pasted with Ctrl+V', async () => {
            await fixture.CloseStartupGuide();
            const page = await fixture.GetPage();
            const url = 'https://unsupported.invalid/manga/1';
            await page.evaluate(link => navigator.clipboard.writeText(link), url);
            await fixture.PressClipboardShortcut();
            await page.waitForFunction(
                () => document.querySelector('#MediaList .error')?.textContent?.includes('not supported'),
                { timeout: 5000 },
            );
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should add a bookmark after validating a website challenge window with Ctrl+V', async () => {
            await fixture.CloseStartupGuide();
            const page = await fixture.GetPage();
            const url = 'https://challenge.test/manga/deterministic/';
            const title = 'Challenge Test Manga';
            await fixture.PrepareChallengeWebsite(url, title);
            await page.evaluate(link => navigator.clipboard.writeText(link), url);
            await fixture.PressClipboardShortcut();
            await page.waitForSelector('#website-window-notice', { timeout: 5000 });
            expect(await fixture.GetChallengeWindowCalls()).toEqual([url]);
            // The link is held back while the dialog waits: it may not even be resolved yet.
            expect(await fixture.GetChallengeResolutions()).toEqual([]);
            const before = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(before).toBe(0);
            await fixture.ValidateChallengeWindow();
            await page.waitForFunction(
                expected => window.HakuNeko.BookmarkPlugin.Entries.Value.some(bookmark => bookmark.Title === expected),
                { timeout: 5000 },
                title,
            );
            expect(await fixture.GetChallengeResolutions()).toEqual([url]);
            await page.waitForFunction(
                expected => document.querySelector('#MediaList .notice')?.textContent?.includes(expected),
                { timeout: 5000 },
                `Added to bookmarks: ${title}`,
            );
            const count = await page.evaluate(
                expected => window.HakuNeko.BookmarkPlugin.Entries.Value.filter(bookmark => bookmark.Title === expected).length,
                title,
            );
            expect(count).toBe(1);
        });

        it('Should keep Ctrl+V native in the manga search field', async () => {
            await fixture.CloseStartupGuide();
            const page = await fixture.GetPage();
            const url = 'https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/';
            await page.evaluate(link => navigator.clipboard.writeText(link), url);
            await page.click('#MediaFilter input#MediaFilterSearch');
            await page.keyboard.down('Control');
            await page.keyboard.press('v');
            await page.keyboard.up('Control');
            await page.waitForFunction(
                expected => (document.querySelector('#MediaFilter input#MediaFilterSearch') as HTMLInputElement)?.value === expected,
                { timeout: 5000 },
                url,
            );
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should load preview images of a chapter', async () => {
            await fixture.CloseStartupGuide();
            await fixture.PasteMangaFromClipboard('https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/');
            await fixture.ClickChapterPreview('Vol.01 Ch.0004 - Thirsty (en) [The Company]', 15_000);
            for (const link of await fixture.GetPreviewImageLinks(14, 30_000)) {
                expect(link?.startsWith('blob:https://localhost:5000/')).toBeTruthy();
            }
        });
    });
});