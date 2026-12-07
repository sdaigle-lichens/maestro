# Task 260 — manager review brief (round 1)

## Goal
Let the plugin's real shipped scripts (sandbox-allow, installer) pass the approval guard from an ordinary session when the plugin is loaded from a local-directory marketplace, without making the exemption copyable; and make a script refusal name the script and the failed check.

## Deviations
None from the ticket. Acceptance criterion 4 (the unattended `/maestro-update` run in a fresh host session) cannot be done in a container: it is handed to the user as their run. The mirrors under `.claude/scripts` are stale until the host runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime`.

## Decisions
- Trust rule: a shipped script is trusted only when byte-identical to a trusted copy AND in a trusted place. New place: `<path>/plugins/maestro/scripts` of the `directory` marketplace the plugin was installed from. There the file must equal the installed cache copy byte for byte, every `lib` file must equal the cache's, and its real path must be that folder plus the name (no symlink out).
- A same-named copy elsewhere, an edited source copy, a source ahead of the installed version, and a github-source record are all judged by text.
- A script refusal records the innermost refused script (`lastScriptRefusal()`) and the reason names its path and the failed check. A non-script refusal keeps the generic line.
- Of the maestro-update steps, only sandbox-allow and the installer hit the refusal; the render, forked-agent, stale-refs and workflow-drift scripts already pass.

## Touches
- apps/maestro/src/core/approval-guard.ts, apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/scripts/maestro-approval-guard.js, generated lib maestro-epic.cjs, plugin.json (0.16.34 to 0.16.35)
- .claude/skills/maestro-architecture (SKILL.md, sub-concepts/hooks.md)
- new test apps/maestro/test/core/approval-guard-260.test.ts

## Sibling impact
Same guard code as 255; shared version and generated libs with 230, 217, 222, 225. Whoever merges second rebases and takes the next patch version.

## Questions
- Is a trust place tied to the marketplace record (read from `known_marketplaces.json`) acceptable, given a session can write that file? The rule still demands byte equality with the installed cache copy, so editing the record alone trusts nothing new.
