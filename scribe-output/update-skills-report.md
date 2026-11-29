# update-concept-skills (unattended)

- started by: the code-graph Stop/SubagentStop hook
- finished: 2026-11-29T00:28:39.093Z
- concepts behind HEAD: installing-maestro, updating-maestro, claude-session-bridge
- model: the claude CLI's default model (set CODE_GRAPH_UPDATE_MODEL to choose one, e.g. haiku)
- permissions: dontAsk; file edits only under scribe-output/update-staging/ and scribe.config.json; git diff|log|show only through code-graph git, which refuses --output
- trigger: CODE_GRAPH_AUTO_UPDATE=0 turns the trigger off; until then, a stop with a concept behind HEAD may start a token-spending run (at most one per interval)
- claude exit: 0
- result: INCOMPLETE (see "Installed by the runner")
- changes are left uncommitted: review with git diff

## Installed by the runner

- status: **incomplete**; the repo-level record was not advanced, and the staging directory was kept
- updating-maestro: revised, installed .claude/skills/updating-maestro/SKILL.md
- claude-session-bridge: stamp-only: The only changed file matching its globs is session-name.ts (185), which the skill already lists as not part of this concept.
- failed: installing-maestro: the session could not revise it: SKILL.md revision is staged (tasks 185/190), but sub-concepts/hook-arbitration.md also needs a call-site count fix that was not written.

## Session report

incomplete: `installing-maestro`. Its `SKILL.md` revision is staged, but a fix to `sub-concepts/hook-arbitration.md` was not written. Every `cg` command was also denied, so the graph was not refreshed.

## Results

| Result | Count | Concepts |
| --- | --- | --- |
| Added | 0 | none |
| Deleted | 0 | none |
| Revised | 1 | `updating-maestro` |
| Stamp-only | 1 | `claude-session-bridge` |
| Failed | 1 | `installing-maestro` |
| Untouched | 0 | none |

- **`updating-maestro`:** since task 185, `maestro-session-name.js` stands down through `pluginCopyStandsDown`. So nine hooks call `projectOwnsHook`, not ten.
- **`claude-session-bridge`:** the only changed file matching its globs is `session-name.ts`, which the skill already excludes from this concept (the `session-runtime.ts` … `session-ipc.ts` bullet under "Things that bite").
- **`installing-maestro`:** the staged revision covers the session-name stand-down exception, the review gate and Step 0 resolving the project from any folder (task 190), and updated line counts.

The staged files and `manifest.json` are in `scribe-output/update-staging/`. Because of the failure, the `installing-maestro` draft may not be installed, so check it there.

## Left to fix
In `.claude/skills/installing-maestro/sub-concepts/hook-arbitration.md`, under "Where the guard is called":
- Of the eight listed scripts, only **seven** besides `maestro-session-name.js` call `projectOwnsHook`. With the review gate and heartbeat, that makes nine.
- The channel write guard is the **eleventh** hook script, not the ninth.
- "`projectOwnsHook` reaches the eight" needs the same correction.

## How this was checked
- **Denied:** `cg skills state`, `status` and `check` were refused by the permission mode. I did not try other `cg` commands, including `cg git`.
- **Substitute:** I found changed files with `git rev-list` since `ed313d6` and compared the skills against current source, without reading diffs.
- **Not done:** `extract`, `apply`, drift, enrichment sizing and enrichment. There is no enrichment total, first-time build list or "left to enrich" list.
- **Unknown:** ambiguous renames and unmapped-entry notes, since `apply` never ran. I did not check the `agents` list, and propose no changes to it.

## Run state
- **Scope:** the three concepts above, claimed by the runner.
- **Repo-level version:** stays at 1.42; the failure should keep the runner from advancing it.
- **Deep pass:** I identified no skill needing one; thin cores could not be checked.
- **Outside these concepts:** the new `apps/maestro/src/core/gate-project.ts` matches none of the globs in `scribe.config.json`. It is a single file, so I added no concept.
- **Possible code issue (not tested):** `maestro-human-review-gate.js` passes the raw `cwd` to `projectOwnsHook`. From a subfolder without its own hook settings, the plugin copy would not stand down, so both copies could run.

Changes left uncommitted; review the working-tree diff.
