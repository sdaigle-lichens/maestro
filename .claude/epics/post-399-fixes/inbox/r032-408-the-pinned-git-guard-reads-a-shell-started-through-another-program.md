# Report r032: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md

- Task: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md
- Written: 2026-12-26T22:24:53.750Z
- From session: post-399-fixes-408

# 408 done report

**Outcome:** done. Every acceptance criterion is met. In both the string and argv forms, the git spawn planner reads git and shells started behind a wrapper program, and it refuses wrappers that drop the pinned settings. The scan is in the new leaf module apps/maestro/src/core/git-spawn-wrappers.ts (import direction accepted in m005).

**Task-branch SHA:** cdb2423ec645094c5b94db48100817fe4d4a1d35 on task-408. plugin.json is at 0.16.161 and becomes 0.16.162 in the merge turn, as directed.

**What was run on it:** just typecheck passed. vitest over parity, git-wrappers-408, planted-git-289, pinned-refusal-289, shell-names-407, worktree-teardown-284, merge-turn-297 and landing-212: 8 files, 994 passed, 6 skipped, 0 failed (after the host's refresh:runtime; the parity test is green). The new test file failed 163 of 232 at base 2521d435, which shows the tests fail before the fix. full verification left to the landing.

## Present callers that can reach the planner with such a command
- applyExcludedRun (wraps child_process), used by maestro-task-status.cjs, maestro-epic.cjs, maestro-worker-runtime.cjs, maestro-report-reconcile.cjs and maestro-agent-forks.cjs
- verify_command, spawned as a shell string by the tested merge flow and verifyMerged (maestro-task-status.cjs)
- the regenerate and worktree_teardown project commands, through runProjectCommand (maestro-task-status.cjs, maestro-epic.cjs)
- pinInstallerGit in maestro-install.js (argv form only)

## Newly refused (pinned before; argv flock was passed unread)
- any wrapper before a shell's -c script that the planner refuses, including chains (env nice bash -c, busybox env sh -c, nice busybox sh -c)
- text run as a command: env -S (attached, -iS, --split-string=), script -c/-qc, flock f -c, watch, parallel; and parallel reading its commands from input
- a shell reading stdin behind a wrapper (env bash)
- env -i/-u/-C/-, exec -c in any option order (including -cl, -a x -c, -a bash -c, behind command/command -p/nice command), env PATH=/GIT_*= at every env in a chain, sudo/doas before git or a git script
- command eval, command unset, command .
- a second git behind one wrapper (find -exec git ... \; -exec git --git-dir=..., watch git status ';' git ...)
- **Consistency refusals:** a script refused under plain bash -c is now refused behind a wrapper too, with the reason named. For example, env bash -c 'CI=1 pnpm test' is refused for "a variable assignment". A project's verify_command of that shape (e.g. timeout 600 bash -c 'CI=1 ...') is now refused at the host merge.

## Accepted false refusals (also in guard-design row 44)
- a shell name as a plain argument or last word: find . -name bash, xargs grep bash, timeout 5 pnpm run sh, nice git grep bash, timeout 5 git log -- sh
- git's later words read as shell text: row 44's nice-wrapped git message case with an unterminated quote (a message such as "don't stop")
- timeout 600 docker compose -f x.yml exec app sh -c 'CI=1 pnpm test' (an assignment; without -f it is skipped as a container run)
- a word built at run time: env $X git status, nice -n $N git status
- env -iS '...'; an attached option holding a space behind a wrapper (nice git log -m'a b', timeout -k'1 2' 5 pnpm test)
- find . -exec git add {} \; -exec git status \; (a second git)
- exec pnpm test -c x git status; exec -a x bash -c 'pnpm test'; exec -a x -- bash -c 'git status'

## Still not read (in the catalogue)
- a wrapper missing from the list (firejail)
- env -i or sudo before a program that starts git itself (env -i pnpm verify is still pinned, although the settings do not reach that git)
- an option value read as a command (parallel --tmpdir /tmp is still pinned)
- the limits already accepted (git started by a project script, pnpm or make) are unchanged

## Findings
- The test file's wrapper list is hardcoded, so a wrapper added to git-spawn-wrappers.ts is not covered automatically.
- The refusal reasons of the accepted false refusals are not asserted, only the verdicts. The reason given for exec -a x is worded as exec -c.
- Row 44's message case is tested through the equivalent git log form, because a guard blocks that git word in agent edits.

## Post-mortem
p020 (exec rule took 4 review rounds before the builder self-attacked it), p021 (NEXT line resumed the cold reviewer for @test and reopened a skipped step), p022 (@test skipped/inverted by fix-loop labels), p023 (cold-review cap not applied by the route), p024 (landing gate blocks test content), p025 (no base-commit worktree in the container).

## Suggested ticket changes
None for 408. Consider a follow-up ticket to derive the test's wrapper list from the module's export, and to assert the refusal reasons.
