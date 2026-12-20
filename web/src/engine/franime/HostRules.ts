export const UqloadDomains: readonly string[] = [ 'uqload.vc', 'uqload.com', 'uqload.io' ];
export const FilemoonDomains: readonly string[] = [ 'bysedikamoum.com', 'filemoon.sx', 'filemoon.to' ];
export const SendvidDomains: readonly string[] = [ 'sendvid.com' ];
export const VidmolyDomains: readonly string[] = [ 'vidmoly.live', 'ansembed.net' ];
export const VidmolyStreamDomain = 'vmptp.online';

/**
 * Matches an exact domain or one of its subdomains, never a look-alike host
 * such as evil-uqload.example or notsendvid.com.
 */
export function HostMatches(hostname: string, domains: readonly string[]): boolean {
    const host = hostname.trim().toLowerCase().replace(/\.$/, '');
    if (!host) {
        return false;
    }
    return domains.some(domain => host === domain || host.endsWith(`.${domain}`));
}

/**
 * Matches only a real subdomain of the given domain (at least one valid label
 * before it). The bare domain, look-alike suffixes and invalid labels fail.
 */
export function IsStrictSubdomain(hostname: string, domain: string): boolean {
    const host = hostname.trim().toLowerCase().replace(/\.$/, '');
    const suffix = `.${domain.trim().toLowerCase()}`;
    if (!host.endsWith(suffix)) {
        return false;
    }
    const prefix = host.slice(0, -suffix.length);
    if (!prefix) {
        return false;
    }
    return prefix.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}
