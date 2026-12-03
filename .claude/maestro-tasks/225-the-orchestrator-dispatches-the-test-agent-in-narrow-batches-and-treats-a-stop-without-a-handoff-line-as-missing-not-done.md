# The orchestrator dispatches the test agent in narrow batches and treats a stop without a HANDOFF line as missing, not done

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Seen live in the task 214 Docker worker post-mortem (2026-12-03): the test agent ran out of room and stopped without a HANDOFF line several times, and 621 of that session's 855 tool calls were the test agent's. Change the orchestrator's Step 3 guidance (the published orchestrator template and the rendered STEPS region of the project's orchestrator skill) so that: (1) the test agent is dispatched in narrower batches, one target (one test file or one concern) per dispatch, rather than one dispatch for a whole task's test work; (2) a subagent that stops without a HANDOFF line, including an interim stop, is settled as a missing HANDOFF: the orchestrator resumes it with the remaining work or splits the remaining batch across fresh dispatches, and never treats the step as done or moves on. Keep it guidance text with no new mechanism, unless the check below shows the existing missing-HANDOFF handling cannot resume a stopped test agent; in that case name the cause and the smallest fix in the task notes and apply it. Check first, and mark each as assumed until confirmed: where Step 3 guidance lives (assumed: the orchestrator template in apps/maestro/src/core and its rendered copy, with pnpm refresh:runtime re-syncing the STEPS region, since maestro-render-orchestrator.cjs alone does not); whether guidance for batching or for a missing HANDOFF already exists (task 203 flags a final step that ended with no handoff: extend that wording, do not duplicate it); and that task 224 (post-mortem skill text only) does not cover this. Includes the template and rendered-guidance edit, a patch version bump of the plugin, regenerated libs, refresh:runtime mirrors, the parity test, and any test that pins the guidance text. No messages in source code change unless the existing missing-HANDOFF message is reworded, in which case include it.

## Acceptance criteria

- [ ] The orchestrator's Step 3 guidance tells the orchestrator to dispatch the test agent one target (one test file or one concern) per dispatch, and says why (a large batch can exhaust the agent before it ends with a HANDOFF line)
- [ ] The guidance says a subagent that stops without a HANDOFF line, including an interim stop, settles as a missing HANDOFF: the orchestrator resumes it with the remaining work or splits the batch, and does not treat the step as done
- [ ] The new text extends what task 203 already says about a final step with no handoff instead of repeating it; the check of where the guidance lives and what already exists is recorded in the task notes
- [ ] If the existing missing-HANDOFF handling cannot resume a stopped test agent, the cause and the smallest fix are named in the task notes and applied; otherwise nothing but guidance text is added
- [ ] The plugin version gets a patch bump, libs are regenerated, pnpm refresh:runtime mirrors are current (including the rendered STEPS region), the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/render.ts or the orchestrator template it renders (Step 3 guidance), and the rendered .claude/skills/maestro/SKILL.md STEPS region
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared)
- tests under apps/maestro/test that pin the orchestrator guidance text, if any
- Overlap with tasks 218, 221, 222, 223 and 224 on the plugin version and generated libs: parallel OK, whoever merges second rebases, rebuilds the libs and takes the next patch version

## Blocked by

None — can start immediately
