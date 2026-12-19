import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import type { Bookmark } from '../../../engine/providers/Bookmark';
import { ApplicationWindow as Channels } from '../../../../../app/src/ipc/Channels';

/** What the dialog has to show once the website window was opened. */
export interface WebsiteWindowRequest {
    /** The site whose window was opened. */
    name: string;
    /** Address the window was opened on. */
    url: string;
    /** `true` when an already open window was focused instead of opening a new one. */
    reused: boolean;
    /** `false` when the browser refused to open the popup. */
    opened: boolean;
}

/** The parts of a website needed to remember and reopen its own page. */
export interface WebsiteWindowTarget {
    readonly Identifier: string;
    readonly Title: string;
    readonly URI: URL;
}

interface OpenedWindow {
    readonly window: Window;
    /** Address this window was opened on, used to recognize an already pasted page. */
    url: string;
}

/** One visible window per website, so repeated clicks do not reload a validated page. */
const websiteWindows = new Map<string, OpenedWindow>();
/** Pasted-link windows which are not the site's own page, keyed by site and exact URL. */
const secondaryWindows = new Map<string, OpenedWindow>();
/** One in-flight open per website, so two fast clicks cannot both call `window.open`. */
const pendingWindows = new Map<string, Promise<WebsiteWindowRequest>>();

/** Identifies a secondary window independently of the site's validated primary window. */
function SecondaryWindowKey(website: WebsiteWindowTarget, url: string): string {
    return `${website.Identifier} :: ${url}`;
}

/**
 * Focuses a visible window of the website in the main process. This also recovers a window which
 * this renderer never registered, for example one opened by the engine or before a reload.
 * Returns `true` only when such a window was found and focused.
 */
async function FocusWebsiteWindowInApplication(url: string, exact = false): Promise<boolean> {
    const ipc = (globalThis as { ipcRenderer?: { invoke: (channel: string, ...parameters: unknown[]) => Promise<unknown> } }).ipcRenderer;
    if (!ipc) {
        return false;
    }
    try {
        return await ipc.invoke(Channels.App.FocusWebsiteWindow, url, exact) === true;
    } catch {
        return false;
    }
}

/** The live window registered for this website, forgetting one the user closed. */
function FindOpenWindow(website: WebsiteWindowTarget): OpenedWindow | undefined {
    const key = website.Identifier;
    const opened = websiteWindows.get(key);
    if (!opened) {
        return undefined;
    }
    if (opened.window.closed) {
        websiteWindows.delete(key);
        return undefined;
    }
    return opened;
}

/** Forgets a window whichever registry currently owns it. */
function ForgetOpenWindow(website: WebsiteWindowTarget, opened: OpenedWindow): void {
    if (websiteWindows.get(website.Identifier) === opened) {
        websiteWindows.delete(website.Identifier);
    }
    for (const [key, candidate] of secondaryWindows) {
        if (candidate === opened) {
            secondaryWindows.delete(key);
        }
    }
}

/** Drops secondary handles the user closed, including URLs not visited again. */
function PruneSecondaryWindows(): void {
    for (const [key, opened] of secondaryWindows) {
        if (opened.window.closed) {
            secondaryWindows.delete(key);
        }
    }
}

/** The live secondary window registered for this site and exact URL, if any. */
function FindSecondaryWindow(website: WebsiteWindowTarget, url: string): OpenedWindow | undefined {
    const key = SecondaryWindowKey(website, url);
    const opened = secondaryWindows.get(key);
    if (!opened) {
        return undefined;
    }
    if (opened.window.closed) {
        secondaryWindows.delete(key);
        return undefined;
    }
    return opened;
}

/** Focuses the renderer's handle and, when possible, the actual Electron window. */
async function FocusOpenWindow(website: WebsiteWindowTarget, opened: OpenedWindow, exact = false): Promise<boolean> {
    try {
        opened.window.focus();
    } catch {
        // The window disappeared between the `closed` check and the focus call.
        ForgetOpenWindow(website, opened);
        return false;
    }
    await FocusWebsiteWindowInApplication(opened.url, exact);
    return true;
}

/**
 * Opens a new window. A pasted link on another page is registered as a secondary window instead of
 * replacing the handle of an already open (possibly validated) primary window.
 */
function OpenNewWindow(website: WebsiteWindowTarget, url: string, registration: 'primary' | 'secondary' = 'primary'): WebsiteWindowRequest {
    let opened: Window | null = null;
    try {
        opened = window.open(url, '_blank');
    } catch { /* a browser may refuse the popup; the dialog says so */ }
    if (opened) {
        // Keep the handle for the next click, but do not let the website navigate the app.
        try {
            opened.opener = null;
        } catch { /* cross-origin windows may refuse it; the handle is still usable */ }
        if (registration === 'primary') {
            websiteWindows.set(website.Identifier, { window: opened, url });
        } else {
            secondaryWindows.set(SecondaryWindowKey(website, url), { window: opened, url });
        }
        try {
            opened.focus();
        } catch { /* the window is already open, focusing it is best effort */ }
    }
    return { name: website.Title, url, reused: false, opened: !!opened };
}

