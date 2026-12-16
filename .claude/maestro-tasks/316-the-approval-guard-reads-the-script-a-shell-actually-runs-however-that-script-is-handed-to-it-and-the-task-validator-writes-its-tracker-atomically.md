# The approval guard reads the script a shell actually runs, however that script is handed to it, and the task validator writes its tracker atomically

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Harden the approval guard that signs the user's Maestro approvals. The guard parses a shell command's text to decide whether a call reaches the approval recorder, the signing key, or `approve`; today a few ways of handing a shell its script escape that parse, so a planted recorder/approve call inside the handed script is never judged. Close these, failing closed (when the guard cannot read what will run, it treats it as if it could contain the guarded calls): (1) a shell invoked with an option bundle before the script path (for example `-o pipefail`, `-eo`, and any leading options) whose script-file contents the guard never reads; (2) more piped-into-shell forms that today slip through, including a shell reading its standard input as the script (the `/dev/stdin` path and a bare `-s`), options supplied from a variable, and an unquoted echo-into-shell pipeline; (3) a shell given its script by input redirection, judged today only by the redirected file's name and never by its contents, and a zsh pipeline read before a here-string. Also a cleanup that is not a guard gap: the task validator script still writes its tracker file by hand through a private temp-file-and-rename; switch it to the shared atomic-write helper that task 213 introduced in the core runtime helpers (writeAtomic in apps/maestro/src/core/runtime-helpers.ts). This is security code: follow the project's guard-design skill, including its adversarial review, and add a failing-first test for each closed gap alongside the existing guard tests. The guard logic lives in TypeScript and is bundled into the plugin's generated runtime libraries and their project mirrors, so after the source change regenerate those bundles and refresh the mirrors, prove parity, and bump the maestro plugin version (patch) per the publishing rule. Verified green by the full project verification at landing.

## Acceptance criteria

- [ ] A shell invoked with any leading option bundle before its script path (e.g. `bash -o pipefail file`, `bash -eo file`) has that script file's contents read and judged by the guard; a planted recorder/approve/key call inside it is refused.
- [ ] The guard refuses a shell that reads its script from standard input (`| bash` with `/dev/stdin` or `-s`), from options supplied via a variable, and from an unquoted echo-into-shell pipeline, when the fed script would reach the recorder, the signing key, or approve.
- [ ] A shell given its script by input redirection (`bash < file`) is judged by the file's contents, not only its name; the zsh pipeline-before-here-string case is covered too.
- [ ] When the guard cannot read the script a shell will run, it fails closed (treats it as possibly containing the guarded calls) rather than allowing it.
- [ ] Each closed gap has a test that fails against the pre-change guard and passes after; every pre-existing approval-guard test still passes unchanged.
- [ ] The task validator script writes its tracker file through the shared writeAtomic helper, with no private temp-file-and-rename of its own.
- [ ] The generated plugin runtime libraries and their `.claude/scripts/` mirrors are regenerated from the TypeScript source, the parity test passes, and the maestro plugin version is bumped one patch level.
- [ ] The full project verification passes green at landing.

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts
- apps/maestro/ approval-guard test file(s)
- plugins/maestro/scripts/maestro-validate-tasks.js
- apps/maestro/src/core/runtime-helpers.ts (reads the existing writeAtomic export; owner of that helper is task 213, already merged)
- plugins/maestro/scripts/lib/*.cjs (generated from the TS source)
- .claude/scripts/ mirrors of the regenerated libs
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump)
- parallel OK with task 289 (both touch approval-guard.ts and the plugin version/generated libs): no fixed order, whoever merges second brings in main, rebuilds the libs and re-bumps the patch. Does not block 289, 290 or 292.

## User direction

- Goal: workers stay autonomous, so a false refusal is a cost. The guard runs on every session's Bash calls, not only workers'.
- Glob and brace script words are expanded by the real shell (`bash --norc`/`zsh -f`, no rc files), then the files they name are judged. A word holding `$`, a backtick or `(` is refused. No home-made expansion engine.
- A script missing at check time (created earlier on the same line) is refused. The refusal message tells the agent to create the file in one call and run it in the next, so it recovers alone.
- A shell behind any wrapper is found by scanning later words for a shell, interpreter or recorder (refactor finding 2). Refactor findings 3–7 apply; finding 8 does not.
- Every refusal message names the exact workaround, so a worker never needs the user to get past a false refusal.
- Two pre-existing tests may be edited, and no others: `test/isolation.test.ts`, to add `approval-guard.ts` to the reviewed spawner list with a note on why (argv only, no rc files, minimal env, timeout); and `test/core/qa-probes-187-round3.test.ts`, to turn the printf case 316 closes from an open gap into a normal passing test.

## Blocked by

None — can start immediately
