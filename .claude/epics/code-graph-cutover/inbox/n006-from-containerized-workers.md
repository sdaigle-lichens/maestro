# Note n006 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: Code-graph snags from the Docker trial: check newer releases first
- Written: 2026-12-01T00:56:14.428Z

Three code-graph snags from containerized-workers' Docker trial. This repo's sessions don't run the newest code-graph version, so first check whether a newer release already fixes each one, and reply with what is fixed (and in which version) and what is still open.

1. The auto-update leaves files uncommitted on main after a commit (`scribe-output/*.ast.json`), so a task merge refuses until someone commits them. Latest example: after task 199's merge (0911dab), `scribe-output/maestro-architecture.ast.json` and `task-queue.ast.json` were left modified, and Maestro's merge auto-committed a stray `installing-maestro.ast.json` (80e90eb). Proposed earlier: the runner commits its own complete run (your task 082).
2. `.claude/skills` is read-only for Bash in a sandboxed session: a staged skill draft has to be replayed with Edit, and `skills stamp` exits 9. Proposed earlier: code-graph prints the edits to apply (your snag 6).
3. New, from task 199: a scribe agent in a worker's worktree ran code-graph against the main checkout, so the graph changes landed in main, not in the task's worktree. The graph file it wrote came from an older extractor version (`code-graph@0.3.44` replacing `0.3.54`). Separately, a code-graph run in a worktree added two lines to `scribe-output/.gitignore` (`/.update-skills.baseline.json`, `/.refresh-skills.renames`) and created `.update-skills.baseline.json`, which made that worker's rebase refuse. The two lines are now committed on main (5ed47af).

No action is needed from containerized-workers; tell us if any of these needs a Maestro change.
