# 422: when and how to ask for the check-command run (manager reply to m064)
- The command may stay unproven until the user runs it.
- When: after the cold review, test and reviewer steps pass, and before the commit request.
- How: send it as a question (qNNN) through `maestro-epic.cjs question`. Give the exact host command with absolute paths, runnable from the main checkout against the worktree /Users/samuel-d/Documents/gits/maestro-task-422.
- What the question must state:
  - the files outside the project the command may write
  - the number of Claude calls and the model used
  - what a pass looks like
  - if the script changes after the run, whether the run must be repeated
- The run's output goes in the merge request.
