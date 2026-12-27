# 411: are script-computed approval requests worth building?

Date: 2026-12-27. Evaluation only: no code, no published file, no version changed. Ticket spec: `.claude/maestro-tasks/411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md`.

## Recommendation

**Don't build.** The data shows no silent case at the commit stop (0 of 15), the only silent merge cases (3 of 18) are on the stop the host already checks, and a check on the 410 hand-over would reverse the user's own 410 decision at a cost of about one user stop per hand-over.

- Cost if built: commit-stop check about 0 extra stops in the data (it would only fire on the 0 silent cases); hand-over check about 1 extra user stop per hand-over, since 97 percent of merged tasks touch a sensitive path. Narrow hand-over check: cannot be measured from this data (see gaps).
- What would change it: readable approval records showing manager commit approvals whose typed paths named no sensitive path while git showed one; or an ordinary project's epic with the same pattern.

## The five answers

| # | Question | Answer | Basis |
| --- | --- | --- | --- |
| 1 | Typed paths that left out a sensitive path git shows | 3 of 18 merge stops typed no sensitive path where git shows one (217, 281, 282). 0 of 15 commit stops did. Of 7 commit requests with an explicit file list, 2 omitted sensitive paths but still named at least one (270, 392), so the escalation would have fired anyway. | Request notes vs branch diff (merge-base to tip). Not the approve command's arguments. |
| 2 | Extra user stops the fix would cause | Commit-stop check: 0 of 15 in the data. Merge stop: already host-checked, so 0 new. Hand-over check (full, every sensitive path): about 1 per hand-over, since 236 of 243 merged tasks touch a sensitive path. Narrow hand-over check: not measurable (approved request's listed paths are in the unreadable records). | Same comparison; 410 task file. |
| 3 | Smallest version, and reuse of the merge stop's computation | Commit-stop host diff, reusing `isConfigSurface` and `classifyHostRun` (merge-trust.ts) and the git reader in epic-boundary.ts. Not worth building now (see Recommendation). The merge stop already computes its paths on the host. | Source read. |
| 4 | Overlap with the 410 merge-turn hand-over | Overlap by design. 410's hand-over writes a manager commit approval for the one-commit tip without running `classifyEscalation` on its paths; that is the user's explicit choice (410 acceptance criteria: record written when the branch touches skills, plugin files or rules; EPIC-decisions.md row 1: "user: yes"). The merge stop still checks those paths. A hand-over check would reverse that decision. | 410 task file (lines 20, 38); EPIC-decisions.md row 1; landed b459623e (manager-approval.ts ~1244-1300). |
| 5 | Do the numbers hold in another project's epic | Not measurable. The only readable repository is this plugin repo (`/Users/samuel-d/Documents/gits` holds `maestro` and `maestro-task-411`); `/tmp/claude-501` holds only session folders. | Directory listing. |

## Method

- **Sensitive list.** The escalation check (`classifyEscalation`, manager-approval.ts ~692) escalates on `isConfigSurface` (agents, skills, rules, workflows, handoffs, reports, maestro.json, settings, plugin agents/skills/hooks/templates, CLAUDE.md, AGENTS.md) or `classifyHostRun` (merge-trust.ts HOST_RUN: settings, `.claude/scripts`, hooks, skills, agents, rules, maestro.json, `.mcp.json`, CLAUDE.md, `.githooks`, `.husky`, `plugins/`). Both regex lists were applied to every path. Not applied: the project's `core.hooksPath` and the registered hook files.
- **Git side.** 382 merge commits, 243 of them `Merge task-NNN`. For each: `git merge-base` of the two parents, then `git diff --name-only` from there to the branch tip. A commit stop compares the worktree with HEAD, including untracked files; that was not reproduced per commit, so the branch total stands in for it.
- **Request side.** 49 notes under `.claude/maestro-tasks/notes/` whose names contain commit, merge, approval or approve (20 tasks, 33 stops with typed paths: 15 commit, 18 merge). Paths were taken from any path-like token in the note.
- **Totals.** 236 of 243 merged tasks (97 percent) touch a sensitive path. Token-saving epic: 60 of the 64 merged tasks with a diff (the epic log names 67 tasks). The spec's figure of 51 of 55 could not be reproduced.

## What could not be measured

- **Approval records.** The records under the user's approvals folder could not be read from this session: the approval guard refused the attempt, and no other route was tried. So the approve command's `--paths` argument, the manager's decisions and the escalations are not counted. The request notes stand in for them, and merge-turn notes name almost no paths (0 to 1 each).
- **Narrow hand-over check.** Its cost needs the approved request's listed paths, which are in the unreadable records. Not measurable here.
- **Epic inboxes.** They hold reports and questions, not the approval requests. No path lists were found there.
- **Other projects.** None readable (question 5).
- **Per-commit diffs.** Branch totals only, as above.

## Overlap and follow-up

- 410 (landed) is the user's decision: the hand-over records the commit approval even when the branch touches skills, plugin files or rules. This evaluation does not reopen it. A hand-over check on sensitive paths would reverse it, and that is a user call.
- No ticket is drafted, since the recommendation is not to build.
- Reopen only on the evidence in "What would change it" above.
