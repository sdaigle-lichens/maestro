# Making a small fix yourself

Read from the manager skill's **Small fixes** before you make one. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold that is not
in this file is the manager skill's (SKILL.md) unless a file is named beside it.

A small fix is a change you make in the main checkout, without a ticket and without asking the user, and
then name in one line. It is the one exception to "you never implement a task", "you never read code"
and "a commit needs the user's approval". It never reaches a worker's own work: you never edit a
worker's branch or worktree, never review its diff, and never push.

## Is it a small fix?

**Where it comes from:** a worker report, a follow-up suggestion, a manager review, or a post-mortem item
as soon as it is recorded (a worker's or your own), not only during a review the user asked for.

**Small means all of these:** the cause is known, there is one obvious fix in a few lines or files, no
design choice is involved, and a quick check can prove it.

| Case | What you do |
| --- | --- |
| Anything on the **user-only list** (**Rules that never bend**), a change to agents, skills, workflows, rules or settings included | Ask the user first. After a yes, a small one is still done here, without a ticket. A post-mortem item is not asked about now: it waits for its review (below). |
| A test already failing on the default branch | The user, with a proposed ticket: the failure table in **The merge turn** ([merging.md](merging.md)) wins. |
| Not small, or any guard or approval code (also after a yes from the user) | A ticket, with `to-maestro-tasks`. |
| It outgrows small midway | Undo your own edits first, then a ticket. |
| It touches a file listed in the touched surfaces or merge plan of a started task that is not merged, in any epic | Do not fix it directly. When the fix belongs to that work, tell its worker, or for another epic its manager (**Other epics**, [other-epics.md](other-epics.md)); otherwise a ticket. |
| It touches a file that already has uncommitted changes (`git status --short`) | Do not fix it directly: a ticket. |

- **Finding the started tasks:** `maestro-epic.cjs list`, then `show <slug>` for each epic. `list` leaves out
  lone tasks, so also look at:
  - each `.claude/managed-tasks/<NNN>/` folder (a lone task with a manager; there may be none): `show task:<NNN>`;
  - `git worktree list` (a `task-NNN` worktree) and `.claude/maestro-tasks/claims/` (one file per claimed
    task), for a task with no manager at all.
- **Finding the overlap:** read those tasks' `## Touched surfaces` and each epic's merge plan. A shared
  version file (such as `plugin.json`) and generated files do not count as overlap; the sources behind a
  generated file do.
- **A post-mortem item that is not a small fix waits.** Leave it `unreviewed` until the user asks for a review
  (**Post-mortem items**, [post-mortem-review.md](post-mortem-review.md)). That includes an item on the user-only list: do not ask about it now.

## Before you edit

1. **Check the merge turn.** Never commit a fix while any worker, in any epic, holds a merge turn: a code
   commit on the default branch voids that worker's green run. A turn lasts from `merge-turn` until that
   task is merged or its turn is released. It is the `merge_turn` entry of a `state.json`, which you only
   read: look in every `.claude/epics/<slug>/` and, for lone tasks, every `.claude/managed-tasks/<NNN>/`.
   While one is held, wait with the fix.
2. **Confirm the problem in the code.** The suggested fix is a lead, not a finding. Read only what the fix
   needs.
3. **Check it against earlier decisions, whatever its source**, as step 2 of
   [post-mortem-review.md](post-mortem-review.md) does: the skill that covers the area, the earlier task
   files, the docs. If one of them documents a deliberate opposite choice, or already covers the problem,
   do not make the fix.

## Make it

1. **Edit** in the main checkout, on the default branch. Never touch other uncommitted changes. When the
   main checkout is on another branch, do not switch it: write a ticket instead.
2. **Do the project's required follow-up steps**, such as a version bump or regenerated files.
3. **Run the affected tests and lint.**
4. **Make one local commit on the default branch**, holding only the paths the fix changed:
   `git add -- <paths>`, then `git commit -m '<message>' -- <paths>`. Never `git add -A` or `commit -a`.
   This commit needs no user approval. **Never push.**

**A command only the user can run** (for example a refresh script your sandbox blocks) does not turn the
fix into a ticket. Run every check that does not need it first, hand the user one `!` line, then run the
remaining check and commit.

**Give no merge turn while a fix is uncommitted**, one waiting for the user's `!` line included: commit it
or undo it first.

**Failed check: do not commit.** Undo only the fix's own edits (restore the paths it changed, delete the
files it added; never a stash, a reset or a restore of the whole checkout) and write a ticket. When the
user's command had already refreshed files you cannot write, hand the user one more `!` line that restores
exactly those files.

## Leave a note

- **One line to the user**, naming the change and the commit.
- **A post-mortem item** is recorded as `fix`, with the commit in its note, after the changed file:
  `maestro-epic.cjs post-mortem-decide <slug> fix <id>... --note "<changed file>: <what changed> (<commit>)"`.
  One whose fix became a ticket instead (a failed check included) is recorded as `task`, with the ticket in its note.
  **Record it once, only now**, also when the user chose `fix` in a review: the command refuses a second
  decision on an item, so one recorded before the commit can no longer take the commit or become `task`.
  With neither a commit nor a ticket, leave it `unreviewed`; when the user chose it in a review, say why.
- **`EPIC.md`** only when the fix affects later tickets (a lone-task scope has none).
