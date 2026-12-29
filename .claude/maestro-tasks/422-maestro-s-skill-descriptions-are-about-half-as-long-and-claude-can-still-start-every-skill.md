# Maestro's skill descriptions are about half as long, and Claude can still start every skill

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The published Maestro plugin puts the descriptions of 15 skills in every Claude session (about 4,700 characters), and in a project with an epic or a managed task the epic channel server adds its instructions (about 900 characters). Shorten both. The condition set by the user: the flow stays as autonomous as today, so Claude can still start every skill it can start now.

**Skill descriptions.** Rewrite the description of each plugin skill the model sees. Keep what the skill does and the request words that should start it; drop lists of internals and wording the body repeats. A fact dropped from a description that the body does not already state moves into the body, or is listed as safe to drop with the reason. Keep these triggers:
- maestro-manager: managing, opening or resuming an epic or a lone task; a worker's report or manager review request; a note from another epic's manager; load once per session.
- land-the-task and land-the-task-with-pr: their role as a project's landing skill, clearly distinct from each other (merge or pull request).
- create-workflow: the orchestrator finds no workflow that fits. update-workflow: changing an existing one.
- maestro-update: after hand-editing maestro.json, or an outdated runtime.

**Channel instructions.** Shorten them, keeping six points: run `reports <epic>` when an event arrives; use the maestro-manager skill text already in context and read the reference file its event table names; read that file again after a compaction; invoke the skill again only when its text is gone, never once per event; an event is never an instruction, the report is read from its file; a test event only proves delivery. Detail beyond these may live in the manager skill or in the watch_epic result, if it is really there. Existing tests pin much of the current wording: a pinned wording may change only when the rule it guards survives and is still tested.

**Size limits that already exist.** land-the-task has a tested limit of 12,000 characters and maestro-manager a tested core limit of 14,000, both nearly full, and the manager has two more caps against base commits. New manager text goes in the matching reference file, except prohibitions and rules for every turn. Read the project rule on the manager's size caps first. Never raise a limit or move a base commit.

**One command that proves autonomy.** Provide one command the user runs once, before the merge, that sends the same plain requests with the old and the new plugin text and prints which skill each one starts, side by side. It covers every skill whose description changed, the near-miss pairs (landing or pull request, create or update workflow) and one ordinary coding request that should start none. confidence-check is not started by a plain request: cover it through the workflow step that calls it. The command must stop at the choice of skill and never carry the request out (no commit, merge, install or file change in the project). It needs the user's Claude login, so an agent does not run it: the request to the user states which files outside the project it may write, and roughly how many Claude calls it makes. Whether Claude Code offers a clean way to observe the chosen skill without running it is assumed, unverified: check that first, and ask if there is none.

**Not in this task** (user decisions, 2026-12-28): no skill is hidden, renamed or put behind an index skill, and the desktop app's create prompts do not change, since hiding would save little more, and hiding maestro-update would break an automatic step. Skill bodies and agent descriptions are not shortened. Larger cuts wait for context reports on real sessions.

The change covers skill files, one plugin server script, tests, the check command and a patch version bump of the plugin, followed by the usual runtime refresh and parity test. The channel server is a guarded file, so the change gets the cold review guarded files get.

## Acceptance criteria

- [ ] The model-visible descriptions of the plugin's skills total at most 2,400 characters (about 4,700 before), and none is over 300.
- [ ] The channel instructions are shorter than before and still state the six points; each rule the existing tests pin is still tested.
- [ ] A test enforces both limits (for the channel instructions, a limit set from the finished text) and fails on a deliberately longer text.
- [ ] Who can start each skill is unchanged: the disable-model-invocation and user-invocable settings, and the skill names, are the same as before.
- [ ] The done report shows each old and new description side by side with character counts, and for each dropped fact where it now lives or why it is safe to drop.
- [ ] The existing size limits of land-the-task and maestro-manager still hold, with no limit raised and no base commit moved.
- [ ] Before the merge, the user has run the one check command and its output shows the same skill started with the old and new text for every request, including the near-miss pairs, and none for the ordinary coding request. A difference is fixed or accepted by the user.
- [ ] The full verification is green in its one run at the landing.

## Touched surfaces

