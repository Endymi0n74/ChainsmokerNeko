import { exec } from 'node:child_process';
const remote = 'https://github.com/manga-download/haruneko.git';
const tempLocalMasterBranch = 'master-local';

async function run(command) {
    return new Promise((resolve, reject) => exec(command, (error, stdout, _stderr) => error ? reject(error) : resolve(stdout)));
}

async function resolveBranchBase() {
    // On a branch with a configured upstream (e.g. fork/chainsmoker), compare with the branch
    // point shared with that upstream: only the changes carried by this branch (commits ahead
    // and working tree) are inspected. History already on the upstream, including the Crowdin
    // locale updates which must not be flagged again, stays out of the comparison.
    try {
        const upstream = (await run('git rev-parse --abbrev-ref --symbolic-full-name "@{upstream}"')).trim();
        if (upstream) {
            const mergeBase = (await run(`git merge-base ${upstream} HEAD`)).trim();
            if (mergeBase) {
                return mergeBase;
            }
        }
    } catch {
        // No configured upstream (e.g. a detached pull-request checkout).
    }
    return null;
}

await (async function check() {
    let exitCode = 0;
    let temporaryBranch = false;
    async function ensureUpstreamMaster() {
        if (!temporaryBranch) {
            // Fetching the upstream branch must not recreate its historical tags locally:
            // they are not needed for the translation-file comparison and would survive
            // after this script deletes its temporary branch.
            await run(`git fetch --no-tags ${remote} master:${tempLocalMasterBranch}`);
            temporaryBranch = true;
        }
    }
    try {
        const branchBase = await resolveBranchBase();
        if (!branchBase) {
            await ensureUpstreamMaster();
        }
        const base = branchBase ?? tempLocalMasterBranch;
        const stdout = await run(`git diff --name-only ${base}`);
        let restrictedSourceFilesWithChanges = stdout.split('\n')
            .filter(line => /locales\/[a-z]{2,3}_[A-Z]{2,3}\.ts/.test(line))
            .filter(line => !line.includes('en_US.ts'));
        if (branchBase && restrictedSourceFilesWithChanges.length > 0) {
            // An upstream sync may legitimately bring new Crowdin locale versions:
            // tolerate a locale change only when the file matches upstream master exactly.
            try {
                await ensureUpstreamMaster();
                const forkOnlyChanges = [];
                for (const file of restrictedSourceFilesWithChanges) {
                    try {
                        await run(`git diff --quiet ${tempLocalMasterBranch} -- "${file}"`);
                    } catch {
                        forkOnlyChanges.push(file);
                    }
                }
                restrictedSourceFilesWithChanges = forkOnlyChanges;
            } catch {
                // Upstream master unavailable: report the locale changes instead of hiding them.
            }
        }
        if(restrictedSourceFilesWithChanges.length > 0) {
            exitCode = 1;
            console.error([
                '',
                'It is not allowed to modify translation files which are handled by a continuous-localization service (e.g., Crowdin):',
                '',
                ...restrictedSourceFilesWithChanges.map(line => `- ${line}`),
                ''
            ].join('\n'));
        }
    } finally {
        if(temporaryBranch) {
            await run(`git branch --delete --force ${tempLocalMasterBranch}`);
        }
    }
    process.exit(exitCode);
})();
