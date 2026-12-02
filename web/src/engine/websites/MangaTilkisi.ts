import { Tags } from '../Tags';
import icon from './MangaTilkisi.webp';
import { DecoratableMangaScraper } from '../providers/MangaPlugin';
import * as Madara from './decorators/WordPressMadara';
import * as Common from './decorators/Common';
import { AddAntiScrapingDetection, FetchRedirection } from '../platform/AntiScrapingDetection';
import { AddForkChallengeHandling } from '../platform/ChallengeReload';

AddForkChallengeHandling(/^https:\/\/www\.tilkiscans\.com/);

AddAntiScrapingDetection(async (invoke) => {
    const result = await invoke<boolean>(`document.querySelector('button#insan-dogrulama-btn, a.dogrulama-btn')`);
    return result ? FetchRedirection.Interactive : undefined;
}, /^https:\/\/www.tilkiscans\.com/);

@Madara.MangaCSS(/^{origin}\/seri\/[^/]+\/$/, 'ol.breadcrumb li:last-of-type a')
@Madara.MangasMultiPageAJAX()
@Madara.ChaptersSinglePageAJAXv2('ul li.wp-manga-chapter > a:not([class])')
@Common.PagesSinglePageJS('[...document.querySelectorAll("div.page-break > img")].map(image => image.dataset.src || image.src);', 2000)
@Common.ImageAjax()
export default class extends DecoratableMangaScraper {

    // Tilki Scans présente un bouton de vérification interactive
    // (insan-dogrulama) qui nécessite une vraie fenêtre visible — la vérification
    // silencieuse saute donc ce site.
    public override readonly RequiresVisibleBrowserWindow = true;

    public constructor() {
        super('mangatilkisi', 'Tilki Scans', 'https://www.tilkiscans.com', Tags.Media.Manhwa, Tags.Media.Manhua, Tags.Media.Manga, Tags.Language.Turkish, Tags.Source.Scanlator);
    }

    public override get Icon() {
        return icon;
    }
}