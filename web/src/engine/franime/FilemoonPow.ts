import { FranimeError } from './Types';

const StateSize = 512;
const StateMask = StateSize - 1;
const MixRounds = 2;
const MixConstantA = 2654435761;
const MixConstantB = 2246822519;

export interface FilemoonPowOptions {
    maxIterations?: number;
    timeBudgetMs?: number;
    yieldEvery?: number;
    now?: () => number;
    sleep?: (delayMs: number) => Promise<void>;
}

function RotateRight(value: number, bits: number): number {
    const right = value >>> 32 - bits;
    return (value << bits | right) >>> 0;
}

function MixLane(state: Uint32Array): void {
    state[0] = state[0] + state[1] >>> 0;
    state[3] = RotateRight(state[3] ^ state[0], 16);
    state[2] = state[2] + state[3] >>> 0;
    state[1] = RotateRight(state[1] ^ state[2], 12);
    state[0] = state[0] + state[1] >>> 0;
    state[3] = RotateRight(state[3] ^ state[0], 8);
    state[2] = state[2] + state[3] >>> 0;
    state[1] = RotateRight(state[1] ^ state[2], 7);
}

function StringToBytes(value: string): Uint8Array {
    const bytes = new Uint8Array(value.length);
    for (let index = 0; index < value.length; index++) {
        bytes[index] = value.charCodeAt(index) & 255;
    }
    return bytes;
}

/**
 * Port of the client-side hash ("gr" in filemoon's pow bundle). It is NOT
 * SHA-256 despite the server advertising "sha256-leading-zero-bits".
 */
export function HashGr(input: Uint8Array): Uint32Array {
    const state = new Uint32Array([ 1779033703, 3144134277, 1013904242, 2773480762 ]);
    for (let index = 0; index < input.length; index++) {
        state[0] = state[0] + input[index] >>> 0;
        state[0] = RotateRight(state[0], 7);
        MixLane(state);
    }
    for (let index = 0; index < 8; index++) {
        MixLane(state);
    }
    const lanes = new Uint32Array(StateSize);
    for (let index = 0; index < StateSize; index++) {
        MixLane(state);
        lanes[index] = (state[0] ^ state[2]) >>> 0;
    }
    for (let round = 0; round < MixRounds; round++) {
        for (let index = 0; index < StateSize; index++) {
            const source = lanes[index] & StateMask;
            let value = lanes[index] + lanes[source] >>> 0;
            value = RotateRight(value, 13);
            value = (value ^ Math.imul(lanes[index + 1 & StateMask], MixConstantA)) >>> 0;
            lanes[index] = value;
            state[0] = (state[0] ^ value) >>> 0;
            MixLane(state);
        }
    }
    const output = new Uint32Array(8);
    const chunk = StateSize / 8;
    for (let index = 0; index < 8; index++) {
        MixLane(state);
        let accumulator = state[0];
        const offset = index * chunk;
        for (let laneIndex = 0; laneIndex < chunk; laneIndex++) {
            const lane = lanes[offset + laneIndex];
            accumulator = accumulator + lane >>> 0;
            accumulator = RotateRight(accumulator, 5);
            accumulator = (accumulator ^ Math.imul(lane, MixConstantB)) >>> 0;
        }
        output[index] = (accumulator ^ state[2]) >>> 0;
    }
    return output;
}

export function LeadingZeroBits(words: Uint32Array): number {
    let bits = 0;
    for (let index = 0; index < words.length; index++) {
        const word = words[index];
        if (word === 0) {
            bits += 32;
            continue;
        }
        return bits + Math.clz32(word);
    }
    return bits;
}

export function HashGrString(value: string): Uint32Array {
    return HashGr(StringToBytes(value));
}

export async function SolveFilemoonPow(nonce: string, difficulty: number, options: FilemoonPowOptions = {}): Promise<string> {
    if (!Number.isFinite(difficulty) || difficulty <= 0) {
        return '0';
    }
    const target = Math.ceil(difficulty);
    const maxIterations = options.maxIterations ?? 50_000_000;
    const timeBudgetMs = options.timeBudgetMs ?? 20_000;
    const yieldEvery = Math.max(1, options.yieldEvery ?? 1024);
    const now = options.now ?? (() => Date.now());
    const sleep = options.sleep ?? (delayMs => new Promise(resolve => setTimeout(resolve, delayMs)));
    const prefix = `${nonce}:`;
    const started = now();
    let counter = 0;
    while (counter < maxIterations) {
        const chunkEnd = Math.min(counter + yieldEvery, maxIterations);
        for (; counter < chunkEnd; counter++) {
            if (LeadingZeroBits(HashGrString(prefix + counter)) >= target) {
                return String(counter);
            }
        }
        if (now() - started > timeBudgetMs) {
            throw new FranimeError('filemoon : délai dépassé lors de la résolution du défi anti-bot.', 'EXTRACTION_FAILED');
        }
        await sleep(0);
    }
    throw new FranimeError('filemoon : aucune solution trouvée pour le défi anti-bot.', 'EXTRACTION_FAILED');
}
