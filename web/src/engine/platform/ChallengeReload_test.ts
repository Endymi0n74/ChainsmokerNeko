import { describe, expect, it } from 'vitest';
import {
    AddClosedShadowRootWidget, AddConclusiveClearanceRotation,
    HasClosedShadowRootWidget, IsClearanceRotationConclusive,
} from './ChallengeReload';

// Declarations are module state shared by every connector: the checks below prove that a site's
// declaration only covers that site's own URLs, so fixing one connector can never change how
// another one resolves its challenge.
const OWNER = /^https:\/\/(?:www\.)?closed-shadow-test\.invalid(?:\/|$)/;
const OWNER_URL = 'https://www.closed-shadow-test.invalid/mangas/?p=1';
const FOREIGN_URL = 'https://www.mangafire.to/manga/example/';

describe('ChallengeReload site declarations', () => {

    it('Should only report the closed-shadow-root widget for the site which declared it', () => {
        expect(HasClosedShadowRootWidget(OWNER_URL)).toBe(false);
        AddClosedShadowRootWidget(OWNER);
        expect(HasClosedShadowRootWidget(OWNER_URL)).toBe(true);
        expect(HasClosedShadowRootWidget(FOREIGN_URL)).toBe(false);
    });

    it('Should only report a conclusive clearance rotation for the site which declared it', () => {
        expect(IsClearanceRotationConclusive(OWNER_URL)).toBe(false);
        AddConclusiveClearanceRotation(OWNER);
        expect(IsClearanceRotationConclusive(OWNER_URL)).toBe(true);
        expect(IsClearanceRotationConclusive(FOREIGN_URL)).toBe(false);
    });

    it('Should keep the two declarations independent', () => {
        // A site may need one without the other; sharing module state must not couple them.
        const ONLY_ROTATION = /^https:\/\/(?:www\.)?rotation-only-test\.invalid(?:\/|$)/;
        AddConclusiveClearanceRotation(ONLY_ROTATION);
        expect(IsClearanceRotationConclusive('https://rotation-only-test.invalid/')).toBe(true);
        expect(HasClosedShadowRootWidget('https://rotation-only-test.invalid/')).toBe(false);
    });
});
