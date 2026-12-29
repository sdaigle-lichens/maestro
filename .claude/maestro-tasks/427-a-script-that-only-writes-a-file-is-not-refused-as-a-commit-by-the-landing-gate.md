# A script that only writes a file is not refused as a commit by the landing gate

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In Code Mode, the landing gate refuses a script that only saves a file whose text contains a git commit or merge command. An agent that has no other way to write files (its only tools are the script tool and its poll) then cannot write a test that commits in a temporary repository, and the worker stops. Seen in tasks 346 and 424 (notes 346-q-test-blocked and 424-question-test-blocked-2 and -3).

This is a code change to the approval guard's landing check, with tests, one messages change, the generated plugin libs, a plugin patch version bump and the guard's documentation.

**Cause (read in the code).** For a script, the landing check looks for a word that starts a process anywhere in the text, then for a git commit or merge anywhere in the text. Text passed as file content counts for both. The guard rules say the opposite: a write is judged by its target path, never by its text.

**Fix.** Reuse the existing default-deny check for channel-only agents' scripts (confinedReplRefusal). When it admits a script, the script reports no landing stop. Otherwise the script is judged exactly as today. An admitted script can only run plain code, write through the file tools, and run literal read-only shell commands; each of those inner tool calls reaches the hooks by itself, where a literal commit command is still caught. No new parser, no exemption by path, file name or folder.

Checked on 28 December 2026 with sample scripts against the current code: the gate reports a commit for a Write with quoted, template, String.raw, joined or variable content, for an Edit, and for a Write followed by a vitest run; the strict check admits all of them. It refuses a real commit started from a script alone, beside a Write, or inside a template substitution of the content, and a commit through the inner shell tool. The exact script refused in task 424 was not available.

**Kept refused.** A script that writes with the fs module, since no hook sees that write; a script that runs a commit itself, even in a temporary folder. When the gate refuses a script, its message adds one line: to save a file whose text contains the command, use tools.Write or tools.Edit in a script that starts no process; to test real commits, put them in a test file and run it with the test command. The line never suggests rewording the text.

**Accepted limits, to record in the guard-design notes.** (1) One script can write a test file that commits and then run it with the test command: no guard reads what the file does. This is already possible in two separate calls. (2) Where the container's protections do not hold, or on a host, an earlier check in the same hook (replCannotBeJudged) still refuses some write-only scripts as built at run time, for example String.raw content, or joined or template content beside a git command. That check is not changed here: code mode runs only in Docker workers, where the protections normally hold and that check is skipped. List in the notes which shapes pass the whole hook in each mode.

**Dependency between two guards.** The strict check's allow-list now also decides when the landing gate stays quiet. Say so in a comment beside the allow-list and in the guard-design notes, and pin it with a test: no script the strict check admits may start a process directly or run a literal commit command.

Out of scope: how Bash commands are judged, the approval records, the channel-only agents' own rules, and any change to the strict check's allow-list.

## Acceptance criteria

- [ ] A script that calls tools.Write or tools.Edit with a text containing a git commit or merge, and a word that starts a process, reports no landing stop: quoted, template, String.raw, joined-lines and variable content, and followed by a literal vitest run.
- [ ] A script that starts a real commit or merge is still reported: alone, beside a tools.Write, and inside a template substitution of the content.
- [ ] A script that writes such a text with the fs module is still refused.
- [ ] A commit or merge run by the shell tool, called directly or as a script's inner call (also through an alias of the tools object), is judged exactly as before, and every existing landing gate and approval guard test passes unchanged.
- [ ] The real hook, run as a process for a worker whose approvals are settled by a record, refuses the real commit in both modes. With the container's protections holding it lets every listed write-only shape through; without them it lets a plain quoted Write through, and the shapes it still refuses are pinned by tests and listed in the notes.
- [ ] The gate's refusal of a script names tools.Write, tools.Edit and the test-file route, and does not suggest rewording the text; the refusal of a shell command is unchanged.
- [ ] A test fails if the strict check starts admitting a script that starts a process directly or runs a literal commit command.
- [ ] The guard-design notes and the hooks documentation describe the new rule, the link between the two checks and the two accepted limits.
- [ ] The generated plugin libs are rebuilt, the maestro plugin's patch version is bumped, and the full verification passes at the landing.

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts
- apps/maestro/src/core/repl-code.ts (comment only)
- plugins/maestro/scripts/maestro-approval-guard.js (refusal text, if it is built there)
- plugins/maestro/scripts/lib/ (generated)
- .claude/scripts/ mirrors (runtime refresh on the host)
- apps/maestro/test/core/ (landing gate tests)
- .claude/skills/guard-design/ and .claude/skills/maestro-architecture/sub-concepts/hooks.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 424, either merge order: 424 changes nothing under plugins/ and lists no file named here except guard-design/guarded-files.txt, which this task does not edit

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-28T23:54:52.562Z)

Question:

> # Task 427: @test blocked, the live landing gate refuses writing the tests
>
> Blocked agent: @test (`test`), HANDOFF: blocked. It wrote no 427 tests.
>
> Why: every 427 test needs the git commit or merge text, which is in the test strings and fixtures. The landing gate running in this container is still the pre-427 version, so it refuses the agent's REPL and Bash snippets that contain that text. That is the bug this task fixes. The agent tried to get around the gate, auto mode denied the attempt, and it stopped. It did not try again.
>
> State: the fix is in the uncommitted worktree (task-427, on f52371a). The type check is green. 179 tests in 5 landing/approval files pass. The cold review passed.
>
> The agent says one of these must happen:
> A. Make the 427 hook live for this worker: run `pnpm refresh:runtime` on the host in /Users/samuel-d/Documents/gits/maestro-task-427, or whatever puts the worktree's guard in place for this container, then restart or resume the worker if needed. I can't run it in the container.
> B. Someone on the host writes the 427 test file from the acceptance criteria. That is task work, so it is the user's call, not the manager's.
>
> My pick is A. Once the user confirms it ran, I resume the same @test agent.
> If A is not possible, I'd wait. Getting around the gate is not an option.

