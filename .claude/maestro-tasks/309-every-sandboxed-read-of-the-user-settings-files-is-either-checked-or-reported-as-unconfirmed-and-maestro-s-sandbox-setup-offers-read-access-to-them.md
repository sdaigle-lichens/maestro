# Every sandboxed read of the user settings files is either checked or reported as unconfirmed, and maestro's sandbox setup offers read access to them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 306 found that a sandboxed command cannot see the user's Claude Code settings files (~/.claude/settings.json, settings.local.json, and the same files under CLAUDE_CONFIG_DIR) and gets ENOENT. Three more readers still treat that as 'absent'. Fix all three and give the project a way to make the files visible.

1. The opt-in. Maestro's sandbox setup (the script /maestro-update and /maestro-install already use for the herdr entries) offers a read-only sandbox entry for the user settings files. Follow the herdr opt-in pattern: a dry-run verdict, never part of the default apply, a recorded decline that is not asked again, removed by remove and by uninstall. The offer text says that any env block in those files becomes readable to every sandboxed command in the project, host workers included.

2. The worker-launch check. The worker-worktree prepare step checks that a host worker cannot write the advance-branch helper by collecting every write grant from the settings files. Today a hidden user settings file is read as empty, so a user grant covering the plugin cache is missed and the helper is granted anyway (fail-open). Decide each user settings file on its own: a file covered by the opt-in entry in the MAIN checkout's local settings (not the worktree copy) that gives ENOENT is really absent; a file with ENOENT inside the sandbox and no such entry is hidden. When any file is hidden, the prepare step writes no advance-branch entry and prints why, naming both remedies: apply the opt-in, or re-run the prepare command on the host with `!`. Outside the sandbox nothing changes.

3. The sandbox-allow effective-boolean reader treats a hidden user file as 'not set' today. Add a hiddenUserSettings field (the files) to its JSON output, treat the herdr ask verdict and allowAllUnixSockets as unknown rather than false when the deciding file is hidden, and update the maestro-update and maestro-install steps that read that output.

4. The Docker worker image's user-enabled plugin list (gatherImageSpec) reads the user settings file and feeds the image tag. First establish whether the image, run, prune or --print-tag subcommands ever run inside the sandbox. If none does, leave this part out and record why in the done report. If any does, image, run and --print-tag refuse with the exact `!` command when the file is hidden, and prune keeps every image (current tag unknown).

Reuse only 306's isSandboxed signal, required from the generated skill-availability lib (hand-written scripts already require generated libs); do not copy it and do not edit skill-availability.ts. The per-file hidden rule lives in the task-status script.

Verified on Linux by the manager and user before this task (2026-12-13): with "~/.claude/settings.json" in the main checkout's .claude/settings.local.json sandbox.filesystem.allowRead, a sandboxed `test -r` of that file succeeds; the entry takes effect in already-running sessions without a restart; and a session started in a linked task worktree whose own settings copy lacks the entry can read the file too (worker sessions inherit the main checkout's local settings). So the entry cannot be kept away from host workers; the user accepted that. Unverified: an entry for a file that does not exist yet (for example a user settings.local.json), the CLAUDE_CONFIG_DIR files, and macOS. Probe what you can with a throwaway HOME (per the project's probes rule).

Out of scope: the external setup-claude-guardrails skill (another repository) is not changed. Code, tests, skill text (maestro-update, maestro-install and its sandbox reference, maestro-manager step 4.0), a maestro plugin patch bump, a plugin-lib rebuild and the mirror refresh.

## Acceptance criteria

- [ ] Opt-in applied, user settings.json grants write to the plugin cache: a sandboxed prepare refuses the advance-branch helper and says why.
- [ ] Opt-in applied, user settings.local.json absent: a sandboxed prepare writes the advance-branch entry.
- [ ] No opt-in, user settings file hidden: a sandboxed prepare writes no advance-branch entry and prints why plus both remedies.
- [ ] Outside the sandbox the prepare output is unchanged.
- [ ] The sandbox-allow JSON output has hiddenUserSettings; a hidden file makes the herdr verdict and allowAllUnixSockets unknown, not false; maestro-update and maestro-install read it. Tested under a temp HOME.
- [ ] The Docker image part either refuses as specified (tested under a temp HOME) or is left out with the reason recorded in the done report.
- [ ] The opt-in is never added by the default apply; remove and uninstall take it out; a decline is recorded and not offered again; the offer text says host workers can read the file too.
- [ ] Only isSandboxed is reused from the generated lib; skill-availability.ts is not edited.
- [ ] The done report gives the user a host check (apply the opt-in, then run the prepare command sandboxed) and lists what was not verified.
- [ ] Maestro plugin patch bumped; plugin libs rebuilt; the parity test passes.

## Touched surfaces

- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- apps/maestro/src/core/worker-runtime.ts and plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (generated), only if part 4 applies
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (consumer only; 306 owns it)
- plugins/maestro/skills/maestro-update/SKILL.md (shared with 306: merges after 306, rebases)
- plugins/maestro/skills/maestro-install/SKILL.md and references/sandbox.md
- plugins/maestro/skills/maestro-uninstall (opt-in removal)
- plugins/maestro/skills/maestro-manager/SKILL.md step 4.0
- plugins/maestro/.claude-plugin/plugin.json (version; shared with 306 and every open plugin task: whoever merges later rebases)
- .claude/scripts mirrors (pnpm refresh:runtime)

## Blocked by

- `306-the-stale-reference-check-does-not-report-a-user-enabled-plugin-skill-as-dangling-when-a-sandboxed-command-cannot-see-the-user-settings-file.md`
