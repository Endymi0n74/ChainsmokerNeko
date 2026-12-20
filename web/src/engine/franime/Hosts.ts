import type { ExtractedStream, FranimeHostId } from './Types';
import { FranimeError } from './Types';
import { ExtractFilemoon } from './Filemoon';
import { ExtractSendvid } from './Sendvid';
import { ExtractUqload } from './Uqload';
import { FilemoonDomains, HostMatches, SendvidDomains, UqloadDomains } from './HostRules';

export interface FranimeHostInfo {
    id: FranimeHostId;
    label: string;
}

export const SupportedPlayers: ReadonlyArray<string> = [ 'uqload', 'filemoon', 'sendvid' ];

export function IsSupportedPlayer(playerName: string): boolean {
    return SupportedPlayers.includes(playerName.trim().toLowerCase());
}

export function IdentifyHost(embedUrl: string): FranimeHostInfo | null {
    let url: URL;
    try {
        url = new URL(embedUrl);
    } catch {
        return null;
    }
    if (HostMatches(url.hostname, UqloadDomains)) {
        return { id: 'uqload', label: 'uqload' };
    }
    if (HostMatches(url.hostname, FilemoonDomains)) {
        return { id: 'filemoon', label: 'filemoon' };
    }
    if (HostMatches(url.hostname, SendvidDomains)) {
        return { id: 'sendvid', label: 'sendvid' };
    }
    return null;
}

export async function ExtractStreamFromEmbed(embedUrl: string): Promise<ExtractedStream> {
    const host = IdentifyHost(embedUrl);
    if (!host) {
        throw new FranimeError(`Hébergeur non pris en charge : ${embedUrl}.`, 'UNSUPPORTED_HOST');
    }
    switch (host.id) {
        case 'uqload':
            return ExtractUqload(embedUrl);
        case 'filemoon':
            return ExtractFilemoon(embedUrl);
        case 'sendvid':
            return ExtractSendvid(embedUrl);
    }
}
