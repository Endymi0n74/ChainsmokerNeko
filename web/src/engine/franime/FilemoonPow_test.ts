import { describe, expect, it } from 'vitest';
import { HashGrString, LeadingZeroBits, SolveFilemoonPow } from './FilemoonPow';

describe('filemoon proof of work', () => {

    it('finds the known client solution for the captured nonce', async () => {
        const solution = await SolveFilemoonPow('012ef09c8410bd8b27a51004d21b8787', 16);
        expect(solution).toBe('64219');
        expect(LeadingZeroBits(HashGrString(`012ef09c8410bd8b27a51004d21b8787:${solution}`))).toBeGreaterThanOrEqual(16);
    }, 30_000);

    it('returns zero when no difficulty is required', async () => {
        await expect(SolveFilemoonPow('nonce', 0)).resolves.toBe('0');
        await expect(SolveFilemoonPow('nonce', -4)).resolves.toBe('0');
    });

    it('counts leading zero bits across words', () => {
        expect(LeadingZeroBits(new Uint32Array([ 0xffffffff ]))).toBe(0);
        expect(LeadingZeroBits(new Uint32Array([ 0x0000ffff ]))).toBe(16);
        expect(LeadingZeroBits(new Uint32Array([ 0, 0x0000ffff ]))).toBe(48);
    });

    it('stops when the iteration budget is exhausted', async () => {
        await expect(SolveFilemoonPow('nonce', 32, { maxIterations: 4, yieldEvery: 2, sleep: async () => undefined })).rejects.toMatchObject({ code: 'EXTRACTION_FAILED' });
    });
});
