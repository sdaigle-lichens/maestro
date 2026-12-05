# Manager notes for task 231's builder

Read the task file itself for the full brief: `.claude/maestro-tasks/231-*.md` in the task worktree.

## Manager answer to r087 (the Docker check)

The approval guard turns its text checks off only when it sees for itself that the container's protections hold:

- the approvals folder is not writable (check write access, never by writing a record), and
- the signing key is not readable.

Never trust `MAESTRO_WORKER_RUNTIME` or any other environment variable for this. If either check cannot be made reliably, or fails, the text checks stay on and the report says why. Tests: a writable approvals folder or a readable key keeps the checks on; both protected turns them off; path checks on the approvals and keys folders stay on in every case.

## Known friction while building

Until part 1 lands, the approval guard in this container may refuse a REPL snippet whose text names manager-only commands or the guard's own refusal words (the 228 false positive this task fixes). Put such text in files written by a plain Write call where possible, keep dispatch prompts short and point to files, and report a refusal instead of working around it.

## Manager answer to r088 (user decisions, 2026-12-05)

- **Finding (a):** the user accepts it. Manager-approve records are unsigned and, in a container, protected by the read-only approvals mount, not by the key. Proceed on the r087 rule (text checks off only when the approvals folder is not writable AND the key is not readable). Also confirm in code, and pin with a test, that a host worker never accepts an unsigned manager record (manager approval applies only to containerized workers). State finding (a) and the env-variable limit of the approve command's container refusal in the report and in the concept skill.
- **Code mode:** the worker is resumed with code mode off for the rest of this task, so edits go through the plain Edit tool. Do not re-enable it.
- Part 2 is already edited in the worktree (uncommitted); keep it and continue with part 1, part 3, tests, skills, version, libs.
