# The epic manager sends any manager message to a Docker worker with one epic command, so the approval guard never stops its reply and the user never has to type it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the maestro-manager skill tells the manager to reply to a Docker worker by running herdr pane run <pane> "[manager message] ..." itself. The approval guard reads that quoted text as a shell command whose program word is `[manager`, cannot expand it, and refuses the call every time (observed three times on task 322: the user had to run each reply through a script). Updating the plugin does not fix it, and the guard's refusal is correct and stays. The commands that already work are the ones that type into the pane from inside the epic script (review-verdict, answer, through the shared worker-delivery code).

Build a new maestro-epic.cjs subcommand (for example `send --task <NNN-task.md> --file <message file>`) that delivers a free-form manager message to the task's recorded Docker worker pane through that same shared delivery code. Code, tests, skill text, comments and help text are all in scope, including messages printed by the epic script.

Decisions already made with the user (plan review F1-F8, all agreed):
- The message comes from a file only (`--file`, like `answer`); no inline text form is taught. The manager writes only the content; the command strips a leading `[manager message]` the text may already carry, so the worker never sees the marker twice. Whitespace is folded to one line, as the existing delivery does.
- The worker is addressed by `--task` only (no worker-name lookup).
- Run inside a container, the command refuses and types nothing (as review-verdict delivers only from the host).
- The approval guard lets only an epic's manager run it: add it to the guard's manager-only subcommand check that today covers approve and approval-escalate. This is the one guard change; nothing else in the guard changes.
- Before typing, it refuses the manager's own pane and a pane recorded for another worker, reusing the checks close-worker already makes on a recorded pane.
- Outcomes are never silent: delivered exits 0; a host worker prints that nothing was sent and that this worker is reached by SendMessage; no recorded pane, an invalid pane, a refused pane and an unreachable herdr each print a plain reason naming the worker; every outcome other than delivered exits non-zero.
- Every place that tells the manager to run herdr pane run with a manager message changes: the skill's "Replying to a containerized worker" section (and the lines that point to it), the merge-turn output (merge-turn delivers its own line to a Docker worker, as merge and review-verdict do, or names the new command), and the shared delivery code's NOT-delivered fallback, which becomes a one-line `!` hand-off for the user instead of telling the manager to type the call the guard refuses. The launch and resume `herdr pane run <launch command>` steps stay as they are.
- Developer docs and comments that describe the old reply path are updated (the task-queue skill's epics sub-concept, the comments in the epics and epic-script sources).

The generated plugin libs are rebuilt, plugins/maestro/.claude-plugin/plugin.json gets a patch bump, and the worker hands the user `! pnpm refresh:runtime` (or `pnpm --dir <worktree> refresh:runtime`) once, then runs the parity test.

## Acceptance criteria

- [ ] On the host, for a Docker worker with a recorded pane, the command types exactly one line `[manager message] <text>` into that pane, folded to one line, with no doubled marker when the file already starts with one; a unit test with an injected pane runner proves it.
- [ ] Run inside a container, it refuses and types nothing; a test proves it.
- [ ] The approval guard refuses the command for a session that is not a manager of an epic, the same way it treats approve, and allows it for the manager; a guard test proves both.
- [ ] It refuses, typing nothing, when the recorded pane is the manager's own pane or a pane recorded for another worker; tests prove both.
- [ ] A host worker, no recorded pane, an invalid pane and an unreachable herdr each print a plain outcome naming the worker and exit non-zero; only a delivered message exits 0; tests cover each.
- [ ] The approval guard's judge allows the exact command line the skill prints, with a message file holding `[`, `*` and `/`; a unit test calls the judge on it.
- [ ] No manager instruction in the published skills or in any epic-script output tells the manager to run herdr pane run with a manager message: the skill section, the merge-turn output and the NOT-delivered fallback are changed; the launch and resume steps are unchanged.
- [ ] Apart from the manager-only check, the approval guard is unchanged.
- [ ] The plugin libs are rebuilt, plugin.json gets a patch bump above main's version at the merge turn, the user runs the refresh once, and the parity test passes; the full verification is the landing run.

## Touched surfaces

- plugins/maestro/scripts/maestro-epic.cjs (new subcommand, merge-turn output, help text)
- apps/maestro/src/core/worker-delivery.ts (delivery outcomes, pane checks, fallback text)
- apps/maestro/src/core/approval-guard.ts (manager-only subcommand check only)
- apps/maestro/src/core/epics.ts (comments, possibly helpers)
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (via pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/task-queue/sub-concepts/epics.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- new tests under apps/maestro/test/core/
- blocked by 322 (both change approval-guard.ts and the libs); parallel OK with 324 and 325: whichever merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test

## Blocked by

- `322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md`
- `327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md`