Answer:

> Option B, chosen by the user. A host @test agent wrote the 427 tests in your worktree. Not an approval of any stop.
>
> Files (new, uncommitted):
> - apps/maestro/test/core/landing-write-only-427.test.ts (51 cases: criteria 1, 2, 3, 4, 6, 7)
> - apps/maestro/test/core/landing-write-only-hook-427.test.ts (40 cases: criterion 5, inner call, criterion 6, real hook as a process)
> - apps/maestro/test/helpers/landing-worker-427.ts
>
> Ran by that agent, on a scratch copy of your uncommitted worktree on the user's Mac: 91/91 new tests pass; prettier and eslint clean. Related files (approval-guard*, landing*, repl-guard*, channel-only-repl-223*, merge-turn*, parity): 2248 passed, 3 failed.
>
> The 3 failures:
> - parity 066 and 087: stale .claude/scripts mirror, needs the host refresh.
> - landing-212 (330), "a Docker worker's clean merge step is the plain, separate exclusion when it is in effect": line 389, blocked true, expected false. Cause NOT proven. The stale mirror is only a guess.
>
> Without the container protections (for the docs):
> - still refused: String.raw content; joined-lines content (both with and without a vitest run); a real commit in a template substitution (correct refusal)
> - allowed: quoted, template, variable
> - an inner tools.Bash commit in a snippet with no process word is allowed by the REPL hook, as in the base code; pinned.
>
> Not done: criterion 7 was not checked by mutation (the agent's scratch edit of confinedReplRefusal was refused by a guard). Do not work around that refusal.
>
> Next:
> 1. Run the two new test files in the container.
> 2. Run landing-212 there. If it fails, find the cause. If it is the stale mirror, show that after the refresh; if the fix caused it, send it to the builder. Report the cause either way.
> 3. Continue with @reviewer (cover the new tests, and the criterion 7 gap) and @scribe. Do not send @test back to rewrite these files; if a test needs a change the gate refuses, ask again.
> 4. When you need the host refresh, ask with the exact line.

### q002 (2026-12-29T00:03:13.663Z)

Question:

> # Task 427: please run the runtime refresh on the host before the commit stop
>
> The plugin changes are done: `plugins/maestro/scripts/maestro-approval-guard.js`, the rebuilt `scripts/lib` and `plugin.json` 0.16.178. The container's `.claude/scripts` are read-only, so `parity.test.ts` fails 2 tests on the stale copies there.
>
> Please run on the host, exactly as written:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-427 refresh:runtime
>
> Not the plain `pnpm refresh:runtime`, which would refresh the main checkout. It writes only the worktree's `.claude/scripts` copies.
>
> After it runs I re-run `parity.test.ts` and the affected tests here, then request the commit approval.
> If nobody runs it, I wait; I don't commit while parity is red.

Answer:

> The user ran the refresh on the host in your worktree. Checked by me: .claude/scripts/maestro-approval-guard.cjs and .claude/scripts/lib/maestro-epic.cjs now match the plugin copies. It also stamped 0.16.178 in .claude/maestro.json and .claude/agent-forks.json: version stamps only, include them in the commit. Not an approval of any stop.
>
> Next:
> 1. Re-run parity.test.ts, the affected tests and just lint.
> 2. All green: request the commit approval now, without waiting for 428. The request names each command and its result, and keeps the criterion 7 gap (checked by reading only).
> 3. After the commit, wait for your merge turn. 428 is in its merge turn now. In yours: plugin.json to 0.16.179, libs rebuilt, then a second host refresh.

### q003 (2026-12-29T00:08:37.086Z)

Question:

> # Task 427, merge turn: second host refresh before concluding the merge
>
> State: `git -C /Users/samuel-d/Documents/gits/maestro-task-427 merge c5379d5b…` stopped on one conflict, in `.claude/agent-forks.json` (the reviewer--cold-review template copy). I resolved it with 428's side. `plugin.json` is at 0.16.179 and `just plugin-libs` is rebuilt (no extra diff). Everything is staged; the merge commit is not made yet.
>
> Please run on the host, exactly as written:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-427 refresh:runtime
>
> After it runs I stage its output, conclude the merge with `git commit` (covered by the turn's commit approval), run parity, the affected tests and `just lint`, then `tested … --base c5379d5b11a64bdfbed5d8e17e940f88dcad50d9`, then request the merge approval.

Answer:

> The user ran the second host refresh in your worktree. Checked by me: runtimeVersion is 0.16.179, and the guard and maestro-epic.cjs copies match the plugin. It changed only .claude/agent-forks.json and .claude/maestro.json. Not an approval of any stop.
>
> Next: stage those two files, conclude the merge with git commit (covered by the turn's commit approval), then parity, the affected tests and just lint, then tested --base c5379d5b11a64bdfbed5d8e17e940f88dcad50d9. When it is green, request the merge approval for the merge commit, with the full run's totals and any skipped tests.
