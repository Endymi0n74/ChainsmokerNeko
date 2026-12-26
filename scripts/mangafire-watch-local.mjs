import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Local MangaFire API watch: runs scripts/mangafire-check.mjs from this PC (whose network is not
 * blocked by Cloudflare, unlike GitHub-hosted runners) and opens or updates a GitHub issue with
 * gh when the API answers key_retired or when the check fails (network error, unexpected or
 * undecodable response, Cloudflare challenge), and closes the open alerts when the API accepts
 * the keys again. Started every day by the Windows scheduled task
 * "ChainsmokerNeko-MangaFireWatch" (see scripts/install-mangafire-watch.ps1).
 *
 * Exit codes:
 *   0  API accepts the keys (open alerts closed, or closing failed and was logged)
 *   2  key_retired: the GitHub alert was opened or updated
 *   1  check failed or was inconclusive: the failure alert was opened or updated, or the alert itself failed
 *
 * Environment overrides (tests or another fork): MANGAFIRE_CHECK_ORIGIN, MANGAFIRE_WATCH_REPO,
 * GH_CLI. The log is appended to .tmp/mangafire-watch.log.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logFile = path.join(root, '.tmp', 'mangafire-watch.log');
const repo = process.env.MANGAFIRE_WATCH_REPO || 'Endymi0n74/ChainsmokerNeko';
const ghCli = process.env.GH_CLI || 'gh';
const keyRetiredTitle = 'Alerte MangaFire : clés API v2 retirées (key_retired)';
const checkFailedTitle = 'Alerte MangaFire : le contrôle quotidien échoue';

function Log(message) {
    const line = `[${new Date().toISOString()}] ${message}`;
    console.log(line);
    try {
        fs.mkdirSync(path.dirname(logFile), { recursive: true });
        fs.appendFileSync(logFile, line + '\n');
    } catch (error) {
        console.error(`Cannot write ${logFile}: ${error.message}`);
    }
}

function RunGh(args) {
    const result = spawnSync(ghCli, args, { cwd: root, encoding: 'utf8', timeout: 60_000 });
    if(result.error) {
        throw new Error(`Cannot run ${ghCli}: ${result.error.message}`);
    }
    if(result.status !== 0) {
        throw new Error(`gh ${args.slice(0, 2).join(' ')} failed (exit ${result.status}): ${(result.stderr || result.stdout || '').trim()}`);
    }
    return (result.stdout ?? '').trim();
}

function Today() {
    return new Date().toISOString().slice(0, 10);
}

function KeyRetiredBody() {
    return [
        `Le contrôle planifié de l'API MangaFire sur le PC (tâche planifiée "ChainsmokerNeko-MangaFireWatch") a reçu un refus key_retired le ${Today()}.`,
        '',
        'Les clés API v2 en place dans web/src/engine/websites/MangaFire.ts ne sont plus acceptées par le site.',
        '',
        'Pour corriger :',
        '1. node scripts/mangafire-keys.mjs (Edge sans fenêtre relève les nouvelles clés et vérifie l\'API)',
        '2. coller les trois constantes dans web/src/engine/websites/MangaFire.ts',
        '3. node scripts/bump-version.mjs <version>, compléter les CHANGELOG FR/EN, commit, push, tag 3.* puis vérifier la release',
        '',
        'Fermer ce ticket une fois la version corrigée publiée.'
    ].join('\n');
}

function CheckFailedBody(detail) {
    const excerpt = (detail || '(aucune sortie)').slice(-1500);
    return [
        `Le contrôle planifié de l'API MangaFire sur le PC (tâche planifiée "ChainsmokerNeko-MangaFireWatch") a échoué le ${Today()}.`,
        '',
        'Le contrôle n\'a pas pu confirmer que les clés API v2 sont acceptées (erreur réseau, réponse inattendue ou réponse indéchiffrable, ou contrôle non concluant).',
        '',
        'Dernières lignes du contrôle :',
        '```',
        excerpt,
        '```',
        '',
        'Pour vérifier à la main :',
        '1. node scripts/mangafire-check.mjs dans D:\\Codex\\haruneko',
        '2. consulter .tmp/mangafire-watch.log',
        '',
        'Fermer ce ticket quand le contrôle quotidien repasse au vert.'
    ].join('\n');
}

