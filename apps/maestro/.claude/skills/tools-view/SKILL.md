---
name: tools-view
description: "The desktop app's machine and project read-outs: /tools (plugins, marketplaces, usage stats, curated tools, rules), /skills and /templates. Use when changing those routes, a components/tabs/*.tsx file, ccusage.ts, curated.ts or commands.ts, or a tab is empty, wrong or won't run."
metadata:
  type: concept-skill
  version: "1.2"
  last-update: bbddc8cf564b6c00c25f75d00f78f4df7bc77f4e
---

# Tools, Skills and Templates views

Three routes that share the `components/tabs/` folder. `/tools` and `/skills` read the machine and one
viewed project through a single IPC call, `data:tools`. `/templates` edits the global stores. Paths below
are under `apps/maestro/src/`; `renderer/src/` is shortened to `r/`.

## File map

| File | What it holds |
| --- | --- |
| `r/routes/tools.tsx` | `ToolsPage`: five tabs (Plugins, Marketplace, Usage Stats, Curated Tools, Rules). |
| `r/routes/skills.tsx` | `SkillsPage`: every discovered skill with inline tags, and "Update skill tags". |
| `r/routes/templates.tsx` | `TemplatesPage`: Reports, Handoffs, Agent Types, Project Tags. |
| `r/components/project-select.tsx` | `ProjectSelect`: which project this page is viewing. |
| `r/components/tabs/command-center.tsx` | Plugins tab: installed plugins and the filterable command table. |
| `r/components/tabs/marketplace.tsx` | Marketplace tab: this machine's marketplaces, with `project-marketplace.tsx` below. |
| `r/components/tabs/project-marketplace.tsx` | What the viewed project publishes, and its `rules/` library. |
| `r/components/tabs/curated-tools.tsx` | Curated plugins, filtered by text, source and installed state. |
| `r/components/tabs/usage-stats.tsx` | Usage Stats: preview, Run, results. |
| `r/components/tabs/rules-tab.tsx` | Read-only list of the rules under `.claude/rules/`. Editing is in `rule-view`. |
| `r/components/tabs/discovered-definitions.tsx`, `skill-tag-editor.tsx` | The skill list grouped by source, and its two rows of tag pills. |
| `r/components/tabs/global-reports-tab.tsx`, `global-handoffs-tab.tsx`, `agent-types-tab.tsx`, `project-tags-tab.tsx` | The four `/templates` tabs. |
| `r/utils/tools.ts`, `r/utils/stats.ts` | Renderer wrappers over the `data:tools` and `stats:*` channels. |
| `core/ccusage.ts` | `resolveCcusage`, `previewUsageStats`, `runUsageStats`, `reduceUsage`. |
| `core/curated.ts` | `CURATED_MARKETPLACES`, `listCuratedPlugins`. |
| `core/commands.ts` | `readClaudeCommands`: the command table parsed from the project's `docs/claude-code.md`. |

## One read for both pages

- The `data:tools` handler in `main/ipc.ts` reads everything once, so two tabs can't disagree on what is
  installed. `/skills`, `/agents` and `/maestro` use the same call for the part they need.
- **A missing folder is an empty section, not an error.** No `.claude-plugin/`, `rules/` or
  `docs/claude-code.md` is a normal project. Each tab says which source is empty.
- **The viewed project is not the open project.** The page keeps `viewedRoot` in local state and passes it
  to the call. Main accepts only the open project or a recent one (`resolveProjectRoot`); any other path
  falls back to the open project with a console warning.
- `ProjectSelect` never switches the app's project, except through "Open another project…", which does.
- The route loader reads the open project. An effect re-fetches when `viewedRoot` changes, and another
  adopts `current` once it is known, because the project context starts as `null`.

## Usage Stats runs a command

This is the one tab that isn't a read: with no local `ccusage`, running it downloads a package from npm.

- Opening the tab or changing view only **previews** what would run. `stats:run` accepts only the
  single-use token the preview issued. Its purpose is `usage-stats`, so a `claude:run` token doesn't work
  here, nor the reverse. After a run, the tab previews again to get a new token.
- `resolveCcusage` tries the app's own dependency, the project's `node_modules/.bin`, the usual binary
  folders, then `npx` at `PINNED_CCUSAGE_VERSION`. Never `@latest`. The `npx` preview says it uses the network.
- `reduceUsage` returns `null` for an output shape it doesn't know, and the tab shows an error rather than
  zeroes. **Re-check `rowsFor` whenever the pinned version or the dependency moves.**
- Results are cached per view in a module variable, with no project key: `ccusage` reads the whole
  machine's `~/.claude`. A reload clears them.

## Skills page

- A tag click saves at once and shows what the store returned. A skill reaches an agent only when **both**
  rows match (project tags and agent types); `global` matches everything on its row.
- "Update skill tags" gets a token from `claude.preview`, then `session.handoff` opens the Claude session
  pane and **sends** `/maestro:update-skill-tags` with the description/tags table as its arguments
  (`377`): a real turn, not a `shouldQuery: false` seed, so the pane goes busy at once. There is no
  confirmation step in between. The prompt text lives in `buildUpdateSkillTags` (`core/claude-preview.ts`).

## Templates page

It edits the per-machine stores that `global-stores` describes. No project is involved, except that the
Handoffs create row reads a project's agent names through its own `ProjectSelect`.

- **Reports** edits existing defaults; it can't create one.
- **Handoffs** offers "Reset to default" on a shipped pair, never Delete. Main refuses that delete too,
  since the store re-seeds only when it is empty and the pair would be gone for good.
- **Project Tags** adds and removes tags, with no rename. A tag you invent gets no automatic detection.

## Things that bite

- **Curated Tools reads Claude Code's local marketplace cache**, with no network call. An empty list means
  no curated marketplace was added on this machine.
- **The Rule Library and the Rules tab are different sets**: `rules/` is what a project publishes,
  `.claude/rules/` is what it uses.
- **A new global store gets a tab in `/templates`**, not a new menu entry.
- **`DiscoveredDefinitionsList` is used by `/skills` only.** `/agents` has its own list component.

## Tests

`test/core/ccusage.test.ts`, `test/core/help-surface.test.ts` and
`test/renderer/global-handoffs-tab.test.ts`.

## Related skills

- `global-stores`: the stores behind `/templates` and the tags.
- `rule-view`, `agents-view`, `docs-view`: the pages that grew out of this one or sit beside it.
- `create-skills-architecture`: the "Create" links, and the plugin and marketplace readers.
- `claude-session-bridge`: the preview-then-run tokens, the session pane, and the sent `context` entry.
- `electron-shell-invariants`: the rules for any new IPC channel.
