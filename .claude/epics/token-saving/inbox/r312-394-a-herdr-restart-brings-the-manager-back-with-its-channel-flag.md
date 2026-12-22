# Report r312: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md

- Task: 394-a-herdr-restart-brings-the-manager-back-with-its-channel-flag.md
- Written: 2026-12-22T20:24:05.874Z
- From session: token-saving-394

Task 394 (row G built), commit c44418059d27ee0e8f88198b5afd1b86ec9e5a07 on task-394.

Outcome: with manager_channels on, a recorded manager in a herdr pane gives herdr its full resume command (claude --resume <id> --dangerously-load-development-channels plugin:maestro@<mp>) via two report-agent calls (--state unknown, then with the command), retried at later prompts, max 5 per start, in a detached child. Channels off, non-manager, outside a pane, Docker worker, no herdr or unknown marketplace: nothing sent.

Run on c44418059d: just typecheck ok; 12 affected test files 306/306 (parity 44/44 after the host refresh); new test file 19/19; prettier and lint clean; @reviewer SUCCESS. Full verification left to the landing.

Findings:
- Probe runs 1-4 under a throwaway HOME and its own herdr server: report-agent then the hook is kept and run on restore with the flag; hook-first then report with the command is refused unless --state unknown is sent first; release drops it; status tracking still works (run 4: K-hold=accepted, K-detection=WORKS).
- .git/config.lock (from code, not checked on a host): yes, the fallback watch still leaves it; after 388 it blocks only a worktree step recording an upstream, plus merge and mark-merged. Linux host checks are in the follow-up ticket text (notes/394-herdr-restart-channel-flag.md, worktree only, uncommitted).
- Not proven: the live restore of a real manager. The user's check is pending; Claude still shows the development-channels confirmation after a restore.
- Known limit: a stored command outlives its manager (no release on exit).

Not committed: .claude/maestro.json (runtimeVersion side effect of the refresh), notes/394-* files, and 4 git-ignored probe logs in the worktree (proposed: waive at merge; the user decides).
Version rule: patch bump of plugins/maestro/.claude-plugin/plugin.json, applied by the host in the merge turn.
Post-mortem: p126, p127, p128, p129.
Suggested follow-ups: config.lock Linux host checks; options 3 and 4 in the note.
