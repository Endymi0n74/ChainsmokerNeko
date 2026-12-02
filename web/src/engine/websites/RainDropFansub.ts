import { Tags } from '../Tags';
import icon from './RainDropFansub.webp';
import { type Chapter, DecoratableMangaScraper, type Manga } from '../providers/MangaPlugin';
import * as Common from './decorators/Common';
import * as MangaStream from './decorators/WordPressMangaStream';
import { AddAntiScrapingDetection, FetchRedirection } from '../platform/AntiScrapingDetection';
import { AddForkChallengeHandling } from '../platform/ChallengeReload';

AddForkChallengeHandling(/https:\/\/(?:www\.)?raindropteamfan\.com/);

AddAntiScrapingDetection(async (invoke) => {
    const result = await invoke<boolean>(`document.documentElement.querySelector('form#lsrecaptcha-form') && true || false;`);
    return result ? FetchRedirection.Interactive : undefined;
}, /https:\/\/(?:www\.)?raindropteamfan\.com/);

@MangaStream.MangaCSS(/^{origin}\/manga\/[^/]+\/$/)
@MangaStream.MangasSinglePageCSS()
@MangaStream.PagesSinglePageCSS()
@Common.ImageAjax()
export default class extends DecoratableMangaScraper {

    // Rain Drop Fansub présente un reCAPTCHA interactif (form#lsrecaptcha-form)
    // qui nécessite une vraie fenêtre visible — la vérification silencieuse
    // saute donc ce site.
    public override readonly RequiresVisibleBrowserWindow = true;

    public constructor() {
        super('raindropfansub', 'Rain Drop Fansub', 'https://www.raindropteamfan.com', Tags.Language.Turkish, Tags.Media.Manhwa);
    }

    public override get Icon() {
        return icon;
    }

    public override async FetchChapters(manga: Manga): Promise<Chapter[]> {
        return (await MangaStream.FetchChaptersSinglePageCSS.call(this, manga)).reverse();
    }
}
