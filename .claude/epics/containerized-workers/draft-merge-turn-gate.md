# Draft: the landing gate lets a Docker worker bring main in during its merge turn

Status: DRAFT, not a ticket. The user agreed to the ticket (2026-12-12); it still needs a plan review before it joins the queue. Design source: report r200 of task 288.

## Title

In its merge turn, a Docker worker can bring the handed default-branch commit into its own branch under its commit approval

## What to build

Task 288 gives one Docker worker at a time the merge turn: the manager hands it the host's default-branch commit, the worker brings that commit into its own task branch, runs the full verification and records it, and the host merge then runs only git. The second step does not work. The landing gate takes any merge command for the merge stop and asks for a merge approval, while the rule for this step is a commit approval. 288 found this by trying it. Until it is fixed, a Docker worker lands unattended only when the branch already contains everything that changed on the default branch outside bookkeeping files.

Change the approval guard so that this one step is judged as a commit stop. It counts as that step only when all of these hold:

- the worker runs in a container, in its own task worktree, on its own task branch;
- the epic's merge turn is held by this task, and the commit named in the command is exactly the one handed over, as a full commit id that exists in the repository;
- the command is one single merge of that commit, with no option other than the two harmless ones (no fast-forward, no editor).

The approval it needs is a commit record for the branch's current commit. Everything else stays what it is today: any other merge needs the merge stop, and whatever cannot be judged with certainty is refused. A commit record is never accepted where a merge record is asked for.

Split the work as the guard-design skill asks: a parser for the exact command form and a decision over plain inputs, both pure and in the core, with the hook only supplying the facts read from git and the epic.

Use one form in all texts. The landing skill says "merge or rebase", and other passages of the landing and manager skills speak of a rebase in the merge turn. They all become: merge the handed commit, never rebase. When the merge stops on a conflict, the worker resolves it in its worktree and commits, which is the ordinary commit stop.

This is guard code, its tests, text in published skills and in the merge-turn message, the developer docs, and a patch bump of the maestro plugin with regenerated libs and refreshed mirrors. It must be built by a worker on the host: in a container, the installed gate refuses writing the gate's own new tests and code (288's q044 and q045).

Out of scope: that refusal itself (a file write judged by its text inside a code-mode call), letting a container rebase, and any change to who approves the merge stop.

## Acceptance criteria

- [ ] With the merge turn held, a commit approval for the branch's current commit lets the worker merge exactly the handed commit into its own branch; without that approval the step is refused and the refusal names the commit stop
- [ ] Tests, each still asking for the merge stop or refused: another or shortened commit id, a branch name instead of an id, another branch or another directory, no merge turn, another task's turn, a host session, squash, a merge strategy, no-commit, several commands in one call, interpreter and code-mode forms, a commit that does not exist
- [ ] Test: a commit record is never accepted for a merge stop
- [ ] Test: the real hook script, started as a process, allows the one allowed form and refuses one of the others
- [ ] A conflict during that merge can be resolved and committed under the ordinary commit stop, shown by a test on a real repository
- [ ] The landing skill, the manager skill and the merge-turn message name the same single form (merge, not rebase)
- [ ] The guard-design skill records the new exception and its limit: a forged epic state can at most let a worker merge a commit into its own task branch, never reach the merge stop
- [ ] An adversarial review by someone who did not write the change comes before the tests are written, as guard-design asks
- [ ] Libs regenerated, mirrors refreshed (the user runs the refresh), parity test green, maestro plugin patch bump, full verification green at the landing
- [ ] The done report gives a host check for the manager: the next Docker worker lands after the default branch moved in code, with no step by the user other than the approvals; only then does the landing note stop saying "not yet proven live"

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts or a new module beside it, plugins/maestro/scripts/maestro-approval-guard.js, their tests
- plugins/maestro/scripts/maestro-epic.cjs (the merge-turn message)
- plugins/maestro/skills/land-the-task/SKILL.md (container table, the merge turn), plugins/maestro/skills/maestro-manager/SKILL.md (the merge turn)
- .claude/skills/guard-design, .claude/skills/maestro-architecture, .claude/skills/task-queue/sub-concepts/landing.md
- plugins/maestro/scripts/lib/*.cjs (generated), the .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- draft-fewer-full-runs edits the same landing and manager passages and is blocked by this one. 289 edits the approval guard and the same skills: merge order this one, then fewer full runs, then 289. 252 (manager-worker-messaging) edits the manager skill: second to merge rebases

## Blocked by

None (288 is merged).
