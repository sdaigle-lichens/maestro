# 361 follow-up: whether the scribe lane receiving reviewer.2.md breaks the stay-on-.1.md decision is settled and its sequence is tested

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

An investigation with a note and one test, and a code fix only if it is a defect. Post-mortem p049: in a run after 361 the scribe lane received reviewer.2.md, while 361's plan-review decision F3 says the scribe lane stays on .1.md. Find whether this is the designed move of a kept gap report (writeStamp and nextFreeLanePath in handoff-channels) or a break of F3, and record the answer with its evidence in a note under .claude/maestro-tasks/notes/. Before writing a test, name the existing 361 tests checked (channel-rounds-361 and channel-rounds-hooks-361 already cover two kept scribe-lane gap reports surviving a round-2 hand-off): add a new test only for the uncovered sequence, a reviewer's ordinary payload to the scribe after .consumed/scribe/reviewer.2.md already exists. The app pane is out of scope: by 361's design it shows <sender>.<round>.md with a placeholder round, never a real round file. If a fix is needed: handoff-channels is bundled into the plugin through the maestro-session entry, so any change to a file in a plugin-entries bundle means rebuilding the libs, bumping the plugin patch version and refreshing the runtime mirrors.

## Acceptance criteria

- [ ] A note states which case p049 is (designed gap-report move or a break of F3), with the evidence.
- [ ] The note or done report names the existing 361 tests checked.
- [ ] A new test covers a reviewer's ordinary payload to the scribe lane after .consumed/scribe/reviewer.2.md exists, and asserts the file names 361's decisions expect.
- [ ] If a fix was needed: the test fails before and passes after; libs rebuilt, plugin.json patch bumped, mirrors refreshed.

## Touched surfaces

- apps/maestro/test/core (one new test)
- .claude/maestro-tasks/notes/ (new note)
- apps/maestro/src/core/handoff-channels.ts only if a fix
- plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version) only if a fix
- parallel OK with the other tasks of this batch; if it changes code, whichever merges second re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately
