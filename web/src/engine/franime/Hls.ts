import type { ExtractedStream, StreamVariant } from './Types';

function ParseAttributeList(input: string): Record<string, string> {
    const attributes: Record<string, string> = {};
    for (const match of input.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) {
        const raw = match[2];
        attributes[match[1]] = raw.startsWith('"') ? raw.slice(1, -1) : raw.trim();
    }
    return attributes;
}

function WithVariant(stream: ExtractedStream, variant: StreamVariant): ExtractedStream {
    return {
        ...stream,
        url: variant.url,
        kind: variant.kind ?? stream.kind,
        label: variant.label,
        height: variant.height,
        sizeBytes: variant.sizeBytes,
        estimatedSize: variant.estimatedSize,
        mimeType: variant.mimeType ?? stream.mimeType,
        variants: stream.variants
    };
}

/** Sorts variants from highest to lowest quality and keeps one per height. */
export function NormalizeStreamVariants(variants: StreamVariant[]): StreamVariant[] {
    const sorted = [ ...variants ].sort((left, right) => (right.height ?? 0) - (left.height ?? 0) || (right.bandwidth ?? 0) - (left.bandwidth ?? 0));
    const seen = new Set<string>();
    return sorted.filter(variant => {
        const key = variant.height !== undefined ? `height:${variant.height}` : `url:${variant.url}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

/**
 * Parses the variants of an HLS master playlist (regular #EXT-X-STREAM-INF
 * entries only, not I-frame playlists), resolves relative URIs and keeps the
 * best bandwidth for each resolution, sorted from highest to lowest quality.
 */
export function ParseHlsMasterPlaylist(playlist: string, baseUrl: string): StreamVariant[] {
    const lines = playlist.split(/\r?\n/).map(line => line.trim());
    const variants: StreamVariant[] = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        if (!line.startsWith('#EXT-X-STREAM-INF:')) {
            continue;
        }
        let uri = '';
        for (let next = index + 1; next < lines.length; next++) {
            if (!lines[next]) {
                continue;
            }
            if (lines[next].startsWith('#')) {
                if (lines[next].startsWith('#EXT-X-STREAM-INF:')) {
                    break;
                }
                continue;
            }
            uri = lines[next];
            index = next;
            break;
        }
        if (!uri) {
            continue;
        }
        let url: string;
        try {
            url = new URL(uri, baseUrl).href;
        } catch {
            continue;
        }
        const attributes = ParseAttributeList(line.slice('#EXT-X-STREAM-INF:'.length));
        const resolution = /^(\d+)x(\d+)$/i.exec(attributes.RESOLUTION ?? '');
        const width = resolution ? Number(resolution[1]) : undefined;
        const height = resolution ? Number(resolution[2]) : undefined;
        const bandwidth = attributes.BANDWIDTH && /^\d+$/.test(attributes.BANDWIDTH) ? Number(attributes.BANDWIDTH) : undefined;
        let label = 'flux';
        if (height !== undefined) {
            label = `${height}p`;
        } else if (attributes.NAME && attributes.NAME.trim()) {
            label = attributes.NAME.trim();
        } else if (bandwidth !== undefined) {
            label = `${Math.round(bandwidth / 1000)} kbps`;
        }
        variants.push({ url, kind: 'hls', label, height, width, bandwidth, mimeType: 'application/vnd.apple.mpegurl' });
    }
    return NormalizeStreamVariants(variants);
}

/** Sums every #EXTINF duration of a media playlist, in seconds. */
export function SumHlsDuration(playlist: string): number {
    let total = 0;
    for (const match of playlist.matchAll(/^#EXTINF:([0-9]+(?:\.[0-9]+)?)/gm)) {
        total += Number(match[1]);
    }
    return total;
}

/**
 * For HLS masters, exposes every variant with its estimated size (duration of
 * the variant playlist multiplied by its bandwidth). The stream itself points
 * to the best variant. Non-master playlists, failed downloads and MP4 streams
 * are returned unchanged.
 */
export async function EnrichStreamVariants(stream: ExtractedStream, fetchImpl: typeof fetch = fetch): Promise<ExtractedStream> {
    if (stream.kind !== 'hls' || stream.variants && stream.variants.length > 0) {
        return stream;
    }
    let master: string;
    let masterUrl = stream.url;
    try {
        const response = await fetchImpl(stream.url);
        if (!response.ok) {
            return stream;
        }
        master = await response.text();
        if (response.url) {
            masterUrl = response.url;
        }
    } catch {
        return stream;
    }
    const variants = ParseHlsMasterPlaylist(master, masterUrl);
    if (variants.length === 0) {
        return stream;
    }
    await Promise.all(variants.map(async variant => {
        if (!variant.bandwidth) {
            return;
        }
        try {
            const response = await fetchImpl(variant.url);
            if (!response.ok) {
                return;
            }
            const duration = SumHlsDuration(await response.text());
            if (duration > 0) {
                variant.sizeBytes = Math.round(duration * variant.bandwidth / 8);
                variant.estimatedSize = true;
            }
        } catch {
            // the estimated size stays unknown
        }
    }));
    return WithVariant({ ...stream, variants }, variants[0]);
}

/**
 * Picks a variant by height then label, falls back to the closest height and
 * finally to the best variant. Streams without variants are returned as is.
 */
export function SelectStreamVariant(stream: ExtractedStream, height?: number, label?: string): ExtractedStream {
    const variants = stream.variants ?? [];
    if (variants.length === 0) {
        return stream;
    }
    let selected: StreamVariant | undefined;
    if (height !== undefined) {
        selected = variants.find(variant => variant.height === height);
    }
    if (!selected && label) {
        const normalized = label.trim().toLowerCase();
        selected = variants.find(variant => variant.label.trim().toLowerCase() === normalized);
    }
    if (!selected && height !== undefined) {
        let closest: StreamVariant | undefined;
        let closestHeight = 0;
        let bestDelta = Infinity;
        for (const variant of variants) {
            if (variant.height === undefined) {
                continue;
            }
            const delta = Math.abs(variant.height - height);
            if (delta < bestDelta || delta === bestDelta && variant.height > closestHeight) {
                bestDelta = delta;
                closest = variant;
                closestHeight = variant.height;
            }
        }
        selected = closest;
    }
    if (!selected) {
        selected = variants[0];
    }
    return WithVariant(stream, selected);
}
