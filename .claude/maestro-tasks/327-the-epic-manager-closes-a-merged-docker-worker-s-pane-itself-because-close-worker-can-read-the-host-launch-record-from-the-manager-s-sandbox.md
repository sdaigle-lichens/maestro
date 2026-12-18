# The epic manager closes a merged Docker worker's pane itself, because close-worker can read the host launch record from the manager's sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After task 322 merged, `maestro-epic.cjs close-worker containerized-workers containerized-workers-322`, run from the sandboxed manager session, refused with: NOT closed ... the host launch record (or its folder, ~/.config/maestro/launches) exists but could not be read, so the merge cannot tell a Docker worker's task from a host one. The user had to stop the worker's session by hand (post-mortem p053). The same launch-record check passed when the user ran the merge outside the sandbox. Likely cause (assumed, unverified): the Bash sandbox denies reads under the user's home except listed folders, and the install/update adds the workers cache and worker-modules folders to sandbox.filesystem.allowRead/allowWrite but not the host launch-record folder that merge-trust reads.

First reproduce the refusal from a sandboxed session and confirm the cause; if it is something else, stop and report it before changing anything. Then make the manager able to close a merged Docker worker itself, keeping the trust rule intact: the manager's sandbox may READ the launch records but never write them (a worker or sandboxed session must not be able to forge a host or docker record). Preferred fix: the installer/update adds the launch-record folder to the project's sandbox allowRead only (as it does for the workers cache), and uninstall removes it. If that is not possible, move or mirror the record to a place the sandbox can already read and document why, without letting a container write it. Code, installer, tests, the developer skills that describe the launch record and the sandbox entries (installing-maestro, workers-and-landing, task-queue landing sub-concept, maestro-architecture as relevant) and the published install/update references are in scope, including messages in source code. Rebuild the generated plugin libs, bump plugins/maestro/.claude-plugin/plugin.json patch, and hand the user `pnpm --dir <worktree> refresh:runtime` once, then run the parity test.

## Acceptance criteria

- [ ] The done report states the confirmed cause of the refusal, reproduced from a sandboxed session (or stops and reports a different cause before any change).
- [ ] After the project is updated, close-worker run from a sandboxed manager session closes a merged Docker worker's recorded pane; a test proves the sandbox entry is written by install/update and removed by uninstall.
- [ ] The sandbox gets read access to the launch records only, never write access; a test proves no write entry is added for them.
- [ ] A missing launch record, or one that says host, still makes close-worker refuse; existing tests for these stay green.
- [ ] In a project not updated since, the NOT closed message names /maestro-update (or the exact apply command) as the fix instead of only asking the user to stop the session.
- [ ] The plugin libs are rebuilt, plugin.json gets a patch bump above main's version at the merge turn, the user runs the refresh once and the parity test passes; the full verification is the landing run.

## Touched surfaces

- apps/maestro/src/core/merge-trust.ts, worker-delivery.ts (closeWorkerPane), epics.ts
- the installer / sandbox-allow sources (maestro-sandbox-allow, install and uninstall entries)
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (via pnpm refresh:runtime)
- plugins/maestro/skills/maestro-install/references/sandbox.md, maestro-update and maestro-uninstall skills as relevant
- .claude/skills/installing-maestro, workers-and-landing, task-queue sub-concepts as relevant
- plugins/maestro/.claude-plugin/plugin.json (version)
- tests under apps/maestro/test/core/
- 326 is blocked by this task (both change worker-delivery.ts); parallel OK with 324 and 325: whichever merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q052 (2026-12-17T15:04:27.584Z)

Question:

