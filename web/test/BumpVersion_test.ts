import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const scriptSource = path.join(repoRoot, 'scripts', 'bump-version.mjs');
const eol = '\r\n';

class Sandbox {

    public readonly dir: string;
    public readonly script: string;

    public constructor() {
        this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bump-version-'));
        const scriptsDir = path.join(this.dir, 'scripts');
        fs.mkdirSync(scriptsDir, { recursive: true });
        fs.mkdirSync(path.join(this.dir, 'web'), { recursive: true });
        fs.mkdirSync(path.join(this.dir, 'app', 'electron'), { recursive: true });
        fs.mkdirSync(path.join(this.dir, 'app', 'electron', 'build'), { recursive: true });
        fs.mkdirSync(path.join(this.dir, 'app', 'rust', 'src-tauri'), { recursive: true });
        this.script = path.join(scriptsDir, 'bump-version.mjs');
        fs.copyFileSync(scriptSource, this.script);
        this.WriteManifest('package.json', '2.0.4');
        this.WriteManifest('web/package.json', '2.0.4');
        this.WriteManifest('app/electron/package.json', '2.0.4');
        this.WriteManifest('app/electron/build/package.json', '2.0.4');
        this.WriteRustManifests('2.0.4');
        this.WriteReadme('README.md', [
            '# ChainsmokerNeko',
            '',
            'La dernière release est la **2.0.4**.',
            '',
            '- `ChainsmokerNeko-Rust-v2.0.4-win32-x64.zip`',
            '',
        ]);
        this.WriteReadme('README.en.md', [
            '# ChainsmokerNeko',
            '',
            'The latest release is **2.0.4**.',
            '',
            '- `ChainsmokerNeko-Rust-v2.0.4-win32-x64.zip`',
            '',
        ]);
        this.WriteChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [2.0.4] - 2026-08-18',
            '',
            '### Ajouté',
            '',
            '- Chose.',
            '',
        ]);
        this.WriteEnglishChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [2.0.4] - 2026-08-18',
            '',
            '### Added',
            '',
            '- Thing.',
            '',
        ]);
    }

    public WriteManifest(relativePath: string, version: string): void {
        const content = '{\n    "version": "' + version + '",\n    "name": "test"\n}\n';
        fs.writeFileSync(path.join(this.dir, relativePath), content.replace(/\n/g, eol));
    }

    public WriteRustManifests(version: string): void {
        fs.writeFileSync(
            path.join(this.dir, 'app', 'rust', 'src-tauri', 'Cargo.toml'),
            `[package]\nname = "chainsmokerneko-rust"\nversion = "${version}"\n\n[dependencies]\ntauri = { version = "2.13.1" }\n`,
        );
        fs.writeFileSync(
            path.join(this.dir, 'app', 'rust', 'src-tauri', 'tauri.conf.json'),
            `{\n    "productName": "ChainsmokerNeko Rust",\n    "version": "${version}"\n}\n`,
        );
        fs.writeFileSync(
            path.join(this.dir, 'app', 'rust', 'src-tauri', 'Cargo.lock'),
            `version = 4\n\n[[package]]\nname = "adler2"\nversion = "2.0.1"\n\n[[package]]\nname = "chainsmokerneko-rust"\nversion = "${version}"\n`,
        );
    }

    public ReadRustManifest(name: string): string {
        return fs.readFileSync(path.join(this.dir, 'app', 'rust', 'src-tauri', name), 'utf8');
    }

    public WriteChangelog(lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, 'CHANGELOG.md'), lines.join(eol));
    }

    public WriteEnglishChangelog(lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, 'CHANGELOG.en.md'), lines.join(eol));
    }

    public RemoveEnglishChangelog(): void {
        fs.rmSync(path.join(this.dir, 'CHANGELOG.en.md'));
    }

    public WriteReadme(name: string, lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, name), lines.join(eol));
    }

    public ReadReadme(name: string): string {
        return fs.readFileSync(path.join(this.dir, name), 'utf8');
    }

    public ReadVersion(relativePath: string): string {
        return JSON.parse(fs.readFileSync(path.join(this.dir, relativePath), 'utf8')).version;
    }

    public ReadChangelog(): string {
        return fs.readFileSync(path.join(this.dir, 'CHANGELOG.md'), 'utf8');
    }

    public ReadEnglishChangelog(): string {
        return fs.readFileSync(path.join(this.dir, 'CHANGELOG.en.md'), 'utf8');
    }

    public Run(args: string[]): ReturnType<typeof spawnSync> {
        return spawnSync(process.execPath, [ this.script, ...args ], { encoding: 'utf8' });
    }

    public Dispose(): void {
        fs.rmSync(this.dir, { recursive: true, force: true });
    }
}

