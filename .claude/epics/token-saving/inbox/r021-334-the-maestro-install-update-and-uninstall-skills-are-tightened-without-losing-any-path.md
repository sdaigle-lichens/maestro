# Report r021: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md

- Task: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
- Written: 2026-12-17T22:36:38.110Z
- From session: token-saving-334

Approval request: merge stop for 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
Commit: 0309985db2085436452c8c46a4a5b147f1f0d4d0 (tip of task-334), which contains base 50fdfce043e92869a0e5886422123f8351f30383.
Merge turn done:
- Commit approval checked for 2bb4e209.
- Ran git -C /Users/samueldaigle/Documents/gits/maestro-task-334 merge 50fdfce0. Two conflicts, resolved and committed under the same approval:
  - plugins/maestro/skills/maestro-update/SKILL.md: kept 278's moved "edit the config visually" sentence together with this task's tightened wording. The frontmatter is byte-identical to main's.
  - scribe-output/installing-maestro.ast.json: took main's copy, then rebuilt it with code-graph extract and apply.
- plugin.json stays 0.16.109, per the epic's version rule; there was no conflict on it.
Full verification green on it: tested recorded GREEN for 0309985db208 (pnpm verify exited 0; log at /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T223625.log).
Host-run change: the branch touches .claude/skills/installing-maestro/SKILL.md and scribe-output, so the merge needs the user's recorded answer.
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.review.md
merge-plan output:
MERGE-PLAN READY task=334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md branch=task-334 into=main
BOOKKEEPING .claude/epics/token-saving/EPIC.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/token-saving/inbox/q004-336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/token-saving/inbox/r020-334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/token-saving/post-mortem.json -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/token-saving/state.json -- the merge commits it itself, on its own
BEHIND 0 main merges=clean
NOTE This is a Docker worker's task: its merge is the docker-merge exclusion, which is not in effect in this project, so it is part of the user's `!` line. /maestro-update writes the exclusion.
STEP 1 merge SANDBOX-BLOCKED: node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.108/scripts/maestro-task-status.cjs --project /Users/samueldaigle/Documents/gits/maestro docker-merge 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
