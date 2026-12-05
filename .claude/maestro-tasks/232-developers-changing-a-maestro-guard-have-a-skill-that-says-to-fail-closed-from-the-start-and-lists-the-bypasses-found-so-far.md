# Developers changing a Maestro guard have a skill that says to fail closed from the start and lists the bypasses found so far

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A developer skill in this repository's own .claude/skills/ (never under plugins/) for anyone changing a Maestro guard: the approval guard, the channel-write guard, the REPL judge. It records what the task 228 review rounds taught: decide fail-closed from the first design (when text cannot be judged with certainty, judge it whole or refuse, never guess); judge by effect and target path where possible instead of by words; trust nothing by name or by location outside the guard's own folder. It carries a catalogue of the bypasses the 228 reviewer found in four rounds (a lookalike of the epic CLI trusted by its file name; comment markers inside string literals fooling the comment stripping; a copy of the CLI trusted from an ancestor folder; a line comment ended by a lone carriage return or U+2028 / U+2029), each with the rule that closed it, plus the known limits the guards accept (a command built from pieces, code a test runner executes without naming its file, a script run directly, a path containing a dollar sign). It says how to test a guard change: fixtures built from pieces, a real-hook spawn test, and an adversarial review before the tests are written. The skill has proper frontmatter (name, and a description naming approval-guard.ts, repl-code.ts and the channel guard) so it registers, and the maestro-architecture hooks sub-concept links to it. Map it as a referenced skill for the backend and reviewer instances in .claude/maestro.json and re-render the orchestrator (/maestro-update); that maestro.json change needs the user's approval at the commit. Docs and config only, no source change, no plugin change.

## Acceptance criteria

- [ ] A new skill under .claude/skills/ with name and a description that names the guard files; nothing added under plugins/
- [ ] It states the fail-closed and judge-by-effect rules, the four 228 bypasses with the rule that closed each, the accepted limits, and how to test a guard change
- [ ] maestro-architecture's hooks sub-concept links to it
- [ ] It is a referenced skill of the backend and reviewer instances in .claude/maestro.json, and the rendered orchestrator is refreshed
- [ ] just check passes

## Touched surfaces

- .claude/skills/<new guard-design skill>/SKILL.md
- .claude/skills/maestro-architecture/sub-concepts/hooks.md (link)
- .claude/maestro.json, .claude/skills/maestro/SKILL.md (rendered)
- parallel OK with the approval-guard Docker task and the Docker secret-files task (both may edit maestro-architecture hooks.md): whoever merges second rebases

## Blocked by

None — can start immediately
