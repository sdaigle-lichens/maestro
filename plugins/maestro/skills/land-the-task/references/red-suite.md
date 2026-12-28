# A red suite

Read from `land-the-task` (step 6) when the full verification is red. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

A red suite stops the landing: report it, and fix nothing outside the task without asking. A
containerized worker under manager approval reports it to the manager and waits, never fixing,
rerunning or retrying on its own. The manager routes it by the table below and answers: fix it (one
attempt), rerun it (once), or wait for the user. The attempt count is kept per task by
`maestro-epic.cjs suite-failed`, never per commit (a new commit does not reset it), and no count makes a
red suite approvable: `approve` refuses any merge whose suite is not green.

| Failure | Goes to |
| --- | --- |
| the worker's change broke a test | back to the worker, one fix attempt |
| looks temporary | one rerun |
| still red after that fix attempt or rerun | the user |
| already failing on the default branch | the user, with a proposed ticket |
| the fix would weaken or delete a test, or change scope | the user |
| a security finding, or any push | the user |
