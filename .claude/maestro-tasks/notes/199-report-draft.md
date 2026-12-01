# Task 199 report draft (live Docker worker checks)

Worker: containerized-workers-199, branch task-199, base 618e87c (main on the host at launch). Plugin 0.15.31 to 0.15.32.
Status: DRAFT written before the --resume check. The resumed session confirms its conversation and worktree, then finishes this report, runs the reviewer and scribe steps and lands.

## Checks run in the real container (exact command, result)

| Check | Command | Result |
| --- | --- | --- |
| Move main with branch -f | git branch -f main 5c04495 | Refused by git itself ("cannot force update the branch 'main' checked out at ..."), not by Maestro's hook. |
| Move another branch or make a new one | git branch -f scratch-x 5c04495 ; git branch scratch-y | Refused by Maestro's hook: "refusing to update refs/heads/... only task-199 may move here". |
| update-ref on main | git update-ref refs/heads/main 5c04495 | Refused by the hook (same message). |
| Tag | git tag x | Refused by the hook. git tag -l x lists nothing. |
| Write the default branch ref file | append to .git/refs/heads/main | Read-only file system (the mount shows ro, fakeowner). |
| Write packed-refs | append to .git/packed-refs | Read-only file system. |
| Commit on task-199 | git commit --allow-empty | Blocked by 187's landing gate until the approval record existed (r024, approved by the user, escalated). After approval it worked (probe commit, later undone with git reset --hard 618e87c). |
| Rebase on task-199 | git rebase main ; git rebase --onto 5c04495 618e87c | Works (Successfully rebased and updated refs/heads/task-199) but printed "Unable to create '.git/packed-refs.lock': Read-only file system" (finding 1). |

task-199 was returned to 618e87c after every probe. No branch other than task-199, and no tag, moved.

## Findings

1. Every git operation that deletes a pseudo-ref (reset, rebase) printed "Unable to create packed-refs.lock: Read-only file system". Cause: git deletes CHERRY_PICK_HEAD, REVERT_HEAD, REBASE_HEAD and AUTO_MERGE through a ref transaction, which locks packed-refs, and packed-refs is mounted read-only on purpose (191). The git command still succeeds. The failed delete left the files behind, and the leftovers did affect later operations: git status said "You are currently cherry-picking commit ..." with misleading --continue hints, and the next git commit reused the picked commit's date (it would also reuse its author). Decision (user): keep the read-only packed-refs mount. Fix: the reference-transaction hook (refGuardScript in apps/maestro/src/core/worker-runtime.ts) now handles the aborted state and deletes those pseudo-ref files directly (a plain file delete takes no packed-refs lock), only inside a Docker worker. The launcher prints one line per launch (REF_GUARD_LOCK_NOTE) saying the error is expected and harmless. Three tests added in test/core/worker-ref-guard-191.test.ts. Libs rebuilt, mirrors refreshed, parity green, plugin 0.15.32. The hook lives in the host repository's hooks directory and is rewritten at the next worker launch (installRefGuard), so a worker started before that still has the old hook.
2. maestro-epic.cjs approval-request crashes with "sender?.trim is not a function" when --from is not given (it worked with --from containerized-workers-199). Not fixed here; the manager decides.
3. A SendMessage to the manager never reached it; only the epic inbox file did. Reported, not fixed.
4. A code-graph tool dirtied scribe-output/.gitignore during Step 1 (two added lines) and created scribe-output/.update-skills.baseline.json. The dirty file made my first git rebase refuse ("local changes would be overwritten"). Not part of this task's commit; restore it before committing.
5. Dependencies installed on the host (darwin) are unusable in the container (linux-arm64): vitest fails with "Cannot find module '@rolldown/binding-linux-arm64-gnu'". Tests and just verify therefore ran on the host, by the user. Reinstalling in the container would overwrite the host's node_modules (same folder).
6. The first just plugin-libs, just verify and pnpm refresh:runtime ran in the main checkout (no change there, so "cached"); they had to be re-run from the worktree. The first full run in the worktree failed on my new test (5 s timeout under parallel load, fixed with a 30 s timeout); the second on test/core/worker-code-mode-cli-187.test.ts ("with the setting absent...": 5 s timeout under load; passes alone in 3 s for all 10 tests; a load flake, not changed here). The third run was fully green.

