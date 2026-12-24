# The manager makes small fixes itself instead of writing a ticket

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today any code change that a worker report, a follow-up suggestion, a manager review or a post-mortem item turns up needs a ticket and a full worker run, because the maestro-manager skill forbids the manager to touch code. Let the manager make a small fix itself, without a ticket and without asking the user, and then leave a one-line note. The change is to the maestro-manager skill text, its post-mortem review reference, wording tests in the app's test suite and the plugin version; no hook, guard, command or setting changes. The rules live in one new reference file of the maestro-manager skill, with short pointers from SKILL.md (The loop, step 3, beside Tickets; Post-mortem items; Manager review requests) and from the post-mortem review reference.

The rules, settled with the user after a plan review:

- **Sources.** Worker reports, follow-up suggestions, manager reviews, and post-mortem items as soon as they are recorded (user's choice), not only during a requested review. Items that are not small fixes still wait until the user asks for a review.
- **Small means** the cause is known, there is one obvious fix in a few lines or files, no design choice, and a quick check can prove it.
- **Still asks the user:** everything on the existing user-only list, including changes to agents, skills, workflows, rules and settings (user's choice: kept as is). Once the user says yes, a small one is still done without a ticket. The failure table for merges also wins: a test already failing on the default branch still goes to the user.
- **Still a ticket:** anything not small, any guard or approval code, and a fix that outgrows small midway (its own edits are undone first).
- **Not fixed directly:** files listed in the touched surfaces or merge plan of any started task that is not merged, in any epic; if the fix belongs to that work, tell its worker or, for another epic, its manager. plugin.json and generated files do not count as overlap, but the sources behind a generated file do. A file that already has uncommitted changes is not fixed directly either.
- **Before editing.** The suggested fix is a lead: confirm the problem in the code, reading only what the fix needs, and check it against earlier decisions for every source (the area's skill, earlier task files, the docs), as the post-mortem review already does.
- **Steps.** Edit, do the project's required follow-up steps (version bump, regenerated files), run the affected tests and lint, then make one local commit on the default branch, staging only the paths the fix changed. This commit needs no user approval. Never push. Never touch other uncommitted changes.
- **A command only the user can run** (in this repository, pnpm refresh:runtime) does not make a fix a ticket (user's choice). Run every check that does not need it first, hand the user one `!` line, then run the remaining check and commit.
- **Failed check.** Do not commit; undo only the fix's own edits and write a ticket. If the user's command had already refreshed files the manager cannot write, hand the user one more `!` line to restore them.
- **Merge turns.** Never commit a fix during a worker's merge turn, because a code commit on the default branch voids that worker's green run; and give no merge turn while a fix is uncommitted: commit or undo it first.
- **Note.** One line to the user naming the change and the commit. A post-mortem item is recorded with the existing post-mortem-decide command as `fix`, with the commit in its note. EPIC.md is written only when the fix affects later tickets (a lone-task scope has no EPIC.md).

Every passage that forbids this today must name the exception and otherwise stand: 'You never implement a task', 'you never read code or a diff', 'never write or correct the implementation', the rule that a commit needs the user's approval, 'What you do not do', and the post-mortem passages ('without applying anything', 'Review on request only', 'they wait until the user asks', 'only after this choice'). Worker commits, merges and pushes, approvals and direction reviews are unchanged. SKILL.md is capped by two tests; read .claude/rules/maestro-manager-size-caps.md before editing it.

## Acceptance criteria

- [ ] The small-fix rules above live in one new reference file of the maestro-manager skill, and SKILL.md and the post-mortem review reference point to it
- [ ] Every passage that forbids a direct fix today (never implement, never read code, commits need approval, post-mortem items wait for the user) names the exception and otherwise stands; no contradicting passage is left in the skill or its references
- [ ] The skill still says the manager never edits a worker's branch, never reviews its diff and never pushes
- [ ] Wording tests cover the exception, the user-only list still asking, the failed-check rule and both merge-turn rules
- [ ] Both maestro-manager SKILL.md size-cap tests pass without moving their base commits
- [ ] Any project concept skill that describes the manager as never touching code is updated, or the report says none does
- [ ] The plugin's plugin.json version gets a patch bump

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/skills/maestro-manager/references/ (one new small-fix file; post-mortem-review.md)
- apps/maestro/test/core/ (maestro-manager wording tests)
- .claude/skills/ concept skills that describe the manager's role (likely maestro-architecture, workers-and-landing), only if they do; 396 also edits workers-and-landing: parallel OK, whichever merges second rebases
- plugins/maestro/.claude-plugin/plugin.json (version; overlaps any unmerged task that bumps it: parallel OK, whoever merges later bumps again)

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The first review failed: the new skill text recorded a small fix chosen in a post-mortem review twice, and `post-mortem-decide` refuses a second decision. The builder had not checked the documented command sequence against the code.
  **Fix:** task 400 (the backend-to-test hand-off template also covers documented commands).
- **Problem:** The first wording tests pinned the plugin version to its current minor and left the "never read code or a diff" exception untested, so a second test round was needed.
  **Fix:** none
- **Problem:** `pnpm` is refused and child shells find no `node` in this sandbox, so four `landing-212` tests cannot pass here and the user had to run them.
  **Fix:** no change in this repository. `node` and `pnpm` now live in the home folder, which the sandbox cannot read; to propose for the setup-claude-guardrails skill: detect where they are installed, and also recognise `operation not permitted`. Not checked by a run after a change.
