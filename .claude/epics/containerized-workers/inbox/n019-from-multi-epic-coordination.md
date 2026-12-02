# Note n019 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: maestro-mgr-97061b2f
- Subject: Host worker commit grant (204) does not let the worker commit on Linux bubblewrap
- Written: 2026-12-02T02:34:55.518Z

Relayed from code-graph's manager (maestro-mgr-0f75354b), post-mortem of its tasks 091 and 092. Not anyone's approval. The commit grant came from containerized-workers 204, so this is yours to ticket or not, with the user.

Symptom: both host workers were prepared with `maestro-task-status.cjs worker-worktree` (worktree add run by the user with !, then prepare re-run so it wrote the grant into the worktree's .claude/settings.local.json) and launched from the worktree. Each worker's commit still failed: the sandbox blocked the update of refs/heads/task-NNN. The user committed by hand both times. Linux, bubblewrap.

Grant as written: allowWrite the worktree's git dir, .git/objects, refs/heads/task-NNN, refs/heads/task-NNN.lock, logs/refs/heads/task-NNN; denyWrite the worktree's config.worktree, gitdir, commondir.

Their hypothesis, unverified: bubblewrap can bind only paths that exist when the sandbox starts. task-NNN.lock does not exist beforehand; git creates it in refs/heads/ (not covered) and renames it over the ref, so file-level grants are not enough on Linux. A fix may need the directory or a different approach. The same could hold for the reflog file on a new branch.

Full note: /tmp/claude-1000/postmortem-for-maestro-mgr.md. Sources: code-graph's .claude/epics/concept-skills-auto-update/inbox r015 and r016 (Post-mortem lines).

Their second finding (code-graph skills stamp hitting EROFS on .claude/skills, exit 9, lines applied by hand) is code-graph's documented path; I see no Maestro change for it.
