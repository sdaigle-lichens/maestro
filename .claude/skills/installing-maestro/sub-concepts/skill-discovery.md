# Skill discovery and resolution

Two questions about a project's skills: **which skill ids exist** (seeding `skills_available`), and **where
an id's `SKILL.md` lives** (a runtime lookup). They share one walk.

## Discovery — what a fresh seed sees (`056`)

`discoverSkills()` (app, `discovery.ts`, via `discoverProjectSkillsTree`) and `discoverProjectSkillIds()`
(terminal, `maestro-install.js`) walk **every** `.claude/skills` in the tree, not only the root's; reading
only the root seeded a monorepo with no skills and said nothing. This affects a **fresh seed** only.

On a name collision the first found in walk order wins and it is **reported**: `console.warn` and
`InstallReport.warnings` in the app, stderr in the terminal script.

## Resolution — a discovered id is not necessarily invokable (`061`)

**The Skill tool only indexes the repository ROOT's `.claude/skills` plus installed plugins.** A skill found
elsewhere gets "Unknown skill", even though the install recorded it in `skills_available` (bare ids).

`apps/maestro/src/core/skill-resolve.ts` (`walkProjectSkillIds`, `resolveProjectSkillPath`,
`isRootSkillPath`; **root wins on a collision**) lets a runtime caller ask the same question:

- `maestro-inject-agent-context.js` resolves each `loaded_skills` / `referenced_skills` id and appends a
  "read this file directly" note for any outside the root.
- The orchestrator template's Step 3 runs `maestro-resolve-skill-path.cjs` when a task's `Skills to use`
  name is rejected. Given an id on argv it prints the `SKILL.md` path, or nothing when it is not a project
  skill, and **exits 0 either way**.

The code reaches both bundled in `lib/maestro-session.cjs`, so a change to `skill-resolve.ts` needs
`pnpm --filter maestro build:plugin-libs` (`plugin-libs-parity`).

## The shared walk

The app's discovery walks folders through `apps/maestro/src/core/fs-scan.ts` (`walkDirs`, `skillSearchDirs`,
`ruleSearchDirs`): depth-first, skipping `IGNORE_DIRS`, down to `MAX_DEPTH` (4, the root's direct children
being depth 0). A skill below that is not found. Rules use the same walk, so the picker and the code that
applies rules see the same folders. Change the depth or ignore list there, never in a caller.
