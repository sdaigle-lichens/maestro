# Question q006: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md

- Task: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md
- Question file: .claude/maestro-tasks/notes/407-merge-turn-refresh.question.md
- Written: 2026-12-26T14:44:32.476Z
- From session: post-399-fixes-407

# Task 407 merge turn: host refresh + ast regeneration needed before the merge commit

Merge of 2fca759b is in progress in /Users/samuel-d/Documents/gits/maestro-task-407 (not committed). Done so far:
- SKILL.md stamp conflicts resolved (only the last-update lines conflicted; text merged clean); re-stamped with code-graph `skills stamp --bump minor --sha 2fca759b`: maestro-architecture 2.59, workers-and-landing 3.50.
- plugins/maestro/.claude-plugin/plugin.json set to 0.16.160.

**Blocked here:** `code-graph extract` refuses to regenerate scribe-output/maestro-architecture.ast.json and workers-and-landing.ast.json: main's copies were written by code-graph@0.3.76 and this container carries 0.3.75 ("left unchanged; update the code-graph plugin"). The files currently hold main's (theirs) version, which does not reflect 407's code.

**Please run on the host, in the worktree:**
1. `! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-407 refresh:runtime`
2. With the host's code-graph (0.3.76 or newer): `extract maestro-architecture workers-and-landing` then `apply maestro-architecture workers-and-landing` with `--root /Users/samuel-d/Documents/gits/maestro-task-407`.

Then reply; I will run the parity test and affected tests, stage everything and make the one merge commit, then run `tested --base 2fca759b`.
If unanswered I wait. The longer-term fix is a worker image carrying code-graph 0.3.76.
