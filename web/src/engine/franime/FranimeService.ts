import type { ResolvedStream } from './Types';
import { FranimeApiClient } from './FranimeApi';
import { EnrichStreamVariants } from './Hls';
import { ExtractStreamFromEmbed, IdentifyHost } from './Hosts';

export async function ResolveEpisodeStream(animeId: number, seasonIndex: number, episodeIndex: number, lang: string, playerIndex: number): Promise<ResolvedStream> {
    const embedUrl = await FranimeApiClient.ResolvePlayerURL(animeId, seasonIndex, episodeIndex, lang, playerIndex);
    return ExtractEmbedStream(embedUrl);
}

export async function ExtractEmbedStream(embedUrl: string, fetchImpl?: typeof fetch): Promise<ResolvedStream> {
    const host = IdentifyHost(embedUrl);
    const stream = await ExtractStreamFromEmbed(embedUrl, fetchImpl);
    const enriched = await EnrichStreamVariants(stream, fetchImpl);
    return { ...enriched, host: host.id, embedUrl };
}
