# Explore a per-project list of check commands for confined agents

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Exploration only: the result is one written note with a recommendation. No product code, test, setting, hook, agent text, published file or plugin version changes, and no follow-up task is created; the user decides from the note.

Background: in Code Mode, confined agents (such as the reviewer) may run only a fixed list of check commands built into the published plugin. A project whose check command has another name cannot use it without a plugin change. Task 457 adds one such name, the just recipe affected-tests, to the published list, although it is this repository's own recipe. The idea to explore is a setting in which each project names its own extra check commands, so that the published list stays short and generic. The user chose to leave 457 as it is and to build the setting only if it proves necessary, so 'do not build it' is a valid result.

The note answers these questions from the code as it is after 457:

(1) Need: which project-specific check commands were refused to confined agents so far, from the task files, notes, epic inboxes and post-mortem items in this repository. Say plainly when the evidence is thin.

(2) Shape: where the setting would live (assumed, unverified: maestro.json), what one entry holds (runner, command name, permitted arguments), which runners it covers (just recipes only, or also package scripts and others), and how an entry maps to the strict templates the guard uses today. Compare at most three shapes, including the one that changes nothing.

(3) Safety: who can write the setting today, in the main checkout, in a task worktree and in a Docker worker, and whether an agent could widen its own permissions through it, directly or by changing the command's definition (a justfile or package script) in its worktree. Say which copy the guard would have to read, how the user would approve an entry, and what happens with a missing, broken or outdated setting (it must fail closed). Compare the second risk with the commands already allowed, such as just test, which has the same weakness today.

(4) Ownership: Maestro owns and enforces the setting and must work in a project without the claude-tools plugin. Say whether the setup-claude-just-usage skill of that plugin could suggest entries for the user to approve, and what it would need.

(5) Move: what would happen to affected-tests in the published list, and to projects that rely on it by then.

(6) Recommendation: build it, wait, or drop it, with the reason, a rough size (parts touched, guard review needed), and the concrete event that should reopen the question if the answer is to wait.

Every statement about how the code behaves names the file it comes from, or is marked as not verified.

## Acceptance criteria

- [ ] One note, .claude/maestro-tasks/notes/461-project-check-commands.md, answers the six questions and starts with the recommendation in at most five plain sentences
- [ ] The safety part says, for the main checkout, a task worktree and a Docker worker, who can change the setting and the command's definition, each with the file that shows it or marked as not verified
- [ ] At most three shapes are compared, one of them being no change, with one example entry for each shape that adds a setting
- [ ] The only changes besides the task's own tracking files are in that note: no code, test, setting, hook, agent text or plugin version changed, and no new task created

## Touched surfaces

- .claude/maestro-tasks/notes/461-project-check-commands.md (new)
- read only: apps/maestro/src/core/repl-code.ts, the guard-design skill, .claude/maestro.json, .claude/hooks/use-just-commands.json

## Blocked by

- `457-agent-hand-offs-and-docker-merges-stop-needing-a-manual-fix.md`
