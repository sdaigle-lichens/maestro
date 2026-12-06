# A Docker worker really runs without the approval guard's text checks, proven live in a container, and a guard refusal says why the container's protections did not count

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 231 meant a Docker worker to skip the approval guard's text checks (the 'built at run time' and similar refusals) because the container's read-only approvals mount and unreadable signing key already enforce what they guard. Seen live on task 233 (2026-12-05, epic note m032): a Docker worker's REPL script that starts a process was still refused with the guard's 'built at run time' text check, after 231 had merged. The guard decides from a check of what the process can do: the approvals folder must refuse writes and the signing key must be unreadable; anything else, including an approvals folder that does not exist in the container, leaves the text checks on. Assumed, unverified: that the folder is missing or writable inside the container (or the keys folder resolves differently there), so the check falls back to the text checks. Find the actual cause inside a real worker container first, then fix it so the container's protections are recognised whenever they genuinely hold, without trusting an environment variable and without weakening the host: on the host, and in a container whose approvals folder is writable or whose key is readable, the text checks must stay on. Every refusal the guard gives while the text checks are on because the container's protections did not hold must name the reason (which of the two checks failed), so a worker or manager can tell a real refusal from a mis-detected container. Includes code in the guard and, if the cause is in the container setup, the worker launcher or image (the image rebuild is the user's step), user-facing messages in source, tests (protections hold, approvals folder missing, writable, key readable; refusal text names the reason), the plugin version bump (patch), regenerated libs, refresh:runtime mirrors and the parity test. The live check runs in a real Docker worker container and its result (command, output) is recorded in the task's review file.

## Acceptance criteria

- [ ] The cause of the 233 refusal is identified inside a real worker container and written in the review file
- [ ] In a real Docker worker container, a REPL snippet and a shell command that start a process with a path built at run time are no longer refused by the text checks, while a write beside the approvals and a read of the signing key are still refused (live check recorded)
- [ ] On the host, and in a container whose approvals folder is writable or whose signing key is readable, the text checks stay on (tests)
- [ ] A refusal given because the container's protections did not hold names which check failed
- [ ] Full suite green; plugin version bumped (patch), libs regenerated, refresh:runtime run and the parity test passes

## Touched surfaces

- apps/maestro/src/core approval guard (container protections check) and its plugin-entries bundle
- possibly apps/maestro/src/core worker runtime (container mounts) if the cause is in the container setup
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- must merge before 234 (234 is blocked by this task)
- parallel OK with the other tasks of this batch and with 217, 218, 222, 224, 225, 230 and 232 on the plugin version and generated libs: whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The first backend round left the host weakened: the text-check shortcut ran without checking for a container worker, so a host with a read-only approvals folder and an unreadable key skipped the text checks. Only the test step's hook tests caught it (one loop-back).
  **Fix:** none
- **Problem:** The 233 refusal could not be reproduced (that container was gone), so criterion 1 is recorded as most likely cause, not reproduced.
  **Fix:** none
- **Problem:** The scribe's REPL script that edited the skill files was refused by the approval guard because the script text named the approvals folder; the orchestrator applied the four edits with short single-purpose edits instead.
  **Fix:** none
- **Problem:** Subagents ended with a non-exact handoff label (backend -> test, bare FAIL) and the reviewer wrote no channel payload; each needed a resume or a hand-written channel file.
  **Fix:** none
