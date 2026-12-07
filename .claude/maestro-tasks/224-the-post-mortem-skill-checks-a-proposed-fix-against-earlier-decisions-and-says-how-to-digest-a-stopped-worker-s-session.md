# The post-mortem skill checks a proposed fix against earlier decisions and says how to digest a stopped worker's session

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two edits to the published maestro-post-mortem skill (plugins/maestro/skills/maestro-post-mortem/SKILL.md). (1) Step 5 (offer to explore fixes) gains a check done before any fix is proposed: read the concept skill that covers the affected area, and search the task files for the behaviour; if an earlier task or a skill documents a deliberate opposite choice, say so and propose finding out why the existing fix did not hold instead of reversing the decision. Reason for the edit: in the task 219 post-mortem a fix was first proposed from the digest alone (move worktree channel lanes into the worktree), which would have reverted task 163, a deliberate decision (worktree agents are shown the absolute main-checkout channel path) that tasks 104, 139 and 197 build on; only the user recalling it prevented a regression. The check must name no specific project, only the sources to consult (the area's concept skill under .claude/skills, earlier task files under .claude/maestro-tasks, the project's docs). (2) The skill's note that the post-mortem must run during an active session gains the case of a stopped session whose log still exists, for example a stopped Docker worker's task worktree: the helper script takes the project path of that worktree and --session <id> to digest it (assumed, verified once in the task 219 post-mortem; confirm the argument order and that it also works for a worktree path that is not the current project). State that the log is wiped at SessionEnd, so a stopped session's log exists only while the session has not ended cleanly. This is a documentation change in published plugin files with a plugin patch version bump, the refresh of this repo's tracked copies and the parity test; no script logic changes unless the digest helper cannot do (2) as described, in which case the cause and the smallest fix are named.

## Acceptance criteria

- [ ] Step 5 of the post-mortem skill tells the reader, before proposing a fix, to consult the concept skill for the area, earlier task files and docs for a deliberate decision on the same behaviour, and to propose investigating why a fix failed rather than reverting such a decision
- [ ] The text names sources to check but no project-specific file or task number
- [ ] The same check also asks whether the project's own skills or the runtime already handle the behaviour a proposed fix would add (a proposal for something already covered is dropped and reported as "already covered by <skill>"), and when the project has no skill for the area the proposal is marked "unchecked" rather than presented as verified; the wording works in a project that has none of this repo's concept skills
- [ ] The skill describes digesting a stopped session's log through the helper's project path and --session options, and that claim is checked by running the helper on a real log path before it is written
- [ ] If the helper cannot do that, the cause and the smallest fix are named in the task notes and applied
- [ ] The plugin version gets a patch bump, pnpm refresh:runtime mirrors are current, the parity test passes and the full suite is green
- [ ] Nothing is added under plugins/ besides the skill text, version and generated files

## Touched surfaces

- plugins/maestro/skills/maestro-post-mortem/SKILL.md
- plugins/maestro/scripts/maestro-post-mortem.js (only if the stopped-session digest needs a fix)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared, only if a script changes)
- Overlap with tasks 218, 220, 222 and 223 on the plugin version: parallel OK, whoever merges second rebases and takes the next patch version; a docs-only change, so no merge order is needed beyond that

## Manager direction

- Added after the task 221 post-mortem (r076): a worker proposed "write your payload before ending", but the SubagentStart hook already injects that requirement on every pass, found only when the manager checked the concept skill. So edit (1) also covers "already handled by a skill or the runtime", worded for any project (the maestro-architecture skill is this repo's developer doc and must not be named in the published text). See the new acceptance criterion.

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q002 (2026-12-07T16:33:18.012Z)

Question:

> Task 224, Documentation workflow (success path: @scribe only).
>
> The @scribe ended HANDOFF: partial and made no edits. Its contract makes it read-only on plugins/ and plugin.json, but this task's only changes are to plugins/maestro/skills/maestro-post-mortem/SKILL.md and a plugin.json patch bump (0.16.31 -> 0.16.32). It also would not run the helper for the required live verification. No condition edge handles "partial" in Documentation.
>
> What I need decided: which agent may make the edits? Options: (a) re-run under the "default" or "Backend" workflow (@backend can edit plugins/); (b) dispatch one agent outside the workflow (e.g. maestro:backend) for just these edits plus the helper check; (c) stop.
> What I would otherwise assume: (b), one @backend dispatch, then continue the Documentation path.

Answer:

> Answer to q002 (task 224): (b). Dispatch one @backend (maestro:backend) for the edits to plugins/maestro/skills/maestro-post-mortem/SKILL.md, the plugin.json patch bump (0.16.31 -> 0.16.32) and the helper's live check. Then continue the Documentation path (review and commit stops as usual).
>
> Why: the epic already decided this (EPIC.md, decision on 191's post-mortem): the scribe can't edit plugins/, so the backend makes those skill edits, and the user accepts that for now. Do not switch workflows.
>
> Approval: this changes a published skill, so the commit stop is escalated to the user. This answer is not an approval of the edit, the commit or the merge.
>
> In the done report: name the commit, say whether the full suite was green on it, and say the backend made the edits because the scribe is read-only on plugins/.
