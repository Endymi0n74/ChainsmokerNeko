import { describe, it, expect } from 'vitest';
import type { JSHandle } from 'puppeteer-core';
import { PuppeteerFixture } from '../../test/PuppeteerFixture';
import type { IValue } from '../src/engine/SettingsManager';
import type { MediaContainer, MediaChild, MediaItem } from '../src/engine/providers/MediaPlugin';

export type Config = {
    plugin: {
        id: string;
        title: string;
        timeout?: number;
        settings?: Record<string, IValue>;
    };
    container?: {
        url: string;
        id: string;
        title: string;
        timeout?: number;
    };
    child?: {
        id: string;
        title: string;
        timeout?: number;
    };
    entry?: {
        index: number;
        size: number;
        type: string;
        timeout?: number;
    };
}

type MediaPuginInstance = MediaContainer<MediaChild> & { Initialize(): Promise<void> };

const DEFAULT_PLUGIN_TIMEOUT = 25_000;
const INITIALIZE_WATCHDOG_MARGIN = 3_000;
const PROBE_TIMEOUT = 10_000;
const CHALLENGE_STATUS = 403;
const CHALLENGE_HEADER = 'cf-mitigated';
const CHALLENGE_MITIGATION = 'challenge';

/** Raised by the watchdog; any other error must reach the test untouched. */
class InitializationStalled extends Error {}

/*
 * A stalled plugin initialization is a Cloudflare challenge most of the time:
 * Turnstile needs an interaction the harness cannot perform, so the window
 * never settles. Probing from Node names the block instead of leaving a bare
 * 25 s timeout with no cause.
 *
 *   Initialize() --stall--> probe(GET url)
 *        |                      |
 *        |                      +-- 403 cf-mitigated: challenge -> explicit error
 *        |                      +-- any other answer            -> generic stall error
 *        +-- resolves -> assertions run as before
 */
async function DescribeBlock(url?: string): Promise<string | undefined> {
    if (!url) return undefined;

    try {
        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(PROBE_TIMEOUT) });
        const mitigation = response.headers.get(CHALLENGE_HEADER);
        if (response.status !== CHALLENGE_STATUS || mitigation !== CHALLENGE_MITIGATION) return undefined;
        return `Cloudflare challenge on ${url} (HTTP ${CHALLENGE_STATUS}, ${CHALLENGE_HEADER}: ${mitigation}): `
            + 'the plugin window cannot complete Turnstile, so its initialization never finishes. '
            + 'The connector itself was not exercised.';
    } catch {
        return undefined;
    }
}

export class TestFixture<TWebsitePlugin extends MediaContainer<MediaChild>, TContainer extends MediaContainer<MediaChild>, TChild extends MediaContainer<MediaItem>, TEntry extends MediaItem> extends PuppeteerFixture {

    constructor(private readonly config: Config) {
        super();
    }

