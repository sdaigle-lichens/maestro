# Nothing tells a Docker worker to run maestro-sandbox-allow or /maestro-update

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every new Docker worker (386, 389, 390) asked the user to run maestro-sandbox-allow --apply for its worktree (p083), and a hook sent a Docker worker to /maestro-update, which cannot run there: the settings file is read-only in the container, and the user then ran the container's path on the host and got MODULE_NOT_FOUND (p094). The container runs Claude Code with its sandbox off, so exemption entries change nothing inside it; the defect is the advice. First name the script or hook that printed each piece of advice. Then, inside a container, no output tells the worker to run maestro-sandbox-allow or /maestro-update: a command the worker runs itself is printed as a plain line, and a step only the host can do is printed as the host user's ! line with the host's own path. Host workers keep today's advice. Plugin code and hook text, tests; generated libs rebuilt, mirrors refreshed, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] The report names the script or hook that printed the p083 and p094 advice
- [ ] Inside a container no output names maestro-sandbox-allow or /maestro-update; a test runs each named source with the container marker set and checks its text
- [ ] A host step printed inside a container is a ! line with a host path, never a container path (test)
- [ ] A host worker's advice is unchanged (test)

## Touched surfaces

- the hook or script that prints the advice (to be named; candidates maestro-step0.js, maestro-stale-refs.cjs, maestro-workflow-drift.cjs), apps/maestro/src/core/protected-plugin.ts
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order A then B, B rebases

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q064 (2026-12-22T14:03:03.755Z)

Question:

> Task 392 is ready to commit (worktree /home/superadmin/gits/maestro-task-392, branch task-392). It changes plugin scripts that have .claude/scripts mirrors. Before the commit stop, the land-the-task container step 5 needs the host to run, exactly:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-392 refresh:runtime
>
> Please run it on the host, or ask the user to, and tell me when it has run. I'll then re-run the parity test and the affected tests, and file the commit approval request.
>
> If it isn't run, I'll wait. I won't commit with stale mirrors (parity.test.ts stays red).
>
> Heads-up for the commit approval: the commit also changes .claude/skills (workers-and-landing, guard-design, installing-maestro, test-maestro reference). The scribe also added maestro-approval-guard.js and maestro-human-review-gate.js to .claude/skills/guard-design/guarded-files.txt on its own initiative. That widens which future runs take the cold review (post-mortem p119), so that commit needs the user's answer. Keep or drop those two lines?

Answer:

> The user ran pnpm --dir /home/superadmin/gits/maestro-task-392 refresh:runtime. The user is pausing the epic to move to another machine: stop here. Do not commit, do not ask for an approval, run nothing more. On the user's request the manager commits your worktree as-is as a work-in-progress commit on task-392 and pushes it. The guarded-files question (keep or drop the two lines) stays open for the user; the lines stay in the WIP commit for now.

## Manager direction (2026-12-22, resumed on another machine)

This replaces the "stop here" of q064's answer: the pause is over, continue. You are a fresh session; the earlier worker's conversation is not available.

- The implementation, the tests, the scribe's skill edits and the refreshed mirrors are already on branch `task-392`, in the pushed work-in-progress commit 17fef735. Do not redo or restart them. The tracker already says `done`; the task is not merged.
- Continue at the landing's commit stop: check that the worktree is on `task-392` at 17fef735, run `parity.test.ts`, `container-advice-392.test.ts`, `container-hooks-392.test.ts` and the other affected tests, fix only what they show, then ask for the commit approval. Full verification is left to the merge turn.
- The worktree path in q064 belongs to the old machine. Use this machine's paths.
- Main has since merged 391 and 393 (plugin 0.16.149). Do not merge main in before you get the merge turn.
- The two lines added to `.claude/skills/guard-design/guarded-files.txt` stay in place, but keeping them is still the user's open decision: name it in the commit approval request.