describe('bump-version.mjs', () => {

    let sandbox: Sandbox;

    beforeEach(() => {
        sandbox = new Sandbox();
    });

    afterEach(() => {
        sandbox.Dispose();
    });

    it('Should bump all manifests and insert a changelog entry', () => {
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).toBe(0);
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.5');
        expect(sandbox.ReadVersion('web/package.json')).toBe('2.0.5');
        expect(sandbox.ReadVersion('app/electron/package.json')).toBe('2.0.5');
        expect(sandbox.ReadVersion('app/electron/build/package.json')).toBe('2.0.5');
        expect(sandbox.ReadRustManifest('Cargo.toml')).toContain('name = "chainsmokerneko-rust"\nversion = "2.0.5"');
        expect(sandbox.ReadRustManifest('Cargo.toml')).toContain('tauri = { version = "2.13.1" }');
        expect(sandbox.ReadRustManifest('tauri.conf.json')).toContain('"version": "2.0.5"');
        const lockfile = sandbox.ReadRustManifest('Cargo.lock');
        expect(lockfile).toContain('name = "chainsmokerneko-rust"\nversion = "2.0.5"');
        expect(lockfile).toContain('name = "adler2"\nversion = "2.0.1"');
        const changelog = sandbox.ReadChangelog();
        expect(changelog).toContain('## [2.0.5] -');
        expect(changelog).toContain('### Ajouté');
        expect(changelog).toContain('_À compléter._');
        expect(changelog.indexOf('## [2.0.5]')).toBeLessThan(changelog.indexOf('## [2.0.4]'));
        expect(changelog.includes('\r\n')).toBe(true);
        const englishChangelog = sandbox.ReadEnglishChangelog();
        expect(englishChangelog).toContain('## [2.0.5] -');
        expect(englishChangelog).toContain('### Added');
        expect(englishChangelog).toContain('_To be completed._');
        expect(englishChangelog.indexOf('## [2.0.5]')).toBeLessThan(englishChangelog.indexOf('## [2.0.4]'));
        expect(englishChangelog.includes('\r\n')).toBe(true);
        const readme = sandbox.ReadReadme('README.md');
        expect(readme).toContain('La dernière release est la **2.0.5**.');
        expect(readme).toContain('ChainsmokerNeko-Rust-v2.0.5-win32-x64.zip');
        expect(readme).not.toContain('2.0.4');
        const englishReadme = sandbox.ReadReadme('README.en.md');
        expect(englishReadme).toContain('The latest release is **2.0.5**.');
        expect(englishReadme).toContain('ChainsmokerNeko-Rust-v2.0.5-win32-x64.zip');
        expect(englishReadme).not.toContain('2.0.4');
    });

    it('Should refuse to bump when the manifests are misaligned', () => {
        sandbox.WriteManifest('web/package.json', '2.0.3');
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('NOT aligned');
        // Nothing was written.
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadVersion('web/package.json')).toBe('2.0.3');
        expect(sandbox.ReadVersion('app/electron/package.json')).toBe('2.0.4');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
    });

    it('Should refuse to bump when a Rust manifest is misaligned', () => {
        const cargoToml = sandbox.ReadRustManifest('Cargo.toml').replace('version = "2.0.4"', 'version = "2.0.3"');
        fs.writeFileSync(path.join(sandbox.dir, 'app', 'rust', 'src-tauri', 'Cargo.toml'), cargoToml);
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Rust manifests are NOT aligned');
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadRustManifest('tauri.conf.json')).toContain('"version": "2.0.4"');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
    });

    it('Should refuse to bump to the current version', () => {
        const result = sandbox.Run([ '2.0.4' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('already the current version');
    });

    it('Should refuse an invalid semver', () => {
        const result = sandbox.Run([ 'banana' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Invalid version');
    });

    it('Should refuse when the French changelog already contains the target entry', () => {
        sandbox.WriteChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [2.0.5] - 2026-08-18',
            '',
            '## [2.0.4] - 2026-08-18',
            '',
        ]);
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CHANGELOG.md already contains');
    });

    it('Should refuse when the English changelog already contains the target entry', () => {
        sandbox.WriteEnglishChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [2.0.5] - 2026-08-18',
            '',
            '## [2.0.4] - 2026-08-18',
            '',
        ]);
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CHANGELOG.en.md already contains');
    });

    it('Should refuse when the English changelog is missing', () => {
        sandbox.RemoveEnglishChangelog();
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CHANGELOG.en.md not found');
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
    });

    it('Should not modify anything in dry-run mode', () => {
        const result = sandbox.Run([ '2.0.5', '--dry-run' ]);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('[dry-run]');
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
        expect(sandbox.ReadEnglishChangelog()).not.toContain('## [2.0.5]');
        expect(result.stdout).toContain('[dry-run] README.md: 2.0.4 -> 2.0.5');
        expect(result.stdout).toContain('[dry-run] README.en.md: 2.0.4 -> 2.0.5');
        expect(sandbox.ReadReadme('README.md')).toContain('2.0.4');
        expect(sandbox.ReadReadme('README.en.md')).toContain('2.0.4');
    });

    it('Should refuse to bump when a README does not carry the current version', () => {
        sandbox.WriteReadme('README.md', [
            '# ChainsmokerNeko',
            '',
            'La dernière release est la **2.0.3**.',
            '',
        ]);
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Unexpected layout in README.md');
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
        expect(sandbox.ReadReadme('README.md')).toContain('2.0.3');
        expect(sandbox.ReadReadme('README.en.md')).toContain('2.0.4');
    });

    it('Should refuse to bump when the English README is missing', () => {
        fs.rmSync(path.join(sandbox.dir, 'README.en.md'));
        const result = sandbox.Run([ '2.0.5' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('README.en.md not found');
        expect(sandbox.ReadVersion('package.json')).toBe('2.0.4');
        expect(sandbox.ReadReadme('README.md')).toContain('2.0.4');
        expect(sandbox.ReadChangelog()).not.toContain('## [2.0.5]');
    });

    it('Should refuse when no version is provided', () => {
        const result = sandbox.Run([]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Usage');
    });
});
