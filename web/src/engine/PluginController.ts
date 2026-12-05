import type { MediaInfoTracker } from './trackers/IMediaInfoTracker';
import type { MediaContainer, MediaChild } from './providers/MediaPlugin';
import { MangaPlugin } from './providers/MangaPlugin';
import type { SettingsManager } from './SettingsManager';
import type { StorageController } from './StorageController';
import * as mocks from './websites/_mocks_/_index';
import * as websites from './websites/_index';
import { Kitsu } from './trackers/Kitsu';

type TWebsite = MediaContainer<MediaContainer<MediaChild>>;

export class PluginController {

    private readonly _websites: TWebsite[];
    private readonly _trackers: MediaInfoTracker[];

    constructor(storageController: StorageController, settingsManager: SettingsManager) {
        this._trackers = [
            new Kitsu(settingsManager)
        ];
        this._websites = [
            ... globalThis?.location?.hostname === 'localhost' ? Object.values(mocks).map(website => new website().CreatePlugin(storageController, settingsManager)) : [],
            ... Object.values(websites).map(website => new website().CreatePlugin(storageController, settingsManager)),
        ];
    }

    public get WebsitePlugins(): ReadonlyArray<TWebsite> {
        return this._websites;
    }

    /**
     * The website whose connector accepts the given {@link url}, in the same order the paste
     * resolution asks them. Kept here, next to the plugin list, so a link pasted into the UI is
     * classified exactly as the engine classifies it.
     * @param url - The link to classify.
     */
    public FindWebsite(url: string): MangaPlugin | undefined {
        return this._websites.find((website): website is MangaPlugin => website instanceof MangaPlugin && website.Scraper.ValidateMangaURL(url));
    }

    public get InfoTrackers(): ReadonlyArray<MediaInfoTracker> {
        return this._trackers;
    }
}