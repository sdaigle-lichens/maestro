## Goal

Make the permission guard judge what a call does, not the words inside a file being written, so a worker or its test agent can write test files that merely mention the manager-only subcommands. Add the interpreter-file rule and make the manager-only check in the epic CLI cover a session with no stored name.

## Deviations

- Part (1) needed no code change: Write, Edit and MultiEdit were already judged by target path only. Only the hook's header comment changed.
- Part (3) was mostly in place: a named caller that is not the recorded manager was already refused. The gap was a session with no stored name, which passed. It is now refused when a session id is set; a call with no session id (the user's own terminal) still passes.
- The assumption in the ticket holds: a worker can be told apart from the manager by the stored session name, so the text scan is not the only layer.
- The backend step wrote no tests (role boundary). The test step writes them next.

## Decisions

- Interpreter-run files are read at judgement time (node, bun, deno, tsx, sh, bash, python, ruby, perl, php, lua, Rscript), and a REPL snippet naming an interpreter plus an existing file is judged the same way. A missing file, a directory, a file over 1,000,000 bytes or a path containing a dollar sign is not read and never throws.
- The plugin's guard pre-filter now lets any command naming an interpreter through to the bundle, since a script's name need not mention maestro.
- Known limits are stated, not fixed: a command built from pieces, and code a test runner executes without naming its file.
- Plugin patch bump to 0.16.11.

## Touches

- apps/maestro/src/core/approval-guard.ts
- plugins/maestro/scripts/maestro-approval-guard.js, maestro-epic.cjs, lib/maestro-epic.cjs (generated), .claude-plugin/plugin.json
- concept skills maestro-architecture (1.70, sub-concepts/hooks.md) and plugin-libs-parity (3.27)

## Sibling impact

Overlaps with tasks 217, 218, 222, 224, 225 and the blocked-report task on the plugin version and generated libs: whoever merges second rebases, rebuilds the libs and takes the next patch version. The .claude/scripts mirrors need the host's refresh-runtime run before the parity test passes.

## Questions

None.
