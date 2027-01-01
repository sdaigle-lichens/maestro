# 460 replay: where a fix goes, decided without the approved answers

## Findings

- Replay rounds one to three ran on copies of the guide, before the round-four change of guide section 6 and of
  `apply-kinds.md`. The copy's guide (5,628 bytes) differs from the current one only by that section 6 sentence
  (+123 bytes); the copy's `apply-kinds.md` (2,317 bytes) equals the base commit. So the replay never saw the
  "Places with no proposal kind" part. No new replay was run (the coordinator's decision, section 3 unchanged): the results below stand for
  the guide as it was in round three.
- Removed from the copy: all items below are absent from `/tmp/claude-501/replay-460/copy`, checked by file and
  text. Exceptions and leftovers are listed under "Removed from the copy" (token-saving `state.json` still holds
  two decided-item lines; the copy's epic `post-mortem.json` files keep p055 as `unreviewed`).
- Past-fix search, run as written from the main checkout: 132 lines and 23,584 bytes in the current tree, of which
  the note's own line is 547 bytes. Without it (the note is written so it does not match): 17 task-file lines
  (4,921 bytes) plus 114 epic and archive lines (18,116 bytes) = 23,037 bytes. Items decided as fix or task: 38
  (8 fix, 30 task).
- Guide: `plugins/maestro/skills/maestro-post-mortem/references/fix-placement.md` is 5,751 bytes, 101 lines. Its
  change since the replay is +123 bytes (section 6). Pointer sizes are in "Guide and pointer sizes".
- Text loaded in every session: nothing added. No change to any skill's `name` or `description` frontmatter, to
  the orchestrator text `plugins/maestro/skills/maestro/SKILL.md`, to agent prompts, rules or CLAUDE.md. Changed
  files are the pointers, the guide, `apply-kinds.md`, `small-fixes.md`, and project skills loaded on demand.
- Log checks of all rounds are done: see "Log checks". Their limits apply.
- Worktree `runtimeVersion` is 0.16.196 (the plugin version); the user ran `refresh:runtime`.

## Removed from the copy

Checked against `/tmp/claude-501/replay-460/copy`; the main checkout is later than the copy (106 files differ, many from
tasks landed since), so each item was checked by its own text, not by a whole-file diff.

- Task 456 `## Post-Mortem`: removed (main: 1 heading and 4 Fix lines; copy: 0 and 0).
- Task 399 `## Post-Mortem`: removed (main: 1 heading and 5 Fix lines; copy: 0 and 0).
- The two checks in `.claude/handoffs/frontend/test.md` (duplicate-key warning; after-await page check): removed.
  The copy also lacks one sentence at the top of the file and one line of the payload that main has now. Not
  in the removal list; the cause is not checked (main changed after the copy).
- The `preview:` line in `.claude/reports/frontend.md`: removed.
- The `preview` recipe in `justfile`: removed. `scripts/preview.mjs`: removed.
- Task 460's file and its `.review.md`: removed.
- `.claude/agents/test.md` "Prove the conditions of a run" section: removed.
- Item 4 ("Claimed run conditions") in `.claude/skills/maestro-review-checklist/SKILL.md`: removed.
  Caveat: the copy's `test.md` also lacks sections that main gained later (for example "Edge sweep and defect
  class"); those are not removals.
- `.claude/maestro.json`, Documentation workflow: the copy keeps only the `scribe` node and the `main-session`
  edge into it. The scribe's PARTIAL and test-needed edges, the `backend` and `test` nodes and the backend-to-test
  edge are removed.
- Decided items p051, p054, p055 and the lines naming 1b979797 or p054:
  - `token-saving/post-mortem-archive.json`: removed (main 7 lines; copy 0).
  - `manager-sidebar/post-mortem.json` and `containerized-workers/post-mortem.json`: the copy has neither p051 nor
    p054 items; p055 stays as an item with status `unreviewed` (its decision is cleared, the item text is kept).
  - Task 376 `.review.md`: removed (main 2 lines; copy 0).
  - NOT removed: `token-saving/state.json` still holds the 376 text "Same case as 370 (post-mortem p051)" (line 4917)
    and a base commit id that begins 1b979797 (line 10601). This is a gap in the copy, not a result of the check.
  - Two inbox files (`token-saving` r201, `manager-sidebar` r089) that name p054 or 1b979797 were edited.
  - The copy's inbox report r197 also named p051 (the problem, not the approved fix). Not checked whether it was edited.
- `.claude/maestro-tasks/.stamps`, `notes`, `channels` and `.claude/maestro_sessions`: absent from the copy.
- Left in, as ruled: the offline paragraph of `apps/maestro/.claude/skills/fast-test-suite/SKILL.md` (found in
  the copy); the "Same case as 370" note in the 376 task file (found); the two landed 456 tests,
  `apps/maestro/test/renderer/maestro-section-duplicate-keys.test.ts` and `maestro-settings-page-456.test.ts`
  (both found).
- Could not check: git history (the copy has none); whether the copy matches the state of round one's copy (only
  the current copy was read); the replay agents' own reads beyond the logs listed below.

## Past-fix search

- Run from the main checkout as written in the guide (the shell starts there; no `cd`, no absolute paths). The
  first command is the Fix-line search over the task files and the deleted-task log; the second is the epic and
  archive search. Both end in `|| true`.
- Sizes: 17 task-file lines, 4,921 bytes; 114 epic and archive lines, 18,116 bytes. Total 23,037 bytes.
- Items decided as fix or task in the parsed JSON: 38 (8 fix, 30 task).
- Finds: the Fix lines of tasks 399 (4 lines; its fifth is "none") and 456 (4 lines); the decided epic items
  (`manager-sidebar`, `containerized-workers`, `token-saving`, and the managed tasks 426, 429, 427, 432); the
  `.stamps` copy and the deleted-task log line are as the guide says.
- Empty project: the wording test runs both commands in an empty folder and checks that they print nothing and exit 0.
- Earlier figures and why they differed:
  - 28,146 bytes in an earlier run: the search was run with absolute paths, which adds a 39-byte prefix to each of
    131 lines (131 x 39 = 5,109; 23,037 + 5,109 = 28,146).
  - 23,584 bytes: the earlier note's own line (547 bytes) matched the first search, so the tree matched itself.
  - 34 items (102 lines, 16,411 bytes) and 21 items (63 lines, 10,840 bytes): earlier states of the main checkout,
    before more decisions were recorded. The count grows by about three lines and about 428 bytes per decided item
    (21 to 34: +5,571 bytes for +13 items; 34 to 38: +1,705 bytes for +4 items). The 21 and 34 counts are the
    reviewer's figures; they were not re-measured here.

## Guide and pointer sizes

Bytes, measured with `git show HEAD:` and `git diff -U0 HEAD` in the worktree. "Added text" is the bytes of lines
the diff adds, each with its line break; "net" is the file's size change.

| File | Net change | Diff adds / removes | Pointer |
|---|---|---|---|
| `maestro-post-mortem/references/fix-placement.md` (guide) | new, 5,751 bytes | new file | - |
| `update-workflow/SKILL.md` | +565 | +565 / 0 | the bullet "A problem, not a change": 565 bytes of added text (the line naming the guide is 98 bytes) |
| `create-workflow/SKILL.md` | +565 | +565 / 0 | the same bullet: 565 bytes (the line naming the guide is 98 bytes) |
| `maestro-manager/references/post-mortem-review.md` | +253 | +1,524 / 1,271 | the pointer line is 862 bytes; the file's net change is +253 because the step was rewritten |
| `maestro-team-meeting/SKILL.md` | +1,009 | +1,524 / 515 | step 7: the reviewer measured 285 bytes before and 1,006 after; the pointer line is 100 bytes. Not re-measured here |
| `maestro-post-mortem/references/explore-fixes.md` | -1,111 (4,042 to 2,931) | +1,060 / 2,171 | the pointer replaces the old list; the pointer line is 216 bytes |
| `maestro-post-mortem/SKILL.md` | +317 | +706 / 389 | the task-file branch (the step before step 1) |
| `maestro-manager/references/small-fixes.md` | +41 | +329 / 288 | decision note only; no pointer |
| `maestro-team-meeting/references/apply-kinds.md` | +673 (2,317 to 2,990) | +673 / 0 | two sections below the table; the table is unchanged |

- The guide's section 6 sentence that points to `apply-kinds.md` adds 123 bytes (5,628 to 5,751).
- Not every-session text: see the Findings. The `.claude/skills/maestro-architecture` and `task-queue` edits are in
  project skills loaded on demand; their frontmatter is unchanged.
- `.claude/maestro.json` changes one line: `runtimeVersion` 0.16.194 to 0.16.196 (`refresh:runtime` run by the user).

## Choices beside the approved answer

Approved = the user's choice in tasks 456, 399 and 376 (task files). Round one, two and three = the replays. Round
three ran only the three 456 problems; the other rows keep their round-two results and are marked "not rerun".
Round two's guide had place 1 worded "already covers it"; the wording was then changed to "already covers the next
case of this kind; a test of only the bug just fixed does not" and round three ran on that wording.

| Problem | Approved | Round one | Round two | Round three | Difference and its cause |
|---|---|---|---|---|---|
| 456 duplicate-key warning | check in `.claude/handoffs/frontend/test.md`: no duplicate-key warning left | automatic check: React console warnings fail the frontend run in the vitest config; runner-up a template line | Nothing: the check already exists (`maestro-section-duplicate-keys.test.ts`, landed by 456); runner-up a builder prompt line | a case added to the existing `maestro-section-duplicate-keys.test.ts` (it misses this state; its triggers are a project switch and section switches); runner-up the frontend test hand-off template | Round two's "Nothing" came from the place 1 wording of that round, which did not say that a test of only the bug just fixed does not cover the next case. Round three follows the ticket's order: a check that runs by itself (place 2) above a template (place 3). It differs from the approval (a template check). |
| 456 navigation after install | check in `frontend/test.md`: after every await, the page is still on the same project | renderer test of the install-finish path, folded into open task 458; runner-up a builder brief line | a test case in the 456 settings-page test file, backed by task 458's criterion; runner-up the builder prompt | a test case in `maestro-settings-page-456.test.ts` for a re-install or other finish path (the existing case covers only the first-install report); runner-up the frontend and test hand-off templates | Both are tests (place 2), not a template line (place 3). Follows the ticket's order; the approval is the one out of step. |
| 456 first test round, partial coverage | none needed | `hintsOnly` line in `frontend/test.md` and `backend/test.md` | Nothing: the reviewer's coverage check already fails back to the test agent at normal cost | Nothing: the reviewer's `acceptance_coverage` check caught it at normal cost; a judgement-based check was ruled out; runner-up a test-agent prompt line | Matches the approval in rounds two and three. Round one added a line where the approval was nothing. Round three rests on the place 1 clause "a later step caught it at normal cost". |
| 456 no screenshots | a command (`just preview`) and a `preview:` line in `.claude/reports/frontend.md` | `real_path_exercised` field in the `reviewer.md` template, plus a sample-data check | a paragraph in the `test-maestro` skill's screenshot recipe naming the browser route (Vite dev stub) | not rerun | Differs. The approved recipe was removed from the copy, so the agent could not find it and chose an on-demand skill line over a command and a template. A browser route already existed (the Vite dev stub), so the agent had a working means. The guide gives no step to look for a missing command first; that is true, but one run does not show it caused the choice. One replay, flagged by the agent. |
| 399 pnpm run not recording which pnpm ran | "Prove the conditions" section in `.claude/agents/test.md` (agent prompt), and review checklist item 4 | test report template requiring `pnpm --version` and the binary path | a bullet in the `fast-test-suite` skill (on demand, loaded by the test agent) requiring `pnpm --version` and the path in `commands_run` | not rerun | Close: same cause. The skill (place 4) rather than the agent prompt (place 5). The guide separates them: place 4 is "only when that area is touched", place 5 is "on every run, whatever the route". A run-condition proof is needed on every run, so place 5 fits; the agent misapplied the guide. |
| p054 plugin skill-text task routed to Documentation | workflow route: scribe, then backend, then test | route from scribe to a builder | one sentence sharpened in the orchestrator template, Step 2 ("must make every change"), naming plugin skill and agent text; runner-up a Documentation workflow route to Backend | not rerun | Differs: orchestrator text (place 8) rather than a workflow route (place 7). The ticket's order puts the route first when a failure goes to the wrong agent; the agent did not apply that trigger. The copy's Documentation workflow had no backend or test nodes (see Removed from the copy), so this result is weak. |
| update-workflow: problem request, duplicate-key warning (no approved answer) | none | check in the frontend test setup failing on duplicate-key `console.error`; runner-up a template line; opened the guide | check in the renderer test suite failing every renderer test on a duplicate-key error; runner-up a builder prompt line; opened the guide; no workflow change | not rerun | No approved answer. Same kind (a check), different location. Round two's agent cited the landed 456 tests, which are ordinary project state. |
| update-workflow: specific change (add a reviewer step after test) | none | no edit; did not open the guide, as the branch requires | not repeated (the path did not change) | not rerun | Round one's result stands. |

## Test and check results (worktree, round four)

- `apps/maestro/test/core/fix-placement-460.test.ts`: 49 passed, 0 failed (5 new assertions in a block "apply-kinds
  and guide section 6 (460, round 4)").
- Negative control: a scratch copy of HEAD under `/tmp/claude-501/neg-460` with the new test file and the guide with
  its section 6 sentence reverted (the replay copy's guide text). Three of the five new assertions fail there
  (section 6 pointer, the heading below the table, the `/maestro-update` line). The other two pin text that did not
  change (the table's rows, the proposal schema) and pass on both versions by design.
- `just --working-directory /Users/samuel-d/Documents/gits/maestro-task-460 typecheck`: exit 0.
- `... lint`: exit 0 (ESLint, secret scan, plugin version check).
- `... check`: exit 0 (Prettier).
- `... affected-tests`: exit 0; 15 files (changed 2, imports 2, text 9, fixed 6), 758 passed, 0 failed, 5 skipped;
  the new test file is in the selection.
- Full suite: left to the landing.

## Log checks

- `notes/460-log-check.txt`: 8 transcripts (round one), run by the user. 0 unparsed lines; no work tool call names
  the real checkout or a worktree (one flagged call per transcript in four cases, each the agent's final report).
  Term hits: 0.
- `notes/460-log-check-2.txt`: 10 transcripts (rounds two and three). 0 unparsed lines; one flagged call (a final
  report). Term hits: 2, both in transcript `a7eb7ffabb79b3b58` (the round-two p054 agent). It read the 376 task
  file's "Same case as 370" text, which the copy keeps. The agent chose orchestrator text, not the approved route.
  The p054 result is weak evidence.
- Limits: the check reads tool calls only; a relative path would not be flagged; text the hook injected into an
  agent's context is not visible to it; the term search covers only what the listed terms match in returned text.
  The agents' reads were not checked for approved answers beyond these terms.

## Doubts

- The replay never saw the round-four section 6 pointer or the new `apply-kinds.md` part. Its choices are for the
  round-three guide only.
- Round three's "Nothing" for the partial first round rests on one observation.
- The copy's `token-saving/state.json` still holds the p051 text and the 1b979797 id (see Removed from the copy).
- The copy predates later tasks, so "removed" means absent in the copy, not "the copy equals main minus the list".
- Full suite: left to the landing.
