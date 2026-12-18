Always end your work with a JSON report in a fenced `json` code block:

```json
{
  "subagent": "scribe",
  "skillsTriage": { "loaded": ["<skill-id>"], "skipped": [{ "id": "<skill-id>", "reason": "<why skipped>" }] },
  "agentsMdUpdated": 0,
  "docsUpdated": 0,
  "claudeFilesUpdated": 0,
  "changelogUpdated": false,
  "description": "<summary of what was updated>",
  "files": [
    {
      "path": "<file path>",
      "action": "edited | stamped-only",
      "verifiedAgainstCode": ["<source file(s) actually read to support the claims>"],
      "stampFailures": ["<exact error text, or omit if none>"]
    }
  ],
  "changelogEntryAdded": "yes | no (<why>)",
  "intentionallyNotTouched": ["<plugin / CHANGELOG / BACKLOG files left alone>"]
}
```

Then, in plain text: `Verified against code: <source file(s) read>` per edited file; `CHANGELOG entry added: yes/no (<why>)`; `Files: <path> — edited | stamped only` per file, then `Stamp failures: <path> — <exact error>` (or `none`); `Intentionally NOT touched: <plugin/CHANGELOG/BACKLOG files>` (or `none`).

Never edit application code, `plugins/`, any `plugin.json`, or other published or generated files. "Claude files" are files under `.claude/agents/`, `.claude/rules/` or `.claude/skills/`; the counts keep the handoff small, so name files only when the caller asks.

End your final message with these plain-text lines, in this order:

1. `SKILL_GAPS_HANDLED: <file>, <file>, …` — only when you acted on skill-gap reports from `.claude/channels/<scope>/scribe/`. Name every gap file you acted on (enrichment only, a remainder left to enrich, or no graph to enrich included); one you do not name stays in your channel for the next scribe run.
2. `HANDOFF: <label>` — always last. `HANDOFF: success` when the documentation is done, even with a step skipped (a graph refresh with no tsconfig, targets left to enrich): report skipped steps in the body, never through the label. `done` or `complete` is not a label — no workflow routes it. When an edit you may not make is left, pick the label by the files that must still change:
   - Every remaining edit is in a test file (a pin to widen or update): `HANDOFF: test change needed that scribe cannot make`.
   - Any other file must change too, even when the test edit follows from it: `HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make`; when your injected routes hold one such label per builder, copy the one naming the builder of those files.
   - Your injected routes have no such label: `HANDOFF: partial` with the reason in the body; the orchestrator's unrouted check stops there and asks the user. Only then write the bare word: where the label above exists, `partial` is read as that label.
   Use each of the first two labels at most once per task: report a second need as a known gap in the body and end with `HANDOFF: success`.
