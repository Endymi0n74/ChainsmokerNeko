import path from 'node:path';
import fs from 'node:fs/promises';
import { purge, run } from '../../tools.mjs';

// npm parses a whitespace-only allow-scripts value as an empty policy, while it
// still masks the developer's user-level setting (an empty string falls back).
const EMPTY_ALLOW_SCRIPTS = ' ';

const dirBuild = path.resolve('build');
const pkgFile = 'package.json';
const pkgConfig = JSON.parse(await fs.readFile(pkgFile));
// The packaged application installs the same git dependency as the workspace;
// reuse the root policy so its `prepare` build is explicitly allowed there too.
const rootConfig = JSON.parse(await fs.readFile(path.resolve('..', '..', 'package.json')));
const targetFile = path.resolve(dirBuild, pkgFile);
let targetConfig = {};
try {
    targetConfig = JSON.parse(await fs.readFile(targetFile));
} catch { /* IGNORE */ }

await purge(dirBuild);

const manifest = {
    name: pkgConfig.name,
    //type: pkgConfig.type, // 'commonjs',
    main: pkgConfig.main,
    //'node-main': pkgConfig.main,
    url: pkgConfig.url,
    'node-remote': [
        'http://localhost/*',
        'https://localhost/*',
        'https://app.hakuneko.ovh/*',
        'https://app.hakuneko.download/*',
        'https://*.hakuneko.workers.dev/*',
        `${new URL(pkgConfig.url).origin}/*`,
    ],
    'chromium-args': [
        '--allow-running-insecure-content',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
    ].join(' '),
    'user-agent': targetConfig['user-agent'] ?? null,
    dependencies: pkgConfig.dependencies,
    allowScripts: rootConfig.allowScripts
};

await fs.writeFile(targetFile, JSON.stringify(manifest, null, 4));
// Mask the `allow-scripts` value npm exports from the developer's config: the
// nested install it runs for websocket-rpc would reject it as a CLI flag
// (EALLOWSCRIPTS). The generated manifest's explicit policy authorizes the
// dependency build instead.
await run('npm install --omit=dev', dirBuild, { npm_config_allow_scripts: EMPTY_ALLOW_SCRIPTS });