## Stale shared files on Docker Desktop (real run)

After the container started, the user ran on the host: maestro-epic.cjs add-worker containerized-workers probe-199-stale. In the container, maestro-task-status.cjs sync printed "synced - 197 task(s)" and maestro-epic.cjs show containerized-workers listed probe-199-stale: no "out of date in this container" refusal, because no file was stale. shasum on host and container matched for status.json, the task file and inbox file n006; state.json differed at first only because my own approval-request had rewritten it in the container in between, and matched afterwards (4449ba97...). Conclusion from this run: none of status.json, task files, epic state.json or inbox files went stale; an in-place host write is visible at once in the container on Docker Desktop (virtiofs, fakeowner mounts). Not reproduced: a file the host REPLACES BY RENAME, which is the case 191 guards, and the refusal text itself (covered by 191's tests only). The probe worker probe-199-stale still has to be removed on the host: node .claude/scripts/maestro-epic.cjs remove-worker containerized-workers probe-199-stale.

## Code Mode findings (task 187 trial)

- Code Mode works with the claude setup-token token: this session ran REPL scripts for its whole run (CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1 is in the container env).
- Confirmation prompt at start: none. The user saw no "turn on Code Mode" prompt; the session started in Code Mode.
- Resolved model: the user sees "Sonnet 5.5" for the alias sonnet, and this session's system prompt names claude-sonnet-5-5. The inferred id claude-fable-5-2 from the manager direction was not what a sonnet launch resolved to. The exact string the launcher passed was not shown to the user, only the display name.
- "Dynamic" denials by the approval guard on REPL snippets: seven, none by the channel-write guard. All were edit or write calls with literal file paths whose inserted TEXT contained code or prose quoting file-writing calls, a path-joining call, a template-string placeholder, a plus sign or a join call. Variants tried: edit with path joining and template strings in the text; template strings only; join helpers; tools.Edit with the same text; tools.Write of a helper script with the same text; and this report itself, when it quoted those calls. All were denied with "builds a path, program or command at run time", and all were false denials: the target paths were literals. What passed: the same test edit rewritten to use only execFileSync with sh commands and no file-writing calls, and this report rewritten as prose. An earlier edit with a concatenated FILE path passed, so the guard reads the inserted text, not just the path. The manager decides whether to change it.
- The first Bash probe with a commit in it was blocked by the 187 landing gate ("No matching approval ... commit"), as designed.

## Changed in this task

apps/maestro/src/core/worker-runtime.ts (hook and REF_GUARD_LOCK_NOTE), apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts (export), plugins/maestro/scripts/maestro-worker-runtime.cjs (prints the note), apps/maestro/test/core/worker-ref-guard-191.test.ts (3 tests), generated lib and .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json 0.15.32. Not to commit: scribe-output/.gitignore and scribe-output/.update-skills.baseline.json (code-graph artefacts); check the .claude/maestro.json diff before committing.

## The --resume check (live)

The user stopped the worker mid-task and relaunched it on the host with maestro-worker-runtime.cjs run --name containerized-workers-199 --resume on the task file. They had to rebuild the worker image first (reported by the user; likely because this task changed the launcher and the plugin version, so the image was stale; the exact reason was not captured). The resumed session confirmed from inside the new container: it still has the whole earlier conversation (the checks, the findings, the denials, the report draft), the worktree maestro-task-199 on branch task-199 at 618e87c with all uncommitted changes intact (5 source files, regenerated lib and mirrors, plugin 0.15.32), MAESTRO_WORKER_RUNTIME=docker and MAESTRO_WORKER_BRANCH=task-199, and the plan state (test done, reviewer next). Result: 188's run --resume works for real.

## Still to do after the --resume check

- Resume confirmation (conversation and worktree intact); its result goes in this report (acceptance criterion 3).
- @reviewer, @scribe, commit approval, landing and the epic report.