function ListOpenIssues() {
    // List open issues directly instead of using search: the search index can lag right after an issue is created.
    const open = JSON.parse(RunGh([ 'issue', 'list', '--repo', repo, '--state', 'open', '--limit', '100', '--json', 'number,title' ]) || '[]');
    return Array.isArray(open) ? open : [];
}

function PublishAlert(title, body) {
    const issuesEnabled = RunGh([ 'repo', 'view', repo, '--json', 'hasIssuesEnabled', '--jq', '.hasIssuesEnabled' ]);
    if(issuesEnabled !== 'true') {
        throw new Error(`GitHub Issues are disabled on ${repo}; enable them to receive the alert.`);
    }
    const existing = ListOpenIssues().find(issue => issue.title === title);
    if(existing) {
        RunGh([ 'issue', 'comment', String(existing.number), '--repo', repo, '--body', body ]);
        Log(`Alert already open in ${repo}#${existing.number}: added a comment.`);
        return;
    }
    const created = RunGh([ 'issue', 'create', '--repo', repo, '--title', title, '--body', body ]);
    Log(`Alert opened in ${repo}: ${created}`);
}

function CloseAlerts() {
    const alerts = ListOpenIssues().filter(issue => issue.title === keyRetiredTitle || issue.title === checkFailedTitle);
    if(alerts.length === 0) {
        Log('No open alert to close.');
        return;
    }
    const comment = `Le contrôle planifié de l'API MangaFire sur le PC a réussi le ${Today()} : les clés API v2 en place sont acceptées. Fermeture automatique de l'alerte.`;
    for(const issue of alerts) {
        RunGh([ 'issue', 'close', String(issue.number), '--repo', repo, '--comment', comment ]);
        Log(`Alert closed in ${repo}#${issue.number}: ${issue.title}`);
    }
}

function main() {
    Log(`Starting MangaFire watch for ${repo}.`);
    const check = spawnSync(process.execPath, [ path.join(root, 'scripts', 'mangafire-check.mjs') ], {
        cwd: root,
        encoding: 'utf8',
        timeout: 120_000,
        env: process.env
    });
    const output = `${check.stdout ?? ''}${check.stderr ?? ''}`.trim();
    for(const line of output.split(/\r?\n/)) {
        if(line.trim()) Log(line);
    }
    if(check.error) {
        const message = `Check could not run: ${check.error.message}`;
        Log(message);
        try {
            PublishAlert(checkFailedTitle, CheckFailedBody(message));
        } catch (error) {
            Log(`Alert failed: ${error.message}`);
        }
        process.exitCode = 1;
        return;
    }
    if(check.status === 0) {
        Log('Watch OK: the API accepts the keys in place.');
        try {
            CloseAlerts();
        } catch (error) {
            Log(`Could not close open alerts: ${error.message}`);
            process.exitCode = 1;
            return;
        }
        process.exitCode = 0;
        return;
    }
    if(check.status === 2) {
        Log('API refused the keys with key_retired: opening or updating the GitHub alert.');
        try {
            PublishAlert(keyRetiredTitle, KeyRetiredBody());
        } catch (error) {
            Log(`Alert failed: ${error.message}`);
        }
        process.exitCode = 2;
        return;
    }
    Log(`Watch failed with exit code ${check.status}: opening or updating the GitHub alert.`);
    try {
        PublishAlert(checkFailedTitle, CheckFailedBody(output));
    } catch (error) {
        Log(`Alert failed: ${error.message}`);
    }
    process.exitCode = 1;
}

main();
