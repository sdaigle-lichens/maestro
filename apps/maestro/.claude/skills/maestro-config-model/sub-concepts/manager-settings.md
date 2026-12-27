# Manager settings

The `maestro.json` fields that change how an epic manager behaves. All optional. Each is written by its
slice (IPC pair `data:<slice>` / `project:<slice>:set`, a card on `/maestro`), read only by its `resolve*`
function in `src/core/config.ts`, and its default is stored by deleting the key. The approval switches
(`manager_approval`, `approvals_in_manager`) are in [worker-settings](worker-settings.md).

| Field | Slice | Meaning |
| --- | --- | --- |
| `open_closed_managers?` | `open-closed-managers` | `ask` (default), `auto` or `never` (`245`): what the sender of a `--needs-reply` note does when the receiving epic's manager is not live. Reader `resolveOpenClosedManagers`; `resolveOpenClosedManagerPolicy` combines it with the always-list into `ask`, `open` or `never` (`openPolicyFor`, `epics.ts`). |
| `open_closed_managers_always?` | `open-closed-managers` | Epic slugs whose closed manager such a note opens without asking, unless the mode is `never`. Trimmed, de-duplicated. Reader `resolveOpenClosedManagersAlways`. Second writer: `maestro-epic.cjs open-always` through `addOpenClosedManagerAlways`, which writes only this key. |
| `auto_spawn_workers?` | `manager-spawn` | `true` only (`251`); anything else means the manager asks before spawning. On: it starts every `[spawn]` task without asking, on open or resume and when a finished task frees a slot, in merge-plan order. Reader `resolveAutoSpawnWorkers`. |
| `max_parallel_workers?` | `manager-spawn` | Whole number of at least 1; anything else means 5 (`251`). The cap `maestro-epic.cjs ready` uses without `--cap`, which still wins. Reader `resolveMaxParallelWorkers`. |
| `manager_channels?` | `manager-channels` | `true` only (`249`); see below. Reader `resolveManagerChannels`. |
| `manager_plain_questions?` | `manager-plain-questions` | `true` only (`266`); see below. Reader `resolveManagerPlainQuestions`. |

## `manager_channels`

On: every manager launch Maestro makes (`open-manager`) appends
`--dangerously-load-development-channels plugin:maestro@<marketplace>` as its last argument, the marketplace
read from the install and never guessed. The Epics tab offers the terminal start command with that flag
(`236`: `EpicOverview.channelCommand`, or `channelWarning` when the marketplace is unknown; `epic-overview.ts`
reads the main checkout's setting).

Whether the org policy blocks channels is not in `maestro.json`, because it follows the user's login, not the
repo. It is `.claude/maestro_channels_blocked.json` (`{blocked, reported_at, epic, by}`, gitignored, main
checkout), written only by `maestro-epic.cjs channel-blocked` (`--clear` removes it), never by hand.

## `manager_plain_questions`

On: the manager asks every question as plain marked text (first line `MANAGER_QUESTION_MARKER`, then the
question, numbered options, an invitation to answer with a number or in the user's own words). The PreToolUse hook
`maestro-manager-question-gate` refuses its AskUserQuestion, in any skill it runs.

- The hook matches the session id against an epic's `manager.session_id` (`epicOfManagerSession`), so a
  renamed session is covered. It fails open.
- Only a question carrying the approval-escalation marker (`isEscalationQuestion`, the human-review gate's own
  recognition) stays a menu. An unmarked commit or merge question is refused like any other.
