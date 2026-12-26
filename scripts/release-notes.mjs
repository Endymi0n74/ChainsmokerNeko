import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Build the GitHub release body from the French and English changelog sections of a version.
 *
 * The release job calls this script with the pushed tag so the published notes always match
 * CHANGELOG.md and CHANGELOG.en.md, instead of GitHub's default body. The body shows the
 * French section first, then the English one, then a Full Changelog link to the previous
 * version (the next version heading in CHANGELOG.md, when present). The changelog
 * subsections (###) are demoted to #### so they nest under the language headings.
 *
 * Usage:
 *   node scripts/release-notes.mjs 3.0.61
 *   node scripts/release-notes.mjs 3.0.61 --output release-notes.md
 *
 * Exit code 0 only when both changelog sections exist and are filled.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const usage = 'Usage: node scripts/release-notes.mjs <version> [--output <file>]';
const args = process.argv.slice(2);
let outputFile = null;
let outputRequested = false;
let versionArg = null;
for(let index = 0; index < args.length; index++) {
    const arg = args[index];
    if(arg === '--output') {
        outputRequested = true;
        const value = args[index + 1];
        outputFile = value && !value.startsWith('--') ? value : null;
        index++;
    } else if(arg.startsWith('--output=')) {
        outputRequested = true;
        outputFile = arg.slice('--output='.length) || null;
    } else if(arg.startsWith('-')) {
        console.error(`Unknown option: ${arg}.`);
        console.error(usage);
        process.exit(1);
    } else if(versionArg === null) {
        versionArg = arg;
    } else {
        console.error(`Unexpected argument: ${arg}.`);
        console.error(usage);
        process.exit(1);
    }
}

if(!versionArg || (outputRequested && !outputFile)) {
    console.error(usage);
    process.exit(1);
}
const version = versionArg.replace(/^v/, '');
const headingPattern = /^## \[([^\]]+)\]/;

function ReadChangelog(relativePath) {
    const file = path.join(root, relativePath);
    try {
        return fs.readFileSync(file, 'utf8').split(/\r?\n/);
    } catch {
        console.error(`${relativePath} not found.`);
        process.exit(1);
    }
}

function ExtractSection(lines, relativePath) {
    const start = lines.findIndex(line => headingPattern.exec(line)?.[1] === version);
    if(start === -1) {
        console.error(`${relativePath} has no section for version ${version}.`);
        process.exit(1);
    }
    let end = start + 1;
    while(end < lines.length && !lines[end].startsWith('## [')) {
        end++;
    }
    const content = lines.slice(start + 1, end).join('\n').trim();
    if(content.length === 0 || content.includes('_À compléter._') || content.includes('_To be completed._')) {
        console.error(`${relativePath} section for version ${version} is empty or still a placeholder.`);
        process.exit(1);
    }
    return {
        content: content.split('\n').map(line => line.startsWith('### ') ? `#${line}` : line).join('\n'),
        previous: lines.slice(end).map(line => headingPattern.exec(line)?.[1]).find(entry => entry && /^\d+\.\d+\.\d+/.test(entry)) ?? null,
    };
}

const french = ExtractSection(ReadChangelog('CHANGELOG.md'), 'CHANGELOG.md');
const english = ExtractSection(ReadChangelog('CHANGELOG.en.md'), 'CHANGELOG.en.md');
const repository = process.env.GITHUB_REPOSITORY || 'Endymi0n74/ChainsmokerNeko';
const previous = french.previous ?? english.previous;

const sections = [
    `## ChainsmokerNeko ${version}`,
    '',
    '### 🇫🇷 Français',
    '',
    french.content,
    '',
    '### 🇬🇧 English',
    '',
    english.content,
];
if(previous) {
    sections.push('', '---', '', `**Full Changelog**: https://github.com/${repository}/compare/${previous}...${version}`);
}
const body = `${sections.join('\n')}\n`;

if(outputFile) {
    fs.writeFileSync(path.resolve(process.cwd(), outputFile), body);
    console.log(`Release notes for ${version} written to ${outputFile} (${body.length} characters).`);
} else {
    process.stdout.write(body);
}
