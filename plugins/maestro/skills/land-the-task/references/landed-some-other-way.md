# Landed some other way

Read from `land-the-task` when the task landed, or will land, without its `merge`: a pull request, a hand merge, a squash or rebase merge. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

The landing result is written only by the task-status command (`<EPIC> ready` and `show` print it):

- **A pull request is open** (the user asked for one; a project that lands every task this way sets
  `landing_skill` to `land-the-task-with-pr`, which records it itself):
  `<STATUS> land-result "<TASK>" pr-opened <url> --head <sha> --commit-record`, `<sha>` being the PR's
  head commit (`--commit-record` commits the tracker on the local `<DEFAULT>`, unpushed, so the later
  pull is not blocked). Dependent tasks wait until it is marked merged.
- **Merged by hand or through the PR**: once the local `<DEFAULT>` has the commit,
  `<STATUS> mark-merged "<TASK>"`. For a pull request it refuses until the recorded head is on the
  local `<DEFAULT>`. When the PR landed as a different commit (squash or rebase merge), name it:
  `<STATUS> mark-merged "<TASK>" --merged-as <sha>`; that commit must be on the local `<DEFAULT>`.
