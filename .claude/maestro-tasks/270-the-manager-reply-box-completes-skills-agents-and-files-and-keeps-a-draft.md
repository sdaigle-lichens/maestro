# The manager reply box completes skills, agents and files and keeps a draft

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Precondition, done by the user on the host before this task is spawned and recorded in this file by the manager: Claude Code still acts on `/skill` and `@file` when the text arrives through `herdr agent prompt` (it may arrive as a paste). If it does not, the task is not spawned. Then, easy wins only: typing `/` lists the manager's project's skills and commands; `@` lists that project's agents and the files git tracks there; picking inserts the token. `/skill`, `@agent` and `@file` tokens show in colour in a preview line under the box. Dropping a file inserts it as `@path` (relative to the manager's project, absolute when outside it). Enter sends, Shift+Enter adds a line, and an unsent draft is kept per manager while the app is open. Data sources: the readers the /skills and /agents pages use, run for the manager's project folder rather than the open project (assumed, unverified, that they accept any project root: name the functions, and add a root parameter and IPC if they do not); files from git's tracked-file list in that folder. Out of scope: chips inside the text field, image or clipboard attachments (herdr sends text only), checking that a referenced file exists.

## Acceptance criteria

- [x] The precondition's result is recorded in this task before it is spawned.
  Manager direction (review m004): an agent inserts as `@agent-<name>`, the form Claude Code's own `@` typeahead uses; checked by hand at acceptance.
  Result (2026-12-18, Claude Code v2.1.352, herdr 0.9.5, scratch session): `herdr agent prompt <pane> "/probe-echo"` ran the project skill (it replied as the skill says); `herdr agent prompt <pane> "@note.txt what is the secret word? ..."` attached the file (shown as "Read note.txt", no tool call) and the answer came from it. `@agent` was not checked.
- [ ] `/` and `@` show the manager's project's own skills, agents and files, not the open project's (test with two project roots).
- [ ] A dropped file becomes an `@path` token; Enter sends, Shift+Enter adds a line, and a draft survives switching between managers.
- [ ] Tests follow the epic's **Testing depth** decision: unit tests for the completion reader (two temporary project roots) and token insertion, no end-to-end, Electron or live herdr test, no complex new setup, and only seconds added to `just test` where possible. File drop and keyboard behaviour are checked by hand at acceptance.

## Touched surfaces

- renderer manager page reply box component
- a completion-list reader in core (skills, agents, git-tracked files for a given root)
- src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts
- parallel OK with the approval-menus task, merge order the approval-menus task then this task, which rebases

## Blocked by

- `268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md`