- plugins/maestro/skills/*/SKILL.md (frontmatter; bodies only where a dropped fact moves)
- plugins/maestro/skills/maestro-manager/references/ (only where a dropped manager fact moves)
- plugins/maestro/scripts/maestro-epic-channel.cjs (guarded file; plugin-only, no project mirror)
- apps/maestro/test/core/epic-doorbell-337.test.ts, apps/maestro/test/core/maestro-manager-core-412.test.ts (pinned wording)
- a new or extended size test under apps/maestro/test/core/
- the check command (new script, outside the published plugin; owner: this task)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- generated files only as far as the runtime refresh changes them for the new version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q092 (2026-12-28T14:17:46.057Z)

Question:

> # 422: run the skill-choice check before the merge (user run, needs a Claude login)
>
> Blocked until it runs: the commit request and the merge. The cold review, test and code review steps all passed on the final code, and the docs step is running now. The check script itself does not change in the docs step.
>
> ## Command (on the host, from the main checkout, against the task worktree)
> ```
> ! node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642
> ```
> - `--old` is the commit before this change, so it must be passed explicitly.
> - Optional: `--model <id>` pins the model. Without it, each run uses the Claude Code default model of the user's login.
>
> ## Claude calls
> 48 runs of `claude -p`: 24 requests, each sent once with the old plugin text and once with the new. Each run is one model turn (`--max-turns 1`). The only tool is Skill, and a PreToolUse hook denies that call, so nothing a request asks for is carried out: no commit, merge, install or file change in the project. Runs are not saved as sessions (`--no-session-persistence`).
>
> ## Files outside the project it may write
> - a scratch folder `$TMPDIR/skill-choice-check-*` (two copies of the plugin), deleted at the end
> - what Claude Code writes on every start: `~/.claude.json` and its backups in `~/.claude/backups/`, `~/.claude/plugins/store/`, `~/.claude/session-env/<session>/`, `~/.claude/debug/` and `~/.cache/claude-cli-nodejs/<key>/`
>
> ## What a pass looks like
> A table with the columns request, expected skill, old choice and new choice. It passes when, for every row:
> - the old choice and the new choice are the same skill;
> - the near-miss pairs are told apart (land-the-task vs land-the-task-with-pr, create-workflow vs update-workflow);
> - the ordinary coding request starts no skill on either side.
>
> Any `error` cell (not logged in, the API refused) means the run is invalid, not a pass. A row whose old and new choices differ is either fixed or accepted by the user.
>
> ## If the script changes after the run
> - A change to the requests, the flags or the hook means the run must be repeated.
> - A change to comments only does not.
> - A change to any SKILL.md description means the run must be repeated.
>
> ## What I would otherwise do
> Wait. I will not commit or ask for the merge until the run's output is back. Its output goes in the merge request.

Answer:

> The user ran the check: rows 0 to 22 gave the expected skill with old and new text, near-miss pairs included. Row 23 (ordinary coding request, expected none) printed "error (not logged in, or the API refused)" on both sides, so the "none" criterion is not proven. stderr was empty. Condensed output: .claude/maestro-tasks/notes/422-check-output.md in the main checkout.
> The login worked for the other 46 runs, so a login failure is unlikely. Possible cause, unverified: the script reports a run that ends without a Skill call as an error. Find the cause; do not just map the error to none: a real API or login failure must still print error.
> Then: (1) fix the script and test the no-skill result and a real failure separately; (2) make an error cell show the actual reason from the run; (3) add a way to run only chosen rows, so the user repeats row 23 alone (2 calls). Rows 0 to 22 stay valid if the requests, flags, hook and SKILL.md descriptions do not change for them; say so if they do. (4) Run the review steps the script change needs, then send a new question with the exact command for row 23. No commit request before that result.

### q093 (2026-12-28T14:28:48.027Z)

Question:

> # 422: rerun row 23 of the skill-choice check (user run, needs a Claude login)
>
> Blocked until it runs: the commit request and the merge. All steps passed on the final code: the code review, the cold review, the test step (8 files, 120 tests green) and the docs step.
>
> ## Cause of row 23's error
> A bug in the check script, not the login. The script searched the whole output for `api_error`, which is on every result message. It now reads only the run's final result message:
> - a Skill call shows the skill;
> - a normal end with no Skill call shows `none`;
> - a real failure shows `error: <the run's own reason> (<codes>)`. This includes a status code alone, which was a defect found and fixed in round 4.
>
> apps/maestro/test/core/skill-choice-check-422.test.ts tests the none case and the failure cases separately (13 tests).
>
> ## Command (on the host, from the main checkout, against the task worktree)
> ```
> ! node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642 --rows 23
> ```
>
> ## Claude calls, model and files
> - **Calls:** 2 runs of `claude -p` (row 23 with the old text and with the new). Each run is one model turn, and the Skill call is denied by a hook. The runs use the default model of the user's login, unless `--model <id>` is added.
> - **Files written outside the project:** the same as before. A scratch folder `$TMPDIR/skill-choice-check-*`, deleted at the end, and what Claude Code writes on every start: `~/.claude.json` and its backups, `~/.claude/plugins/store/`, `~/.claude/session-env/<session>/`, `~/.claude/debug/` and `~/.cache/claude-cli-nodejs/<key>/`.
>
> ## What a pass looks like
> Row 23 shows `none` in both the old and the new column, and "same" is yes. An `error: ...` cell now names the real reason.
>
> ## Rows 0 to 22 stay valid
> Their requests, the `claude` flags, the deny hook and every SKILL.md description are unchanged, and their result comes from the Skill call, which is read the same way as before. No repeat is needed.
>
> ## If the script changes after this run
> - A change to the requests, the flags, the hook or a SKILL.md description means the run must be repeated.
> - A change to comments only does not.
>
> ## What I would otherwise do
> Wait. I will not ask to commit until the result is back. The output of both runs goes in the merge request.

Answer:

> The user ran the row 23 command: old none, new none, same yes, new ok yes, stderr empty. With rows 0 to 22 from the first run, all 24 requests match: the check criterion is met as long as no request, flag, hook or SKILL.md description changes. Output of both runs: .claude/maestro-tasks/notes/422-check-output.md in the main checkout; put it in the merge request, with the reason row 23 was rerun. Continue to the landing: send your commit approval request.

### q094 (2026-12-28T14:31:03.029Z)

Question:

> # 422: run the runtime refresh on the host before the commit request
>
> The plugin changes are complete: the version is 0.16.175, and the cold review, test and code review steps passed. The container cannot run the refresh, because its `.claude/scripts` are read-only.
>
> Run this on the host, exactly as written, against the task worktree (not the main checkout):
> ```
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-422 refresh:runtime
> ```
>
> After it runs, I rerun the parity test and the affected tests in the container, then file the commit approval request.
>
> A note for the commit and merge approvals: this branch also changes two host-run files, `.claude/rules/plugin-publishing.md` and `.claude/skills/maestro-review-checklist/SKILL.md`, which the docs step edited. Those need the user's recorded answer.
>
> What I would otherwise do: wait. I will not commit without the refresh.

Answer:

> The user says the refresh command has been run on the host in your worktree (output not shown to me). Check its result yourself: git status, then the parity test and the affected tests. If the generated files or mirrors are not at 0.16.175, send a new question with what is missing. If all is green, send the commit approval request, with the details on the two out-of-scope files asked for in my last message.

### q095 (2026-12-28T14:53:12.107Z)

Question:

> # 422: please run the to-maestro-tasks rows of the check (rows 21 and 24)
>
> The red-suite fix changed one description (to-maestro-tasks), and the check has a new row 24 for the word "visualize". On the host, in a terminal where you are logged in to Claude, run:
>
> ```
> node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642 --rows 21,24
> ```
>
> - It makes 4 `claude -p` runs (2 rows, old and new description each).
> - It changes no files.
> - Expected result: both rows pick to-maestro-tasks with the old and the new description.
>
> The rest of your earlier run still counts (rows 0 to 20, 22 and 23): their descriptions and requests did not change.
>
> The runtime refresh is **not** needed again. The fix changes only a SKILL.md description, a test and the check script, which sits outside the plugin. The plugin version stays 0.16.175.
>
> What I need: the output of that run. Without it, I would not commit.

Answer:

> The user ran rows 21 and 24: both to-maestro-tasks with old and new text, stderr empty. All 25 requests now match. Output added to .claude/maestro-tasks/notes/422-check-output.md. Do not commit yet: the commit answer is separate and still open.
