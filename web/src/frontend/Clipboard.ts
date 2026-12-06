/**
 * Returns `true` when a paste must keep its native behavior because the target is a text field.
 * Duck typing keeps this helper usable in unit tests, where no DOM implementation is loaded.
 */
export function IsEditablePasteTarget(target: EventTarget | null): boolean {
    const element = target as { tagName?: string; isContentEditable?: boolean } | null;
    if (!element) {
        return false;
    }
    const tagName = element.tagName?.toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || element.isContentEditable === true;
}

/**
 * Returns `true` when a paste must be ignored because it happens inside a dialog or modal.
 * Shadow DOM events are retargeted at the document, so callers should check every node of
 * `composedPath()` instead of only the retargeted event target.
 */
export function IsModalPasteTarget(target: EventTarget | null): boolean {
    const element = target as { tagName?: string; closest?: (selector: string) => Element | null } | null;
    if (!element) {
        return false;
    }
    const tagName = element.tagName?.toLowerCase();
    if (tagName === 'dialog' || tagName?.startsWith('fluent-dialog')) {
        return true;
    }
    if (typeof element.closest === 'function') {
        return element.closest('.bx--modal, [role="dialog"], dialog[open]') !== null;
    }
    return false;
}

/**
 * Parses the text carried by a paste event as an absolute HTTP(S) URL.
 * Other clipboard content (plain text, files, javascript: links) is not a bookmark link.
 */
export function ParseClipboardURL(text: string | null | undefined): URL | undefined {
    const content = text?.trim();
    if (!content) {
        return undefined;
    }
    try {
        const url = new URL(content);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined;
    } catch {
        return undefined;
    }
}
