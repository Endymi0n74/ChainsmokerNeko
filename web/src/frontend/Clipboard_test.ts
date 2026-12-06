import { describe, it, expect } from 'vitest';
import { IsEditablePasteTarget, IsModalPasteTarget, ParseClipboardURL } from './Clipboard';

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

describe('clipboard.IsModalPasteTarget', () => {

    it('Should recognize a Fluent dialog', () => {
        expect(IsModalPasteTarget({ tagName: 'FLUENT-DIALOG' } as unknown as EventTarget)).toBe(true);
    });

    it('Should recognize a native dialog', () => {
        expect(IsModalPasteTarget({ tagName: 'DIALOG' } as unknown as EventTarget)).toBe(true);
    });

    it('Should recognize an element nested in a modal', () => {
        const closest = () => ({}) as Element;
        expect(IsModalPasteTarget({ tagName: 'BUTTON', closest } as unknown as EventTarget)).toBe(true);
    });

    it('Should ignore ordinary elements and missing targets', () => {
        const closest = () => null;
        expect(IsModalPasteTarget({ tagName: 'BUTTON', closest } as unknown as EventTarget)).toBe(false);
        expect(IsModalPasteTarget({ tagName: 'DIV' } as unknown as EventTarget)).toBe(false);
        expect(IsModalPasteTarget(null)).toBe(false);
    });
});
