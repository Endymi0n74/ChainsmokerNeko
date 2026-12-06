import { FrontendFixture } from '../../../test/FrontendFixture';

/**
 * A fixture providing specific functionality for testing the Fluent-Core front-end.
 */
export class TestFixture extends FrontendFixture {

    /**
     * Open the media title drop-down, which also focuses its search field.
     */
    public async ExpandMediaTitleSelect(): Promise<void> {
        const page = await super.GetPage();
        await page.evaluate(() => {
            const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
            const heading = select?.shadowRoot?.querySelector('#heading') as HTMLElement | null;
            heading?.click();
        });
        await page.waitForFunction(() => {
            const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
            const dropdown = select?.shadowRoot?.querySelector('#dropdown') as HTMLElement | null;
            return dropdown?.style.display === 'block';
        }, { timeout: 2000 });
    }

    /**
     * Wait until the media title search field contains exactly {@link value}.
     */
    public async WaitForMediaTitleSearchValue(value: string, timeout = 5000): Promise<void> {
        const page = await super.GetPage();
        await page.waitForFunction(expected => {
            const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
            const searchbox = select?.shadowRoot?.querySelector('fluent-searchbox') as HTMLElement | null;
            const input = searchbox?.shadowRoot?.querySelector('#searchpattern') as HTMLElement & { value?: string } | null;
            return input?.value === expected;
        }, { timeout }, value);
    }

    /**
     * Wait until the paste notification of the media title select contains {@link text}.
     */
    public async WaitForPasteNotice(text: string, timeout = 5000): Promise<void> {
        const page = await super.GetPage();
        await page.waitForFunction(expected => {
            const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
            return select?.shadowRoot?.querySelector('#notice')?.textContent?.includes(expected) ?? false;
        }, { timeout }, text);
    }

    /**
     * Wait until the paste notification of the media title select uses the given {@link kind}.
     */
    public async WaitForPasteNoticeKind(kind: 'success' | 'info' | 'error', timeout = 5000): Promise<void> {
        const page = await super.GetPage();
        await page.waitForFunction(expected => {
            const select = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-media-title-select') as HTMLElement | null;
            return select?.shadowRoot?.querySelector('#notice')?.classList.contains(expected) ?? false;
        }, { timeout }, kind);
    }

    /**
     * Wait until the bookmark panel lists a bookmark whose title contains {@link title}.
     */
    public async WaitForBookmarkListEntry(title: string, timeout = 5000): Promise<void> {
        const page = await super.GetPage();
        await page.waitForFunction(expected => {
            const list = document.querySelector('fluent-app')?.shadowRoot?.querySelector('fluent-bookmark-list') as HTMLElement | null;
            const entries = list?.shadowRoot?.querySelector('fluent-lazy-scroll') as HTMLElement | null;
            return entries?.shadowRoot?.textContent?.includes(expected) ?? false;
        }, { timeout }, title);
    }

    /**
     * Open the settings dialog and focus its close button, which lives inside the modal.
     */
    public async OpenSettingsDialog(): Promise<void> {
        const page = await super.GetPage();
        await page.waitForFunction(() => {
            const app = document.querySelector('fluent-app') as HTMLElement | null;
            return !!app?.shadowRoot?.querySelector('fluent-settings-dialog');
        }, { timeout: 5000 });
        await page.evaluate(() => {
            const app = document.querySelector('fluent-app') as HTMLElement | null;
            const settings = app?.shadowRoot?.querySelector('fluent-settings-dialog') as HTMLElement | null;
            const dialog = settings?.shadowRoot?.querySelector('fluent-dialog') as HTMLElement & { show?: () => void } | null;
            dialog?.show?.();
        });
        await page.waitForFunction(() => {
            const app = document.querySelector('fluent-app') as HTMLElement | null;
            const settings = app?.shadowRoot?.querySelector('fluent-settings-dialog') as HTMLElement | null;
            const dialog = settings?.shadowRoot?.querySelector('fluent-dialog');
            // The Fluent dialog delegates its open state to a native <dialog> in its shadow root.
            const native = dialog?.shadowRoot?.querySelector('dialog');
            return native?.open === true;
        }, { timeout: 2000 });
        await page.evaluate(() => {
            const app = document.querySelector('fluent-app') as HTMLElement | null;
            const settings = app?.shadowRoot?.querySelector('fluent-settings-dialog') as HTMLElement | null;
            const action = settings?.shadowRoot?.querySelector('fluent-button[slot="action"]') as HTMLElement | null;
            action?.focus();
        });
    }
}
