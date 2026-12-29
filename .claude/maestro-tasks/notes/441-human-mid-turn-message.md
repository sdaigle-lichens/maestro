# 441: a message the user sent mid-turn, as recorded on a live host

Observed 2026-12-29 in a real manager session (Claude Code 2.1.358). Text and ids replaced; every other field below is
as recorded (cwd, version, branch and session fields left out). Settles the "Still unverified" first point of
`414-mid-turn-transcript.md`: the shape read from the CLI's code is the shape on disk.

Not known: whether this message was typed in the app (through herdr) or in the terminal. One sample only.

Lines in file order:

```json
{"type":"user","uuid":"id1","parentUuid":"id0","timestamp":"2026-12-29T18:32:16.882Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"tool1","content":"..."}]}}
{"type":"queue-operation","operation":"remove","timestamp":"2026-12-29T18:32:16.886Z","content":"<text>","reason":"absorbed_mid_turn","commandUuid":"id2","deliveryId":"id3"}
{"type":"attachment","uuid":"id4","parentUuid":"id1","isSidechain":false,"timestamp":"2026-12-29T18:31:45.102Z","attachment":{"type":"queued_command","prompt":"<text>","source_uuid":"id2","delivery_id":"id3","commandMode":"prompt","origin":{"kind":"human"},"timestamp":"2026-12-29T18:31:45.102Z","humanTurn":true},"rendered":[{"content":"<system-reminder>...<text>...</system-reminder>"}],"renderedRole":"system"}
{"type":"attachment","uuid":"id5","parentUuid":"id4","isSidechain":false,"timestamp":"2026-12-29T18:32:16.886Z","attachment":{"type":"silent_turn_reminder","text":"..."}}
{"type":"assistant","uuid":"id6","parentUuid":"id5","isSidechain":false,"timestamp":"2026-12-29T18:32:19.237Z","message":{"role":"assistant","content":[{"type":"text","text":"..."}]}}
```

- The attachment's `timestamp` is when the message was queued (31 s before it was read here), so it is earlier than the
  entry before it. The place in the conversation comes from the chain (`parentUuid`), not from the time.
- Queued attachments that are not the user's, recorded in `436-samples.json`: `origin.kind` `channel` (a doorbell event,
  with `isMeta: true`) and `peer` (another session's or an agent's message). They have no `humanTurn` there.
