# Asking for an approval: the manager request, the gate and the question

Read from `land-the-task` (step 0, **Asking for an approval**) when the approval check prints a `NOT APPROVED` other than `(rejected)`, under `manager_approval` outside the merge turn, or before wording an approval question. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

## A request to the manager (`approvals_in_manager`)

Under `manager_approval` (recorded at your launch), outside the merge turn, skip the approval check: run
`approval-request` at once as below (the manager judges each stop from it), then check once the
manager's `[manager message]` arrives. In the merge turn, check first: the turn usually records the
commit approval.

With `approvals_in_manager`: add the proposed commit message or merge plan to the task's latest review
file, in user style with no background story, run `node .claude/scripts/maestro-epic.cjs approval-request`
with the same flags as the check, do what it prints, wait for the manager's `[manager message]`, then
check again; the user answers in the manager session. `FALLBACK` means ask the user here; a failed send
means run the request again with `--unreachable`, then ask here. A containerized worker cannot detect a
dead manager and may wait: if the user says it is gone, do the same (`approval-request --unreachable`
in this pane).

## The gate

A PreToolUse gate enforces this: when a record settles the stop (the manager judges, or
`approvals_in_manager` is on), `git commit` and `git merge` (in Bash or a Code Mode `REPL` snippet)
are denied until that stop's record exists for the commit. An approval given in this session, or a
task with no epic, has no record and nothing is denied. On the host this is permission-level
protection, not a Docker worker's isolation.

## The question's wording

When you ask here, start the question with `Commit` or `Merge` (`Commit with this
message?`, `Merge <BRANCH> into <DEFAULT>?`) and offer `Yes` and `No`: the review gate recognizes that
shape and holds it back when a record or the manager session settles the stop. Run the check first
whatever the wording. Conversely, a data question shaped like `Merge <word> into <word>?` with a `Yes`
option is held back as a merge approval; it cannot create one, but under `approvals_in_manager` it
could trigger an unwanted request, so word it differently.
