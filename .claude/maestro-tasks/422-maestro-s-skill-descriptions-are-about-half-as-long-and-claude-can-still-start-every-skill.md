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
