# Report r235: 374-docker-only-and-host-only-instructions-load-only-in-the-runtime-they-apply-to.md

- Task: 374-docker-only-and-host-only-instructions-load-only-in-the-runtime-they-apply-to.md
- Written: 2026-12-19T22:47:29.996Z
- From session: token-saving-374

# 374 done: Docker-only and host-only instructions load only in their runtime

**Outcome:** done, committed as 236f78f5c9c2c31c6b945f9478920b8b2d7dfd9b on task-374 (base 2453f863). Workflow Backend: @backend, manager review (on-track, m036), @test, @reviewer (round 1 FAIL with 4 wording blockers, fixed, round 2 SUCCESS), @scribe.

**Run on it:** type check passed. Affected tests pass: 12 files, 273 passed and 1 skipped, including parity and runtime-374-cli and epics-cli. After the host refresh:runtime (q042), parity, orchestrator-template-commands, refresh-runtime-script and worktree-merge pass 108/108.

**Full verification left to the landing** (the merge turn's `tested` run).

**Bytes, before → after:**
- orchestrator template: 31,303 → 26,099
- maestro-manager SKILL.md: 79,541 → 66,458 (did not grow)
- land-the-task SKILL.md: 24,973 → 19,743

**Findings:**
- New `maestro-task-status.cjs runtime <worker|merge>` subcommand, in the existing stop-instructions bundle: no new install asset and no new `!` line.
- `show` and `reports` print each worker's recorded runtime and the Docker reference to read.
- New references: maestro-manager/references/containerized-worker.md, land-the-task/references/{containerized-worker,host-merge-turn}.md.
- land-the-task-with-pr is repointed to the moved container table.
- plugin.json is 0.16.141.

**Version rule for the merge turn:** every change under plugins/maestro/ bumps .claude-plugin/plugin.json patch from the default branch's version. A parallel task (e.g. 378's successors) bumping first means a re-bump and a refresh:runtime on the host.

**Host-run files:** the branch changes .claude/scripts/**, .claude/skills/** and .claude/maestro.json (the runtimeVersion stamp), so the merge needs the user's recorded host-run-change answer.

**Post-mortem:** p068 (moved text left dangling cross-references and dropped host merge-turn rules; caught by the reviewer). The scribe added a checklist item to maestro-review-checklist for moved-text tasks.

**Suggested ticket changes:** none.
