export type FranimeHostId = 'filemoon' | 'sendvid' | 'uqload';

export interface FranimeEpisode {
    title: string;
    lang?: Record<string, { lecteurs?: string[] }>;
}

export interface FranimeSeason {
    title: string;
    episodes?: FranimeEpisode[];
}

export interface FranimeAnime {
    id: number;
    title: string;
    titleO?: string;
    titles?: Record<string, string>;
    description?: string;
    affiche?: string;
    affiche_small?: string;
    banner?: string;
    banner_small?: string;
    note?: string;
    themes?: string[];
    format?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    nsfw?: boolean;
    saisons?: FranimeSeason[];
}

export interface ExtractedStream {
    url: string;
    kind: 'hls' | 'mp4';
    label?: string;
    height?: number;
    sizeBytes?: number;
    mimeType?: string;
}

export interface ResolvedStream extends ExtractedStream {
    host: FranimeHostId;
    embedUrl: string;
}

export class FranimeError extends Error {

    public constructor(message: string, public readonly code: string = 'FRANIME_ERROR', public readonly status?: number) {
        super(message);
        this.name = 'FranimeError';
    }
}

export function ErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
