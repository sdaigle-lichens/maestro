# Direction brief — 270 manager reply box completion and draft

## Goal
Make the manager page's reply box complete `/` (skills and commands) and `@` (agents and git-tracked files) from the **manager's** project, not the open one. Add a coloured token preview, turn a dropped file into `@path`, send on Enter (Shift+Enter adds a line), and keep a draft per manager while the app is open.

## Deviations
- No root parameter was needed: the readers the /skills and /agents pages use, `discoverSkills(projectRoot)` and `discoverAgents(projectRoot, bundledDir)` in `core/discovery.ts`, already accept any root (the ticket's assumption checked and named).
- Commands are also listed under `/`, from `<root>/.claude/commands` and `~/.claude/commands`, through a new `readCommandsFromDir`; nothing in the app read commands before. Plugin commands are not listed, only plugin skills.
- The file list is capped at 20,000, and a flag says when it was cut.
- A path with spaces is inserted as `@"quoted path"`. That form is not checked against Claude Code.
- `@agent` inserts as `@name`. The precondition did not check `@agent`, so the exact form Claude Code wants through herdr is unverified.

## Decisions
- IPC `managers:completions(key)`: main resolves the project root from the manager key (the page's own `resolveManagerKey`). The renderer never sends a path.
- Completions are read once per page open, never per keystroke.
- The draft store is an in-memory module Map keyed by manager. It is lost on restart, as the ticket intends.
- File drop uses `webUtils.getPathForFile`, through a new preload `shell.pathForFile` (Electron 40 has no `File.path`).

## Touches
- core: `manager-completions.ts` (new), `discovery.ts` (`listTrackedFiles`), `contracts.ts`, `manager-page.ts` (export `resolveManagerKey`)
- IPC: `shared/ipc.ts`, `preload/index.ts`, `main/ipc.ts`, `main/managers-rail.ts`
- renderer: `components/manager-reply-box.tsx`, `routes/manager.$key.tsx`, `utils/reply-tokens.ts` (new), `utils/reply-box.ts` (new)
- `packages/ui/src/field.tsx`: the Textarea `ref` prop type only
- tests: `test/core/manager-completions-270.test.ts` (two temporary roots), `test/renderer/reply-tokens-270.test.ts`

## Sibling impact
- It touches `shared/ipc.ts`, `preload` and `main/ipc.ts`, as does the approval-menus task, so this task merges after it and rebases. No plugin files change.

## Questions
- Is `@name` acceptable for agents until it is checked by hand at acceptance, or should agents insert as `@agent-<name>`?

## Verified
Uncommitted on task-270 (base 8a726670). Run: `just typecheck`, lint and Prettier check, and the affected unit tests (the two new files plus about 13 affected ones), all passing. Full verification left to the landing.
