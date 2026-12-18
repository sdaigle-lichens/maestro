# 270 commit request

Task: 270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md. Branch: task-270. Current HEAD: 8a726670a991bef78943eddc4c06a327cab1e178 (base). The work is not committed yet.

## Changed
- core: `manager-completions.ts` (new: readCompletions, loadManagerCompletions, readCommandsFromDir), `discovery.ts` (listTrackedFiles), `contracts.ts`, `manager-page.ts` (exports resolveManagerKey)
- IPC: `shared/ipc.ts`, `preload/index.ts` (managers.completions, shell.pathForFile), `main/ipc.ts`, `main/managers-rail.ts`
- renderer: `components/manager-reply-box.tsx`, `routes/manager.$key.tsx`, and the new `utils/reply-tokens.ts` and `utils/reply-box.ts`
- `packages/ui/src/field.tsx`: the Textarea ref prop type only
- tests: `manager-completions-270`, `reply-tokens-270`, `reply-box-270`
- docs: the `managers-rail` and `electron-shell-invariants` skills under apps/maestro/.claude/skills, and `scribe-output/electron-shell-invariants.ast.json`. These are `.claude/skills/**` files, so the merge needs a host-run-change answer.

## Did
- @backend: the completion reader for a given root, the managers:completions IPC resolved from the manager key, and the token helpers. Then, on the manager's direction, agents insert as `@agent-<name>`, and a quoted `@"..."` token is always a file (@test's fix).
- @frontend: `/` and `@` completion lists, the coloured preview line, file drop to `@path`, Enter sends and Shift+Enter adds a line, and the draft kept per manager.
- @test: two rounds. It found one defect (a quoted agent token was coloured as an agent), which is fixed and re-tested.
- @reviewer: SUCCESS, with 4 warnings, none blocking: a duplicated unknown-key message string; `@.` shown as plain text in the preview; the brief's outdated `@name` line; and the 269 reply-box text, which is handled in the merge turn.
- @scribe: updated the two skills above.

## Deviations from the ticket
- No root parameter was needed: discoverSkills and discoverAgents already take any root.
- Commands are listed under `/` too (project and user `.claude/commands`). Plugin commands are not.
- The file list is capped at 20,000.
- Agents insert as `@agent-<name>`, per the manager's direction.

## Verified
On the uncommitted tree at base 8a726670a991bef78943eddc4c06a327cab1e178: `just typecheck`, `just lint` and `just check` pass, and the six affected unit test files give 141 passed, 5 skipped. Full verification left to the landing (the `tested` run in the merge turn). File drop, the keys, and `@agent-<name>` through herdr are checked by hand at acceptance.

## Proposed commit message
```
feat(maestro): manager reply box completes skills, agents and files and keeps a draft (270)

- managers:completions IPC: skills, commands, agents (@agent-<name>) and
  git-tracked files for the manager's own project root
- reply box: / and @ completion, coloured token preview, file drop as @path,
  Enter sends / Shift+Enter newline, per-manager in-memory draft
- shell.pathForFile in the preload (webUtils.getPathForFile)
- unit tests over two temporary project roots and the token helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
