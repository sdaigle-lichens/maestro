# The approval guard judges what a call does, not the words inside a file being written, and only the epic's manager can record an approval

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the permission guard scans the text inside a Write, Edit or REPL call for the manager-only words, so a worker (or its test agent) cannot write a test file that merely mentions them; in task 221 six required test files could not be written by the worker, the test step ended blocked four times and the manager wrote the files. Change the guard to judge what a call does. (1) A Write, Edit or MultiEdit is judged by its target path only: a path in the approvals records directory or the key directory is still refused as before, and the content of any other file is not scanned. (2) A Bash or REPL call is judged as today (a real run of the epic CLI's manager-only subcommands is refused, text that only mentions them is allowed), plus one new rule: when the call runs a file through an interpreter (node, bash, sh, python and the like), the guard reads that file's text at that moment and applies the same judgement to it, so a script written earlier and run later is still caught where it runs. (3) The epic CLI's approve command itself refuses unless the calling session is the epic's recorded manager session, so the text check no longer carries the whole boundary; the manager's own approve flow and the user's AskUserQuestion record are unchanged and a worker's request path is untouched. Assumed, unverified: that the approve command can tell the manager's session from a worker's (a worker has its own recorded session name, the manager records its own); confirm this first. If a worker cannot be told apart, say so in the task notes, keep (1) and (2) only, and state in the concept skill that the text scan is then the weaker layer. Known limits to state, not fix: a script that builds the command from pieces, and code a test runner executes without naming the file, are not seen by the file-reading rule. The change touches the guard and the approval records code under apps/maestro/src/core, the plugin libs generated from the plugin entries, and the concept skills that describe the guard (maestro-architecture, plugin-libs-parity). Messages and help text in source are in scope where they describe the old behaviour.

## Acceptance criteria

- [ ] A Write or Edit of an ordinary test or source file whose text mentions the manager-only subcommand names and the epic CLI is allowed; a Write or Edit whose target path is in the records directory or the key directory is still refused
- [ ] A Bash or REPL call that really runs a manager-only subcommand of the epic CLI is still refused, and one that only prints or greps the words is allowed (the existing approval-guard tests pass unchanged)
- [ ] A Bash call that runs a file through an interpreter has that file's text judged at that moment: a file containing a real run of a manager-only subcommand is refused, a file that only mentions the words is allowed
- [ ] The approve command refuses, writing no record, when the calling session is not the epic's recorded manager session, and still works for the manager; or the task notes say a worker cannot be told apart, with the reason, and the concept skill names the text scan as the weaker layer
- [ ] The known limits (command built from pieces, code run by a test runner without naming its file) are written in the concept skill and pinned by a test that documents them
- [ ] The plugin version gets a patch bump, the libs are regenerated and mirrored, the parity test passes and the full verification is green

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts, manager-approval.ts, the epics approve path and the plugin entry that calls it
- apps/maestro/test/core/approval-guard*.test.ts and a new test for the manager-only approve check
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared)
- .claude/skills/maestro-architecture and apps/maestro/.claude/skills/plugin-libs-parity (concept skills, version notes)
- Overlap with tasks 217, 218, 222, 224, 225 and the blocked-report task on the plugin version and generated libs: parallel OK, whoever merges second rebases, rebuilds the libs and takes the next patch version

## Blocked by

None — can start immediately
