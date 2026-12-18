# Task 357: @backend hand-back has no route (the p035 bug itself)

@backend finished its round with verdict SUCCESS and a report whose last line is `HANDOFF: success`. The report reached me through a task-notification, so the runtime read the label as `success</result>`. That is exactly the bug this task fixes, and the installed runtime does not have the fix yet. handoff-issues flags it as NO ROUTE in workflow "Backend". No condition edge fits.

What I need decided: may I route it as `success`, the Backend success path's next step (manager review, whose brief I'd write next)?

If unanswered, I would assume: route on `success`, run the manager review stop, and tell the user in one line that the label was read with the notification's closing tag stuck to it.

Options:
- Route as success → manager review: the agent's own verdict is SUCCESS, and the stuck tag is a wrapper artefact.
- Stop the task: nothing proceeds until the user decides; no benefit, since the label is unambiguous.
