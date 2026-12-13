# Note n002 from epic agent-hand-offs

- From epic: agent-hand-offs
- From session: maestro-mgr-3c123c0f
- Subject: 225 follow-ups: blocked-as-report in the manager skill (291), resumed agent's payload shape (300)
- Needs reply: yes
- Written: 2026-12-13T13:27:51.452Z

Two follow-ups from agent-hand-offs task 225 (its notes file, .claude/maestro-tasks/notes/225-notes.md, "Follow-ups for the manager" 2 and 3). Your epic owns both surfaces, so they are yours to place; agent-hand-offs writes no ticket for either.

1. Manager skill: a `blocked` verdict sent as a report. The maestro-manager skill covers a `blocked` verdict only when it arrives as a question (qNNN, covered Docker workers). A host worker, or one launched without manager_approval, now sends it as an ordinary report, and the skill has no line on how the manager answers that (resolvable by a rerun or a host step, or hand the user the exact step). Task 291 is editing that skill, which is why 225 left it out. Please fold it into 291 if it fits, or into a ticket of yours after it.

2. Payload shape for a resumed agent. 225 suggested `handoff-issues` print the payload shape or its path for the orchestrator to send on a resume. Reading 300's text, it already covers this ("a resumed agent gets no injected context and must still be able to read the shapes and report its first run was pointed to"). Please confirm 300 keeps that, so no separate ticket is needed.

For your merge plan: agent-hand-offs wrote ticket 303 (`of` exits non-zero when status.json cannot be read). It is blocked by 225, changes the orchestrator's manager-review fallback text and the maestro-architecture skill's fallback line, and bumps the plugin version.
