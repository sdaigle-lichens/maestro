// `445`: the two real approval menus recorded in .claude/maestro-tasks/notes/approval-menu-screen.md (redacted
// there; the lines below are copied from it as they are: widths, wraps, numbering, cursor marks, labels, rules).
// Layout of Claude Code 2.1.358 with herdr 0.9.5. The keys were last checked on Claude Code 2.1.352 / herdr 0.9.5.
// Pure data: no herdr, no session. Used by manager-approval-445.test.ts (cases on the real layout).

/** The AskUserQuestion of recording 1 (the commit stop), as the manager sent it (its header is `441 commit`). */
export const REC_COMMIT_QUESTION = {
  question:
    '[approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:commit] Approve the "commit" stop of 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit 6783e9669f4891be9a1c8270b195aa0ea52aa695? It needs you because the branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).',
  header: "441 commit",
  multiSelect: false,
  options: [
    { label: "Approve", description: "The worker commits on its own branch, task-441. Nothing is merged or pushed." },
    {
      label: "Reject",
      description: "Nothing is committed. Give your reason in the free-text option and I pass it to the worker.",
    },
  ],
};

/** The AskUserQuestion of recording 2 (the merge stop), as the manager sent it (copied from the call). */
export const REC_MERGE_QUESTION = {
  question:
    '[approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:merge] Approve the "merge" stop of 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit c346b18cb6e432106c0d8c1d014ec449109aacf4? It needs you because the branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).',
  header: "441 merge",
  multiSelect: false,
  options: [
    {
      label: "Approve",
      description: "I merge task-441 into local main. Nothing is pushed, and its worker is kept for your metrics.",
    },
    {
      label: "Reject",
      description: "Nothing is merged. Give your reason in the free-text option and I pass it to the worker.",
    },
  ],
};

/** Recording 1, end of the screen: the menu block alone (status done just after it opened). */
export const REC_COMMIT_SCREEN = [
  "───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────",
  "  Ask · 441 commit",
  "",
  '  │ [approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:commit] Approve the "commit" stop of',
  "  │ 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit 6783e9669f4891be9a1c8270b195aa0ea52aa695? It needs you because the",
  "  │ branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).",
  "  ❯ 1. Approve",
  "       The worker commits on its own branch, task-441. Nothing is merged or pushed.",
  "    2. Reject",
  "       Nothing is committed. Give your reason in the free-text option and I pass it to the worker.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");

/** Recording 2, end of the screen: the menu block alone (status idle for the whole time). */
export const REC_MERGE_SCREEN = [
  "───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────",
  "  Ask · 441 merge",
  "",
  '  │ [approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:merge] Approve the "merge" stop of',
  "  │ 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit c346b18cb6e432106c0d8c1d014ec449109aacf4? It needs you because the",
  "  │ branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).",
  "  ❯ 1. Approve",
  "       I merge task-441 into local main. Nothing is pushed, and its worker is kept for your metrics.",
  "    2. Reject",
  "       Nothing is merged. Give your reason in the free-text option and I pass it to the worker.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");

/** Recording 2 as the recorder saw it from its first line: the manager's own numbered question above the menu
 *  (lines 1 to 9 of the recording; lines 10 to 66 are left out there, with no numbered option line and no cursor),
 *  then the menu block of lines 67 to 80. */
export const REC_MERGE_WITH_QUESTION_ABOVE = [
  "",
  "⏺ [maestro-question]",
  "  When you approved 441's commit just now, did the app show the Approve and Reject buttons? If you don't tell me, I'll assume it didn't.",
  "",
  "  1. No, they were missing",
  "  2. Yes, they were there",
  "  3. I didn't look",
  "",
  "  Answer with a number or in your own words.",
  "",
  "───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────",
  "  Ask · 441 merge",
  "",
  '  │ [approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:merge] Approve the "merge" stop of',
  "  │ 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit c346b18cb6e432106c0d8c1d014ec449109aacf4? It needs you because the",
  "  │ branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).",
  "  ❯ 1. Approve",
  "       I merge task-441 into local main. Nothing is pushed, and its worker is kept for your metrics.",
  "    2. Reject",
  "       Nothing is merged. Give your reason in the free-text option and I pass it to the worker.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");
