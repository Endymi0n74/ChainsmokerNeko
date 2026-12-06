import { TimeoutError } from 'puppeteer-core';
import { FrontendFixture } from '../../../test/FrontendFixture';

/** The subset of a website plugin the deterministic challenge-window test replaces. */
interface ChallengeWebsiteStub {
    Scraper: { ValidateMangaURL: (candidate: string) => boolean; RequiresVisibleBrowserWindow: boolean };
    TryGetEntry: (candidate: string) => Promise<unknown>;
}

/**
 * A fixture providing specific functionality for testing the Classic front-end.
 */
export class TestFixture extends FrontendFixture {

    readonly #selector = {
        WebsiteFilter: '#Plugin input#PluginSelect',
        MangaFilter: '#MediaFilter input#MediaFilterSearch',
        ChapterFilter: '#ItemFilter input#ItemFilterSearch',
    };

    /**
     * Close the startup guide if it is open.
     */
    public async CloseStartupGuide() {
        const page = await super.GetPage();
        const selector = '#startupGuide button.bx--modal-close';
        await page.waitForSelector(selector, { timeout: 5000 });
        await page.click(selector);
        return await page.waitForSelector('#startupGuide', { hidden: true, timeout: 5000 });
    }

    /**
     * Get the current text in the website search box.
     */
    public async GetWebsiteFilter() {
        return super.GetText(this.#selector.WebsiteFilter);
    }

    /**
     * Set the current text in the website search box to {@link search}.
     */
    public async SetWebsiteFilter(search: string) {
        await super.SetText(this.#selector.WebsiteFilter, search);
    }

    /**
     * Click the option in the website selection list that corresponds to the given website plugin {@link id}.
     */
    public async SelectWebsite(id: string, timeout = 1000) {
        const selector = `#Plugin #combo-PluginSelect #PluginSelect-${id}[role="option"] .title`;
        const page = await super.GetPage();
        await page.click(this.#selector.WebsiteFilter); // Required to open the drop-down
        await page.waitForSelector(selector, { timeout });
        await page.click(selector);
    }

    /**
     * Click the button to update the manga list for the currently selected website.
     */
    public async UpdateWebsiteMangaList(timeout = 5000) {
        const selector = '#Plugin button#MediaUpdateButton';
        const page = await super.GetPage();
        await page.click(selector);
        return super.Delay(timeout - timeout + 250);
        // TODO: Wait for spinner to dissapear in list?
    }

    /**
     * Get the current text in the manga search box.
     */
    public async GetMangaFilter() {
        return super.GetText(this.#selector.MangaFilter);
    }

    /**
     * Set the current text in the manga search box to {@link needle}.
     */
    public async SetMangaFilter(needle: string) {
        await super.SetText(this.#selector.MangaFilter, needle);
    }

    async #GetMangaElement(title: string, timeout = 5000) {
        const selector = '#MediaList > div.media';
        const selectorBookmarkText = 'a.title';
        const page = await super.GetPage();
        await page.waitForSelector(selector, { timeout });
        const elements = await page.$$(selector);
        for (const element of elements) {
            const anchor = await element.$(selectorBookmarkText);
            if (await anchor.evaluate(anchor => anchor.innerText) === title) {
                return element;
            }
        }
    }

    /**
     * Search for a manga with the matching {@link title} in the current manga list and click on it.
     */
    public async SelectManga(title: string, timeout = 5000) {
        return this.#GetMangaElement(title, timeout).then(div => div.click());
    }

    /**
     * Search for a manga with the matching {@link title} in the current manga list and click on its bookmark button.
     */
    public async BookmarkManga(title: string, timeout = 5000) {
        return this.#GetMangaElement(title, timeout)
            .then(div => div.$('button[role="bookmark"]'))
            .then(button => button.click());
    }

    /**
     * Replaces the first website connector with a deterministic one which claims {@link url},
     * requires a validation window and resolves to a bookmarkable entry titled {@link title}.
     * The window itself is stubbed, so the test never touches the network or the real browser.
     */
    public async PrepareChallengeWebsite(url: string, title: string): Promise<void> {
        const page = await super.GetPage();
        await page.evaluate(({ url, title }) => {
            const websites = HakuNeko.PluginController.WebsitePlugins as unknown as ChallengeWebsiteStub[];
            const website = websites[0];
            const index = websites.indexOf(website);
            websites.splice(index, 1);
            websites.unshift(website);
            Object.defineProperty(website.Scraper, 'ValidateMangaURL', {
                configurable: true,
                value: (candidate: string) => candidate === url,
            });
            Object.defineProperty(website.Scraper, 'RequiresVisibleBrowserWindow', {
                configurable: true,
                value: true,
            });
            const resolutions: string[] = [];
            (window as unknown as { __challengeResolutions: string[] }).__challengeResolutions = resolutions;
            website.TryGetEntry = async (candidate: string) => {
                resolutions.push(candidate);
                return candidate !== url ? undefined : {
                    Identifier: 'challenge-entry',
                    Title: title,
                    Parent: website,
                };
            };
            const calls: string[] = [];
            (window as unknown as { __challengeWindowCalls: string[] }).__challengeWindowCalls = calls;
            Object.defineProperty(window, 'open', {
                configurable: true,
                value: (target: string) => {
                    calls.push(target);
                    return {
                        closed: false,
                        focus: () => undefined,
                        opener: {},
                        location: { href: target },
                    };
                },
            });
        }, { url, title });
    }

    /** Addresses the stubbed validation window was opened on during the current test. */
    public async GetChallengeWindowCalls(): Promise<string[]> {
        const page = await super.GetPage();
        return page.evaluate(() =>
            (window as unknown as { __challengeWindowCalls?: string[] }).__challengeWindowCalls ?? []
        );
    }

    /** Links the challenge website was asked to resolve during the current test. */
    public async GetChallengeResolutions(): Promise<string[]> {
        const page = await super.GetPage();
        return page.evaluate(() =>
            (window as unknown as { __challengeResolutions?: string[] }).__challengeResolutions ?? []
        );
    }

    /** Click "J'ai validé le défi" in the website window notice and wait for it to close. */
    public async ValidateChallengeWindow(timeout = 5000): Promise<void> {
        const page = await super.GetPage();
        await page.waitForSelector('#website-window-notice', { timeout });
        await page.evaluate(() => {
            const modal = document.querySelector('#website-window-notice');
            const validate = Array.from(modal?.querySelectorAll('button') ?? [])
                .find(button => button.textContent?.includes("J'ai validé"));
            (validate as HTMLElement | undefined)?.click();
        });
        await page.waitForSelector('#website-window-notice', { hidden: true, timeout });
    }

    /**
     * Paste the given manga {@link url} into the application using the paste link button.
     */
    public async PasteMangaFromClipboard(url: string, timeout = 5000) {
        const page = await super.GetPage();
        await page.evaluate(link => navigator.clipboard.writeText(link), url);
        return page.waitForSelector('#Media #MediaTitle button[role="paste"]', { timeout }).then(button => button.click());
    }

    /**
     * Wait until the media row with the given {@link title} shows the filled bookmark star.
     */
    public async WaitForMangaBookmarked(title: string, timeout = 5000) {
        await this.#GetMangaElement(title, timeout);
        const page = await super.GetPage();
        return page.waitForFunction(
            expected => Array.from(document.querySelectorAll('#MediaList > div.media')).some(row =>
                row.querySelector('a.title')?.textContent?.trim() === expected
                && row.querySelector('button[role="bookmark"]')?.classList.contains('bookmarked')
            ),
            { timeout },
            title,
        );
    }

    /**
     * Get the current text in the chapter search box.
     */
    public async GetChapterFilter(needle: string) {
        await super.SetText(this.#selector.ChapterFilter, needle);
    }

    /**
     * Set the current text in the chapter search box to {@link needle}.
     */
    public async SetChapterFilter(needle: string) {
        await super.SetText(this.#selector.ChapterFilter, needle);
    }

    async #ClickChapterElement(title: string, selector: string, timeout = 5000) {
        const selectorMediaItemLabels = '#ItemList div.listitem';
        const page = await super.GetPage();
        await page.waitForSelector(selectorMediaItemLabels, { timeout });
        const elements = await page.$$(selectorMediaItemLabels);
        const availableTitles: string[] = [];
        for (const element of elements) {
            // The anchor also contains the language flag, only the nested title span holds the chapter title.
            const label = await element.$('a.title > span[title]');
            const chapterTitle = label ? await label.evaluate(span => span.textContent) : undefined;
            availableTitles.push(chapterTitle ?? '<missing title>');
            if (chapterTitle === title) {
                return element.$(selector).then(element => element.click());
            }
        }
        const available = availableTitles.map(availableTitle => `'${availableTitle}'`).join(', ');
        throw new Error(`Failed to find element(s) matching '${selectorMediaItemLabels}' with text '${title}', available: ${available}`);
    }

    /**
     * Search for a chapter with the matching {@link title} in the current chapter list and click on its preview button.
     */
    public async ClickChapterPreview(title: string, timeout = 5000) {
        return this.#ClickChapterElement(title, 'button[role="preview"]', timeout);
    }

    /**
     * Search for a chapter with the matching {@link title} in the current chapter list and click on its download button.
     */
    public async ClickChapterDownload(title: string, timeout = 5000) {
        return this.#ClickChapterElement(title, 'button[role="download"]', timeout);
    }

    /**
     * Get the preview image links.
     */
    public async GetPreviewImageLinks(count: number, timeout = 5000) {
        const selector = '#ImageViewer img.imgpreview';
        const page = await super.GetPage();
        const deadline = Date.now() + timeout;
        let found = 0;
        do {
            const elements = await page.$$(selector);
            found = elements.length;
            if (found === count) {
                return Promise.all(elements.map(element => element.evaluate(img => (img as HTMLImageElement).src)));
            }
            await this.Delay(250);
        } while (Date.now() < deadline);
        const previews = (await page.$$('#ImageViewer .imgpreview')).length;
        throw new TimeoutError(`Failed to find ${count} element(s) matching '${selector}' within ${timeout} ms, found ${found} loaded image(s) and ${previews} preview element(s)`);
    }
}