# A script that only writes a file is not refused as a commit by the landing gate

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In Code Mode, the landing gate refuses a script that only saves a file whose text contains a git commit or merge command. An agent that has no other way to write files (its only tools are the script tool and its poll) then cannot write a test that commits in a temporary repository, and the worker stops. Seen in tasks 346 and 424 (notes 346-q-test-blocked and 424-question-test-blocked-2 and -3).

This is a code change to the approval guard's landing check, with tests, one messages change, the generated plugin libs, a plugin patch version bump and the guard's documentation.

**Cause (read in the code).** For a script, the landing check looks for a word that starts a process anywhere in the text, then for a git commit or merge anywhere in the text. Text passed as file content counts for both. The guard rules say the opposite: a write is judged by its target path, never by its text.

**Fix.** Reuse the existing default-deny check for channel-only agents' scripts (confinedReplRefusal). When it admits a script, the script reports no landing stop. Otherwise the script is judged exactly as today. An admitted script can only run plain code, write through the file tools, and run literal read-only shell commands; each of those inner tool calls reaches the hooks by itself, where a literal commit command is still caught. No new parser, no exemption by path, file name or folder.

Checked on 28 December 2026 with sample scripts against the current code: the gate reports a commit for a Write with quoted, template, String.raw, joined or variable content, for an Edit, and for a Write followed by a vitest run; the strict check admits all of them. It refuses a real commit started from a script alone, beside a Write, or inside a template substitution of the content, and a commit through the inner shell tool. The exact script refused in task 424 was not available.

**Kept refused.** A script that writes with the fs module, since no hook sees that write; a script that runs a commit itself, even in a temporary folder. When the gate refuses a script, its message adds one line: to save a file whose text contains the command, use tools.Write or tools.Edit in a script that starts no process; to test real commits, put them in a test file and run it with the test command. The line never suggests rewording the text.

**Accepted limits, to record in the guard-design notes.** (1) One script can write a test file that commits and then run it with the test command: no guard reads what the file does. This is already possible in two separate calls. (2) Where the container's protections do not hold, or on a host, an earlier check in the same hook (replCannotBeJudged) still refuses some write-only scripts as built at run time, for example String.raw content, or joined or template content beside a git command. That check is not changed here: code mode runs only in Docker workers, where the protections normally hold and that check is skipped. List in the notes which shapes pass the whole hook in each mode.

**Dependency between two guards.** The strict check's allow-list now also decides when the landing gate stays quiet. Say so in a comment beside the allow-list and in the guard-design notes, and pin it with a test: no script the strict check admits may start a process directly or run a literal commit command.

Out of scope: how Bash commands are judged, the approval records, the channel-only agents' own rules, and any change to the strict check's allow-list.

## Acceptance criteria

- [ ] A script that calls tools.Write or tools.Edit with a text containing a git commit or merge, and a word that starts a process, reports no landing stop: quoted, template, String.raw, joined-lines and variable content, and followed by a literal vitest run.
- [ ] A script that starts a real commit or merge is still reported: alone, beside a tools.Write, and inside a template substitution of the content.
- [ ] A script that writes such a text with the fs module is still refused.
- [ ] A commit or merge run by the shell tool, called directly or as a script's inner call (also through an alias of the tools object), is judged exactly as before, and every existing landing gate and approval guard test passes unchanged.
- [ ] The real hook, run as a process for a worker whose approvals are settled by a record, refuses the real commit in both modes. With the container's protections holding it lets every listed write-only shape through; without them it lets a plain quoted Write through, and the shapes it still refuses are pinned by tests and listed in the notes.
- [ ] The gate's refusal of a script names tools.Write, tools.Edit and the test-file route, and does not suggest rewording the text; the refusal of a shell command is unchanged.
- [ ] A test fails if the strict check starts admitting a script that starts a process directly or runs a literal commit command.
- [ ] The guard-design notes and the hooks documentation describe the new rule, the link between the two checks and the two accepted limits.
- [ ] The generated plugin libs are rebuilt, the maestro plugin's patch version is bumped, and the full verification passes at the landing.

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts
- apps/maestro/src/core/repl-code.ts (comment only)
- plugins/maestro/scripts/maestro-approval-guard.js (refusal text, if it is built there)
- plugins/maestro/scripts/lib/ (generated)
- .claude/scripts/ mirrors (runtime refresh on the host)
- apps/maestro/test/core/ (landing gate tests)
- .claude/skills/guard-design/ and .claude/skills/maestro-architecture/sub-concepts/hooks.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 424, either merge order: 424 changes nothing under plugins/ and lists no file named here except guard-design/guarded-files.txt, which this task does not edit

## Blocked by

None — can start immediately
