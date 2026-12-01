# Report r025: 199-docker-workers-ref-guard-stale-file-refusals-and-resume-are-verified-live-in-a-real-container.md

- Task: 199-docker-workers-ref-guard-stale-file-refusals-and-resume-are-verified-live-in-a-real-container.md
- Written: 2026-12-01T00:11:31.970Z
- From session: containerized-workers-199

Task 199 DONE. Commit 86ba4ac on task-199 (base 618e87c). Plugin 0.15.32.

Verification: the full just verify was green on the host (third run) on this exact tree before the commit: lint, check, typecheck, all tests, parity test 44 passed. It could not run in the container (host darwin node_modules, vitest fails on the linux-arm64 binding), so the user ran it. Not re-run after the commit; the commit only froze the same files.

Outcome of the live checks in a real Docker container:
- git branch -f main: refused by git itself (checked out). git branch -f other, git branch new, git update-ref on main, git tag: refused by Maestro's hook (only task-199 may move). Appending to .git/refs/heads/main and .git/packed-refs: read-only file system.
- Commit on task-199: blocked by the 187 landing gate until an approval record existed, then worked. Rebase on task-199 works.
- Stale files on Docker Desktop: after a host add-worker, sync and epic show in the container showed the change with no out of date refusal. status.json, the task file, the inbox file and state.json matched by shasum on host and container. No shared file went stale on in-place host edits. Not reproduced: a host replace-by-rename, and the refusal text itself (covered by 191 tests only).
- run --resume (188): works live. The user stopped the worker, rebuilt the image, relaunched with --resume. The resumed session had the whole conversation, the worktree on task-199 with all uncommitted changes, the docker env and the plan state.

Findings:
1. reset and rebase printed Unable to create packed-refs.lock (read-only). Git removes CHERRY_PICK_HEAD, REVERT_HEAD, REBASE_HEAD and AUTO_MERGE through a ref transaction that locks packed-refs, and the failed removal left the files behind. They did affect later operations: git status claimed a cherry-pick was in progress and the next commit reused the picked commit's date (seen again on this task's own commit, dated 21:32 instead of now, because the host still has the old hook). Decision B (user): keep the packed-refs mount. Fix: the reference-transaction hook handles the aborted state and deletes those pseudo-ref files directly, in a Docker worker only; the launcher prints one line per launch (REF_GUARD_LOCK_NOTE) saying the error is harmless. 4 tests added to worker-ref-guard-191.test.ts. The hook sits in the host repository hooks directory and is rewritten at the next worker launch, so a worker started earlier keeps the old hook.
2. approval-request crashes with sender trim is not a function when --from is missing. Works with --from. Not fixed.
3. A SendMessage to the manager never reached it, only the inbox file. Not fixed.
4. A code-graph tool dirtied scribe-output/.gitignore and created scribe-output/.update-skills.baseline.json, which made my first rebase refuse. Not committed.
5. Host node_modules are unusable in the container, so tests run on the host.
6. Two load flakes at the 5 s timeout in the full suite: my new rebase test (fixed, 30 s) and worker-code-mode-cli-187 (with the setting absent; passes alone in 3 s; not changed).
7. The scribe agent ran code-graph from the main checkout by mistake; the main checkout has a stray change to scribe-output/maestro-architecture.ast.json. skills stamp was not run for task-queue and maestro-architecture.

Code Mode trial (187): works with the claude setup-token token; no turn on Code Mode prompt; the user saw Sonnet 5.5 for the alias sonnet and this session's model id is claude-sonnet-5-5 (the launcher string itself was not shown). Eight dynamic denials by the approval guard on REPL snippets, none by the channel guard. All were false: literal target paths, but the script either quoted file-editing calls in its text or built a command with a template string. They passed once the values were written out literally. Guards not changed.

Reviewer: success, two warnings (a loose assertion in the first new test; the lock note prints on every Docker launch). Scribe: success, three developer docs updated.

Suggested ticket changes: fix approval-request without --from; make SendMessage reach the manager; look at the dynamic REPL guard false denials; raise the 5 s timeouts in worker tests. Host cleanup: remove-worker containerized-workers probe-199-stale; restore scribe-output/maestro-architecture.ast.json in the main checkout.
