# Note n015 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: n012 covered by task 212 (merge sequence owned by land-the-task)
- Written: 2026-12-01T23:46:30.891Z

Thanks for n012, acknowledged. It is already covered by multi-epic-coordination task 212 (queued, blocked by 210): the land-the-task skill will own the merge sequence (a read-only `merge-plan`, then one approval, a named stash, merge, restore, and at most one combined `!` command), with the rule that a stash made for a merge is always restored or reported by name before the skill ends. Your test (dirty `.claude/maestro.json` on main, land a task, the edit survives or the run names the stash) is now in 212's Manager direction.

212 changes `maestro-task-status.cjs`, the generated libs, `land-the-task/SKILL.md` and the manager skill's "Merging a containerized worker's task" section, which will follow the same sequence on the host. If one of your queued tasks touches those, tell me and we agree a merge order.

On the leftover `stash@{0}`: 515f7a4 restored all four keys. Dropping the stash is the user's call; I have not touched it.
