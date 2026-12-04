import { describe, expect, it } from 'vitest';
import { StripProductTokens } from './UserAgent';

/** The UA Electron hands to `app.userAgentFallback` before the app touches it. */
const ELECTRON_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ChainsmokerNeko/3.0.47 Chrome/150.0.7871.212 Electron/43.3.0 Safari/537.36';

describe('StripProductTokens', () => {

    it('Should give the window a client identity a real browser could send', () => {
        // The reported loop: Cloudflare issued a clearance, the challenge page reloaded itself and
        // the new request was challenged again, because the UA still announced an Electron client.
        const ua = StripProductTokens(ELECTRON_UA, ['ChainsmokerNeko/3.0.47', 'Electron/43.3.0']);
        expect(ua).toBe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.7871.212 Safari/537.36');
        expect(ua).not.toContain('Electron');
        expect(ua).not.toContain('ChainsmokerNeko');
        // The tokens every browser keeps must survive untouched.
        expect(ua).toContain('AppleWebKit/537.36 (KHTML, like Gecko)');
        expect(ua).toContain('Chrome/150.0.7871.212');
        expect(ua).toContain('Safari/537.36');
    });

    it('Should remove a token without cutting into a longer one', () => {
        // `Electron/43.3.0` must not turn `Electron/43.3.0-preview` into `-preview`.
        expect(StripProductTokens('A Electron/43.3.0-preview B Electron/43.3.0 C', ['Electron/43.3.0']))
            .toBe('A Electron/43.3.0-preview B C');
    });

    it('Should treat version dots literally and leave an absent token alone', () => {
        expect(StripProductTokens('A 1x2x3 B 1.2.3 C', ['1.2.3'])).toBe('A 1x2x3 B C');
        expect(StripProductTokens('A B', ['Electron/43.3.0'])).toBe('A B');
        expect(StripProductTokens('A B', [''])).toBe('A B');
    });
});
