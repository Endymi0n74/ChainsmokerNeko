import { describe, expect, it } from 'vitest';
import { DecodePackerPayload, UnescapeJsString, UnpackPackerScripts } from './Packer';

describe('Dean Edwards packer decoder', () => {

    it('unpacks a simple packed script with base 36 tokens', () => {
        const source = `eval(function(p,a,c,k,e,d){return p}('0=1;2="3";',36,4,'file|url|src|m3u8'.split('|')))`;
        const unpacked = UnpackPackerScripts(source);
        expect(unpacked).toEqual([ 'file=url;src="m3u8";' ]);
    });

    it('decodes multi-character base 36 tokens', () => {
        const keywords = Array.from({ length: 12 }, (_value, index) => index === 10 ? 'https://stream.example/master.m3u8' : `word${index}`);
        const decoded = DecodePackerPayload('a+"b"', 36, 12, keywords);
        expect(decoded).toBe('https://stream.example/master.m3u8+"word11"');
    });

    it('unescapes common JavaScript string escapes', () => {
        expect(UnescapeJsString('a\\/b\\x2fc\\u003d\\n\\\'')).toBe('a/b/c=\n\'');
    });

    it('unpacks a payload with escaped quotes', () => {
        const source = `eval(function(p,a,c,k,e,d){return p}('0=\"1\";',2,2,'src|https://strm.uqload.vc/hls/master.m3u8'.split('|')))`;
        const unpacked = UnpackPackerScripts(source);
        expect(unpacked).toEqual([ 'src="https://strm.uqload.vc/hls/master.m3u8";' ]);
    });

    it('ignores scripts that are not packed', () => {
        expect(UnpackPackerScripts('<script>var player = 1;</script>')).toEqual([]);
        expect(DecodePackerPayload('abc', 1, 1, [ 'x' ])).toBe('abc');
    });
});
