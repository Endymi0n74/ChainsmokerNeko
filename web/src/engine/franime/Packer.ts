const BaseAlphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Matches the Dean Edwards packer used by uqload: eval(function(p,a,c,k,e,d){...}('payload',base,count,'words'.split('|')))
const PackerPattern = /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[a-z]\s*\)\s*\{[\s\S]*?\}\s*\(\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])((?:\\.|(?!\5)[\s\S])*?)\5\s*\.split\s*\(\s*(['"])\|\s*\7\s*\)/g;

function EscapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function EncodeBase(value: number, radix: number): string | null {
    if (radix < 2 || radix > BaseAlphabet.length) {
        return null;
    }
    if (value === 0) {
        return BaseAlphabet[0];
    }
    let remaining = value;
    let encoded = '';
    while (remaining > 0) {
        encoded = BaseAlphabet[remaining % radix] + encoded;
        remaining = Math.floor(remaining / radix);
    }
    return encoded;
}

export function UnescapeJsString(value: string): string {
    let result = '';
    for (let index = 0; index < value.length; index++) {
        const char = value[index];
        if (char !== '\\') {
            result += char;
            continue;
        }
        const next = value[++index];
        if (next === undefined) {
            break;
        }
        switch (next) {
            case 'n': result += '\n'; break;
            case 'r': result += '\r'; break;
            case 't': result += '\t'; break;
            case 'b': result += '\b'; break;
            case 'f': result += '\f'; break;
            case 'v': result += '\v'; break;
            case '0': result += '\0'; break;
            case 'x': {
                const hex = value.slice(index + 1, index + 3);
                if (/^[0-9a-fA-F]{2}$/.test(hex)) {
                    result += String.fromCharCode(Number.parseInt(hex, 16));
                    index += 2;
                } else {
                    result += next;
                }
                break;
            }
            case 'u': {
                const hex = value.slice(index + 1, index + 5);
                if (/^[0-9a-fA-F]{4}$/.test(hex)) {
                    result += String.fromCharCode(Number.parseInt(hex, 16));
                    index += 4;
                } else {
                    result += next;
                }
                break;
            }
            default:
                result += next;
        }
    }
    return result;
}

export function DecodePackerPayload(payload: string, radix: number, count: number, keywords: string[]): string {
    let unpacked = payload;
    for (let index = count - 1; index >= 0; index--) {
        const keyword = keywords[index];
        if (!keyword) {
            continue;
        }
        const token = EncodeBase(index, radix);
        if (!token) {
            continue;
        }
        unpacked = unpacked.replace(new RegExp(`\\b${EscapeRegExp(token)}\\b`, 'g'), () => keyword);
    }
    return unpacked;
}

export function UnpackPackerScripts(source: string): string[] {
    const scripts: string[] = [];
    const pattern = new RegExp(PackerPattern.source, 'g');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source)) !== null) {
        const payload = UnescapeJsString(match[2]);
        const radix = Number.parseInt(match[3], 10);
        const count = Number.parseInt(match[4], 10);
        const keywords = match[6].split('|');
        if (!Number.isFinite(radix) || !Number.isFinite(count) || count <= 0) {
            continue;
        }
        scripts.push(DecodePackerPayload(payload, radix, count, keywords));
    }
    return scripts;
}
