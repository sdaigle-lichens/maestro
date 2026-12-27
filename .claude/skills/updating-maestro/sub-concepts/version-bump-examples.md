# Version bump precedent

The case law behind the [table in `SKILL.md`](../SKILL.md#which-component-to-bump). Read it when a change
feels like it might be a minor. The commit message describes the work; the version component describes what
a *consumer* of the plugin sees change, so many `feat:` commits here shipped as patches.

## Minors

- **`0.4.0`, Step 0 as a hook: the first legitimate minor.** A new script, a bug fix, deleted template
  prose and a second registration on `PreToolUse` would all have been a patch. **One thing carried the
  bump**: `hooks.json` gained a top-level `UserPromptExpansion` key it had never had, so the harness now
  calls the plugin at a moment it never used to.
- **`0.5.0`, `code-architecture-design`: the textbook minor.** A new directory under `skills/`. The skill
  rewiring and gate-key rename in the same change were patch work; **a minor and the patch it swallows are
  one bump, not two.**
  - Why not a **major**, although `use-design-check` was renamed away: the major row's test is its
    consequence, someone's `/command` stops resolving, and that skill was `user-invocable: false`. What
    broke was a *config* naming it (`skill:use-design-check`, `gates.use_design_check`, neither migrated).
    Judge the row by its consequence, then say the un-migrated part in the release note: the bump cannot
    carry that warning.
- **`0.11.0` (`084`)**: a new directory under `skills/` (`maestro-manager`). Its new scripts and the
  `claim --name` / `--epic` flags alone would have been a patch.
- **`0.12.0` (`113`)**: `maestro-session-name.js` registers on two events `hooks.json` had never had,
  `UserPromptSubmit` and `SessionStart`. Its entries on already-registered events alone would have been a
  patch.
- **`0.13.0` (`130`): a defensible either way.** A new hook script on `PreToolUse` (matcher
  `AskUserQuestion`), an event that already existed. It shipped as a minor because the ticket named the
  registration as published surface; `194` below, the same shape, shipped as a patch, which is what the
  rule gives.

## Patches that looked like more

- **`0.3.3`, hook arbitration**: changed the behaviour of four existing hook scripts, nothing about the
  surface. First shipped as a minor-style bump, the mistake this file exists to stop repeating.
- **`0.3.5`, forked-agent sync (`031`)**: added a script and its generated lib, and steps to two existing
  skills. Nothing new to *invoke*. **A new file under `scripts/` is not a published surface; a new
  directory under `skills/` or `agents/` is.**
- **`0.4.1`, optional Step 1 gates (`032`)**: the table applied **against** the ticket, which asked for a
  minor because "the published surface grows by a script". The new `allowed-tools` grant does not make it
  one either: it sits inside an existing skill's body. The [frontmatter trap](frontmatter-trap.md) it
  brought is real, and orthogonal to the component.
- **`0.4.2`, customizable handoff templates (`033`)**: all 23 files under `templates/handoffs/` deleted.
  `templates/` is not a published surface, so removing from it is no major. The asset manifest shrank, so
  every installed project reported stale exactly once, and an old project's `.claude/templates/handoffs/`
  is removed only by an uninstall.
- **`0.4.3`, the app's handoff editing surfaces (`034`)**: one branch in `maestro-install.js`, almost all
  of the diff in `apps/maestro`. The bump tracks what a plugin consumer sees, not the size of the diff; it
  shipped because the two implementations must agree, and an unbumped script change reaches nobody.
- **`0.4.4`, two sqlite libs a project's hook needs (`035`)**: a new **copied** file (`STATIC_ASSETS`) is
  not a published surface either. The manifest grew, so again every project reported stale once, and until
  it re-installs its copy of the hook silently resolves nothing for an agent whose report is only global.
- **`0.5.2`, the Step 4 task-routing gate (`046`)**: a new `STATIC_ASSETS` entry and an additive optional
  `maestro.json` field.
- **`0.5.3`, auto-enabling task routing (`047`)**: a new `HOOK_SCRIPTS` entry on `UserPromptExpansion` and
  `PreToolUse`, **events the plugin already registers**: a new matcher or a second command is not a new
  event.
- **`0.5.4`, the Step 4 post-mortem prompt (`049`)**: two sentences of prose inside the `Maestro:STEPS`
  region.
- **`0.15.7`, the containerized worker launcher (`175`)**: a script and its lib plus an optional
  `maestro.json` field (`worker_runtime`). The ticket asked for a minor; the manager overrode it (m001).
- **`0.15.10`, manager approval for containerized workers (`177`)**: a second `PostToolUse` registration of
  an existing script, an optional field (`manager_approval`) and epic CLI subcommands (m003).
- **`0.15.25`, approvals in manager (`194`)**: a new `PreToolUse` hook script, new text in two published
  skills, install deny rules and a signed-record format. The ticket asked for a minor and the branch was
  first bumped to `0.16.0`; the epic manager directed the patch.