    private async GetRemotePlugin(pluginID: string, settings?: Record<string, IValue>): Promise<JSHandle<TWebsitePlugin>> {
        const budget = (this.config.plugin.timeout ?? DEFAULT_PLUGIN_TIMEOUT) - INITIALIZE_WATCHDOG_MARGIN;
        const initialize = this.EvaluateHandle(async (id: string, setup: Record<string, IValue>) => {
            const plugin = window.HakuNeko.PluginController.WebsitePlugins.find(website => website.Identifier === id);
            for (const key in setup) {
                plugin.Settings.Get(key).Value = setup[key];
            }
            await (plugin as MediaPuginInstance)?.Initialize();
            return plugin as TWebsitePlugin;
        }, pluginID, settings ?? {});

        const watchdog = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new InitializationStalled(`no answer after ${budget} ms`)), budget);
        });

        try {
            return await Promise.race([ initialize, watchdog ]);
        } catch (error) {
            if (!(error instanceof InitializationStalled)) throw error;
            const block = await DescribeBlock(this.config.container?.url);
            throw new Error(block ?? `Website plugin '${pluginID}' did not initialize: ${error.message}.`);
        }
    }

    private async GetRemoteContainer(remotePlugin: JSHandle<TWebsitePlugin>, containerURL: string): Promise<JSHandle<TContainer>> {
        return remotePlugin.evaluateHandle(async (plugin: TWebsitePlugin, url: string) => {
            const container = await plugin.TryGetEntry(url) as TContainer;
            await container?.Update();
            return container;
        }, containerURL);
    }

    private async GetRemoteChild(remoteContainer: JSHandle<TContainer>, childID: string): Promise<JSHandle<TChild>> {
        return remoteContainer.evaluateHandle(async (container: TContainer, id: string) => {
            const child = (container.Entries.Value as TChild[]).find(child => child.Identifier === id);
            await child?.Update();
            return child;
        }, childID);
    }

    private async GetRemoteEntry(remoteChild: JSHandle<TChild>, entryIndex?: number): Promise<JSHandle<TEntry>> {
        return remoteChild.evaluateHandle(async (child: TChild, index: number) => {
            return child?.Entries.Value[index] as TEntry;
        }, entryIndex);
    }

    private async GetRemoteData(remoteEntry: JSHandle<TEntry>): Promise<JSHandle<Blob>> {
        return remoteEntry.evaluateHandle(async (entry: TEntry, priority: number) => {
            return await entry?.Fetch(priority, null);
        }, 0);
    }

    public get Name() {
        return [
            this.config.plugin.title,
            this.config.container?.title,
            this.config.child?.title,
            `[${this.config.entry?.index}]`
        ].join(' › ');
    }

    public AssertWebsite() {
        describe(this.Name, () => {

            let remotePlugin: JSHandle<TWebsitePlugin>;

            it('Should get initialized website plugin', {
                skip: this.config.plugin ? false : true,
                timeout: this.config.plugin?.timeout ?? DEFAULT_PLUGIN_TIMEOUT,
            }, async () => {
                remotePlugin = await this.GetRemotePlugin(this.config.plugin.id, this.config.plugin.settings);
                expect(await remotePlugin.evaluate(plugin => plugin?.Identifier || 'Website plugin not found!')).toEqual(this.config.plugin.id);
                expect(await remotePlugin.evaluate(plugin => plugin.Title)).toEqual(this.config.plugin.title);
            });

            let remoteContainer: JSHandle<TContainer>;

            it('Should get specific manga', {
                skip: this.config.container ? false : true,
                timeout: this.config.container?.timeout ?? 7500,
            }, async (context) => {
                if (!remotePlugin) return context.skip();
                remoteContainer = await this.GetRemoteContainer(remotePlugin, this.config.container.url);
                expect(await remoteContainer.evaluate(container => container?.Identifier || 'Manga not found!')).toEqual(this.config.container.id);
                expect(await remoteContainer.evaluate(container => container.Title)).toEqual(this.config.container.title);
            });

            let remoteChild: JSHandle<TChild>;

            it('Should get specific chapter', {
                skip: this.config.child ? false : true,
                timeout: this.config.child?.timeout ?? 7500,
            }, async (context) => {
                if (!remoteContainer) return context.skip();
                remoteChild = await this.GetRemoteChild(remoteContainer, this.config.child.id);
                expect(await remoteChild.evaluate(child => child?.Identifier || 'Chapter not found!')).toEqual(this.config.child.id);
                expect(await remoteChild.evaluate(child => child.Title)).toEqual(this.config.child.title);
            });

            let remoteEntry: JSHandle<TEntry>;

            it('Should get specific page', {
                skip: this.config.entry ? false : true,
                timeout: this.config.entry?.timeout ?? 7500,
            }, async (context) => {
                if (!remoteChild) return context.skip();
                remoteEntry = await this.GetRemoteEntry(remoteChild, this.config.entry.index);
                expect(await remoteEntry.evaluate(page => page?.Parent?.Identifier || 'Page not found!')).toEqual(this.config.child.id);
                expect(await remoteEntry.evaluate(page => page.Parent.Title)).toEqual(this.config.child.title);
            });

            let remoteData: JSHandle<Blob>;

            it('Should fetch valid blob', {
                skip: this.config.entry ? false : true,
                timeout: this.config.entry?.timeout ?? 7500,
            }, async (context) => {
                if (!remoteEntry) return context.skip();
                remoteData = await this.GetRemoteData(remoteEntry);
                expect(await remoteData.evaluate(data => data.type)).toEqual(this.config.entry.type);
                expect(await remoteData.evaluate(data => data.size)).toEqual(this.config.entry.size);
            });
        });
    }
}