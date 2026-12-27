# Hook delivery — plugin form or project form (`290`)

`hookDelivery(projectRoot)` (`core/hook-delivery.ts`) decides which form a project's hooks take. The
plugin form is used only when **all** of these hold; any failure gives the project form and a reason
(`hooksWhy`):

| Condition | Fails when |
| --- | --- |
| The maestro plugin is installed for this project | no record in `installed_plugins.json` applies to it (below) |
| The copy is protected | it lies in or under, or contains, a session-writable root |
| The copy is at or above the version floor (`319`) | recorded version older than `PINNED_COMMANDS_MIN_VERSION`; a missing version is not refused |
| The plugin is enabled for the project | `enabledPlugins` does not set `maestro` to `true` |
| Its `hooks/hooks.json` delivers every `HOOK_REGISTRATIONS` entry | an older plugin lacks one (all or nothing) |

- **Protected:** install and update register **no** Maestro hook in `settings.json` or
  `settings.local.json`, and remove any they find (`hooksMigrated`). Output: `hooksProtected: true`,
  `hooksDelivery: "plugin"`.
- **Not protected:** the `.claude/scripts` form stays. Output: `hooksProtected: false` and `hooksWhy`;
  the app's install card says the hooks are unprotected.
- **Uninstall** removes both forms' project registrations, whichever delivered them.
- **Task worktrees:** `oldFormWorktrees` lists linked worktrees whose own settings still register the
  project form. They keep the replaceable copies until updated or removed.

**Accepted cost.** A clone without the plugin gets no Maestro hooks from the tracked `settings.json`
until it runs the install, and that install writes the project form back into the tracked file. Hook
changes in this repo reach its own sessions only after a plugin update: see `updating-maestro`.

## Which plugin record applies (`356`)

`installAppliesTo` (`protected-plugin.ts`), shared by `hookDelivery` and `protectedPluginCopy`, ranks:

1. the record scoped to this project;
2. the main checkout's **project**-scope record, when this folder is a verified linked worktree of it
   (the worktree's `gitdir` back-pointer). A main-checkout `local`-scope record does not count;
3. the first user-scope record;
4. none. A record scoped to another project never applies.

## `pnpm refresh:runtime` strips project hooks again (`353`)

`scripts/refresh-runtime.mjs` runs the install, then removes every Maestro hook registration from this
repo's tracked `settings.json` (the plugin's `removeMaestroHooks`, `stripMaestroHooks`), printing the ids
and the install's reason. Only those go; permission rules, retired-hook removal and the plugin-hook
migration stay. The live cause it covers: an installed plugin older than the branch lacks one hook, so
the install writes the project form.

**Reproducing that in a throwaway HOME:** `/tmp/claude-<uid>` and the project's parent folder are always
session-writable roots (`sessionWritableRoots`), so a fake plugin cache there is never protected unless
the repo copy sits in a sibling folder and `process.getuid` is overridden. The `353` unit test stages its
stale copy under the repo's `node_modules/.cache` for this reason.

## What stays unprotected (not Maestro's to fix)

- a `settings.json` or `settings.local.json` the session can write (it can register any command, which
  runs outside the sandbox);
- the project's own, non-Maestro hooks;
- the herdr opt-in, already a full sandbox escape ([sandbox allow-list](sandbox-allow-list.md)).
