# Containerized-workers trial: snags at the end of the trial

Ranked by cost to the user, most costly first. "Open" needs a decision; the user picks which fixes to apply.
Sources: the manager session, worker reports and post-mortems (r001–r024), EPIC.md decisions, and notes from other epics.

## Open

| # | Snag | Evidence | Proposed fix | Where |
|---|---|---|---|---|
| 1 | The code-graph auto-update leaves files uncommitted on main after every commit, so a worker merge refuses until someone commits them | 185 and 190 merges stalled; the user cleared main by hand three times; it recurred right after cf18cca | The tracked-marker half is fixed (cf18cca untracks the runner state files; `scribe-output/.gitignore`). Remaining: the runner commits its own complete run (code-graph task 082) | code-graph |
| 2 | A host worker's sandbox can't write its own worktree's git index or rebase state, so the user runs every worker commit and rebase with `!` | 191 post-mortem, code-graph 085/086 reports | claude-tools 0.9.0 "Task worktree commits" grant is set up; trial it on the next sandboxed host worker (200), then a Maestro task makes the worktree script supply the grant's names | claude-tools + maestro |
| 3 | `.claude/skills` is read-only for Bash: merges touching it need the user's `!`, a staged skill draft has to be replayed hunk by hunk with Edit, `stamp` exits 9 | 185/190 merges, the installing-maestro v3.3 install | Code-graph prints the edits to apply (sent as code-graph snag 6); suggest `/setup-claude-guardrails` covers the merge case | code-graph, guardrails |
| 4 | Six hooks still assume the hook payload's cwd is the project root: session-log, session-heartbeat, enable-task-routing, session-cleanup, subagent-log, validate-tasks | Found during 190 (only the gate hooks were moved onto `gate-project.ts`) | One ticket: route them through `checkoutRootOf` in `gate-project.ts`, with a subfolder-cwd test each | maestro |
| 5 | Channel payload writes in a worktree run were denied by the auto mode classifier, intermittently, after 197's fix | code-graph 086 lost two writes; 087, same settings, start folder and runtime 0.15.30, lost none | The channel write guard (PreToolUse, runs before the permission decision) logs every attempted channel path to a file that outlives the session; ticket the real fix on the next denial | maestro |
| 6 | The merge refusal on a dirty default branch doesn't name the checkout, so the user cleaned the wrong directory | 185 merge | The refusal prints the checkout path and the dirty files | maestro |
| 7 | `@test` ended with no HANDOFF line, and the orchestrator dispatched `maestro:test` instead of the project's own `test` agent | 190 | Orchestrator resolves a step's agent to the project copy first; flag a missing HANDOFF on the final stop | maestro |
| 8 | `/tmp/claude-1000` in `additionalDirectories` makes worker start race on bwrap placeholder files (`Can't find source path /tmp/claude-1000/.claude/launch.json`) | 190 failed its first launch | The user removes `/tmp/claude-1000` from `additionalDirectories` in `.claude/settings.local.json` (it is the sandbox's `$TMPDIR` already) | user settings |
| 9 | The fail-open landing gate when `lib/maestro-epic.cjs` fails to load | 187 review | Fold into 200 (manager's recommendation, waiting on the user) | maestro |
| 10 | Worker names: `add-worker` run by a session with a generated name records that name, and claim names can differ from recorded names | 185-test, maestro-0a22f26e | 185 fixed the `/rename` half; the rest: `add-worker` keeps the typed worker name, `show` flags a claim/record mismatch | maestro |
| 11 | `/maestro-update`'s skill still describes the channel rule as `Write(/.claude/channels/**)`; since 197 it is `Edit(...)` plus an absolute rule in `settings.local.json` | code-graph manager | Fix the skill text (plugin patch bump) | maestro plugin |
| 12 | `maestro-architecture`'s hooks.md has no row for the human-review gate | 190 review | Add the row (scribe) | maestro docs |
| 13 | 5-second test timeouts under parallel load | 185, 190 | Covered by 200 (vitest `testTimeout`) | maestro, 200 |
| 14 | A long task assumed a gate existed, and adversarial test rounds on a heuristic guard didn't converge | 187 (session skipped its post-mortem) | Task writers mark unchecked claims "assumed, unverified" (rule exists); a heuristic-guard task states a stopping rule up front. Throwaway-HOME probes: rule added in 618e87c | process |
| 15 | The usage limit paused running workers | 185, 190 | None in Maestro; noted | — |

Triage (manager, user-approved, after 199):
- #4, #5, #12 → task 202 (hooks from a subfolder, channel-write log, hooks.md row).
- #7 → task 203 (after 198 and 200).
- #10 → task 201, with 199's findings: `approval-request` crash without `--from`, Docker worker SendMessage never reaching the manager, the merge refusal's restore hint (called files absent from the branch identical, quoted several paths as one).
- #9, #13 → task 200. #2 → 200's grant trial.
- #6 fixed already: the refusal names the checkout and the files (`landing-guards.ts`).
- #11 fixed already: `maestro-update/SKILL.md` describes the `Edit(...)` rules.
- #1, #3 and a scribe running code-graph against the main checkout (199) → sent to the code-graph repo's concept-skills-auto-update manager (maestro-mgr-d285e050), asking it to check newer code-graph releases first. Note n006 to code-graph-cutover was misrouted and withdrawn by n007.
- REPL guard false denials (199: 8 dynamic denials, all false, no evasions) → no task yet; too little data.
- #8 → user settings. #14, #15 → process notes.

Accepted as is by the user: the scribe can't edit `plugins/` (the backend does it with approval); the backend agent's `cd` + `sed -i` (179).

## Fixed during the trial

| Snag | Fixed by |
|---|---|
| Image tag changed between build and launch with no reason; read block prompted on every cd/glob in the container; a lone epic worker landed in the main checkout | 184 |
| A containerized worker couldn't create its worktree; the read-block override didn't win | 186 |
| A Docker worker saw stale git state and could overwrite the host's index or refs | 189 |
| Handoff labels with quotes or punctuation didn't route; test edits the scribe can't make had no route | 183 |
| `/rename` after start wasn't recorded; `set-manager` overrode an explicit name (live check passed) | 185 |
| The human-review gate didn't stop a session run from a subfolder | 190 |
| A stopped Docker worker couldn't be resumed | 188 |
| A Docker worker could move main, act on stale task records, miscounted commits after a rebase | 191 |
| Code Mode bypassing the guardrails and gates | 187 |
| The test agent refused its channel payload as a "report file" | test.md wording, plugin 0.15.8 |
| The worker-verify check script's last line didn't name the image and result; `## Manager direction` wasn't treated as part of the ticket | 179 post-mortem, plugin 0.15.12 |
| `scribe-output/.update-skills.head` could never be committed clean | cf18cca + code-graph's `scribe-output/.gitignore` |
| The code-graph runner's `cg` commands were denied under the guardrails hook (five concepts failed) | code-graph 085; the next run updated all five (b6954d5) |
| Worktree agents' channel writes denied by a dead `Write(...)` rule | 197 (see open #5 for the intermittent remainder) |
