const ChunkSize = 0x8000;

export function Base64UrlEncode(value: ArrayBuffer | Uint8Array): string {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += ChunkSize) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + ChunkSize));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function Base64UrlToBytes(value: string): Uint8Array {
    let normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/');
    while (normalized.length % 4 !== 0) {
        normalized += '=';
    }
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

export function TextToBytes(value: string): Uint8Array {
    return new TextEncoder().encode(value);
}

export function BytesToBinaryText(bytes: Uint8Array): string {
    let text = '';
    for (let offset = 0; offset < bytes.length; offset += ChunkSize) {
        text += String.fromCharCode(...bytes.subarray(offset, offset + ChunkSize));
    }
    return text;
}

export function ToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
