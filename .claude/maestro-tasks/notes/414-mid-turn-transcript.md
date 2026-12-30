# 414: how a message sent mid-turn is recorded in a session transcript

Written by @backend for task 414 (2026-12-27). Later steps and the done report cite this file.

See `notes/441-human-mid-turn-message.md`: a live-host sample (2026-12-29) of a human message absorbed mid-turn. It settles the first point under "Still unverified".

## Answer

| Case | What the `.jsonl` holds | What `getSessionMessages` (through `readStoredMessages` in `agent-sdk.ts`, then `managers.ts`) returns |
| --- | --- | --- |
| Typed while the agent works, still queued | a `{"type":"queue-operation","operation":"enqueue","content":"<text>", "timestamp", "sessionId"}` line | **nothing**: the line has no `uuid` and its type is not read |
| Absorbed during the turn (the model reads it between tool calls) | `queue-operation` `remove` with `"reason":"absorbed_mid_turn"` and a `commandUuid`, then an `{"type":"attachment","attachment":{"type":"queued_command","commandMode":"prompt","prompt":<string or blocks>,"origin":{"kind":"human"}}}` entry in the parentUuid chain | **nothing, ever**: the attachment is in the chain but the reader keeps only `user` and `assistant` (and `system` with `includeSystemMessages`) |
| Still queued when the turn ends | `queue-operation` `dequeue`, then the text is submitted as the next prompt | expected: an ordinary `user` message whose content is the text, so `isUserReply` is true and it shows as a `user` row. **Unverified** (see below) |

So the conversation row for a message sent while the manager works cannot always come from the transcript:
the app keeps its own waiting row (the text it just sent) and replaces it with the transcript's `user` row only
when one appears. When the manager absorbed the message mid-turn, no such row ever appears through the reader,
and the app cannot show that the manager read it.

## How it was checked

1. **SDK source** (`@anthropic-ai/claude-agent-sdk` 0.3.241, `sdk.mjs`, the version this repo pins):
   - the transcript parser (`HMe`/`RW` in the minified bundle) keeps only lines whose `type` is `user`,
     `assistant`, `progress`, `system` or `attachment` AND that carry a string `uuid`: a `queue-operation`
     line is dropped at parse time;
   - the chain builder (`BMe`) walks the newest leaf back through `parentUuid`, attachments included;
   - the final filter (`WMe`) returns `user` and `assistant` entries (and `system` when
     `includeSystemMessages`), never `attachment`, and drops `isMeta`, `isSidechain` and `teamName` ones;
   - `GetSessionMessagesOptions` (`sdk.d.ts`) has `dir`, `limit`, `offset`, `includeSystemMessages` and an
     alpha `sessionStore`: no option returns attachments.
2. **Claude Code binary** (`@anthropic-ai/claude-agent-sdk-linux-arm64` 0.3.241, the bundled `claude`): a mid-turn
   prompt is folded in as an attachment of type `queued_command` with `commandMode: "prompt"`, `prompt` and
   `origin` (`kind: "human"` for a typed prompt); `attachment.type === "queued_command"` with `origin.kind ===
   "human"` is what the CLI itself counts as a human turn (`qHd`), and a debug line warns when consumed queued
   commands were not turned into such attachments (they are then left queued, not dropped).
3. **A real transcript on disk**: the only transcripts in this worker container are its own session's
   (`~/.claude/projects/-Users-samuel-d-Documents-gits-maestro-task-414/<session>.jsonl`). There, harness events
   that arrived while the agent worked show the same queue: `queue-operation` `enqueue` → `remove`
   (`reason: "absorbed_mid_turn"`, `commandUuid`) → an `attachment` entry (type `poll_events` for those events),
   or `enqueue` → `dequeue` when they arrived between turns. That shows the queue and absorption lines, but for
   harness events, not a human-typed prompt.

No live `claude` was started (`.claude/rules/probes-use-throwaway-home.md`), and herdr is not available in the
worker container.

## Still unverified

- Settled by `notes/441-human-mid-turn-message.md` (a recorded sample): a human-typed prompt absorbed mid-turn is a `queued_command` attachment with `origin.kind` `human` and `humanTurn` `true`.
- That a message still queued at turn end is written as an ordinary `user` message with the text exactly as typed
  (herdr's `agent prompt` pastes it and presses Enter; a multi-line text may be stored differently).
- That `herdr agent prompt` submits to a working agent (herdr's help text says so; not observed here).
- Hand check for the host: send a message from the app during a live manager's turn and confirm it reaches the
  manager once, and look at the `.jsonl` for which of the two shapes it took.

## What the app does with it (task 414)

- The reply box sends while the manager works; `replyToManager` returns `sentAt` and the state at send time.
- Transcript `user` rows carry `at` (the SDK's `timestamp`) so the page can match its waiting row: a `user`
  row with the same trimmed text and `at` not before `sentAt` replaces it (one row per send, never two).
- An absorbed message gets that row from the session's transcript file (task 441, `core/manager-absorbed.ts`), so the
  waiting row is replaced. Not so for one absorbed in a compaction's preserved segment: that one keeps its waiting row
  while the page is open, and the app never says it was read.
