# Approval menu screens, recorded for 445

Two real approval menus of a manager, recorded 2026-12-29 (Claude Code 2.1.358, herdr 0.9.5) with `herdr agent read`.
Redacted: the session name's id is zeros (same width); conversation lines that are not needed are left out and
marked. Everything else is as herdr returned it: widths, wraps, numbering, cursor, labels, rules.

## Findings

- Status: herdr never said `blocked` in any reading taken while a menu was open. Recording 1: `done` just after it
  opened (one reading). Recording 2: `idle` for the whole time, one reading a second (below). `loadManagerPage` reads
  the screen, and `answerManagerMenu` presses keys, only on `blocked`: no buttons, whatever is on the screen.
- List above: recording 2 has two `1.` lines (the manager's own question and the menu). `menuOptions` wants one.
- Recording 1 has only the menu's own numbered lines, so there the status alone stops the buttons.
- After the footer comes a rule line with the session name, not only blank lines.
- The question's lines start with a bar (`│`); the block opens with a rule, then `Ask · <header>`.
- Both causes come from these recordings and a reading of the code. Whether the app showed buttons on these two menus
  was not observed; the user reported them missing on an earlier one.

## Status while the menu of recording 2 was open

`menu` or `no-menu` is what the recorder saw on the screen, then herdr's `agent_status`.

- 14:58:45 to 14:58:49: no-menu, working (5 readings)
- 14:58:50 to 15:02:00: menu, idle (179 readings)
- 15:02:01 to 15:02:01: no-menu, working (1 readings)

## Recording 2 (merge stop), lines 1 to 9: the manager's own question

```text

⏺ [maestro-question]
  When you approved 441's commit just now, did the app show the Approve and Reject buttons? If you don't tell me, I'll assume it didn't.

  1. No, they were missing
  2. Yes, they were there
  3. I didn't look

  Answer with a number or in your own words.
```

Lines 10 to 66 left out: prose, tool calls and notices, with no numbered option line and no cursor mark.

## Recording 2, lines 67 to 80 (end of the screen): the menu block

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  Ask · 441 merge

  │ [approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:merge] Approve the "merge" stop of
  │ 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit c346b18cb6e432106c0d8c1d014ec449109aacf4? It needs you because the
  │ branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).
  ❯ 1. Approve
       I merge task-441 into local main. Nothing is pushed, and its worker is kept for your metrics.
    2. Reject
       Nothing is merged. Give your reason in the free-text option and I pass it to the worker.
    3. Type something else

  ↑/↓ to navigate · enter to select · esc to cancel
──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── maestro-mgr-00000000 ─
```

## Recording 1 (commit stop), end of the screen: the menu block

```text
───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  Ask · 441 commit

  │ [approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:commit] Approve the "commit" stop of
  │ 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit 6783e9669f4891be9a1c8270b195aa0ea52aa695? It needs you because the
  │ branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).
  ❯ 1. Approve
       The worker commits on its own branch, task-441. Nothing is merged or pushed.
    2. Reject
       Nothing is committed. Give your reason in the free-text option and I pass it to the worker.
    3. Type something else

  ↑/↓ to navigate · enter to select · esc to cancel
──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── maestro-mgr-00000000 ─
```

## The pending question of recording 2

The `AskUserQuestion` input as the manager sent it: copied from the call, not read back from the transcript file. Not
checked: when that entry reaches the transcript file. The manager had no other call without a result (the recorder ran
as a background command, whose call had already returned).

```json
{
  "questions": [
    {
      "question": "[approval-escalation:441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md:merge] Approve the \"merge\" stop of 441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md at commit c346b18cb6e432106c0d8c1d014ec449109aacf4? It needs you because the branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source).",
      "header": "441 merge",
      "multiSelect": false,
      "options": [
        {
          "label": "Approve",
          "description": "I merge task-441 into local main. Nothing is pushed, and its worker is kept for your metrics."
        },
        {
          "label": "Reject",
          "description": "Nothing is merged. Give your reason in the free-text option and I pass it to the worker."
        }
      ]
    }
  ]
}
```
