import { describe, expect, it } from 'vitest';
import { CreateAPIError, IsAPIForbiddenChallenge } from './MangaFire';

describe('MangaFire API refusal', () => {

    it('Should classify a JSON 403 (retired key) as a site API refusal, not a challenge', () => {
        const body = '{"message":"This page is out of date. Reload it.","code":"key_retired"}';
        expect(IsAPIForbiddenChallenge(403, null, body)).toBe(false);
        const error = CreateAPIError(403, body);
        expect(error.name).toBe('APIError');
        expect(error.status).toBe(403);
        expect(error.message).toContain('MangaFire site API refused the request (HTTP 403)');
        expect(error.message).toContain('key_retired');
    });

    it('Should still route a real Cloudflare challenge on 403 to challenge recovery', () => {
        expect(IsAPIForbiddenChallenge(403, 'challenge', '')).toBe(true);
        expect(IsAPIForbiddenChallenge(403, null, '<html><script src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x.js"></script></html>')).toBe(true);
        expect(IsAPIForbiddenChallenge(200, 'challenge', '')).toBe(false);
        expect(IsAPIForbiddenChallenge(404, null, '{"message":"Not found"}')).toBe(false);
    });

    it('Should keep a separate message for other API errors', () => {
        const error = CreateAPIError(404, '{"message":"Not found"}');
        expect(error.status).toBe(404);
        expect(error.message).toBe('MangaFire API error (HTTP 404): {"message":"Not found"}');
    });

});
