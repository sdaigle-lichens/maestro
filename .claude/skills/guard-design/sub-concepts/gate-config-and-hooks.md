# Gate config and hook delivery (`289`, `290`, `292`, `406`)

Which checkout and `maestro.json` a gate believes (`gate-project.ts`), and which copy of a hook runs (`hook-delivery.ts`, `hook-arbitration.ts`, `worker-hook-proof.ts`).

## Bypasses closed here

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 27 | An unset config key read as the default, so a missing, unreadable or non-v3 main `maestro.json` turns an approval off | A confirmed worktree's main file must be a v3 object with boolean approval keys; "no config" is never read as "unset", it is refused. | `confirmedWorktreeConfig`, `gateProjectConfig` (`289`) |
| 28 | The main config reached through a link, a file or a folder on its path | Each folder from main down to `.claude` is `lstat`-checked (a link refuses), the file is opened `O_NOFOLLOW` non-blocking, and `fstat` on that descriptor must show a regular file with one link. | `readOwnConfigText` (`289`) |
| 29 | A fake `<repo>` + `<repo>-task-N` layout nested in a worktree, so a checkout confirms its own main | Every folder above a checkout is checked: a Maestro layout next to a real main, a `.git` that is not a real folder, or a path through `.claude`/`.git` refuses. Any non-ENOENT error on a `.git` or `commondir` check also refuses. | `enclosedCheckoutRefusal`, `lstatOrNull` (`289`) |
| 30 | A gate root under main's worker-writable `.claude` folders (`epics`, `maestro-tasks`, `channels`, `maestro_sessions`, `maestro-metrics`, `logs`) | A root with a `.claude` or `.git` segment below its checkout is refused, compared case-folded. | `hasStateSegment` (`289`) |
| 31 | A case variant (`.CLAUDE`, `repo-TASK-1`) on a case-insensitive volume escapes the segment or layout check | The root is canonicalised with `realpathSync.native`, and names are compared folded (`foldName`, the `iu` layout regex). Node's `fs.realpathSync` alone does not fix case. | `canonicalPath`, `foldName`, `layoutMainOf` (`289`) |
| 32 | A sandboxed session replaces a hook's script at its registered path (a renamed parent folder, or a `cd` into another repository holding its own `.claude/scripts`), so an unsandboxed hook runs the planted file | Hooks run from the protected installed plugin copy, never from a path the session can resolve. The project-form copy is kept only where that copy is not protected, and the install says so. The stand-down reads only the session's own `CLAUDE_PROJECT_DIR`, never the payload `cwd`'s settings, so a foreign repository's settings cannot switch a plugin hook off. The approval, secret and channel-write guards never stand down, in a Docker worker either (`406`): a file on disk does not prove Claude Code loaded the mounted managed settings, since an organization's remote managed settings replace it. They only deny, so a second run costs a repeated message. | `hookDelivery`, `projectOwnsHook` (`290`, `406`) |
| 33 | A Docker worker edits its worktree's tracked `.claude/settings.json` (or the untracked copy's source) to switch Maestro's hooks off or open its own permissions for its session | **Accepted trade-off, not a fix**; see below. | `launchManagedSettingsJson`, `launchEnvPins`, `worktreeSettingsPlan` (`292`), `containerSettingsOverride`, `startStepRefusal`, `commitStopRefusal` (`406`) |

## A Docker worker's own settings (row 33)

- Protection rests on Maestro's hooks and deny rules in the launch's `--settings` override and managed settings. Both carry `disableAllHooks: false` (host probe, `292`, `406`), so a worker's `true` does not switch them off. The worker may change its own permission rules, status line, env and add hooks, and nothing else.
- The launcher pins the guard variables (`launchEnvPins`) in the managed settings env.
- Each overlay target (the worktree's `settings.local.json`, and `settings.json` when untracked) is `lstat`-checked on its whole path, and a link refuses the launch. A tracked `settings.json` is never mounted over.
- The proof that hooks run (`406`) detects hooks that do not run; it does not stop a session that forges the files, which it can write. A resumed worker does not necessarily rerun the start step, so hooks that are off may only show at the commit stop. The human review and merge stops are not checked.
- Not tested live: `allowManagedHooksOnly` and real remote managed settings.

## Accepted limits

| Limit | Why it stays |
| --- | --- |
| A host worker can write `Documents/gits`: main's `maestro.json` and a fake sibling repo can be changed by it | Host workers are not isolated ([probe record](host-worker-probe.md)); the gate reads main's file as written. Follow-up. (`289`) |
| `session.json` and epic `state.json` are worker-writable, so a worker can change its own session and epic state | Follow-up pending; only the config reads are guarded (`289`) |
