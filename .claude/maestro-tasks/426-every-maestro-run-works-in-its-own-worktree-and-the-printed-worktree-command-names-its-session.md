# Every Maestro run works in its own worktree, and the printed worktree command names its session

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Goal: every /maestro run, on a task file or a freeform request, works in its own worktree from the start, whether or not another session is live, so a session that starts later never conflicts with it. Today a lone session is told "no worktree needed" and works in the main checkout; that answer also comes before the code that adopts an existing worktree, and the printed command fails where CLAUDE_CODE_SESSION_ID is not set. This changes code (the task status CLI, the shared command printer, the hook that gives agents their worktree note), messages in source code, tests, orchestrator text, skill docs, regenerated plugin libs and the plugin version (patch).

1. The rule. `worktree` and `freeform-check` no longer answer "no worktree needed" because the session is alone. They create the worktree, or adopt the task's own registered worktree when no live session holds it, including one made by `worker-worktree` while this session was already running in the main checkout. Helpers this leaves unused are removed. A worktree held by a live session, or an existing branch or folder that is not the task's registered worktree, is still refused. A session keeps the worktree it is bound to only for the same task or the same freeform run: other work in that session gets its own worktree and the first stays as it is. A session that was started inside a task's worktree is refused for another task and told to open a new session.

2. When no worktree can be made. A lone run stays in the main checkout, with one line that says why, when the project is not a git repository, has no commit, has origin/HEAD unset and no remote, or sits below the git top level, or when the task file has no number. A repository where origin/HEAD is set but no remote exists still gets a worktree. A repository with a remote and origin/HEAD unset is refused with the existing one-line fix, alone or not. This fallback never applies to an epic task or a container worker, which are refused as today. With another live session, today's refusal or question stays, and a project below the git top level is refused with the reason.

3. Session id in the command. `excluded worktree` and `excluded freeform-check` print a line that carries the id of the session that asked, in the host, project-copy and Docker forms. `excluded worktree` given the task file prints the complete line, and the orchestrator text uses that instead of appending the file name. The id comes after the task file, because the CLI reads its arguments by position and the sandbox exclusion must still match. The passed id is used only when the environment has none. A malformed id, one that differs from the environment's, or one with no session folder is refused and changes nothing; a session folder in the registered worktree the command runs from counts. These commands run outside the sandbox and move a session's state, so this check is a safety rule. The id is applied before the binding of a session started in its worktree and is seen by every session lookup. Raise the minimum plugin version for pinned commands to the version that ships this, so an older installed copy does not silently apply the old rule.

4. Blocked by the sandbox. When git cannot create the worktree, the output gives the user the `git worktree add` line and tells the session to run the same worktree command again afterwards, which adopts the worktree and binds the session. This works for a freeform run too, which may adopt only the registered worktree on its own session's freeform branch. Adoption also copies the `.worktreeinclude` files and the git-excluded `.claude` folders that a fresh worktree gets, never overwriting an existing file and refusing a symlink on the way. The adoption message no longer claims the worktree comes from an earlier session when it does not.

5. Work left in the main checkout. When the main checkout has uncommitted changes to tracked files outside Maestro's own state, or is not on the default branch, the output says in one line that this work is not in the worktree, and tells the session to ask the user before continuing only if the request depends on it. Nothing is moved, stashed or copied. An uncommitted task file is not a problem: it is read from the main checkout.

6. Commits. A session started in the main checkout cannot write git's `.git/worktrees` under the sandbox (checked on macOS), so its commit in a worktree can be blocked. The user then gets one `!` line, as the landing skill already does for a task; add the form for a freeform run, which has a branch and a worktree but no task file.

7. A shorter agent note. Agents of a session working in the main checkout still need the worktree note, because their shell starts there, but it is cut to at most half its size. Keep: the worktree path and branch; that the shell starts in the main checkout, every command is aimed at the worktree and the main checkout is not edited; the absolute channel folder, and that a denied channel write goes in the final message; do not merge, push or remove the worktree. Drop the "another Maestro session" reason and the task queue path. Give the skill-stamping `--root` line only to agents that use that tool. The note for a session started inside its worktree stays correct.

8. Texts. Every text that states the old rule changes: the freeform and Step 2 orchestrator texts, the CLI help, the sandbox reference of the install skill, the task queue and architecture developer skills, and any user-facing documentation that says it (the docs folders and the maestro-help skill were not fully checked). The orchestrator text does not grow.

Out of scope: a manager's own small fixes stay in the main checkout, they are not /maestro runs and nothing here changes them; a commit grant for a lone session's worktree; moving the session into its worktree with Claude Code's EnterWorktree tool (considered and postponed: it needs a live test and adds an approval prompt to each run); creating the worktree from a hook; branch cleanup.

## Acceptance criteria

