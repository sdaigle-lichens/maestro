# Hook reference

Registered in `plugins/maestro/hooks/hooks.json` (plugin copy) and in the project's own
`.claude/settings.json` (project copy).

| Event | Matcher | Script | Effect |
| --- | --- | --- | --- |
| `UserPromptExpansion` | `maestro` | `maestro-step0.js` | The orchestrator's Step 0, run by the harness instead of by the model. Fires when the user TYPES `/maestro`, before the expansion reaches the model. `continue` ⇒ no output at all (the case it exists for); `update` ⇒ the instruction on plain stdout, which this event adds to context; `install` ⇒ **exit 2, blocking the expansion**. The forked-agent check rides along and only ever speaks when something diverged. |
| `PreToolUse` | `Skill` | `maestro-step0.js` | The same check for the other entrance — the model invoking the maestro skill through the `Skill` tool, where no expansion happens. Identical answers, except that PreToolUse does **not** add plain stdout to context, so the instruction travels as `hookSpecificOutput.additionalContext`. No-op for every other skill. |
| `UserPromptExpansion` | `to-maestro-tasks` | `maestro-enable-task-routing.js` (`047`) | Fires when the user TYPES `/to-maestro-tasks`. Injects nothing — flips `maestro.json`'s `use_maestro_tasks` to `true` (a no-op if already `true`, or if the config is missing/corrupt). |
| `PreToolUse` | `Skill` | `maestro-enable-task-routing.js` (`047`) | The same check for the model invoking `to-maestro-tasks` through the `Skill` tool — shares this matcher's block with `maestro-step0.js`'s own `PreToolUse` entry, and arbitrates independently via its own `projectOwnsHook(__filename, ...)` call, so the two never interfere. No-op for every other skill, including `maestro` itself. |
| `UserPromptExpansion` | `maestro-post-mortem` | `maestro-post-mortem-context.js` | Fires when the user TYPES `/maestro-post-mortem`. Resolves the session's `active_task` and, if its file carries a `## Post-Mortem` section, prints it on plain stdout; also prints a tail of `.claude/postmortems.log` if present. No output at all when neither exists. |
| `PreToolUse` | `Skill` | `maestro-post-mortem-context.js` | The same check for the other entrance — the model invoking `maestro-post-mortem` through the `Skill` tool — shares this matcher's block with the two rows above, arbitrates independently via its own `projectOwnsHook(__filename, ...)` call, and travels as `hookSpecificOutput.additionalContext` instead of plain stdout. No-op for every other skill. |
| `UserPromptExpansion` | `^(maestro\|(maestro:)?maestro-manager)$` | `maestro-session-name.js` (`113`) | Records the session's name in `session.json` on the typed `/maestro` (`maestro-<id8>`) or `/maestro-manager` (`maestro-mgr-<id8>`) entrance; first entrance wins, a custom title is kept. A custom `session_title` that differs from the stored name replaces it; a title equal to the session's own generated name never does (`185`). The project is `sessionProjectDir` (`185`): the Maestro root at or above `cwd`, its main checkout, or `CLAUDE_PROJECT_DIR`, preferring the one already holding this session's record. Records only: this event cannot emit `sessionTitle`. ONE entry with a regex matcher because `hasHook` keys on event + script, so a second entry for the same script would never be installed. |
| `PreToolUse` | `Skill` | `maestro-session-name.js` (`113`) | The same record for the model invoking either skill; shares the `Skill` block. No-op for every other skill. |
| `UserPromptSubmit` | `` | `maestro-session-name.js` (`113`) | Emits `hookSpecificOutput.sessionTitle` (same effect as `/rename`) with the stored name, **once** (`session_name_applied`). Fires BEFORE the same prompt's `UserPromptExpansion`, so it also records a prompt starting `/maestro` or `/maestro-manager` itself; otherwise the first typed entrance would find nothing to apply. |
| `UserPromptSubmit` | `` | `maestro-next-action.js` (`348`) | After a workflow agent's report, judges it (the same judge as the SubagentStop hook), settles that agent run once in `settled_runs`, and prints one `NEXT` / `STOP` / `RUN` / `WAIT` / `ASK` line (or `NO PLAN:`) as context. Prints nothing for a prompt with no report, an agent with no type, or an agent outside the recorded workflow. A workflow agent with no planned step is settled (`401`): its route applies from the first unfinished step, and a target with no plan step is kept in `plan.off_plan_target`. The only hook besides `maestro-task-status.cjs next` that writes the plan. |
| `SessionStart` | `` | `maestro-session-name.js` (`113`) | Re-emits the stored name as `sessionTitle` on every `SessionStart`; with no `session.json` (swept by a non-resumable `SessionEnd`) re-derives it from a claim held by this session id, else an epic recording `maestro-mgr-<id8>` as manager or `maestro-<id8>` as worker. Only `SessionStart` and `UserPromptSubmit` outputs accept `sessionTitle`. Silent no-op without `maestro.json` or a valid session id. Logic: `core/session-name.ts`, shipped in `lib/maestro-session.cjs`. |
| `SessionStart` | `` | `maestro-session-heartbeat.js` (`141`) | Ensures the session dir, spawns a **detached** watcher of the `claude` process and returns at once. The watcher touches `heartbeat` in the session dir every 60 s, zeroes its mtime when `claude` exits, and stops when `heartbeat.pid` names a newer watcher or the dir is gone (never recreating it). Keeps a session waiting on the user live for task claims — see `task-queue` claims. Silent no-op without `maestro.json` or a valid session id. Logic: `core/session-heartbeat.ts`, shipped in `lib/maestro-session.cjs`; the macOS `ps` fallback stays in the script (core must not spawn). `290`: the plugin `.js` copy also prints one `systemMessage` when the running plugin's `plugin.json` version is older than `maestro.json` `runtimeVersion` (`pluginBehindWarning`); it warns only, and its limits are in `updating-maestro`. |
| `SubagentStart` | `.*` | `maestro-inject-agent-context.js` | **First run of this `agent_id`**: injects the matched instance's skills, `HANDOFF:` routing lines paired with the channel file to write the payload to, and the report format — all four blocks detailed in `handoff-contract.md`. **Resumed run of the same `agent_id` (`040`)**: skips all four, one reminder line instead — see `agent-resume.md`. **The REQUIRED-payload block (`087`, `payloadRequirement`) fires on every pass**: shapes on a first/cold run, channel file names only on a resume. Routes sharing one protocol print the shape once, under several `Route` heads (`336`). **A fourth, independent block (`036`)** delivers whatever is waiting in this agent's lane; a scribe also gets every stamped gap report, whatever its run, never retired here (`112`) — see `channels.md`. **On a resume (`088`) Claude Code drops all of this hook's `additionalContext`**, so the delivery block leaves the lane alone (no inline, no retire) and the payload goes by path in the orchestrator's `SendMessage` — see `agent-resume.md`. No-op when the agent maps to no instance, so a broad matcher safely covers custom agents too. **Size (`300`)**: every block is a tiered part and `fitContext` keeps the whole `additionalContext` at or under 8,500 characters — see "Starting-context budget" below. **Team-meeting participant**: the meeting notice replaces routing, protocols, report and delivery — see `team-meeting.md`. |
| `SubagentStart` | `.*` | `maestro-subagent-log.js` | Append a `kind:"dispatch"` entry to the resolving session's `log.jsonl`: the subagent's `agent_type`, `agent_id`, the full spawning message (`input`), and `offered_skills` (`{loaded, referenced}` — the skills `maestro-inject-agent-context.js` surfaces, resolved via the **shared** `resolveSearchList` + `collectAgentSkills` in `lib/maestro-session.cjs` so the logged set can't drift from the injected one). `/session-log` diffs `offered_skills` against the agent's reported `skillsTriage` to flag silently-dropped skills. Runs alongside `maestro-inject-agent-context.js`; order irrelevant. No-op when `maestro.json` is absent. |
| `SubagentStop` | `.*` | `maestro-subagent-log.js` | If the stop carries an `agent_type` (any typed subagent; one on no workflow, such as `maestro:plan-reviewer`, is logged and never judged): append a `kind:"handoff"` entry — parses the subagent's `HANDOFF:` label from `last_assistant_message` → `status` (`"success"` / `"condition"` / `"unknown"`), stores the full final message as `output`, correlated to the dispatch entry by `agent_id`. **Also (`036`)**: mints/reads `run_id` (`ensureSessionRunId`) and calls `writeStamp(cwd, bareAgentName(agentType), runId)` — see `channels.md`. **Hand-back recovery (`078`, `087`)**: when the final message has no `HANDOFF:` line (an agent that hands back through a `SubagentHandback` or `SendMessage` tool call — `SubagentHandback` is how current Claude Code ends every subagent, and then `last_assistant_message` is absent), the hook reads the agent's transcript and takes the last such call carrying one (`handbackHandoff` over `HANDBACK_TOOLS`, `core/handoff-label.ts`; `sendMessageHandoff` is a kept alias) instead of recording `unknown`; `unknown` remains when neither has a label. **The read waits (`124`)**: `SubagentStop` fires before Claude Code has flushed the final hand-back `tool_use` line to the transcript, so the hook polls via `awaitHandback` (100 ms steps, 3 s cap, overridable by `MAESTRO_HANDBACK_WAIT_MS` in ms, unset = 3000, the test suite sets 0; early exit once a hand-back call is present from the CURRENT run only, i.e. after the last non-`tool_result` user entry, so a resumed agent's earlier call is never read, `151`) rather than reading once — see `handoff-contract.md`, including its known limits (an unflushed resume prompt, a late text-bearing user entry). **Verdict/HANDOFF check (`083`)**: for an agent that maps to a workflow instance, `checkHandoff` flags a missing HANDOFF line or a FAIL verdict ending `HANDOFF: success` — logged as `handoff_issue` on the entry, queued in `session.json` `handoff_issues` for `maestro-task-status.cjs handoff-issues`, and echoed as `systemMessage`; see `handoff-contract.md`. A non-blocking `near_miss` (`198`, a label that fits exactly one edge) is queued the same way, with the edge chosen; the write is not covered by a live run. **Missing payload (`087`)**: when that finds nothing, `checkPayload` flags a `HANDOFF:` route that expects a payload whose channel file was not written since the agent's first `dispatch` entry (`160`, so a payload written before a resume counts) — same three outlets, plus `files[]`. **Interim stop (`160`)**: a workflow stop whose final message has no `HANDOFF:` line and no real hand-back call in the run is logged `interim: true` with no issue and held in session.json `pending_interim`, judged later by `handoff-issues` (see `handoff-contract.md`). A resumed run with no file-writing tool call skips this check (`153`, see `handoff-contract.md`). **Resume retirement (`088`)**: when `session.json` `resume_deliveries` has this `agent_id`, retires those files and logs each as `channel_delivery` (`via:"resume"`) before the handoff entry — see `agent-resume.md`. **Path retirement (`300`)**: a same-run hand-off that went by path at this agent's start (`session.json` `path_deliveries[agent_id]`) is retired here and logged `channel_delivery` with `via:"path"`. **Gap acknowledgement (`112`)**: a scribe's `SKILL_GAPS_HANDLED:` line retires exactly the named scribe-lane gap reports (`acknowledgeGaps`), each logged as `channel_delivery` (`via:"ack"`) — see `channels.md`. If it has **no** `agent_type` (a subagent stop that isn't a workflow handoff): append a `kind:"transition"` entry instead, so a non-workflow boundary doesn't fall back to a misleading `unknown` handoff. **Team-meeting participant**: both entries carry `meeting: true`, and `SubagentStop` skips hand-back recovery and stamping. No-op when `maestro.json` is absent. |
| `PreToolUse` | `.*` | `maestro-session-log.js` | Append a tool-call line to the resolving session's `log.jsonl`. **Project root (`202`):** this hook and the other state writers (`maestro-session-heartbeat.js`, `maestro-enable-task-routing.js`, `maestro-subagent-log.js`, `maestro-validate-tasks.js`, both `maestro-session-cleanup` twins) resolve the project with `hookProjectDir` (`gate-project.ts`), never `<cwd>/.claude`, so a session started in a subfolder of the checkout or a task worktree writes to the right project. No-op when `maestro.json` is absent, and a **silent no-op** (exit 0) when no session id resolves — never a write to a shared path. |
| `PreToolUse` | `Write\|Edit\|MultiEdit\|NotebookEdit\|REPL` | `maestro-channel-write-guard.js` (`078`, `REPL` `187`) | Confines the **reviewer** and **refactor** agents' writes to their own session's scope, `<project>/.claude/channels/<scope>/`, with the project found from any folder in the checkout (`190`: `projectDir` is the lane base, see `channels.md`) (`144`: the hook resolves `channelScope` via `channelScopeOf`, never from tool input; another scope, the legacy unscoped root, a missing/invalid scope or a symlinked scope dir are all denied). Those two no longer carry `disallowedTools`; this hook is the only thing stopping them editing code through the file-write tools. **Known gap (`122`): Bash is not confined** — they have no `tools:` line so keep Bash, and a redirect or `tee` gets past this matcher; they don't normally write that way, and a post-mortem finding one doing so is the trigger for a stronger guard (no Bash check was added). Judges where the path REALLY lands: any `..` segment is refused, symlinks (ancestor, the file, or a dangling one) are resolved first, and it **fails closed** on an unparseable payload. Denies with a message naming the lane rule. **Attempt log (`202`):** every file-tool write into a `.claude/channels` path, allowed or denied, appends one JSON line (`ts`, `path`, `cwd`, `decision`, `reason` on a deny, `tool`, `agent`, `session`) to `<main checkout>/.claude/logs/channel-write-guard.jsonl` (gitignored, outlives the session, `core/channel-write-log.ts`); recording never changes the verdict and a failed write is ignored. **A team-meeting participant of any type** is confined to its own session's real `meeting/` directory instead, failing closed the same way — see `team-meeting.md`. **Worktree runs (`082`):** for every agent, including the main session, a session whose task runs in a worktree is denied any file-tool write that lands in the main checkout, except `.claude/maestro-tasks`, `.claude/channels` and `.claude/maestro_sessions` (`worktree-write-guard.ts`); it fails open on an unresolvable path and does not see Bash redirects. No-op for every other agent type (their permissions are unchanged). Logic is `checkChannelWrite`/`isChannelOnlyAgent`/`CHANNEL_ONLY_AGENTS` from `lib/maestro-session.cjs` (source `core/channel-write-guard.ts`; design rules: the `guard-design` skill). |
| `PreToolUse` | `Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|Monitor\|REPL` | `maestro-approval-guard.js` (`194`, `REPL` `187`) | Denies a session's touch of the approval records and the signing key under `~/.config/maestro/`. The key and the recorder are refused for every session; a record write, or an `approve`/`approval-escalate`/`send` command, is refused unless the session is the epic's manager. `200`: when `lib/maestro-epic.cjs` cannot load, a `git commit` or `git merge` through a shell tool is asked, never allowed. `228`: a Write/Edit is judged by target path only (file text is never scanned); a Bash/REPL call by what it runs, and a file it runs through an interpreter is read at that moment and judged alike (known limits: a command built from pieces, code a test runner runs without naming its file). `231`: the text-based verdicts (command, dynamic, recorder, and the REPL and script-content scanning) are OFF for a Bash/Monitor/REPL call when the guard SEES that the container's own protections hold: the approvals folder refuses a write (a write-access test, never a record write) AND the signing key cannot be read (`containerProtections`). No environment variable is trusted for this on its own: `approvalGuardHit` skips the text checks only when `MAESTRO_WORKER_RUNTIME` is `docker` AND `containerProtections` holds, so the flag can only keep them on, never turn them off. A missing folder, a writable one, a readable key or a failed check keeps the text checks on, and `237` makes the refusal name the failed check (`failed`: `approvals` or `key`; `textChecksNote` appends 'Why the text checks are on in this container' for Bash, Monitor and REPL in a container worker only). `237`: the launcher always mounts the approvals folder read-only in a Docker worker, so a missing folder no longer happens by configuration (it did when both approval settings were off, the most likely cause of the 233 refusal: most likely, not reproduced; a container from plugin 0.16.16 or older gives the same refusal). The path checks (the keys folder named, a write beside the approvals folder) stay on in every case. Why: a code-mode Docker worker writes files through a REPL snippet, so a test fixture that names manager-only commands was refused, while the mounts already enforce the protection. Host sessions keep every verdict. Code mode is offered to Docker workers only (`187`, why: `234` below); if it is ever offered to a host session, a REPL snippet that only writes a file must then be judged by its target path, like a Write. Also `231`: after an inline-code flag (`node -e`/`-p`, `python -c`, `ruby -e`, `php -r`) the following words are arguments to that code, never a script to read; the inline code is still judged. Finding (a): only `user` records are signed; a manager record is unsigned and in a container is protected by the read-only approvals mount, not by the key (a host worker never accepts one: manager approval applies to containerized workers only). The epic CLI's container refusal for its manager-only subcommands reads `MAESTRO_WORKER_RUNTIME`, so it is an environment-variable check; the recorded-manager session check behind it is what holds on the host. The CLI's manager-session check (a session with no stored name is refused too; only a call with no session id passes) is the stronger layer. Fails open for a script that is missing, unreadable, not a regular file, over 1 MB, or whose path contains `$`. Permission-level protection on the host, not isolation. Logic is `core/approval-guard.ts` and `core/shell-commands.ts`. Design rules and the bypass catalogue: the `guard-design` skill (`.claude/skills/guard-design/SKILL.md`). `257`: the file-reading rule also exempts `maestro-sandbox-allow.cjs` and `maestro-install.js` (shipped copy only: same real path and bytes, beside the guard or in the installed plugin's scripts folder; a lookalike is judged), so `/maestro-update`'s dry run and install run from an ordinary session. Never stands down, on the host or in a Docker worker (`406`). |
| `PreToolUse` | `Read\|Edit\|MultiEdit\|Write\|NotebookEdit\|Bash\|Monitor\|REPL` | `maestro-secret-guard.js` (`233`) | Docker workers only: exits at once unless `MAESTRO_WORKER_RUNTIME=docker`. Refuses a file tool aimed at a secret file (`.env*`, `.credentials.json`, `*.pem`, `id_rsa*`, `.npmrc`; `.env*.example`, `.sample`, `.template`, `.dist` allowed) and a Bash/Monitor/REPL command that names one, telling the agent to ask the user for variable names. The name check (`274`) also sees a name as a brace-list item (after `{` or `,`, before `,` or `}`), glued to a short option (a dash plus letters, digits or underscores, then the name with no space: `-F<name>`) and directly after `@` (`curl -d @<name>`). A command that only loads the file itself (a test runner, dotenv) is not refused, and neither is text that is only stored (`240`, below). Dual-registered (`hooks.json` and `HOOK_REGISTRATIONS`); the plugin copy never stands down (`406`). |
| `PreToolUse` | `Agent\|Task` | `maestro-agent-step-guard.js` (`351`) | Refuses dispatching a named workflow step whose generated agent (`.claude/agents/<base>--<step slug>.md`) this checkout lacks, and says to save the workflow or run `/maestro-update`. If its lib cannot load it refuses any plain `a--b` type with no project or user agent file and allows the rest. Calls no stand-down helper: both copies run. Logic: `agentStepDenial` in `core/generated-agents.ts`. |
| `PreToolUse` | `AskUserQuestion\|SendMessage` | `maestro-human-review-gate.js` (`130`, `132`, `177`, `190`, `194`) | The review gate. Denies the question (or, at a manager review, the `SendMessage` to the epic's manager) until the round's `<task>.review.md` / `<task>.review-<n>.md` exists, so the summary is structural. In a containerized worker, or with `approvals_in_manager`, it also denies the question and says whether an approval record covers the stop. **Fails closed (`190`):** it ASKS the user (`permissionDecision: "ask"`) when it cannot tell whether a stop applies (unreadable state, a dangling worktree pointer, a run with no plan or no active task, its own failure inside a Maestro project); it allows everything clearly outside a run. The project is found from any folder of the checkout or task worktree (`gate-project.ts`). Detail: SKILL.md's "Review gate" paragraph. Logic is `core/human-review-gate.ts`. |
| `PreToolUse` | `AskUserQuestion` | `maestro-manager-question-gate.js` (`266`) | With `manager_plain_questions` on in `maestro.json`, refuses the AskUserQuestion of an epic's manager session (matched on its recorded `manager.session_id`, so a rename is covered), in any skill that session runs, and tells it to ask in plain text with the `[maestro-question]` marker. The approval-escalation question (its marker) stays a menu. Fails open. Logic is `core/manager-question-gate.ts`. |
| `PreToolUse` | `AskUserQuestion` | `maestro-worker-question-gate.js` (`250`) | The worker question gate. In a covered Docker worker (`manager_approval` recorded for its launch, its epic and manager recorded) it refuses every AskUserQuestion that is not an approval stop, and names `maestro-epic.cjs question` and `answer-check` as the way to reach its manager. Approval stops (review, commit, merge, a marked escalation) stay with the review gate and are allowed here. Fails open. `398`: it also runs before the claim, for a worker found only by `MAESTRO_WORKER_BRANCH` (`preClaim`, only when no session state names an active task): a refused config denies with `Maestro: <reason>`, a covered worker's question is filed, an unknown or uncovered worker is allowed. A question left as plain text in the pane is still NOT enforced. Logic is `core/worker-question-gate.ts`. |
| `PreToolUse` | `SubagentHandback\|SendMessage` | `maestro-handback-gate.js` (`275`) | Refuses a workflow subagent's hand-back at the call when it has no `HANDOFF:` line, a FAIL verdict ending `HANDOFF: success`, or a label no route of its step accepts; up to 3 refusals a run, each different wrong label once, a channel-file path every time (`395`, see "Refusals per run" below). The deny reason (it opens `[maestro-handback-gate]`) names the label written and every accepted label; Claude Code shows it to the subagent, which calls again. Fails open. Never-refused cases: "Hand-back gate" below. Logic is `core/handback-gate.ts`. Dual-registered (`hooks.json` and `HOOK_REGISTRATIONS`); the plugin copy stands down when the project registers it. |
| `PostToolUse` | `AskUserQuestion` | `maestro-human-review-gate.js` (`177`) | Records the user's answer to an escalation question as a `source: "user"` signed approval record (Ed25519, `194`). Acts only in the epic's manager session and only for a question carrying the `approval-escalation:` marker; a pending escalation (written by `approval-escalate`) is the gate, no config flag (`219`). It reads the answer from any known `tool_response` shape (`answers` map, bare label, the "User has answered your questions" sentence, content blocks). Every marked question gets a PostToolUse message in the manager session (`additionalContext`, plus a `systemMessage` when it failed): recorded (only after `findApproval` accepts the written record; a signed Reject counts as recorded, since `findApproval` reports it as `rejected`) or the reason it was not (unreadable marker, not a clear Approve/Reject, not the manager session, no pending escalation, wrong commit, a thrown error, a stale bundle). A question without the marker exits 0 silently. The manager runs `approval-check` before telling the worker. If nothing was recorded, `approval-request --unreachable` works even under `manager_approval` while the manager's pending escalation for that exact stop and commit exists: it marks `unreachable[task].escalated`, which turns `manager-judges` into `ask-here` (`userFallback` in `approvalRoute`), and the worker asks the user in its own pane. The same script's PreToolUse registration is the review gate (`130`, `132`), described in SKILL.md's "Review gate" paragraph. |
| `PostToolUse` | `TaskCreate` | `maestro-validate-tasks.js` | Validate that the created task matches a step in the active workflow's success path. Tracks created steps across the session in **its own** session's `tasks.json` (`064`), so a concurrent session's coverage is no longer read as this one's; validation is skipped entirely (exit 0) when no session id resolves. Warns via `additionalContext` + `systemMessage` when a task doesn't match any workflow node or when a success-path step was skipped (e.g. `human review`). No-op when `maestro.json` is absent or no active workflow. |
| `SessionEnd` | `` | `maestro-session-cleanup.sh` | Delete **only the ending session's** (only when the payload's `reason` is not resumable, `077` — see `session-end-reasons.md`) `.claude/maestro_sessions/<session_id>/` plus the three pre-`064` flat files if an older runtime left them (`removeSessionState`, shared with the `.cjs` twin so the two cannot disagree). A sibling session's directory is never touched; with no session id resolvable, nothing is removed at all. **Also (`036`)**: `sweep({ scope })` `.claude/channels/` — retires only the ending session's own scope's `.consumed/` (`144`), ages out the rest; see `channels.md`. `maestro.json` and the orchestrator skill are deliberately preserved. Its plugin copy calls `projectOwnsHook(scriptPath, payloadCwd, "SessionEnd")` (`321`) like the other hooks, so it stands down when the project registers the `.cjs` twin. No-op when the payload carries no `cwd`. |

**Code Mode `REPL` (`187`).** The channel and approval guards also match `REPL`, the Code Mode tool,
whose snippet is JavaScript. `core/repl-code.ts` folds the spellings it can resolve (joined literals,
`path.join`, `homedir`, base64/hex) and refuses the ones it cannot (`eval`, `new Function`, `vm`,
computed `require`/`import`, `atob`, `Buffer.from`, `fromCharCode`) when they sit beside file or process
use. The approval guard refuses that as `dynamic` for every session; the channel guard fails closed on a
snippet with write words or that cannot be judged. The landing gate also reads a `git commit` or
`git merge` inside a snippet that starts a process.

**Why code mode stays Docker-only for host workers (`234`).** `worker_code_mode` is ignored unless `worker_runtime` is `docker`. A live check on 2026-12-14 found no way yet to rely on the host sandbox inside a snippet:

- **Main-checkout run (code mode on):** every check was stopped by a hook first, so the sandbox and deny rules were untested there. The guardrails scope hook stopped a snippet's inner Bash, and the Maestro approval guard stopped the whole snippet at `PreToolUse:REPL` for the keys and approvals folders. PreToolUse hooks fire on a snippet both as its inner Bash call and as the REPL call.
- **Scratch-project run (sandbox on, deny `Read(./secret/**)`, `Edit(./locked/**)`):**
  - Deny rules are enforced inside a snippet. `tools.Read` or `tools.Write` on a denied path returns `File is in a directory that is denied by your permission settings.`; `tools.Bash` running `cat secret/s.txt` returns `The line matches a deny rule for Read (source: shared project settings).`
  - A snippet's Bash cannot start the sandbox: `apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied`. The command never runs (fails closed), so the sandbox's read block is not shown to apply to a host snippet.
- **Why that keeps it Docker-only:** a deny rule catches only Bash whose text names the path. The sandbox read block is what covers a key read built from pieces. On the host, code mode would leave snippet Bash either unable to run or needing the sandbox off, which removes that block.
- **Unchecked:** whether the sandbox failure comes from code mode itself or from the launch environment. No plain-Bash control was run, because the code-mode session exposed only `REPL` and `Poll`.
- **Revisit:** needs a passing sandboxed snippet Bash on the host.

**Docker worker secret files (`233`).** A containerized worker does not get the host's protection: the user-level guardrails hook and the sandbox read deny do not reach the image, and the repository, a project's `.env` included, is mounted. Two layers, both Docker-only:

- **Managed-settings deny rules** baked into the image (`managedSettingsJson()` and `secretFileDenyRules()` in `core/worker-runtime.ts`): `Read(...)` and `Edit(...)` for `SECRET_FILE_PATTERNS` (`.env`, the common `.env.<name>` names, `.credentials.json`, `*.pem`, `id_rsa*`, `.npmrc`). Claude Code's permissions docs say a `Read` deny applies to Grep and Glob on a best-effort basis, and also blocks Edit and Write on the same path. Not verified against a live worker.
- **`maestro-secret-guard.js`** (hook table above): refuses a shell command that names a secret file, which the rules do not judge.
- **Credentials folder (`285`).** The guard also refuses a file tool aimed at `/run/maestro-credentials` and any Bash/Monitor/REPL command naming that path or `MAESTRO_CREDENTIALS_DIR`; the worker is told to use the mapped variable instead. Launch refusals (each ends "the worker was not started", never a value): a relative path; a missing, non-regular or over-1-MiB env file, or an unreadable one; a folder that is missing or not a directory; a path inside the repository or a task worktree; a bad variable or file name; a name set by both routes; a reserved name (`ANTHROPIC_*`, `CLAUDE_*`, `HOME`, `PATH`, `NODE_PATH`, every name the launcher's run/prepare/install argument builders set and their families `MAESTRO_*`, `GIT_*`, `npm_*`, CI exact); and an env-file line that is an `export ` line, a quoted value, has no `=`, or has a bad name (reported by line number).

**Stored text is skipped (`240`).** The hook blanks text that is only stored before it looks for names, with the host guardrails hook's rule: the text must be unable to expand (no `$`, no backtick) and be either the quoted value of a message flag or a quoted heredoc on stdin of a covered command. Skipped: `git commit|tag|merge|stash|notes` `-m`/`--message`; `gh`/`glab` `--title|--body|--notes|--description` and `-t|-b|-n|-d`; `maestro-epic.cjs note --subject`; a `<<'EOF'` heredoc alone on its line feeding `maestro-epic.cjs report|note --file -`, `git commit -F -` or a `gh`/`glab` `--body-file -`/`-F -`. Still checked: `echo` and `printf` (they redirect or pipe), any text with `$` or a backtick (`git commit -m "$(cat <file>)"`), a piped or unquoted heredoc, every other command, and anything the parse is unsure of (an unclosed quote, a quote opened earlier in the text, an earlier heredoc it cannot match). Only the stored text is blanked, never the command around it: `git commit -m ok && cat <file>` is still refused. Accepted limits are unchanged (run-time names, globs, `.envrc`, Grep). A name the shell assembles from its own parsing is the same "names built at run time" limit from `233`, not a new gap: a name split by quotes (`.e""nv`), by a backslash inside the word, by a backslash-newline inside the word, or hidden by brace expansion. The hook matches the raw spelling. A word the shell could read as `--` (quoted, escaped or split) stops the flag blanking for the rest of that command, which keeps it checked.

Limits, by design: a loader argument or env assignment that names the file (`node --env-file=.env`, `DOTENV_CONFIG_PATH=.env`) is refused (fail closed); a command that mentions a secret name in text that can run or be written (`echo`, `printf`, `git grep`) is refused; a file name built at run time or a glob such as `cat .env*` is not caught; `.envrc` is not covered; Grep is not in the hook. Prompt injection remains a known risk this does not cover.


**What a Docker worker skips from claude-tools' guardrails (`272`).** `setup-claude-guardrails` installs an always-loaded rule (`.claude/rules/guardrails.md`, about 1,000 tokens) and a PreToolUse hook (`.claude/hooks/guardrails.mjs`), both written for a sandboxed host session (hand the user `!` commands, never `cd`, one command per call). In a container the container is the isolation and Claude Code's sandbox is off, so they only cost context, hand-offs and blocked calls. Two switches, Docker only; host sessions are unchanged:

- **The rule:** `managedSettingsJson()` adds `claudeMdExcludes: ["**/.claude/rules/guardrails.md"]` (`GUARDRAILS_RULE_EXCLUDE`) beside the sandbox switch and the deny rules. It is in the managed settings and in the launch's `--settings` override alike (`406`: the override carries the same object; probed, it honors the key). The deny rules, the secret guard and the project's own deny rules are untouched. Documented for every settings layer; not verified in a live container.
- **The hook:** `workerRunArgs()` passes `-e CLAUDE_GUARDRAILS=off`. `guardrails.mjs` from claude-tools 0.11.4 exits 0 at once on it. A project's hook is a COPY under `.claude/hooks/` made by `setup-claude-guardrails`, so the switch works only once that copy is refreshed from 0.11.4 or later (an older copy ignores the variable). In this repo the hook is registered in `settings.local.json`, which the container copy already drops (`186`); the switch matters for a project that registers it in the shared `settings.json`. The prepare and install steps run no Claude, so they do not set it.

The image tag hashes `imageTagInputs()`: the plugin versions, the layout, the toolchain and so on, and a `managedSettings` input (a 16-character sha256 of `managedSettingsJson()`). So a change to the deny rules, or a plugin version bump, changes the tag and the next step-1 build makes a new image with the current settings. An image whose tag is unchanged is reused, and keeps the settings it was built with.

`262`: a project adds tools to ITS OWN image with `worker_image` in `.claude/maestro.json` (`{ "apt": ["jq"], "rust": "1.80.0" }`, both optional). `parseWorkerImage()` validates it (plain Debian names, an exact x.y.z Rust version) and `gatherImageSpec` throws on a bad value, so nothing invalid reaches `dockerfileFor`, which re-checks. Rust installs with rustup system-wide (cargo included). The setting enters `toolchain` in the tag inputs only when set, so a project with none keeps today's image and tag, and changing it makes the launcher say a rebuild is expected. Apt names join the image's `apt-get install` line; a Rust version also adds `curl`, `gcc` and `libc6-dev` and installs rustup with `curl | sh` from sh.rustup.rs. The Docker socket is never mounted (no launcher code mounts it). **Base image and node (`273`).** The base is `node:22-trixie-slim`: git 2.47 (`git worktree add --orphan` needs 2.42+); bookworm ships 2.39 and bookworm-backports has no `git` package, checked against the Debian indexes 2026-12-08. `worker_image.node` is a list of extra node majors as digit strings (`["20", "24"]`; the default 22 is refused as redundant): each is copied whole from `node:<major>-trixie-slim`'s `/usr/local` into `/opt/node/<major>/`, so a test or script runs `/opt/node/20/bin/node` (npm and npx beside it). PATH is never changed, so the default node stays first. A bad entry is refused by `parseWorkerImage` with the fix before any Dockerfile exists; `node` joins `toolchain` in the tag inputs, so a change (or the base moving off bookworm, `layout` 10) makes the launcher name it as the changed input. A major resolves to the newest release of that major at build time, as the base image does. Steps that need the host, such as the merge and `pnpm refresh:runtime`, are handed to the user as exact host commands (orchestrator template); no separate rule for a Docker-needing check was found in the template.

**Dockerfile fragment (`286`, `worker_image.dockerfile`).** This reverses `262`'s rule that a setting can never add Dockerfile text. Justification: the fragment is a committed, reviewed project file, and it runs only inside the image build, as root, before maestro creates the worker user; it never runs in the worker's session. Key: a repo-relative path, read from the **host's main checkout** at build and launch by `readDockerfileFragment` (`gatherImageSpec` calls it). It refuses an absolute path, `~`, a `..` segment and any `isExcludedPath` name. A missing or unreadable file throws, naming the path. Placement: `dockerfileFor` emits it after the test-browser layer and before the user creation, so the user, managed settings, herdr and plugin copies and the final `USER` still follow. With no fragment the Dockerfile and tag are byte-identical to before. Tag: `imageTagInputs` adds `dockerfile: "<path> sha256:<16 hex>"` only when a fragment is set; same bytes keep the tag, changed bytes change it. The fragment is re-checked in `fragmentLines` as well as at gather time.

`checkDockerfileFragment(text, rel)` is the one checker. It joins backslash-continued lines the way buildkit does (`buildkitLines`, `BUILDKIT_CONTINUATION`), drops comments and blanks, then accepts RUN, ENV, ARG and `COPY --from=<image>` only. Every refusal reads `worker_image.dockerfile (<file>) line <n>: <why>. Fix <file>: …`, naming the setting, file and line. Rules:

| Instruction | Rule |
| --- | --- |
| Any other word | Refused: FROM (new stage discards maestro's image), USER, ENTRYPOINT, CMD, WORKDIR, SHELL, ONBUILD, and anything unknown. |
| ADD, COPY without `--from` | Refused. The build context holds only maestro's own files. |
| Heredoc | Refused: any word with two `<` (see below). A run of exactly three `<` (`<<<`) is set aside. |
| ENV | Name must be a plain identifier. Reserved names refused: HOME, NODE_PATH, `CLAUDE_*`, `ANTHROPIC_*`, `npm_config_*`, `COREPACK_*`. PATH only when a plain prepend (`isPathPrepend`, optionally wrapped in double quotes). |
| RUN, ARG | Must have arguments. |
| Leftover `\` | A continuation still open at end of file is refused (it would swallow maestro's next line). A whole-fragment re-read checks the emitted lines read back unchanged. |

**COPY rule (exact):** the leading words starting with `--` are the flags; each must be plain (`--name` or `--name=value`, no quote, backslash or whitespace); a bare `--` is refused; among them exactly one `--from` flag, counted in any case (`--from`, `--From`, `--FROM` all count), and that one must be lowercase `--from=<non-empty value>`. A repeat in any case, an empty `--from=`, a bare `--from` or an upper/mixed-case `--from` is refused. Reason: buildkit flag names are case-sensitive, and an empty From reads the COPY from the build context. Sources and destination after the flags are unrestricted.

**Deliberate over-refusals** (valid-looking, refused because the per-line check cannot model buildkit's lexer): a quoted `$PATH`; whitespace other than space or tab (`ODD_SPACE`); a lone CR; any word with two `<`, including `"<<EOF"` in quotes and `<<` inside ENV or ARG; any ADD; a bare `--`; quoted or backslashed COPY flags; an upper- or mixed-case `--from`. Do not "fix" these by porting the lexer: see `guard-design`'s bypass table, row 8.
**Base image not offered (`286`).** Every maestro layer assumes Debian trixie with apt, node 22 and npm at `/usr/local` and a root build user. A base image's tag input is only its name, so a republished team image would never rebuild workers. The one real candidate (bxl-racinette's devops image: python on trixie, no node) would fail at maestro's first step. Use the fragment instead.

**Pin versions.** A fragment that downloads an unpinned "latest" release does not change the tag, so a rebuild keeps the old binary. Pin the version in the fragment.

**Accepted limits (`187`).** These are heuristic permission-level checks on the host. Docker is the isolation for workers.

- `297`: the landing gate judges one `git merge` as a commit stop, a recorded worker's merge of the handed commit in its merge turn, Docker or host (`315`, host HEAD detached at the branch's tip) (`merge-turn-gate.ts`; rule and limit in `guard-design`). Every other merge is a merge stop.
- The landing gate does not cover the ask-here route: with no record, nothing is denied.
- A task with no epic has no record, so nothing is gated.
- `cherry-pick`, `rebase`, `pull`, `am`, `revert`, `commit-tree` and git aliases are not judged as landing stops.
- Known text-spelling gaps: Bash key globs and path-dot or double-slash forms; `tar`, `curl` or `bun` writes into the approvals dir; `approve` after an option; `echo git commit | sh`; `sh -c "$(...)"`; `node -e` reads of `HOME` through `process.env`; REPL env names built by array join.
- Workers launched before `187` lack the guards for the new change. Refresh the runtime, then relaunch with `--resume` (the `updating-maestro` diagnosis table).

The container-era `SessionStart` hook (reference-counting live sessions for teardown) is gone and
nothing replaced it. The two `SessionStart` entries above are unrelated: `113` only re-applies the
session name, and `141`'s heartbeat watches one session's own process, counting nothing. `UserPromptExpansion` is registered again, but for an unrelated job: the container-era
entries launched a web form and blocked the prompt until a result file appeared, whereas
`maestro-step0.js` answers a question about this project and gets out of the way.

## Hand-back gate (`275`)

`maestro-handback-gate.js` judges a hand-back when it is made, not when the subagent stops. Its
judgement is the stop hook's (`checkHandoff`, then `checkRoute`), so the labels its deny reason lists
are the labels the stop hook would accept.

**Source of the mechanism, and what is unconfirmed.** Claude Code hooks documentation,
https://code.claude.com/docs/en/hooks (read 2026-12-08, partly from a summary). As recorded: a
PreToolUse deny on `SubagentHandback` makes Claude Code report the report as not delivered, shows the
subagent the deny reason, and lets it call again (up to three times). **Confirmed by a live run in
installed mode:** the subagent was shown the deny reason and retried. **Not yet confirmed:** plugin
mode and the Docker worker. Also assumed, not observed: how a denied call appears in a subagent transcript (a `tool_result`
carrying the deny reason).

**Refused**, per agent and run (`395`: see "Refusals per run"):

- a hand-back with no `HANDOFF:` line (a `SendMessage` counts only when it carries one);
- a FAIL verdict paired with `HANDOFF: success`;
- a label that fits no edge of the agent's step in the active workflow.

**Deny reason.** Opens `[maestro-handback-gate]`, names the label written (or the missing line), and
lists the accepted labels: `success`, each condition-edge label, `blocked`. The list comes from the
same judgement the gate applies (`judgeRoute`, shared by `acceptedLabels` and `judgeHandback`), so it is
exactly what the gate lets through. `success` is always listed; on a step with no success edge it reads
"this step ends the workflow's path". A near miss and the scribe's deliberately unrouted labels pass but
are not listed. It stands alone, because a resumed subagent never saw the routing block.

**Refusals per run (`395`).** The mark is `session.json` `handback_refusals[agent_id]`, with `run_since` set to the
run's start (the stop hook's `runStartedAt`), `count` and `labels` (every label refused in the run). It is written
before the deny; if the write fails, the call goes through. SubagentStart clears the mark, so a resumed agent can be
refused again. Rules (`mayRefuseAgain`, `MAX_HANDBACK_REFUSALS` = 3):

- the first wrong label of a run is refused;
- the same wrong label again is let through and flagged as before;
- a different wrong label is refused again (a first wrong label corrected into another, the `388` case);
- a channel-file path as a label (`reviewer/test.3.md`, `isChannelPathLabel`) is refused every time;
- no refusal is made once the run has 3.

**Refused calls are not hand-backs.** Their `tool_result` carries the marker, or their `tool_use_id`
is the one in the mark. The stop hook's transcript read, the post-mortem digest and `handoff-issues`
skip them, and a refused call does not end the stop hook's wait for the hand-back to be flushed.

**Never refused** (all fail open unless noted):

| Case | Why |
| --- | --- |
| No `agent_type` or no `agent_id` | The main session, the orchestrator's own `SendMessage`, a worker's message to its manager. A main session started with `--agent` has a type but no id. |
| Agent mapped to no instance of the active workflow | Nothing to judge it against. |
| Team-meeting participant, owner run | Not workflow hand-backs. |
| `SendMessage` with no HANDOFF line | A progress note or an interim stop. |
| Label that fits exactly one edge (near miss, `198`) | Already routed today. |
| `blocked` | Always accepted. |
| Scribe's `partial` and `test change needed that scribe cannot make` | Documented as deliberately unrouted in `agents/scribe.md`. Exempt only where no edge fits. |
| Bare `partial` with one PARTIAL edge | A near miss (`198`), routed. |
| Suffixed `PARTIAL: ... (<builder>)` (`239`) | Routed exactly, like any label. |
| Bare `partial` where two builder edges fit | Ambiguous, so refused, and both labels are listed. |
| No active workflow, unreadable config or session, a lib that fails to load, a mark that cannot be written | Fail open. |

**Plugin copy stands down.** Registered in `plugins/maestro/hooks/hooks.json` (matcher
`SubagentHandback|SendMessage`) and, for a project-local install, in its `settings.json` as the
`.cjs` copy (`HOOK_REGISTRATIONS`, `hook-registrations.ts`). The plugin copy calls `projectOwnsHook`
and exits when the project registers the hook, so only the project copy runs.

## Shipped-script trust rule and the refusal text (`260`)

The approval guard reads a script an interpreter runs and judges its text (`228`), and the text a shell reads from stdin (piped text, heredocs, `-s`; `213`, see `guard-design`). The plugin's own scripts that hold the protected strings (the epic CLI, the sandbox script, the installer) are exempt, by one rule, stated in `core/approval-guard.ts` above `sourceScriptFolders`: **a file a session can write is never trusted by its name or its location alone.** A file run counts as the plugin's own only when its text is byte-identical to a trusted copy AND it sits in a trusted place:

| Place | Trusted when |
| --- | --- |
| the guard's own folder, its parent, its `lib` sibling, the installed plugin's `scripts` folder (`installPath` in `~/.claude/plugins/installed_plugins.json`) | the bytes equal the copy there |
| the plugin's `scripts` folder inside the source folder of a local-directory marketplace (`~/.claude/plugins/known_marketplaces.json`, source `directory`, for the marketplace the plugin was installed from; `<path>/plugins/maestro/scripts`) | the file is byte-identical to the installed CACHE copy of the same version, every file in its `lib` folder equals the cache's counterpart, and its real path is that folder's real path plus the file name (a symlink out of it is not trusted) |

Why the second row exists: with a local-directory marketplace the skill's base directory is the source folder (an ordinary repository), so `/maestro-update` runs the source copy, which is in neither first-row place. The place comes from `known_marketplaces.json`, which a session could also write, so that record only says where to look: the real anchor is byte equality with the write-protected installed cache copy (outside the project). A forged record pointing at a folder changes nothing, because a file there must still match the cache byte for byte. Why it is not wider: the source folder is writable by a session, so only the cache is the reference, and the `lib` folder is checked because a trusted script loads those files. A same-named copy anywhere else, an edited source copy, a source ahead of the installed version, or a marketplace record naming another folder (or a github source) is judged by its text.

**Accepted limits (`260`).** (1) The source folder is writable, so the file can change between the guard's check and the run (a time-of-check to time-of-use gap). (2) Not covered: files a trusted script reads that are not code it loads (templates, `hooks.json`), and non-`lib` siblings of the script.

**Refusal text.** A refusal of a script judged by its text names the script's absolute path and the failed check: not byte-identical to the shipped copy, byte-identical but outside the trusted places (listed), a source copy that differs from the installed plugin's (edit, or the source is ahead: update the plugin), a lib file that differs, or, for any other script, that its text names the recording hook or runs the manager-only command. `approvalGuardHit` records it in `lastScriptRefusal()` (innermost refused script first), the hook passes it to `approvalGuardReason`, and the generic only-the-manager line stays for a refusal that is not a script. Tests: `approval-guard-260.test.ts`.


## Starting-context budget (`300`)

Claude Code caps each string a hook injects. The hooks reference (https://code.claude.com/docs/en/hooks, "Hook input and output > JSON output", read 2026-12-14) says, word for word:

> A hook's `additionalContext`, `systemMessage`, and `initialUserMessage` strings, and its plain stdout, are capped at 10,000 characters

Each string is measured on its own. Over the cap, Claude Code saves the output to a file and gives the agent a 2,000-character preview; it does not ask the agent to read that file. The docs do not say whether the JSON wrapping counts, so the budget keeps a margin.

| Constant | Value | Source |
| --- | --- | --- |
| `HOOK_OUTPUT_CAP` | 10,000 chars | the docs above |
| `CONTEXT_BUDGET` | 8,500 chars (cap minus 1,500 margin) | `apps/maestro/src/core/context-budget.ts` |
| `MAESTRO_CONTEXT_BUDGET` | lowers the budget only; a higher or non-numeric value is ignored | `contextBudget()` |

`fitContext` takes the parts in order. Each part has a tier:

| Tier | Parts | Rule |
| --- | --- | --- |
| `required` | warnings, meeting and owner-run notices, resume line, routing lines and the `HANDOFF:` instruction, each route's payload file name, a resume's file lists, channel scope line, worktree and Docker notes | Always inline, never moved |
| `spillable` | payload shapes, test-hint shapes, report format | Moved first, largest first |
| `inline-preferred` | loaded and referenced skills, hand-off and gap-report bodies | Moved after every spillable part, largest first |

- **Moved part.** Written to `<main checkout>/.claude/channels/<scope>/.context/<agent_id>/<id>.md`. The part leaves a one-line pointer (its `keep` text, such as payload file names, stays inline). A hand-off or gap report has its own lane file, so it leaves that file's absolute path instead and nothing is written.
- **Small context.** Fits the budget: the text is exactly the parts joined, unchanged.
- **Over budget with only required parts left.** Sent whole, never truncated. The hook writes a stderr warning and logs `context_over_budget` (`chars`, `budget`).
- **Spill folder cannot be written.** The whole context is sent, with a stderr line.
- **Lifetime.** Kept for the whole workflow run, so a resumed agent's pointer still resolves. The final `SessionEnd` sweep removes the own scope's `.context/`, and `retireScope` removes a scope's on a task switch. A resumable end keeps them.



**Every one of these scripts exists in two places, and neither copy updates on its own.** The
hook scripts above (`maestro-step0.js`, `maestro-enable-task-routing.js` (`047`),
`maestro-post-mortem-context.js`, `maestro-session-name.js` (`113`),
`maestro-session-heartbeat.js` (`141`), `maestro-inject-agent-context.js`,
`maestro-subagent-log.js`, `maestro-session-log.js`, `maestro-channel-write-guard.js` (`078`),
`maestro-validate-tasks.js`, `maestro-session-cleanup.sh`) run from
`${CLAUDE_PLUGIN_ROOT}/scripts/` — which resolves into the **version-keyed marketplace cache**, so
an edit reaches a project only after a `plugin.json` version bump and re-pull. The installer also
copies every `HOOK_SCRIPTS` entry (among them `maestro-human-review-gate.js`, `130`, and `maestro-approval-guard.js`, `194`) into `<project>/.claude/scripts/` as `.cjs`, and those copies only refresh on
(re)install or `/maestro-update`. **`maestro-channel-write-guard.js` is one of them since `121`**
(`HOOK_SCRIPTS` + `HOOK_REGISTRATIONS`, `PreToolUse`): it used to be plugin-only, which left a project
running a forked or user-tier `reviewer` without the plugin with no write confinement. The plugin copy
never stands down (`122`, `406`), in a Docker worker either. Like `maestro-approval-guard.js` (`194`) and `maestro-secret-guard.js` (`233`), it runs beside the project copy. `maestro-session-name.js` uses a different guard (`185`, `pluginCopyStandsDown`): see `installing-maestro`'s hook-arbitration sub-concept. `maestro-set-session-workflow.cjs`,
`maestro-render-orchestrator.cjs`, `maestro-task-status.cjs` and `maestro-step1-gates.cjs` (`032`)
exist **only** as project copies. Both staleness rules: `updating-maestro`.

**Which copy runs (`290`, option A).** With the protected maestro plugin installed, its `hooks.json` is the only
copy: install and update register no Maestro hook in `settings.json` or `settings.local.json`, so nothing
stands down and the project's `.claude/scripts` copies run nothing. Without the plugin, a project's own
`.claude/settings.json` registers the project form. Then `projectOwnsHook` (`src/core/hook-arbitration.ts`)
stops the plugin's copy from firing too, so each hook fires once. Its rule is tighter since `290`:

- It reads only the **session's own** `CLAUDE_PROJECT_DIR` settings (and its checkout root). The payload
  `cwd`'s settings never count: a session can be in another repository.
- The registration must match the **whole script name** under `.claude/scripts/`, and the twin file must exist
  where the registered command runs it.
- In a Docker worker, `MAESTRO_WORKER_HOOKS=project` counts only with `MAESTRO_WORKER_RUNTIME=docker`.

Full rule: `installing-maestro`'s hook-arbitration sub-concept. A plugin copy changes only on a version bump, so
a stale cached plugin keeps its old hook code until it is updated.

**The three guards never stand down (`406`).** `maestro-channel-write-guard.js`,
`maestro-approval-guard.js` and `maestro-secret-guard.js` run their plugin copy on the host and in a Docker
worker alike. They only deny, so a second run costs a repeated message. Known, accepted limit: a host session
with both an old project-local copy and the plugin still double-fires the three guards.

**Proof that hooks run (`406`).** The session-start hook writes `start-mark.json` (`writeStartMark`,
`worker-hook-proof.ts`), naming its container's claude process. The start step refuses without it
(`startStepRefusal`). The commit stop's `approval-check` and `approval-request` refuse unless
`maestro-session-log` wrote a tool call in the last 120 seconds (`commitStopRefusal`). The proof detects hooks
that do not run; it does not stop a session that forges the files. Limits: a resumed worker does not necessarily
rerun the start step, so the commit stop is what catches hooks that are off; the human review and merge stops are
not checked; `allowManagedHooksOnly` and real remote managed settings were not tested live.

**Docker worker hooks (`290`).** The image's plugin folder is writable by the worker, so the launcher does not
rely on it. It registers every Maestro hook in the launch's managed settings file (`292`) and in its `--settings` override
(`406`), as an absolute, quoted path into the main checkout's `.claude/scripts`, which is mounted read-only, and
sets `MAESTRO_WORKER_HOOKS=project`. Both must come from `containerProjectHooks`, since Claude Code drops a
duplicate by command string. The container's protection comes from that read-only mount, not from the plugin
copy. Managed hooks also survive a project's `disableAllHooks` (host probe, `292`), and the override sets
`disableAllHooks: false` explicitly (`406`), so a worker's own `true` does not switch them off. The mounted settings copy
drops the rev-parse registrations. A container started before this change keeps the old hook form until it
is relaunched with `run --resume`.

**`maestro-session-cleanup` exists twice, on purpose.** The plugin's `.sh` fires from `hooks.json`;
the `.cjs` is what the installer copies into `<project>/.claude/scripts/` for a project that
registers hooks locally. They do the same thing. The `.cjs` is node because the `.sh` shells out to
`python3` to parse the hook payload, which a project cannot assume is installed. Since `321` the `.sh` also calls
`projectOwnsHook(scriptPath, payloadCwd, "SessionEnd")`, like the other plugin hooks. Since `064` both
copies call the **same** `removeSessionState`/`resolveSessionId` out of `lib/maestro-session.cjs` (the
`.sh` shells into `node -e` to do it), so a double fire is unobservable even without that check.

## Step 0 traps

- **Step 0 is a hook and nothing else, so a project that never gets the hook is never checked —
  silently.** The orchestrator template no longer carries a readiness step at all: `Maestro:STEPS`
  runs straight from "How to orchestrate" into Step 1, and nothing in it mentions
  `maestro-check-runtime.cjs` or `maestro-agent-forks.cjs`. That is the point (the healthy path costs
  zero tokens), but it means the check has exactly two entrances — a **typed** `/maestro`
  (`UserPromptExpansion`) and a `Skill` tool call (`PreToolUse`). A project whose installed runtime
  predates `maestro-step0` and has not run `/maestro-update`, or an invocation arriving by any other
  route, gets **no check and no warning that none happened**. A deliberate, accepted trade: do not
  "fix" it by putting the bash calls back into the template. `maestro-check-runtime.cjs`'s CLI still
  prints the same JSON for a **person** debugging by hand.
- **Step 0 does two checks in one run, and the second must never stop the workflow.**
  `maestro-step0.js` calls `checkRuntime()` for the readiness answer, then `computeAgentSync()`
  (`031`) — **directly**, out of `lib/maestro-agent-sync.cjs`, not by spawning
  `maestro-agent-forks.cjs` — for which agents this project forked from a global template have since
  fallen behind it. The fork half **writes nothing** (a forked agent's `.md` is usually committed,
  and a diff nobody asked for is hard to explain), never blocks, and speaks only when something
  diverged: it injects one line saying so and telling the model to carry on. `/maestro-update` is
  where that review is actually done. Only the readiness half can block, and only on `install`.
  Reaching an existing install needs a plugin re-pull **and** an update — the same version trap the
  arbitration guard shipped through. See `updating-maestro`.
