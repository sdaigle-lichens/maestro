# When the approval guard refuses a session that is not the epic's recorded manager, the refusal names both names and tells it to ask the user before running set-manager

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Approving a worker's stop goes through two checks. The approval guard hook (the plugin's maestro-approval-guard script) refuses maestro-epic.cjs approve or approval-escalate from a session whose stored name is not any epic's recorded manager, with a generic reason (only the epic's manager session runs approve or approval-escalate; a worker asks with approval-request). The epic CLI's own check gives a precise reason (the epic, the recorded manager's name, this session's name, and that a renamed manager re-runs set-manager), but the hook refuses first, so a renamed manager never sees it and cannot tell what to fix. Wanted: when the hook refuses for this reason, its message carries the same facts: the recorded manager's name for the epic the call names (or each epic when it cannot tell), this session's stored name, and what to do: if this session should manage the epic, ask the user to confirm, then run set-manager <slug>. The hint is never shown to a session that is a recorded worker of that epic (it gets only the approval-request guidance; set-manager already refuses workers) and never to a session without a stored name. Also align the epic CLI's own refusal so it says to ask the user before set-manager. Nothing about who may approve changes: no new path to the manager role, and set-manager's refusal of recorded workers stays. Assumed, unverified: that the hook can tell from the call which epic is meant (from --task through the task's epic); if it cannot, list each epic and its manager. Includes code in the hook script and the approval guard's reason text (TypeScript under the app's core, so regenerated plugin libs), the epic CLI message, tests (renamed manager gets both names and the hint; recorded worker gets no hint; no stored name gets no hint; approve still refused in all three), the maestro-manager skill's rename paragraph if it needs a word, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] A session with a stored name that is not the recorded manager is refused, and the refusal names the epic's recorded manager, this session's name, and says to ask the user, then run set-manager <slug> (test)
- [ ] A recorded worker of the epic is refused without the set-manager hint; a session with no stored name is refused without it (tests)
- [ ] The epic CLI's own refusal also says to ask the user before set-manager; no change to who may approve or to set-manager's worker refusal
- [ ] Existing 194, 228 and 231 guard tests still pass; full suite green; plugin version bumped (patch), libs regenerated, refresh:runtime run and the parity test passes

## Touched surfaces

- plugins/maestro/scripts/maestro-approval-guard.js and plugins/maestro/scripts/maestro-epic.cjs and their .claude/scripts mirrors
- apps/maestro/src/core/approval-guard.ts (reason text) and generated plugins/maestro/scripts/lib/*.cjs
- possibly plugins/maestro/skills/maestro-manager/SKILL.md (rename paragraph)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version)
- same guard code as 237 and 234: merge order 237 then this task, this task rebases; 234 rebases after it. Overlaps 235 and 238 on the maestro-manager skill if touched: parallel OK, whoever merges second rebases. Parallel OK with the rest on the plugin version and generated libs: whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

None — can start immediately