/**
 * Confirms a window opened by the main process when the renderer got no native handle. This is
 * the case on Windows/WebView2 with an isolated website environment: window.open is refused
 * there so the window cannot inherit the main window's browser options, and the main process
 * creates the website window itself before FocusWebsiteWindow finds it.
 */
async function ConfirmOpenedWindow(request: WebsiteWindowRequest, exact = false): Promise<WebsiteWindowRequest> {
    if (!request.opened && await FocusWebsiteWindowInApplication(request.url, exact)) {
        return { name: request.name, url: request.url, reused: request.reused, opened: true };
    }
    return request;
}

/**
 * Opens the given address in the website's window, or focuses the one already open for that site.
 * Two fast clicks share the first attempt instead of opening two windows while it waits for the
 * main process. The page is never navigated here, so a challenge validated there is not reloaded.
 */
async function OpenOrFocusWindow(website: WebsiteWindowTarget, url: string): Promise<WebsiteWindowRequest> {
    const key = website.Identifier;
    const pending = pendingWindows.get(key);
    if (pending) {
        return pending;
    }
    const task = OpenOrFocusWindowNow(website, url);
    pendingWindows.set(key, task);
    try {
        return await task;
    } finally {
        if (pendingWindows.get(key) === task) {
            pendingWindows.delete(key);
        }
    }
}

async function OpenOrFocusWindowNow(website: WebsiteWindowTarget, url: string): Promise<WebsiteWindowRequest> {
    const existing = FindOpenWindow(website);
    if (existing) {
        if (!await FocusOpenWindow(website, existing)) {
            return ConfirmOpenedWindow(OpenNewWindow(website, url));
        }
        return { name: website.Title, url, reused: true, opened: true };
    }
    if (await FocusWebsiteWindowInApplication(website.URI.href)) {
        return { name: website.Title, url, reused: true, opened: true };
    }
    return ConfirmOpenedWindow(OpenNewWindow(website, url));
}

/**
 * Opens the window of a site whose connector only works through it, or focuses the one already
 * open for that site. The rule is the engine's own (`RequiresVisibleBrowserWindow`, the flag the
 * silent new-content check already honours), so every such connector is covered, not just JapScan.
 * Reusing the window also avoids reloading a page on which the site's challenge was just validated.
 * Returns `undefined` for anything else: the caller keeps its own behaviour.
 */
function OpenVisibleWindow(website: MangaPlugin, url: string): Promise<WebsiteWindowRequest> | undefined {
    if (!website.Scraper.RequiresVisibleBrowserWindow) {
        return undefined;
    }
    return OpenOrFocusWindow(website, url);
}

/**
 * Opens or focuses the website's own home page, for the globe buttons which only browse the site.
 * Going through the same registry is what lets a window opened there be reused afterwards by the
 * play button, the title and "Browse Chapters".
 */
export function OpenWebsiteWindowForPlugin(website: WebsiteWindowTarget): Promise<WebsiteWindowRequest> {
    return OpenOrFocusWindow(website, new URL(website.URI).href);
}

/**
 * Opens the website window for a bookmark which is about to be opened. A bookmark only knows its
 * website, so the site's own address is opened.
 */
export async function OpenWebsiteWindow(bookmark: Bookmark): Promise<WebsiteWindowRequest | undefined> {
    const website = bookmark.Parent;
    if (!(website instanceof MangaPlugin)) {
        return undefined;
    }
    return OpenVisibleWindow(website, new URL(website.URI).href);
}

/**
 * Opens the website window for a pasted link, before the engine is asked to resolve it. When the
 * site's window is already on that exact link, it is focused; when it is on another page, a
 * separate window is opened and the existing handle is kept, so a page whose challenge was just
 * validated is never navigated away. Which site claims the link is the engine's own answer
 * (`FindWebsite`, the rule the paste resolution follows as well), so both cannot diverge.
 * @param url - The link pasted into the media list.
 */
export async function OpenWebsiteWindowForURL(url: string): Promise<WebsiteWindowRequest | undefined> {
    const website = HakuNeko.PluginController.FindWebsite(url);
    if (!website?.Scraper.RequiresVisibleBrowserWindow) {
        return undefined;
    }
    PruneSecondaryWindows();
    const existing = FindOpenWindow(website);
    if (existing?.url === url) {
        if (await FocusOpenWindow(website, existing)) {
            return { name: website.Title, url, reused: true, opened: true };
        }
        return ConfirmOpenedWindow(OpenNewWindow(website, url), true);
    }
    const secondary = FindSecondaryWindow(website, url);
    if (secondary && await FocusOpenWindow(website, secondary, true)) {
        return { name: website.Title, url, reused: true, opened: true };
    }
    // The registry does not survive a renderer reload; recover the exact window from the main process.
    if (await FocusWebsiteWindowInApplication(url, true)) {
        return { name: website.Title, url, reused: true, opened: true };
    }
    return ConfirmOpenedWindow(OpenNewWindow(website, url, existing ? 'secondary' : 'primary'), true);
}
