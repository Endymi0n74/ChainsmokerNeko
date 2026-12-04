/**
 * Removes whole product tokens from a `User-Agent` header value.
 *
 * Chromium's own UA carries two tokens which no real browser ever sends: the application's
 * `<name>/<version>` and `Electron/<version>`. Cloudflare's bot management scores such a
 * client as automated, and a site behind a managed challenge then keeps re-challenging it:
 * the clearance is issued, the challenge page reloads itself, and the new request is
 * challenged again - the "I validate and it comes back" loop.
 *
 * A token is removed as a whole word (its occurrences surrounded by spaces or string bounds),
 * and the leftover separators are collapsed, so `'A Chrome/1 Electron/2 Safari/3'` becomes
 * `'A Chrome/1 Safari/3'` instead of `'A Chrome/1  Safari/3'`.
 */
export function StripProductTokens(userAgent: string, tokens: string[]): string {
    let result = userAgent;
    for (const token of tokens) {
        if (!token) continue;
        // A token may contain regex metacharacters (a version like `1.2.3`): match it literally,
        // bounded by whitespace or the ends of the string, never inside another token.
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        result = result.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), '$1');
    }
    return result.replace(/\s{2,}/g, ' ').trim();
}
