import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const scriptSource = path.join(repoRoot, 'scripts', 'release-notes.mjs');
const eol = '\r\n';

class Sandbox {

    public readonly dir: string;
    public readonly script: string;

    public constructor() {
        this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-notes-'));
        const scriptsDir = path.join(this.dir, 'scripts');
        fs.mkdirSync(scriptsDir, { recursive: true });
        this.script = path.join(scriptsDir, 'release-notes.mjs');
        fs.copyFileSync(scriptSource, this.script);
        this.WriteChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [3.0.61] - 2026-12-27',
            '',
            '### Corrigé',
            '',
            '- **MangaFire** : clés mises à jour.',
            '',
            '## [3.0.60] - 2026-12-26',
            '',
            '### Corrigé',
            '',
            '- Ancienne note.',
            '',
        ]);
        this.WriteEnglishChangelog([
            '# Changelog',
            '',
            'Intro.',
            '',
            '## [3.0.61] - 2026-12-27',
            '',
            '### Fixed',
            '',
            '- **MangaFire**: keys updated.',
            '',
            '## [3.0.60] - 2026-12-26',
            '',
            '### Fixed',
            '',
            '- Old note.',
            '',
        ]);
    }

    public WriteChangelog(lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, 'CHANGELOG.md'), lines.join(eol));
    }

    public WriteEnglishChangelog(lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, 'CHANGELOG.en.md'), lines.join(eol));
    }

    public Run(args: string[]): ReturnType<typeof spawnSync> {
        return spawnSync(process.execPath, [ this.script, ...args ], { encoding: 'utf8', cwd: this.dir });
    }

    public Dispose(): void {
        fs.rmSync(this.dir, { recursive: true, force: true });
    }
}

describe('release-notes.mjs', () => {

    let sandbox: Sandbox;

    beforeEach(() => {
        sandbox = new Sandbox();
    });

    afterEach(() => {
        sandbox.Dispose();
    });

    it('Should build a bilingual body from both changelogs and print it', () => {
        const result = sandbox.Run([ '3.0.61' ]);
        expect(result.status).toBe(0);
        const body = result.stdout;
        expect(body).toContain('## ChainsmokerNeko 3.0.61');
        expect(body).toContain('### 🇫🇷 Français');
        expect(body).toContain('#### Corrigé');
        expect(body).toContain('- **MangaFire** : clés mises à jour.');
        expect(body).toContain('### 🇬🇧 English');
        expect(body).toContain('#### Fixed');
        expect(body).toContain('- **MangaFire**: keys updated.');
        expect(body.indexOf('Français')).toBeLessThan(body.indexOf('English'));
        expect(body).toContain('**Full Changelog**: https://github.com/Endymi0n74/ChainsmokerNeko/compare/3.0.60...3.0.61');
        expect(body).not.toContain('Ancienne note.');
        expect(body).not.toContain('Old note.');
    });

    it('Should write the body to the output file', () => {
        const result = sandbox.Run([ '--output', 'notes.md', '3.0.61' ]);
        expect(result.status).toBe(0);
        expect(result.stdout).not.toContain('## ChainsmokerNeko 3.0.61');
        expect(result.stdout).toContain('notes.md');
        const written = fs.readFileSync(path.join(sandbox.dir, 'notes.md'), 'utf8');
        expect(written).toContain('## ChainsmokerNeko 3.0.61');
        expect(written).toContain('- **MangaFire** : clés mises à jour.');
        expect(written).toContain('- **MangaFire**: keys updated.');
    });

    it('Should refuse a version missing from the French changelog', () => {
        const result = sandbox.Run([ '3.0.62' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CHANGELOG.md has no section for version 3.0.62');
    });

    it('Should refuse a placeholder section', () => {
        sandbox.WriteEnglishChangelog([
            '# Changelog',
            '',
            '## [3.0.61] - 2026-12-27',
            '',
            '### Fixed',
            '',
            '- _To be completed._',
            '',
            '## [3.0.60] - 2026-12-26',
            '',
            '### Fixed',
            '',
            '- Old note.',
            '',
        ]);
        const result = sandbox.Run([ '3.0.61' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CHANGELOG.en.md section for version 3.0.61');
    });

    it('Should omit the compare link when there is no previous version', () => {
        sandbox.WriteChangelog([
            '# Changelog',
            '',
            '## [1.0.0] - 2026-01-01',
            '',
            '### Ajouté',
            '',
            '- Chose.',
            '',
        ]);
        sandbox.WriteEnglishChangelog([
            '# Changelog',
            '',
            '## [1.0.0] - 2026-01-01',
            '',
            '### Added',
            '',
            '- Thing.',
            '',
        ]);
        const result = sandbox.Run([ '1.0.0' ]);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('## ChainsmokerNeko 1.0.0');
        expect(result.stdout).not.toContain('Full Changelog');
    });

    it('Should refuse when no version is provided', () => {
        const result = sandbox.Run([]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Usage');
    });

    it('Should refuse an output option without a file', () => {
        const result = sandbox.Run([ '3.0.61', '--output' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Usage');
    });

    it('Should accept the --output=<file> form', () => {
        const result = sandbox.Run([ '3.0.61', '--output=notes.md' ]);
        expect(result.status).toBe(0);
        const written = fs.readFileSync(path.join(sandbox.dir, 'notes.md'), 'utf8');
        expect(written).toContain('## ChainsmokerNeko 3.0.61');
    });

    it('Should refuse an unknown option', () => {
        const result = sandbox.Run([ '3.0.61', '--bogus' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Unknown option: --bogus');
    });

    it('Should refuse an unexpected extra argument', () => {
        const result = sandbox.Run([ '3.0.61', 'extra' ]);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('Unexpected argument: extra');
    });
});
