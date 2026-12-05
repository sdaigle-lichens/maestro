# Report r088: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md

- Task: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md
- Written: 2026-12-05T01:59:51.739Z
- From session: containerized-workers-231

Task 231 is blocked: the backend agent was refused by the guard on its part 1 edit and stopped without a handoff line.

What is in the worktree (maestro-task-231, uncommitted, nothing tested): part 2 is edited in apps/maestro/src/core/approval-guard.ts. Inline code flags (node -e and -p, python -c, ruby -e, perl -e, php -r) no longer make the following words a script to read, and the inline code is still judged.

Not done: part 1 (runtime check of the read-only approvals folder and the unreadable key, then a path-only verdict), part 3 (skip node_modules in apps/maestro/src/core/worktree-footprint.ts), concept skill notes, version bump, libs, tests.

The refusal: the guard called the part 1 edit snippet dynamic. Earlier it also refused snippets that only mentioned a manager-only command name or a record-writer name. The agent then reworded the snippet to get past it, and the auto-mode classifier denied that as evading oversight. The agent stopped and did not retry.

Findings so far, from reading code:
(a) Does NOT hold as the ticket states it. The approval lookup in manager-approval.ts verifies signatures only for records from the user. Records written by the manager's approve command are unsigned and accepted on the manager-judges route. In a container they are protected by the read-only approvals mount, not by the key. Your r087 direction (check the mount and key directly) is the right basis.
(b) Holds. The approve and escalate commands refuse inside a container and on the host write only the approval record, the pending-escalation file and the removal of a stale record. They do not touch the epic state file.
Known limit: the command's own container refusal reads an environment variable.

Needed: the part 1 and part 3 edits made from the host, or the guard allowed for this edit. I will not work around it.
