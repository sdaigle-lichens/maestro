# A Docker worker is not blocked by the approval guard's text checks, which the container's mounts already enforce, and a host session is not refused for passing a file argument to inline node or python code

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Three small fixes found in the task 228 post-mortem (2026-12-04).

1. Approval guard text checks off in Docker workers. A code-mode Docker worker writes files through a REPL snippet calling tools.Write, so the approval guard reads the whole snippet including the file contents; 228's test agent was blocked five times writing test fixtures that name the manager-only epic CLI commands, and the manager had to write them from the host. In a Docker worker the guard's protections are already enforced by the container: the approvals folder is mounted read-only, the signing key is not mounted, and since 228 the epic CLI refuses approve and approval-escalate unless the session is the epic's recorded manager. Before turning anything off, confirm in code and with a test, and report: (a) the approval gate accepts only records signed with the key the container does not have, so a record written any other way is refused; (b) approve and approval-escalate write nothing else a worker can reach (for example the epic's state.json in the writable repo) that the gate or the manager would treat as an approval. If both hold, the approval guard's text-based judgements (command and dynamic, the REPL and script-content scanning) do not apply inside a Docker worker; the path checks on the approvals and keys folders stay on everywhere. If either check fails, leave the guard on in Docker and report why instead. Host sessions (the manager, host workers) keep the guard exactly as it is. Code mode is offered only to Docker workers today (task 187); state in the concept skill that if code mode is ever offered for host sessions, a REPL snippet that only writes a file must then be judged by its target path, like a Write.

2. False positive on the host. `node -e '<code>' <file>` (also -p, and python -c) is treated as running <file> as a script: the guard reads that file and refuses as recorder when it mentions the recording hook's name. Reproduced against the installed guard with `node -e 'console.log(1)' <a session log.jsonl>`. After an inline-code flag, the following words are arguments to the inline code, not a script to run; the inline code itself is still judged.

3. The merge's check for ignored paths that exist only in the task worktree (maestro-task-status merge) refuses when a dependency folder such as node_modules exists there; 228's merge was refused for packages/typescript-config/node_modules/ from a host-side install and needed --accept-ignored. Dependency folders (node_modules at any depth) are skipped by that check; other ignored paths are still reported.

Includes source changes in the approval guard and the merge logic (TypeScript under the app's core and plugin entries), tests for each part, the concept-skill updates, regenerated plugin libs, refreshed .claude/scripts mirrors (pnpm refresh:runtime on the host), the parity test, and a plugin patch version bump.

## Acceptance criteria

- [ ] The report states, with code references and a test, whether the approval gate accepts only key-signed records and whether approve/approval-escalate write anything else a worker can reach
- [ ] When both checks hold, a Docker worker's REPL snippet or script that names manager-only commands is no longer refused by the approval guard's text checks, and a write to the approvals or keys folder is still refused; when either fails, the guard is unchanged and the reason is reported
- [ ] Host sessions keep the approval guard's current verdicts (existing 228 tests still pass)
- [ ] node -e / -p and python -c followed by a file argument are not refused because of that file's contents; the inline code is still judged
- [ ] The merge's ignored-paths check skips node_modules at any depth and still reports other ignored paths only in the worktree
- [ ] The concept skills say the guard's text checks are off in Docker workers and why, and that host code mode would need the path-based REPL write rule
- [ ] plugin.json patch bump, regenerated libs, refreshed mirrors, parity test passes, full suite green

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts, repl-code.ts (or wherever the Docker check is read)
- merge logic behind maestro-task-status.cjs merge (apps/maestro/src/core, plugin-entries)
- .claude/skills/maestro-architecture (hooks sub-concept), task-queue
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with the guard-design skill task and the Docker secret-files task: whoever merges second rebases, takes the next patch version, rebuilds the libs and re-runs refresh:runtime

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The guard refused plain REPL dispatch and write snippets that only quoted manager-only command names and long paths, three times in a row, before a short prompt got through.
  **Fix:** none
- **Problem:** The builder was stopped three times by the auto-mode classifier on the edit that turns the guard's text checks off. A relayed approval did not count. Only the user's own message did.
  **Fix:** none
- **Problem:** The builder could not write the new test file because its text names the recording hook, so tests moved to the test step.
  **Fix:** none
- **Problem:** Ticket check (a) was wrong as written: manager records are unsigned and the read-only mount protects them. Found only by reading code.
  **Fix:** none
