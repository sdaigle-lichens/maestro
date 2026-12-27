# The frontmatter trap: an update cannot deliver it

`syncManagedRegions` touches only what is between the `Maestro:*` markers, and `installOrchestratorSkill`
copies the template whole **only when the destination is absent**; a plain (non-purging) uninstall keeps
`.claude/skills/maestro/SKILL.md`. So anything the template adds *outside* a region reaches new installs
and nothing else (one exception, `description`, below).

It matters most for a **grant**. An injected command whose permission check answers anything but `allow`
**aborts the invocation**. An ordinary update copies a new script and re-syncs the STEPS region that
injects it, but not the `allowed-tools` entry that permits it, so `/maestro` **fails to start** rather than
degrading. `032` (`maestro-step1-gates.cjs`) and `089` (`maestro-end-skills.cjs`) both did this.

The template's `allowed-tools` carries four grants: `maestro-step1-gates.cjs`, `maestro-end-skills.cjs`,
`maestro-resume-target.cjs *` and `maestro-step4-gate.cjs`. A project whose frontmatter predates any of
them hits the same abort or a denied call: compare its frontmatter with `templates/maestro/SKILL.md`'s.

The fix is one of:

- **delete `.claude/skills/maestro/SKILL.md` and re-install** (the one to reach for): the template is
  copied whole, at the cost only of customisations outside the managed regions in that file;
- `/maestro-uninstall --purge`, then reinstall: it also removes `maestro.json`, so only where the workflow
  graph is disposable or committed.

## The one exception: `description` (`278`)

`installOrchestratorSkill` also calls `syncOrchestratorDescription` (`skill-regions.ts`; the terminal
installer reaches it through the `maestro-skill-regions` lib). It moves the installed `description:` to the
template's value only when the installed value is byte-equal to an entry in
`PRIOR_ORCHESTRATOR_DESCRIPTIONS`. A hand-edited, already-current or missing description is left alone.
`installStatus` reports the same case as out of date.

- **Whoever changes the template's `description` adds the shipped (old) value to
  `PRIOR_ORCHESTRATOR_DESCRIPTIONS` in the same change**, or it reaches new installs only. The entries are
  the raw YAML values, quotes included.
- The list ships in `maestro-skill-regions.cjs`: rebuild the lib and refresh the mirror
  (`pnpm refresh:runtime`). It still needs a version bump and a re-install, like any runtime change.

## The general rule

**A template change outside a managed region is not deliverable by an update.** If it must reach existing
projects, put it inside a region, or say plainly in the ship notes that the file must be deleted first.
`plugins/maestro/skills/maestro-update/references/frontmatter-trap.md` tells terminal users the same thing.
