# The stale-reference check does not report a user-enabled plugin skill as dangling when a sandboxed command cannot see the user settings file

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Bug report from the user (maestro plugin 0.16.61, Linux). /maestro-update step 5 runs the stale-reference check (`maestro-stale-refs.cjs`). Run inside the Bash sandbox, it reports skills from plugins enabled in the user's `~/.claude/settings.json` as dangling with reason `plugin-not-enabled`, and suggests removing them. Seen in the code-graph project for `maestro:land-the-task` (landing_skill) and `git:create-pr` (pr_skill). The same command run outside the sandbox with `!` gives `{"checked":true,"dangling":[],"suggestions":[]}`.

Root cause, verified by the manager on 2026-12-13. The shared settings reader in the skill-availability module (`readJsonChecked`, used by `readSkillSettings`) counts a file as unreadable only on errors other than ENOENT/ENOTDIR. The Linux (bubblewrap) sandbox hides the user settings file, so a sandboxed `ls ~/.claude/settings.json` says "No such file or directory". A missing file is treated as "no user settings", which makes the plugin look not enabled.

Fix. When the code runs inside a sandbox and the user settings file is missing (ENOENT), treat that file as unreadable. The affected plugin skills go under `unconfirmed` with `unconfirmedNote`, not under `dangling`, and get no removal suggestion. The note must give the exact `!` command that checks for certain.
- Outside a sandbox, a missing file keeps today's behaviour.
- Only the user-level settings file gets this treatment; project settings files are readable in the sandbox and behave as today.
- Find a reliable sandbox signal and prove it in a real sandboxed command. Do not rely on the project's `sandboxEnabled` setting, which is also true for commands run outside with `!`. Candidate, assumed and unverified: the environment variable `SANDBOX_RUNTIME=1`. It is present in a sandboxed Bash command in this repo, but its absence in a `!` command has not been checked; ask the user to run `! env | grep SANDBOX_RUNTIME` to confirm.

The fix belongs in the shared reader (TypeScript source), so the installers, which use the same availability function, agree with the check. Then regenerate the plugin libs and refresh this repo's mirrors (`pnpm refresh:runtime`; a sandboxed worker hands the user `! pnpm refresh:runtime`).

Also update the prose:
- The header comment of `maestro-stale-refs.cjs`, which today says a missing file adds nothing.
- Step 5 of the maestro-update skill, which says a missing file does not count as unreadable.

Add unit tests for each case in the criteria, and bump the maestro plugin's patch version.

Also check whether other maestro scripts read `~/.claude/settings.json` and treat ENOENT as "not configured". Candidates found by a quick search (unverified): `maestro-sandbox-allow.cjs`, `maestro-task-status.cjs`, `maestro-worker-runtime.cjs`. List what you find in the done report as follow-ups. Fix them here only if they go through the same shared helper.

Alternative the user rejected: adding the script to the sandbox `excludedCommands` written by `maestro-sandbox-allow.cjs`. It widens the sandbox escape list and every project would have to re-apply it.

### Added from a second report of the same bug (2026-12-13)

The same failure was seen again: both plugins are installed at user scope and turned on, as `/plugin` shows and their skills are loaded. The second report adds these points:
- **Which files.** The sandbox's read rules deny the home folder and re-allow only some paths under `~/.claude`, such as `plugins` and `skills`. Every user-scope settings file the reader checks is hidden the same way, so the user-scope `settings.local.json` gets the same treatment if the reader checks it.
- **A second way to detect the sandbox, besides an environment variable.** `~/.claude/plugins/installed_plugins.json` is readable and lists the plugin as installed at user scope, but the user settings file seems missing. A user-scope install with no user settings file can't happen in practice, so treat that combination as "cannot confirm". Use the environment variable, this side check, or both, and give the reason in the done report.
- **A test that fakes the hidden file.** Point HOME at a temp folder that has `.claude/plugins/installed_plugins.json` listing the plugin but no `settings.json`. Also set the sandbox signal if the chosen detection needs it.

## Acceptance criteria

- [ ] Sandboxed, user settings file missing (ENOENT), plugin not enabled in project settings: the skill is listed in `unconfirmed` with `unconfirmedNote`, and is not in `dangling` or `suggestions`.
- [ ] `unconfirmedNote` in that case gives the `!` command the user can run to check for certain.
- [ ] Not sandboxed, user settings file missing: the skill is still reported as dangling, as today.
- [ ] User settings file exists but the read fails with EPERM/EACCES: unchanged, the skill is reported as `unconfirmed`.
- [ ] References that don't depend on the user settings file are still reported as dangling in the sandbox, for example a deleted project skill or a plugin explicitly disabled in project settings.
- [ ] The sandbox signal used is named in the done report, with evidence that it is set in a sandboxed command and absent in a `!` command.
- [ ] Unit tests cover each case above.
- [ ] A real sandboxed run of the check in a project like code-graph no longer lists `maestro:land-the-task` or `git:create-pr` as dangling. If the worker can't run that, the done report gives the user the `!`-free command to run in a sandboxed session as a host check.
- [ ] The script header and step 5 of the maestro-update skill describe the new behaviour.
- [ ] Test with a temp HOME whose `.claude/plugins/installed_plugins.json` lists the plugin at user scope but has no `settings.json` (with the sandbox signal set if the detection needs it): that plugin's skill reference goes to `unconfirmed`, not `dangling`.
- [ ] A plugin that really is turned off is still reported `dangling` with `plugin-not-enabled`. That means either a readable settings file disables it, or it has no install record.
- [ ] If the reader checks the user-scope `settings.local.json`, that file gets the same hidden-file treatment.
- [ ] The done report lists other maestro scripts that read the user settings file and treat ENOENT as not configured.
- [ ] Plugin libs are regenerated, mirrors are refreshed and the parity test passes, the maestro plugin's patch version is bumped, and full verification is green at the landing.

## Touched surfaces

- apps/maestro/src/core/skill-availability.ts (shared reader) and its tests
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (generated) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-stale-refs.cjs (header) and its .claude/scripts mirror
- plugins/maestro/skills/maestro-update/SKILL.md (step 5)
- plugins/maestro/.claude-plugin/plugin.json (version; shared with every plugin task, whoever merges later rebases)

## Blocked by

None — can start immediately
