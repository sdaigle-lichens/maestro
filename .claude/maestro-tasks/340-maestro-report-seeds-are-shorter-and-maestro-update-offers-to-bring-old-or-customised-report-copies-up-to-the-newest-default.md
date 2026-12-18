# Maestro report seeds are shorter and /maestro-update offers to bring old or customised report copies up to the newest default

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Each Maestro subagent gets its report format (the report default for backend, test and scribe) injected when it starts. Today those bodies are long (about 2,055, 4,449 and 3,048 characters), and the plugin keeps a growing list of every earlier version of each body. Each new wording adds one more entry, so that an old untouched copy can still be recognised and upgraded. This task makes the bodies shorter and stops that list from growing. A project's report copies are brought up to date through /maestro-update instead.

How it works today (verified by reading the code; confirm it again before changing anything):
- A project's copy lives in .claude/reports/ and is tracked in maestro.json by the hash it was synced from.
- An untouched copy is refreshed silently when the machine-wide default advances.
- A copy the project edited is skipped and reported as stale-customized on every update.
- An untracked file whose text matches a known earlier body is adopted.
- The list of known earlier bodies (prior report seeds, in the report defaults code) also moves the machine-wide defaults store forward, but only when a stored body matches an earlier version exactly. A stored body the user edited stays as it is.

The change:
1. Shorten the three report bodies without dropping any field, rule or instruction a subagent acts on. Keep the verdict hand-off note's behaviour unchanged. Do not touch any guard denial text: the epic decided that security denials are never shortened.
2. Add a reconcile offer to /maestro-update. For every report copy reported stale-customized, it shows the user what changed in the newest default, then offers to rewrite the copy on the newest default with the project's own edits carried over. It writes only after the user says yes, one copy at a time, and records the new synced-from state so the copy is tracked as current again. A no leaves the file and its tracking exactly as they are. Decide whether the same offer covers an edited row in the machine-wide defaults store. If it does not, say so in the skill text.
3. Once that offer exists, keep only the one or two most recent earlier bodies per agent in the known-versions list, so an untouched copy one or two versions behind still upgrades silently. Remove the older ones. A copy older than those is handled by the offer in step 2. Say in a code comment next to the list how many versions it keeps and why.

Open design choice for the run: the rewrite can be done by the install script, or by the skill guiding the model through a merge. Pick one with the project's design check and record the reason. The handoff seeds have their own known-versions list. They are out of scope; name them as a possible follow-up if the same approach fits.

Also in scope: tests for both paths, the regenerated plugin libraries and this repository's script mirrors (pnpm refresh:runtime, which a sandboxed worker hands to the user), the maestro-update skill text and its developer documentation where it describes stale-customized, and a patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] The backend, test and scribe report bodies are shorter than before (before and after character counts in the done report), and every field and instruction a subagent acts on is still there
- [ ] The verdict hand-off note behaves as before, and no guard denial text changed
- [ ] A project whose report copy is an untouched default one or two versions old gets the new text silently on update (test)
- [ ] A project whose report copy the user edited is never overwritten without the user's yes: on no, the file and its maestro.json tracking are byte-identical afterwards (test)
- [ ] On yes, the copy holds the newest default with the project's edits carried over, and the next update reports it as unchanged, not stale-customized (test or a recorded manual run)
- [ ] The known-earlier-bodies list for reports keeps at most two entries per agent, with a comment saying why
- [ ] The maestro-update skill describes the reconcile offer and whether it covers the machine-wide store
- [ ] Plugin libraries regenerated, the parity test passes after pnpm refresh:runtime, plugins/maestro plugin.json has a patch bump, and the full verification is green at the landing

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts (report bodies, known earlier bodies)
- apps/maestro/src/core/report-sync.ts and sync-decision.ts (stale-customized handling, if the reconcile lives in code)
- apps/maestro/src/core/plugin-entries/maestro-report-defaults.ts and plugins/maestro/scripts/maestro-install.js (terminal install path)
- apps/maestro/test/core report sync and report defaults tests
- plugins/maestro/skills/maestro-update/SKILL.md (shared with 334, merged)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (pnpm refresh:runtime)
- .claude/skills/installing-maestro and .claude/skills/updating-maestro where they describe stale-customized
- plugins/maestro/.claude-plugin/plugin.json (version; follows the epic's version rule)
- After 336, which changes the same report defaults and seed code; 338 runs after this task

## Blocked by

- `336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md`
