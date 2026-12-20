export const UqloadDomains: readonly string[] = [ 'uqload.vc', 'uqload.com', 'uqload.io' ];
export const FilemoonDomains: readonly string[] = [ 'bysedikamoum.com', 'filemoon.sx', 'filemoon.to' ];
export const SendvidDomains: readonly string[] = [ 'sendvid.com' ];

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