- [ ] A lone session on a task outside any epic gets a worktree on its task branch with its session state moved there, and a lone freeform run gets its freeform worktree
- [ ] A session running in the main checkout adopts a worktree made earlier by `worker-worktree`; one held by a live session is refused
- [ ] In one session, task A then task B, and a freeform run then a task, each get their own worktree and branch; a session started inside a task's worktree is refused for another task
- [ ] Each case of part 2 has a test, including that an epic task and a container worker never fall back to the main checkout
- [ ] The printed line runs and binds the right session with CLAUDE_CODE_SESSION_ID unset, also for a session started in its worktree, and still matches the sandbox exclusion; a malformed, unknown or mismatched id is refused and changes nothing
- [ ] The minimum plugin version for pinned commands is the version that ships this change
- [ ] After a sandbox-blocked creation and the user's `git worktree add`, running the command again binds the session, for a task and a freeform run, and the worktree has its `.worktreeinclude` files and excluded `.claude` folders with no existing file overwritten
- [ ] The notice of part 5 appears for uncommitted tracked changes and for a non-default branch, and not for Maestro's own state files or a clean checkout
- [ ] A freeform run whose commit is blocked by the sandbox has a written `!` line to give the user
- [ ] The agent worktree note for a session working in the main checkout is at most half its current size and keeps every item part 7 says to keep; only agents that use the skill-stamping tool get the `--root` line
- [ ] The orchestrator text does not grow; the done report gives the size of the orchestrator text and of the agent note before and after
- [ ] No text or message in source, templates, skills or docs still says a lone session works in the main checkout, apart from the cases of part 2 and a manager's small fixes
- [ ] Plugin libs are regenerated, the plugin version has a patch bump, the parity test passes, and `just verify` is green at the landing
- [ ] The done report names the extra test line the user runs on the host for tests the sandbox skips

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-inject-agent-context.js and its .claude/scripts mirror
- apps/maestro/src/core/protected-plugin.ts, runtime-instructions.ts, worktree-adoption.ts
- plugins/maestro/scripts/lib/ (generated)
- plugins/maestro/templates/maestro/SKILL.md and .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-install/references/sandbox.md, plugins/maestro/skills/land-the-task/SKILL.md
- .claude/skills/task-queue/ and .claude/skills/maestro-architecture/ (shared docs)
- apps/maestro/test/core/ (worktree-isolation, worktree-deps, session-heartbeat-cli, protected-copy-docker-324, orchestrator-template-commands, and others that pin the old answer or the agent note)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `425-agents-answer-the-main-session-in-at-most-500-characters.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-28T17:41:23.489Z)

Question:

> # Task 426: host runtime refresh needed before the commit stop
>
> Blocked: the parity test and the .claude/scripts mirror need a runtime refresh, which a containerized worker must not run.
> Ask: please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-426 refresh:runtime
>
> Then reply that it ran. I will re-run the parity test and the affected tests, then file the commit approval request.
> If unanswered: I wait; no commit is requested before the parity test runs.

Answer:

> The user ran the refresh on the host in your worktree (the CLI mirror now matches the plugin source). Run parity.test.ts and the affected tests. If green, file the commit approval request. The hold is lifted: the bindSessionToWorktree symlink finding is NOT fixed in this task, it becomes a follow-up; do not change that code. Keep the .review.md brief out of the commit. If anything is red, report it instead of requesting the commit.

### q002 (2026-12-28T17:51:53.859Z)

Question:

> # Task 426: second host runtime refresh needed
>
> The r004 fix is ready (uncommitted): only plugins/maestro/scripts/maestro-task-status.cjs changed, and the live-session refusal with origin/HEAD unset names both git remote set-head commands again. No test expectation changed. Version stays 0.16.177.
> Checks: 100 test files incl. all three landing-guards-182 files: 2899 pass, 12 skipped, 1 fail (worktree-merge.test.ts mirror check, expected until the refresh). just lint and just typecheck ok.
> Ask: please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-426 refresh:runtime
>
> Then I run the parity test and the mirror-check file, and file the commit approval request. Meanwhile the changed code gets a reviewer and cold-review re-check (code changed after review, guarded file).
> If unanswered: I wait; no commit is requested.

Answer:

> The user ran the refresh in your worktree; the CLI mirror matches the source. The host run of the six sandbox-skipped files passed on this code: 144 passed, 3 skipped. Run parity and the mirror-check file, and wait for the reviewer and cold-review re-check. All clean: file the commit approval request and name the review verdicts in it. If a review needs a code change, or anything is red, report that instead.

## Post-Mortem

## Post-Mortem

- **Problem:** @backend left 23 tests broken by its own rule change for @test, against the dispatch's rule that a builder fixes the tests it breaks; this cost an extra test round.
  **Fix:** none
- **Problem:** The affected-test lists of @backend, @test and @reviewer missed both landing-guards-182 files covering the origin/HEAD-unset refusal; the full suite went red at the landing, costing one fix round, two re-reviews and a second host refresh.
  **Fix:** none
- **Problem:** @backend's orchestrator size baseline was wrong (13870 instead of 13900 at HEAD), so its 'does not grow' figure was measured against the wrong number until @test re-measured it.
  **Fix:** none
- **Problem:** The cold reviewer, resumed for an off-plan re-review after the landing fix, wrote no payload file; the hook flagged missing_payload, costing one more resume.
  **Fix:** none
