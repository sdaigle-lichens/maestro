# A branch that conflicts with the default branch

Read from `land-the-task` when step 3's rebase prints `rebase STOPPED` or `rebase REFUSED`, or step 9's `merge-plan` reports `merges=conflicts`. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

## The rebase stopped or was refused (step 3)

On `rebase STOPPED` the rebase stays in progress: show the user the listed files, never resolve one
without asking, and run `git -C <WT> rebase --abort` only if the user asks. A generated file the
configuration does not cover is rebuilt with the project's own step (step 5), not hand-merged. On
`rebase REFUSED`, follow what it prints.

## `merge-plan` reports a conflict (step 9)

`merge-plan` reports `BEHIND n <base> merges=clean` (no rebase needed) or `merges=conflicts` with each
`CONFLICT` file, found read-only. A worker's branch, Docker or host (`315`), is never rebased, by the
worker or the host: `merge-plan` prints no rebase step for it, and its conflict goes back to it through
the merge turn. Only for a task with no recorded worker the host rebases, with at most two `!` commands:

1. The `rebase-start` step (`<STATUS> rebase "<TASK>"`). It stops at the conflict.
2. Resolve the listed files and run the tests they affect, then give the user the `rebase-continue`
   step (stage the conflicting files and continue).

A conflict only in a generated plugin lib or its `.claude/scripts/lib` mirror keeps its named
resolution: rebuild with `pnpm --dir <WT> refresh:runtime` (a Docker worker runs it itself and asks for the
host only when the run says `needs the host`, see containerized-worker.md Step 5; any other session that
cannot run it asks for exactly that line, run on the host with `!`: a worker whose questions go to its manager files it as a `question`
to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic
or no reachable manager, ask the user), run the parity test, then continue. The rebase is a
new commit: ask for the merge approval again and run `merge-plan` once more.
