# update-concept-skills (unattended)

- started by: the code-graph Stop/SubagentStop hook
- finished: 2026-11-27T21:17:10.651Z
- concepts behind HEAD: maestro-architecture, plugin-libs-parity
- model: the claude CLI's default model (set CODE_GRAPH_UPDATE_MODEL to choose one, e.g. haiku)
- permissions: dontAsk; file edits only under scribe-output/update-staging/ and scribe.config.json; git diff|log|show only through code-graph git, which refuses --output
- trigger: CODE_GRAPH_AUTO_UPDATE=0 turns the trigger off; until then, a stop with a concept behind HEAD may start a token-spending run (at most one per interval)
- claude exit: not started (every concept was stamped without a session)
- result: complete
- changes are left uncommitted: review with git diff

## Installed by the runner

- status: complete; the repo-level record was advanced

## Stamped without a session

The SKILL.md moved with the code in every commit below.
- maestro-architecture: 1 commit(s) touched its files and its SKILL.md
  - 27973d9 fix(worker): task 186 - container worktree and read block
- plugin-libs-parity: 1 commit(s) touched its files and its SKILL.md
  - 27973d9 fix(worker): task 186 - container worktree and read block

