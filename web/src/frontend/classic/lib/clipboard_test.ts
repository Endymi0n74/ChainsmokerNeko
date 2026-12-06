import { describe, it, expect } from 'vitest';
import { IsEditablePasteTarget, ParseClipboardURL } from './clipboard';

describe('clipboard.ParseClipboardURL', () => {

    it('Should parse an absolute HTTP URL', () => {
        expect(ParseClipboardURL('http://example.com/manga/1')?.href).toBe('http://example.com/manga/1');
    });

    it('Should parse an absolute HTTPS URL and trim surrounding whitespace', () => {
        expect(ParseClipboardURL('  https://example.com/manga/1\n')?.href).toBe('https://example.com/manga/1');
    });

    it('Should reject non-HTTP protocols', () => {
        expect(ParseClipboardURL('file:///C:/manga/1')).toBeUndefined();
        expect(ParseClipboardURL('javascript:alert(1)')).toBeUndefined();
        expect(ParseClipboardURL('ftp://example.com/manga/1')).toBeUndefined();
    });

    it('Should reject empty text and non-URL text', () => {
        expect(ParseClipboardURL(undefined)).toBeUndefined();
        expect(ParseClipboardURL('   ')).toBeUndefined();
        expect(ParseClipboardURL('not a URL')).toBeUndefined();
    });
});

describe('clipboard.IsEditablePasteTarget', () => {

    it('Should recognize an input as an editable target', () => {
        expect(IsEditablePasteTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    });

    it('Should recognize a textarea as an editable target', () => {
        expect(IsEditablePasteTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    });

    it('Should recognize a contenteditable element as an editable target', () => {
        expect(IsEditablePasteTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    });

    it('Should ignore ordinary elements and missing targets', () => {
        expect(IsEditablePasteTarget({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget)).toBe(false);
        expect(IsEditablePasteTarget({} as unknown as EventTarget)).toBe(false);
        expect(IsEditablePasteTarget(null)).toBe(false);
    });
});