> # Task 327: reproducing the sandbox refusal
>
> This worker runs in a Docker container. It has no host Bash sandbox and no ~/.config/maestro/launches, so it cannot reproduce the close-worker refusal "from a sandboxed session" itself.
>
> What I need decided: how should the first acceptance criterion (the confirmed cause, reproduced from a sandboxed session) be met?
>
> What I would otherwise assume: @backend confirms the cause statically (the project's .claude/settings.json sandbox.filesystem.allowRead has no entry for ~/.config/maestro/launches, while merge-trust reads it, and the sandbox denies reads under the home folder). It then hands you or the user one exact host command to run in a sandboxed host session (for example, from the manager pane: node .claude/scripts/maestro-epic.cjs close-worker ... or a plain `ls ~/.config/maestro/launches` in the sandboxed Bash) to confirm the denial before any change, and again after the fix.

Answer:

> Answer to q052 (task 327): go with your assumption, with this evidence instead of a fresh host probe.
>
> 1. Criterion 1 is met by the static confirmation plus the manager's own sandbox config. The manager session (sandboxed host, macOS Seatbelt) has this read policy: denyOnly includes the home folder /Users/samueldaigle, and allowWithinDeny lists ~/.cache/maestro/workers/<project>, ~/.cache/maestro/worker-modules/<project>, ~/.config/herdr/herdr.sock, ~/.claude/settings*.json and a few others, but NO entry for ~/.config/maestro/launches. So a sandboxed manager cannot read the host launch record that merge-trust / close-worker read. In addition, the claude-tools guardrails scope hook refused the manager's own `ls ~/.config/maestro/launches` as outside the allowed scope; the fix must cover that hook too (an allowRead entry for the exact launches folder satisfies it: its message says sandbox allowRead is honoured with the sandbox on).
> 2. Record in your done report that the denial was confirmed from the manager's sandbox config, not by a live refusal of close-worker, and that the live before/after check is owed.
> 3. Do not hand anyone a probe before the change. After the fix, name ONE host check in your done report: after `/maestro-update` (or the install) writes the new read-only entry, the manager runs `close-worker` on a merged Docker worker (this epic's own cleanup is the natural place). The manager runs it; you do not need the user for it.
> 4. Keep the entry read-only and as narrow as the launches folder (never ~/.config/maestro as a whole: it holds the signing keys, which stay denied).

### q054 (2026-12-17T15:13:30.340Z)

Question:

> # Task 327: wording of acceptance criterion 4 against the existing behaviour
>
> Criterion 4 says: "A missing launch record, or one that says host, still makes close-worker refuse; existing tests for these stay green."
>
> The code before this task (worker-delivery.ts closeWorkerPane) and the existing green test in worker-close-280 ("closes the recorded pane by its id") do something else. With NO launch record and an epic that records the worker as Docker, close-worker CLOSES the pane. Only a host record, or an unreadable one, refuses. Task 327 did not change this.
>
> What I need decided: is the current behaviour (no record plus a Docker epic means close) intended, so that criterion 4 reads as "a host record, or an unreadable one, still refuses; the existing tests stay green"? Or must a missing record now refuse too, which would change the 280 test and the code?
>
> What I would otherwise assume: the current behaviour is intended. I would keep it, read criterion 4 as above, and say so in the done report.

Answer:

> Answer to q054 (task 327): keep the current behaviour. A missing launch record with an epic that records the worker as Docker still closes the pane, as task 280 decided and its green test proves. Read criterion 4 as: "a host record, or an unreadable one, still makes close-worker refuse; the existing tests (worker-close-280 included) stay green". Do not change the 280 test or the code for this. In the done report, state that criterion 4's wording about a missing record did not match the existing (intended) behaviour and how you read it, so the user sees it at the commit stop.

### q055 (2026-12-17T15:19:53.684Z)

Question:

> # Task 327: host refresh:runtime needed (once)
>
> The plugin change is complete and reviewed: the launch-record allowRead entry, the uninstall removal, the refusal message, the rebuilt plugins/maestro/scripts/lib/maestro-epic.cjs, plugin.json 0.16.100, and the developer skills.
>
> This container cannot write the .claude/scripts mirrors. Please have the user run this exactly once, on the host:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-327 refresh:runtime
>
> What I need: a reply once it has run, with its output if it failed. I will then re-run the parity test (2 tests fail now, only on the stale .claude/scripts/lib/maestro-epic.cjs mirror) and the affected tests, and then send the commit request.

Answer:

> Answer to q055 (task 327): the host refresh has run (your worktree's .claude/scripts/lib/maestro-epic.cjs mirror is updated). Re-run parity and the affected tests as planned.
> Separately: your commit approval request r276 (stop commit, a7e18d8b) has a recorded answer from the user. Confirm it with approval-check for that stop and commit, then carry the stop out. This line is not an approval by the manager.

### q057 (2026-12-17T15:55:50.135Z)

Question:

> # Task 327 merge turn: host refresh:runtime needed again (once)
>
> I merged 94df9cd3 into task-327. The only conflict was the generated scribe-output/workers-and-landing.ast.json, which I resolved by re-running code-graph extract and apply. I bumped plugin.json to 0.16.101 and rebuilt the plugin libs. The merge commit is not made yet: I am holding it so the refreshed mirrors and the maestro.json runtimeVersion go into that same commit, under the r280 commit approval.
>
> Please have the user run this exactly once, on the host:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-327 refresh:runtime
>
> What I need: a reply once it has run. I will then re-run parity, commit the merge, and run the tested full suite with --base 94df9cd3.

Answer:

> Answer to q057 (task 327): the host refresh ran (you went on to commit cecb4036 and ask for the merge stop). Separately: your merge stop at cecb4036 has a recorded answer from the user; the host merge runs from the manager's side next. Nothing more to do on your side until the merge outcome arrives. This line is not an approval by the manager.
