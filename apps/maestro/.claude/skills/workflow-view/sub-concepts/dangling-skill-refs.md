# Dangling skill references (`091`)

A config can name a skill that no longer resolves (plugin not installed / not enabled / skill not in plugin / not found / disabled). The report is advisory: it never blocks a save and never removes a reference.

**It reflects the saved file, not the canvas.** A mark clears only after a save (or an outside fix) and the next refresh.

## Core

- `src/core/skill-ref-report.ts` `skillRefReport(projectRoot)` reads the on-disk `maestro.json` and calls `findStaleSkillRefs` (`skill-availability.ts`, shared with `maestro-stale-refs.cjs`). Never throws: no project or a missing/corrupt config is an empty report. Not in the plugin-entries graph.
- `UnavailableReason` / `DanglingSkillRef` / `SkillRefReport` live in `core/contracts.ts` (re-exported by `skill-availability.ts` and `shared/ipc.ts`).
- IPC: `IPC.skillRefReport` = `data:skill-refs`, `window.maestro.data.skillRefs()`, wrapped by `getSkillRefReport()` in `utils/maestro.ts`.

## Disabled skills (`142`)

One decision in `skill-availability.ts`: `skillDisabledReason` / `isSkillListed` / `readDisableRules` (fs/os/path only; exported from `core/index.ts`). `discoverSkills(projectRoot, homeDir?)` and `claude-preview.ts` `projectSkillsForTagging` filter every list through `isSkillListed`, and `whyUnavailable` asks the same `skillDisabledReason`, so a list and the report cannot disagree.

- Settings merge per key, **user < project `settings.json` < project `settings.local.json`** (`readSkillSettings`). A malformed/unreadable file or wrong-typed value is skipped, i.e. the skill stays listed.
- `skillOverrides[<plugin:name> then <name>] === "off"`: the first key present decides, so an explicit "on" beats "off" on the other spelling.
- `enabledPlugins[plugin] === false`: absent is not disabled.
- `disableBundledSkills`: the app lists **no built-ins**, so this only affects the report, for a reference to a name in `CLAUDE_CODE_BUNDLED_SKILLS` (documented names only). A real project/user/plugin skill of that name wins.
- Reasons `skill-disabled`, `bundled-skills-disabled`; labels in `SKILL_REF_REASON_LABEL`.
- A disabled skill still referenced in `maestro.json` is flagged (the report reads the config, not the list) and shows as a flagged checkbox in the referencing instance's own list.
- Settings edits reach the lists on the next navigation; the report needs "Recheck skills".

**Unconfirmed (`226`):** an unreadable file (EPERM, not missing or unparseable) makes a plugin id that would read as "not enabled" or "not installed" go to `unconfirmed` plus `unconfirmedNote`, not `dangling`; `whyUnavailable` returns `null` for it. `SkillRefUnconfirmedNote` (`data-testid="skill-ref-unconfirmed"`) renders the note verbatim as a muted line, not a mark, with or without suggestions.

## Renderer

- **Provider:** `SkillRefProvider` (`utils/skill-ref-context.tsx`, in `__root.tsx` **above** `InstallProvider`, inside `ConfigWatchProvider`) exposes `{ report, find(id), refresh(), checking, recheck() }` via `useSkillRefs()`. A late answer for a project since left is dropped.
- **Refresh triggers:** project switch (clears marks first), every `config:changed`, a debounced (300ms) window `focus`/`visibilitychange` (a plugin enabled elsewhere), and `refresh()`, which `workflows.tsx` and the Skills section of `/maestro` (`components/maestro-settings/skills-section.tsx`) call after their own save rather than wait for the ~1s poll.
- **Recheck:** every button reads `checking`/`recheck()` from the provider so all disable together; never keep local checking state. `SkillRefRecheck` on `/workflows` and `/maestro` is always visible because the notice, which has its own button, disappears when the report is clean.
- **Marks:** `SkillRefMark id` (`components/skill-ref-mark.tsx`) matches **by id**, so one entry marks every occurrence. Any new place that shows a skill id needs one; grep `SkillRefMark` for the current ones. `SkillMissingMark id known` (same file) is the form the `/maestro` skill diagram and pickers use.
- **Notice:** `SkillRefNotice` (suggestions, then the unconfirmed note; each dismisses on its own) renders in `workflows.tsx` and in the Skills section of `/maestro`. Key it by project root.
- **Collapsed groups:** `CollapsibleGroup` (`source-group.tsx`) shows its optional `closedIndicator` only while closed. `workflows.tsx` passes `GroupDanglingIndicator` (`data-testid="skill-group-dangling"`), which uses `summarizeGroupDangling(ids, find)` (`utils/group-dangling.ts`: distinct dangling count plus the shared reason, undefined if reasons differ).
