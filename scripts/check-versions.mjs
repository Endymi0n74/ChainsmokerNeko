import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Guardrail: every versioned package manifest in the monorepo (the package.json
 * files and the Rust/Tauri package manifests) must carry the same version before a
 * build or release. A single source of truth prevents releasing bundles whose
 * embedded manifests disagree (the Electron build stamps its own package.json and
 * the Rust variant is published in parallel from the same tag).
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const packageManifests = [
    'package.json',
    'web/package.json',
    'app/electron/package.json',
    'app/electron/build/package.json',
];

const rustManifests = [
    {
        manifestPath: 'app/rust/src-tauri/Cargo.toml',
        extract: raw => raw.match(/\[package\][\s\S]*?\r?\nversion = "([^"]+)"/)?.[1],
    },
    {
        manifestPath: 'app/rust/src-tauri/Cargo.lock',
        extract: raw => raw.match(/name = "chainsmokerneko-rust"\r?\nversion = "([^"]+)"/)?.[1],
    },
    {
        manifestPath: 'app/rust/src-tauri/tauri.conf.json',
        extract: raw => {
            try {
                return JSON.parse(raw).version;
            } catch {
                throw new Error('Invalid JSON in app/rust/src-tauri/tauri.conf.json');
            }
        },
    },
];

const manifests = [
    ...packageManifests.map(manifestPath => {
        const file = path.join(root, manifestPath);
        const raw = fs.readFileSync(file, 'utf8');
        let version;
        try {
            ({ version } = JSON.parse(raw));
        } catch {
            throw new Error(`Invalid JSON in ${manifestPath}`);
        }
        if(typeof version !== 'string' || version.length === 0) {
            throw new Error(`Missing "version" field in ${manifestPath}`);
        }
        return { manifestPath, version };
    }),
    ...rustManifests.map(({ manifestPath, extract }) => {
        const file = path.join(root, manifestPath);
        const raw = fs.readFileSync(file, 'utf8');
        const version = extract(raw);
        if(typeof version !== 'string' || version.length === 0) {
            throw new Error(`Missing "version" field in ${manifestPath}`);
        }
        return { manifestPath, version };
    }),
];

const expected = manifests[0].version;
const mismatches = manifests.filter(manifest => manifest.version !== expected);

if(mismatches.length > 0) {
    for(const { manifestPath, version } of manifests) {
        console.error(`- ${manifestPath}: ${version}`);
    }
    console.error(`Version mismatch: expected every manifest to be '${expected}'.`);
    process.exit(1);
}

console.log(`All manifests share version ${expected}.`);
