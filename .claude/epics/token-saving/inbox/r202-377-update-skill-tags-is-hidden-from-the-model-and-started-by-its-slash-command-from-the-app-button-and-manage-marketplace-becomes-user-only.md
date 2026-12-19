# Report r202: 377-update-skill-tags-is-hidden-from-the-model-and-started-by-its-slash-command-from-the-app-button-and-manage-marketplace-becomes-user-only.md

- Task: 377-update-skill-tags-is-hidden-from-the-model-and-started-by-its-slash-command-from-the-app-button-and-manage-marketplace-becomes-user-only.md
- Written: 2026-12-19T18:19:33.297Z
- From session: token-saving-377

# 377 done report

**Outcome:** done. update-skill-tags and manage-marketplace carry `disable-model-invocation: true`; the "Update skill tags" button now sends `/maestro:update-skill-tags` as a real user turn with the seed as its arguments (pane flow changed from a seed with no turn to a sent turn). create-plugin, create-marketplace, their prose prompts and create-preview.test.ts unchanged.

**Commit:** a7b3a735e1c3cba6b75d41189eb9ecf01455da39 on task-377 (base 651b0bf1).

**Probe (precondition, acceptance criterion 1): PASS.** Throwaway HOME under /tmp/claude-501/probe-377, pane SDK options (settingSources [], PANE_SKILLS allowlist, plugin by path): with disable-model-invocation: true the CLI expanded `/maestro:update-skill-tags` into the skill body (then "Not logged in", expected with no login); a made-up `/maestro:no-such-skill` stayed raw text; the model's skill listing against the final plugin omits both skills. Seed-without-turn followed by the command lost the command turn, hence the context travels as ARGUMENTS in one turn. Not covered: a model actually answering (needs one click on the button in the logged-in app).

**Run on it:** just typecheck ok; 9 affected vitest files 212 passed / 5 skipped (incl. 2 new files: update-skill-tags-command 17, update-skill-tags-pane 3); parity.test.ts 44 passed; Prettier and ESLint clean. Reviewer PASS. full verification left to the landing.

**Version rule for the merge turn:** every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json version, patch; branch has 0.16.135 (from 0.16.134 at base) — re-apply as next patch over the default branch's version if it moved.

**Findings / warnings (non-blocking):** renderer busy-on-sent and handoffToSession's `sent` flag are pinned only by source-text checks in isolation.test.ts. Touched beyond the named files: contracts.ts (`sent`), renderer session-context.tsx, a comment in skills.tsx. No refresh:runtime needed (no lib or .claude/scripts change).

**Post-mortem:** clean session, nothing recorded.

**Suggested ticket changes:** none.
