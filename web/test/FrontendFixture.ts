import type { Dialog } from 'puppeteer-core';
import { PuppeteerFixture } from '../../test/PuppeteerFixture';
import type { IValue } from '../src/engine/SettingsManager';

/**
 * A fixture providing shared functionality for front-end testing.
 */
export class FrontendFixture extends PuppeteerFixture {

    /**
     * Helper function to wait for a given {@link timespan} (in _milliseconds_).
     * Can be useful e.g., when it takes some time for updating dynamic elements in the frontend.
     */
    public async Delay(timespan: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, timespan));
    }

    /**
     * Clear all stored data (incl. settings, bookmarks, cache) and reload the app
     */
    public async Reset(frontend: string = 'classic'): Promise<void> {
        const page = await this.GetPage();
        const engineReady = () => page.waitForFunction(() => {
            try {
                return typeof HakuNeko !== 'undefined' && !!HakuNeko.SettingsManager;
            } catch {
                return false;
            }
        }, { timeout: 5000 });
        await engineReady();
        await page.evaluate(() => new Promise((resolve, reject) => {
            try {
                const operation = indexedDB.deleteDatabase('HakuNeko');
                operation.addEventListener('success', resolve);
                operation.addEventListener('error', reject);
            } catch (error) {
                reject(error);
            }
        }));
        // The application may close the page's dialog on its own, in which case dismissing it again
        // is reported as an unhandled error and pollutes the test run.
        const dismiss = async (dialog: Dialog) => {
            try {
                await dialog.dismiss();
            } catch {
                // Already handled by the application.
            }
        };
        page.once('dialog', dismiss);
        try {
            const current = await page.evaluate(() =>
                HakuNeko.SettingsManager.OpenScope('*').Get('frontend').Value
            );
            if (current !== frontend) {
                await this.UpdateSetting('*', 'frontend', frontend);
                // Selecting another frontend makes the application reload its window; let that
                // navigation settle before reloading again, otherwise both reloads race the test.
                await this.Delay(1000);
            }
        } finally {
            page.off('dialog', dismiss);
        }
        await page.reload();
        await engineReady();
        await page.waitForSelector('div#app > *', { timeout: 5000 });
        if (frontend === 'fluent-core') {
            const rendered = await page.evaluate(() => !!document.querySelector('fluent-app'));
            if (!rendered) {
                // Deleting the database also removed the persisted frontend choice, so this reload
                // fell back to the default frontend. Select the requested one again and let the
                // application reload; the choice is then stored in the fresh database.
                page.once('dialog', dismiss);
                try {
                    await this.UpdateSetting('*', 'frontend', frontend);
                    await this.Delay(1000);
                } finally {
                    page.off('dialog', dismiss);
                }
                await page.reload();
                await engineReady();
                await page.waitForSelector('div#app > *', { timeout: 5000 });
            }
            // FAST components render into shadow roots; wait until the main widgets are upgraded.
            await page.waitForFunction(() => {
                const app = document.querySelector('fluent-app') as HTMLElement | null;
                const select = app?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
                return !!select?.shadowRoot?.querySelector('#heading');
            }, { timeout: 5000 });
        } else {
            await page.waitForSelector('#Media', { timeout: 5000 });
        }
        await this.Delay(250);
    }

    public async WaitForSelectors(timeout: number, ... selectors: string[]) {
        const page = await this.GetPage();
        return Promise.all(selectors.map(selector => page.waitForSelector(selector, { timeout })));
    }

    /**
     * Directly change a setting in the HakuNeko app via its settings manager.
     */
    public async UpdateSetting(scope: string, key: string, value: IValue): Promise<void> {
        const page = await super.GetPage();
        await page.evaluate((scope, key, value) => {
            HakuNeko.SettingsManager.OpenScope(scope).Get(key).Value = value;
        }, scope, key, value);
    }

    /**
     * Press Ctrl+V (Cmd+V on macOS) after leaving any focused text field.
     */
    public async PressClipboardShortcut(blurActiveElement = true) {
        const page = await this.GetPage();
        if (blurActiveElement) {
            await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
        }
        const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
        await page.keyboard.down(modifier);
        await page.keyboard.press('v');
        await page.keyboard.up(modifier);
    }

    /**
     * Copy the given manga {@link url} and press Ctrl+V (Cmd+V on macOS) to bookmark it.
     * Waits until the bookmark with the expected {@link title} exists before returning.
     */
    public async BookmarkMangaFromClipboard(url: string, title: string, timeout = 15_000) {
        const page = await this.GetPage();
        await page.evaluate(link => navigator.clipboard.writeText(link), url);
        await this.PressClipboardShortcut();
        return page.waitForFunction(
            expected => window.HakuNeko.BookmarkPlugin.Entries.Value.some(bookmark => bookmark.Title === expected),
            { timeout },
            title,
        );
    }

    /**
     * Get the current text for the first input element that matches {@link selectorInputElement}.
     */
    protected async GetText(selectorInputElement: string) {
        const page = await super.GetPage();
        await page.waitForSelector(selectorInputElement, { timeout: 1000 });
        return page.$eval(selectorInputElement, (input: HTMLInputElement) => input.value);
    }

    /**
     * Use the keyboard to type the given {@link text} into the first input element that matches {@link selectorInputElement}.
     * The current text will be cleared before the {@link text} is typed.
     */
    protected async SetText(selectorInputElement: string, text: string) {
        const page = await super.GetPage();
        await page.waitForSelector(selectorInputElement, { timeout: 1000 });
        await page.focus(selectorInputElement);
        while(await this.GetText(selectorInputElement)) {
            await page.keyboard.press('Delete');
            await page.keyboard.press('Backspace');
        }
        await page.keyboard.type(text);
    }
}