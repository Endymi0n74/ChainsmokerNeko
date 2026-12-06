import { describe, beforeEach, it, expect } from 'vitest';
import { TestFixture } from './FrontendFluentCore_fixture';

describe('Front-End (Fluent-Core)', { concurrent: false, timeout: 60_000 }, () => {

    const fixture = new TestFixture();
    const mangaURL = 'https://mangadex.org/title/a037e450-6537-4725-aa7b-189fb2586e09/';

    beforeEach(() => fixture.Reset('fluent-core'));

    describe('SmokeTests', async () => {

        it('Should render basic layout', async () => {
            await fixture.WaitForSelectors(5000,
                'div#app > fluent-app',
            );
        });
    });

    describe('Bookmarks', async () => {

        it('Should add a bookmark from the clipboard with Ctrl+V', async () => {
            await fixture.BookmarkMangaFromClipboard(mangaURL, 'Apple Collection');
            await fixture.WaitForPasteNotice('Added to bookmarks: Apple Collection');
            await fixture.WaitForPasteNoticeKind('success');
            await fixture.WaitForBookmarkListEntry('Apple Collection');
        });

        it('Should report an already bookmarked title without creating a duplicate', async () => {
            await fixture.BookmarkMangaFromClipboard(mangaURL, 'Apple Collection');
            // The bookmark entry appears before its persistence completes; wait for the first paste
            // to be fully handled so the second shortcut is not ignored while it is still running.
            await fixture.WaitForPasteNotice('Added to bookmarks: Apple Collection');
            await fixture.PressClipboardShortcut();
            await fixture.WaitForPasteNotice('Already in bookmarks: Apple Collection');
            await fixture.WaitForPasteNoticeKind('info');
            const page = await fixture.GetPage();
            const count = await page.evaluate(() =>
                window.HakuNeko.BookmarkPlugin.Entries.Value.filter(bookmark => bookmark.Title === 'Apple Collection').length
            );
            expect(count).toBe(1);
        });

        it('Should keep Ctrl+V native in the media search field', async () => {
            const page = await fixture.GetPage();
            await page.evaluate(link => navigator.clipboard.writeText(link), mangaURL);
            await fixture.ExpandMediaTitleSelect();
            await fixture.PressClipboardShortcut(false);
            await fixture.WaitForMediaTitleSearchValue(mangaURL);
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should report an unsupported URL pasted with Ctrl+V', async () => {
            const page = await fixture.GetPage();
            await page.evaluate(link => navigator.clipboard.writeText(link), 'https://unsupported.invalid/manga/1');
            await fixture.PressClipboardShortcut();
            await fixture.WaitForPasteNotice('not supported');
            await fixture.WaitForPasteNoticeKind('error');
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should ignore Ctrl+V while the settings dialog is open', async () => {
            const page = await fixture.GetPage();
            await page.evaluate(link => navigator.clipboard.writeText(link), mangaURL);
            await fixture.OpenSettingsDialog();
            await fixture.PressClipboardShortcut(false);
            await fixture.Delay(1000);
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });

        it('Should ignore a paste outside the focus trap of an open settings dialog', async () => {
            const page = await fixture.GetPage();
            await fixture.OpenSettingsDialog();
            // A paste dispatched on the body has no dialog in its composed path, which must not
            // let the shortcut bypass an open modal whose focus trap was lost. The handler runs
            // synchronously, so `pasting` tells at once whether it was accepted.
            const accepted = await page.evaluate(link => {
                const data = new DataTransfer();
                data.setData('text/plain', link);
                document.body.dispatchEvent(new ClipboardEvent('paste', {
                    clipboardData: data,
                    bubbles: true,
                    composed: true,
                    cancelable: true,
                }));
                const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement & { pasting?: boolean } | null;
                return select?.pasting === true;
            }, mangaURL);
            expect(accepted).toBe(false);
            const count = await page.evaluate(() => window.HakuNeko.BookmarkPlugin.Entries.Value.length);
            expect(count).toBe(0);
        });
    });
});
