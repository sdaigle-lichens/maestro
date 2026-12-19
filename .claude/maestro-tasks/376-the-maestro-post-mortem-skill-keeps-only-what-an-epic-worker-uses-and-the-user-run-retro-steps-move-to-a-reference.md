# The maestro-post-mortem skill keeps only what an epic worker uses and the user-run retro steps move to a reference

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every epic worker loads the whole maestro-post-mortem skill (8.4 KB) at Step 5 but uses only steps 2-4. Keep loading the skill (this keeps ${CLAUDE_SKILL_DIR} for the digest helper and the PreToolUse Skill prior-art injection), but shrink SKILL.md: it keeps steps 1-4 and "Inside an epic"; step 5 (offer and explore fixes, about 2.8 KB) and the user-only notes move to a references/ file with an exact read condition (a user-run retro, not an epic worker's Step 5). Every cross-reference to step 5 names the new reference file: the manager's references/post-mortem-review.md ("as maestro-post-mortem step 5 does") and the skill's own "Inside an epic". Skill-file edits and a plugin.json patch bump.

## Acceptance criteria

- [ ] SKILL.md shrinks from about 8.4 KB to about 5 KB; exact figures reported
- [ ] A user-run /maestro-post-mortem still reaches step 5 through the reference
- [ ] The orchestrator's "steps 2 to 4 only (never its step 5)" stays true
- [ ] Every pointer to step 5 (post-mortem-review.md and "Inside an epic") names the new reference file
- [ ] Every moved instruction is listed with where it now lives

## Touched surfaces

- plugins/maestro/skills/maestro-post-mortem/SKILL.md and references/
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md (also edited by 371)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md`
