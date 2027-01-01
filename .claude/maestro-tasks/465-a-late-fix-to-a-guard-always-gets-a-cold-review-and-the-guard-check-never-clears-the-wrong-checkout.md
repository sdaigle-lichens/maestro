# A late fix to a guard always gets a cold review, and the guard check never clears the wrong checkout

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Changes to a repository script, the project's workflow configuration (routes, labels, a hand-off file), tests and project docs. Nothing under plugins/ changes, so no version bump. Follow-up of task 457's post-mortem; the plan was reviewed.

`scripts/guard-diff-check.mjs` decides whether a guard change gets a cold review. Two faults let one be skipped.

(1) Wrong checkout. The script judges the checkout of the current folder. Run from the main checkout for a task in a worktree, it checks main and prints `skip`. The printed command is relative, so using the script's own location alone does not fix it.
- Always print the judged checkout and its branch on stderr.
- With no range, on the default branch: judge as today, but when the result would be `skip` and a linked task worktree exists (`git worktree list`), print `cold-review` with the reason on stderr. With no task worktree, a session working directly on main still gets `skip`.
- Started by the path of a worktree's own copy, from any folder, the script judges that worktree.
- The existing tests start the real script with its working folder in a fixture. Copy the script into the fixture, so the fixture is what gets judged.

(2) Late fixes, in the default and Backend workflows. A fix asked for by the reviewer or the test agent goes straight back to whoever asked, also when it changed a guarded file.
- The fix's builder runs the check before handing back, as the Refactor workflow already does. `cold-review`: cold review, then tests, then the reviewer. `skip`: today's route.
- For a task in a worktree, the main session and the builder start the worktree's own copy by its path, never the relative command from the main checkout; the labels and the prompt say so.
- Baseline: the tree the last cold review saw, not the fork point. The main session computes the id before it dispatches the cold review (`git write-tree` of a copied index after `git add -A`), the cold reviewer repeats it on its `checks:` line, and the main session puts it in the prompt of every later fix. Write this instruction in `.claude/rules/use-just-commands.md`, next to the existing tree-id rule. With no id, the baseline is the fork point.
- The script accepts that tree id, builds the current tree the same way without touching the real index, and compares tree with tree, so an untracked guarded file already in the baseline is not a change. An unknown or malformed id prints `cold-review`.
- Routes: add the two check edges for each builder. Narrow the existing label "a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review" to the `skip` case. Give the default workflow's frontend builder its cold-review, FAIL and re-review edges, with the hand-off file the FAIL edge needs. Use plain labels as Refactor does: the ", and `command`" label form is reserved for the `RUN:` line.
- Each late fix starts a new count of at most two cold rounds. Say so in the cold-fix label.

(3) Guard the check itself: add `scripts/guard-diff-check.mjs` to `.claude/skills/guard-design/guarded-files.txt`. This task changes that script, so its own change must get a cold review, whatever the old check prints.

(4) One line in the guard-design skill, "Testing a guard change", step 4: a chaining test chains the command with one that is allowed alone, or it proves nothing.

Out of scope: the Frontend workflow, which has no cold review step (the user decided to leave it out for now), the two Simple workflows, and any change under plugins/.

## Acceptance criteria

- [ ] With a main checkout and a linked task worktree that changed a guarded file, the relative command run from the main checkout prints `cold-review`, and so does the worktree's own copy run from either folder. stderr names the judged checkout and branch. The relative-command case fails on the code before the change
- [ ] On the default branch with no task worktree and only unguarded changes, the check prints `skip`, as today
- [ ] Given the last cold review's tree, a later change to a guarded file prints `cold-review`; a later change to other files prints `skip`, also when a guarded file was changed, or added and left untracked, before that tree. The real index is unchanged afterwards
- [ ] A malformed or unknown tree id prints `cold-review`
- [ ] On the real `.claude/maestro.json`, for each builder of the default and Backend workflows, a late fix's `cold-review` label routes to the cold review and its `skip` label to today's receiver, and no two labels of one sender match the same case
- [ ] cold-review-workflow-346 pins the new exact set of cold routes for both workflows; handoff-payload-453's comparison with the base commit names the added and changed edges one by one and still fails for any other edge
- [ ] Refactor's edges are unchanged, and its builders compare with the recorded tree when their prompt gives one
- [ ] A change to `scripts/guard-diff-check.mjs` itself prints `cold-review`, and this task's own change got a cold review
- [ ] The guard-design skill and maestro-architecture's next-action and review-gate docs agree with the new behaviour, and the orchestrator's generated handoff table is refreshed if it changes

## Touched surfaces

- scripts/guard-diff-check.mjs
- .claude/maestro.json (edges of the default and Backend workflows), .claude/skills/maestro/SKILL.md (generated handoff table)
- .claude/handoffs/reviewer--cold-review/ (new file for the frontend builder), .claude/rules/use-just-commands.md
- .claude/skills/guard-design/SKILL.md and guarded-files.txt
- .claude/skills/maestro-architecture/sub-concepts/next-action.md and review-gate.md
- apps/maestro/test/core/: guard-diff-check, cold-review-workflow-346, handoff-payload-453
- No plugin file, no version bump
- parallel OK with 462 (shared: review-gate.md), 437 (shared: maestro-architecture docs, the generated orchestrator file) and the late hand-back payload task of this batch (shared: next-action.md): whoever merges second rebases and keeps both changes

## Blocked by

None — can start immediately
