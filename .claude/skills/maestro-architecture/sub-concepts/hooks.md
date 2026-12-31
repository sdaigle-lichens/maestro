# Hook reference

Registered in `plugins/maestro/hooks/hooks.json` (plugin copy) and, for a project-local install, in the project's own `.claude/settings.json` (project copy). Most are no-ops without `maestro.json`. A Docker worker's image, secrets and skipped guardrails (`262`, `272`, `273`, `285`, `286`): `worker-image.md`.

A skill has two entrances, so several scripts are registered twice: `UserPromptExpansion` when the user TYPES the command (plain stdout reaches the context) and `PreToolUse` on `Skill` when the model invokes it (plain stdout does **not**; the text travels as `hookSpecificOutput.additionalContext`). The `Skill` entries share one block, are no-ops for every other skill, and arbitrate independently through their own `projectOwnsHook(__filename, ...)`.

| Event | Matcher | Script | Effect |
| --- | --- | --- | --- |
| `UserPromptExpansion` + `PreToolUse` `Skill` | `maestro` | `maestro-step0.js` | Step 0, run by the harness. `continue` ⇒ no output; `update` ⇒ one instruction; `install` ⇒ **exit 2, blocking the expansion**. The forked-agent check speaks only when something diverged. See "Step 0 traps". |
| `UserPromptExpansion` + `PreToolUse` `Skill` | `to-maestro-tasks` | `maestro-enable-task-routing.js` (`047`) | Injects nothing. Sets `maestro.json`'s `use_maestro_tasks` to `true` (no-op when already true, or the config is missing or corrupt). |
| `UserPromptExpansion` + `PreToolUse` `Skill` | `maestro-post-mortem` | `maestro-post-mortem-context.js` | Prints the `## Post-Mortem` section of the session's `active_task` and a tail of `.claude/postmortems.log`, when they exist. |
| `UserPromptExpansion` + `PreToolUse` `Skill` | `^(maestro\|(maestro:)?maestro-manager)$` | `maestro-session-name.js` (`113`) | Records the session's name in `session.json`: `maestro-<id8>` or `maestro-mgr-<id8>`. First entrance wins. A custom `session_title` replaces the stored name; a title equal to the session's own generated name never does (`185`). Project: `sessionProjectDir` (the Maestro root at or above `cwd`, its main checkout, or `CLAUDE_PROJECT_DIR`, preferring the one already holding this session's record). ONE entry with a regex matcher, because `hasHook` keys on event + script: a second entry for the same script would never be installed. |
| `UserPromptSubmit` | `` | `maestro-session-name.js` (`113`) | Emits the stored name as `sessionTitle` (like `/rename`) **once** (`session_name_applied`). Fires BEFORE the same prompt's `UserPromptExpansion`, so it also records a prompt starting `/maestro` or `/maestro-manager` itself. |
| `SessionStart` | `` | `maestro-session-name.js` (`113`) | Re-emits the name on every start. With no `session.json` it re-derives it from a claim held by this session id, else from an epic recording `maestro-mgr-<id8>` as manager or `maestro-<id8>` as worker. Only `SessionStart` and `UserPromptSubmit` outputs accept `sessionTitle`. Logic: `core/session-name.ts`. `446`: on `SessionStart` with source `startup`, `resume` or `clear` (never `compact` or `fork`), a recorded manager also gets `additionalContext` telling it to call `watch_epic` (`managerWatchReminder`, `manager-watch-reminder.ts`). Scope by session id, else by an exact single-scope manager name; text only, fails open. |
| `UserPromptSubmit` | `` | `maestro-next-action.js` (`348`) | Judges and settles a workflow agent's report once and prints the next-action line. See `next-action.md`. |
| `SessionStart` | `` | `maestro-session-heartbeat.js` (`141`) | Spawns a **detached** watcher of the `claude` process. It touches `heartbeat` in the session dir every 60 s, zeroes its mtime when `claude` exits, and stops when `heartbeat.pid` names a newer watcher or the dir is gone (never recreating it). Keeps a session that waits on the user live for task claims (`task-queue`). Logic: `core/session-heartbeat.ts`; the macOS `ps` fallback stays in the script (core must not spawn). `290`: the plugin copy also warns when the running plugin is older than `runtimeVersion` (`pluginBehindWarning`; limits in `updating-maestro`). `416`: then cleans finished tasks' channel folders, silently (`cleanFinishedScopes`, `channels.md`). |
| `SubagentStart` | `.*` | `maestro-inject-agent-context.js` | Injects skills, routing, payload protocol, reply format (`handoff-contract.md`) and the waiting lane files (`channels.md`), within the budget below. The REQUIRED-payload block (`087`, `payloadRequirement`) fires on every pass: shapes on a first run, file names only on a resume; routes sharing a protocol print it once (`336`). A resumed run gets one reminder line, and Claude Code drops even that (`agent-resume.md`). A team-meeting participant gets the meeting notice instead (`team-meeting.md`). No-op for an agent on no instance. |
| `SubagentStart` | `.*` | `maestro-subagent-log.js` | Appends a `kind:"dispatch"` entry: `agent_type`, `agent_id`, the full spawning message (`input`), and `offered_skills` (`{loaded, referenced}`), resolved through the **shared** `resolveSearchList` + `collectAgentSkills` so the logged set can't drift from the injected one. The Log tab (`log-view`) shows it beside the run's `loaded_skills`. |
| `SubagentStop` | `.*` | `maestro-subagent-log.js` | See "What the stop hook does" below. |
| `PreToolUse` | `.*` | `maestro-session-log.js` | Appends one tool-call line to this session's `log.jsonl`; a **silent no-op** when no session id resolves, never a write to a shared path. `202`: this hook and the other state writers find the project with `hookProjectDir` (`gate-project.ts`), never `<cwd>/.claude`, so a session started in a subfolder or a task worktree writes to the right project. |
| `PreToolUse` | `Write\|Edit\|MultiEdit\|NotebookEdit\|REPL` | `maestro-channel-write-guard.js` (`078`) | See "Channel write guard" below. |
| `PreToolUse` | `Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|Monitor\|REPL` | `maestro-approval-guard.js` (`194`) | See "Approval guard" below. |
| `PreToolUse` | `Read\|Edit\|MultiEdit\|Write\|NotebookEdit\|Bash\|Monitor\|REPL` | `maestro-secret-guard.js` (`233`) | Docker workers only (exits unless `MAESTRO_WORKER_RUNTIME=docker`). Refuses a file tool or command that names a secret file. See `worker-image.md`. |
| `PreToolUse` | `Agent\|Task` | `maestro-agent-step-guard.js` (`351`) | Refuses dispatching a named workflow step whose generated agent (`.claude/agents/<base>--<step slug>.md`) this checkout lacks; says to save the workflow or run `/maestro-update`. If its lib cannot load it refuses any plain `a--b` type with no project or user agent file and allows the rest. Both copies run. Logic: `agentStepDenial` in `core/generated-agents.ts`. |
| `PreToolUse` | `AskUserQuestion\|SendMessage` | `maestro-human-review-gate.js` (`130`, `132`, `190`, `194`) | The review gate: `review-gate.md`. |
| `PostToolUse` | `AskUserQuestion` | `maestro-human-review-gate.js` (`177`) | Records the user's answer to an escalation. See "Recording an approval" below. |
| `PreToolUse` | `AskUserQuestion` | `maestro-manager-question-gate.js` (`266`) | With `manager_plain_questions` on, refuses the question menu in an epic manager's session (matched on `manager.session_id`, so a rename is covered), in any skill, and tells it to ask in plain text with the `[maestro-question]` marker. The approval-escalation question keeps its menu, because approvals are signed only from one. Fails open. Logic: `core/manager-question-gate.ts`. |
| `PreToolUse` | `AskUserQuestion` | `maestro-worker-question-gate.js` (`250`) | In a covered Docker worker (`manager_approval`, epic and manager recorded) refuses every question that is not an approval stop and files it for the manager itself (`338`); a filing failure keeps the refusal text. Approval stops stay with the review gate. Fails open. `398`: before the claim it judges a worker found only by `MAESTRO_WORKER_BRANCH` (`preClaim`): a refused config denies, a covered worker's question is filed, an unknown or uncovered worker is allowed. A question left as plain text in the pane is NOT enforced. Logic: `core/worker-question-gate.ts`. |
| `PreToolUse` | `SubagentHandback\|SendMessage` | `maestro-handback-gate.js` (`275`) | Refuses a workflow subagent's bad hand-back at the call. See "Hand-back gate" below. |
| `PostToolUse` | `TaskCreate` | `maestro-validate-tasks.js` | Warns when a created task matches no workflow node or a success-path step was skipped. Tracks created steps in this session's own `tasks.json` (`064`); skipped when no session id resolves. |
| `SessionEnd` | `` | `maestro-session-cleanup.sh` | On a final end, keeps the directory 7 days marked ended (`ended.json`), releases claims, drops `run_id`, and removes the three pre-`064` flat files (`endSessionState`, `443`); cleans finished tasks' channel folders (`cleanFinishedScopes`, `416`), then sweeps the channels (`sweep({ scope })`, `channels.md`); both print nothing. With no session id, removes nothing. Which reasons are final: `session-end-reasons.md`. No-op when the payload carries no `cwd`. |

## What the stop hook does (`SubagentStop`)

Judges any typed subagent that maps to a workflow instance; one on no workflow (`maestro:plan-reviewer`) is logged and never judged. In order of concern:

- **Log.** A `kind:"handoff"` entry with `status` (`success` / `condition` / `unknown`) and the full final message as `output`, tied to its dispatch by `agent_id`. `loaded_skills` (`425`, `core/loaded-skills.ts`): the skills the run really loaded, read from its own transcript (a `Skill` call, a read of an offered `SKILL.md`, or one inside a Code Mode snippet); `"unknown"` when the transcript cannot be read or is not complete yet. A stop with **no** `agent_type` gets a `kind:"transition"` entry instead of a misleading `unknown`.
- **Stamp (`036`).** `ensureSessionRunId`, then `writeStamp(cwd, bareAgentName(agentType), runId)`: `channels.md`.
- **Hand-back recovery (`078`, `087`, `124`, `151`).** With no `HANDOFF:` line in the final message it reads the transcript, waiting for the flush; `MAESTRO_HANDBACK_WAIT_MS` sets the wait: `handoff-contract.md`.
- **Checks.** Missing line or FAIL + success (`083`), missing payload (`087`), interim stop (`160`), near miss (`198`): `handoff-contract.md`. Issues go to three outlets: `handoff_issue` on the entry, `session.json` `handoff_issues`, `systemMessage`.
- **Retirement.** Files a resume got by path (`resume_deliveries`, logged `via:"resume"`, `088`), a same-run hand-off that went by path at start (`path_deliveries[agent_id]`, `via:"path"`, `300`), and gap reports a scribe names in `SKILL_GAPS_HANDLED:` (`acknowledgeGaps`, `via:"ack"`, `112`).
- **Team-meeting participant:** entries carry `meeting: true`; recovery and stamping are skipped.

## Channel write guard (`078`)

`checkChannelWrite` / `CHANNEL_ONLY_AGENTS` in `core/channel-write-guard.ts`; design rules in `guard-design`.

- **Reviewer and refactor** may write only in their own session's `<project>/.claude/channels/<scope>/`, with the scope from `channelScopeOf`, never from tool input (`144`). Another scope, the legacy root, a missing or invalid scope and a symlinked scope dir are denied. They carry no `disallowedTools`: this hook is the only thing stopping them editing code through file tools.
- **Known gap (`122`): Bash is not confined**; a redirect or `tee` gets past. A post-mortem that finds one doing so is the trigger for a stronger guard.
- Judges where the path REALLY lands: any `..` segment is refused, symlinks (ancestor, file or dangling) are resolved first, and it **fails closed** on an unparseable payload.
- **Team-meeting participants of any type** are confined to their session's real `meeting/` directory, failing closed too.
- **Worktree runs (`082`), every agent and the main session:** a session whose task runs in a worktree is denied any file-tool write into the main checkout except `.claude/maestro-tasks`, `.claude/channels` and `.claude/maestro_sessions` (`worktree-write-guard.ts`). Fails open on an unresolvable path.
- **Attempt log (`202`).** Every file-tool write into a `.claude/channels` path, allowed or denied, appends a line to `<main checkout>/.claude/logs/channel-write-guard.jsonl` (gitignored, outlives the session). It never changes the verdict.

## Approval guard (`194`)

Denies a session's touch of the approval records and the signing key under `~/.config/maestro/`. The key and the recorder are refused for every session; a record write, or an `approve`/`approval-escalate`/`send` command, unless the session is the epic's manager. Logic: `core/approval-guard.ts`, `core/shell-commands.ts`. **What it judges, its exemptions and the bypass catalogue: `guard-design`.** Facts to know when reading a refusal:

- A Write/Edit is judged by target path only, never by file text; a Bash/REPL call by what it runs, and a script it runs through an interpreter is read and judged alike (`228`). After an inline-code flag (`node -e`, `python -c`) the following words are arguments, never a script to read (`231`).
- **In a Docker worker the text checks are off, only path checks stay (`231`)**, when `MAESTRO_WORKER_RUNTIME` is `docker` AND the guard itself sees that the approvals folder refuses writes and the key cannot be read (`containerProtections`). Otherwise the refusal names the failed check (`approvals` or `key`, `237`). Reason: a code-mode worker writes files through a REPL snippet, so a fixture naming manager-only commands was refused.
- If code mode is ever offered to a host session, a snippet that only writes a file must be judged by its target path, like a Write.
- Only `user` records are signed. A manager record is unsigned; the read-only approvals mount protects it, and a host worker never accepts one.
- `200`: when `lib/maestro-epic.cjs` cannot load, a `git commit` or `git merge` through a shell tool is asked, never allowed.
- Fails open for a script that is missing, unreadable, not a regular file, over 1 MB, or whose path contains `$`.

### Shipped-script trust rule and the refusal text (`260`)

The plugin's own scripts that hold the protected strings (the epic CLI, `maestro-sandbox-allow.cjs`, `maestro-install.js`; `257`) are exempt by one rule: **a file a session can write is never trusted by its name or its location alone.** It counts as the plugin's own only when its text is byte-identical to a trusted copy AND it sits in a trusted place:

| Place | Trusted when |
| --- | --- |
| the guard's own folder, its parent, its `lib` sibling, the installed plugin's `scripts` folder (`installPath` in `~/.claude/plugins/installed_plugins.json`) | the bytes equal the copy there |
| the plugin's `scripts` folder inside the source folder of a local-directory marketplace (`~/.claude/plugins/known_marketplaces.json`, source `directory`, for the marketplace the plugin was installed from) | the file is byte-identical to the installed CACHE copy of the same version, every file in its `lib` folder equals the cache's counterpart, and its real path is that folder's real path plus the file name (a symlink out is not trusted) |

The second row exists because with a local-directory marketplace `/maestro-update` runs the source copy. `known_marketplaces.json` is writable by a session, so it only says where to look; the anchor is byte equality with the write-protected cache copy. Anything else (a same-named copy elsewhere, an edited source, a source ahead of the installed version, a github source) is judged by its text.

**Accepted limits.** The source folder is writable, so the file can change between check and run. Files a trusted script reads but does not load as code (templates, `hooks.json`) and its non-`lib` siblings are not covered.

**Refusal text** names the script's absolute path and the failed check: not byte-identical, byte-identical but outside the trusted places, a source copy that differs from the installed plugin's (an edit, or the source is ahead: update the plugin), a lib file that differs, or the protected string its text holds. `approvalGuardHit` records it in `lastScriptRefusal()`, innermost script first. Tests: `approval-guard-260.test.ts`.

## Recording an approval (`177`, `219`)

The `PostToolUse` registration of `maestro-human-review-gate.js` writes the user's answer as a signed `source: "user"` record. It acts only in the epic's manager session, on a question carrying the `approval-escalation:` marker, with a pending escalation (written by `approval-escalate`); no config flag gates it.

- Every marked question gets a message in the manager session: recorded (only after `findApproval` accepts the written record; a signed Reject counts as recorded) or the reason it was not (unreadable marker, not a clear Approve/Reject, not the manager session, no pending escalation, wrong commit, a thrown error, a stale bundle). An unmarked question exits silently.
- It reads the answer from any known `tool_response` shape (`answers` map, bare label, the "User has answered your questions" sentence, content blocks).
- **Nothing recorded?** `approval-request --unreachable` works even under `manager_approval` while the pending escalation for that exact stop and commit exists. It marks `unreachable[task].escalated`, which turns `manager-judges` into `ask-here` (`userFallback` in `approvalRoute`), and the worker asks in its own pane.

## Code Mode `REPL` (`187`)

`REPL` is the Code Mode tool; its snippet is JavaScript. `core/repl-code.ts` folds the spellings it can resolve (joined literals, `path.join`, `homedir`, base64/hex) and refuses the ones it cannot (`eval`, `new Function`, `vm`, computed `require`/`import`, `atob`, `Buffer.from`, `fromCharCode`) beside file or process use. The approval guard refuses that as `dynamic`; the channel guard fails closed on a snippet with write words or that cannot be judged. The landing gate reads a `git commit` or `git merge` inside a snippet that starts a process, unless `confinedReplRefusal` admits the snippet: then it reports no stop (`427`; rule, shapes and limits in guard-design's `landing-snippets.md`). A refused snippet's landing refusal adds one line naming `tools.Write`, `tools.Edit` and the test-file route.

**Why code mode stays Docker-only (`234`).** `worker_code_mode` is ignored unless `worker_runtime` is `docker`. In a live host check:

- Deny rules are enforced inside a snippet, but a deny rule catches only Bash whose text names the path. The sandbox read block is what covers a key read built from pieces.
- A snippet's Bash could not start the sandbox (`apply-seccomp: ... nested userns is capability-restricted`) and never ran. So host code mode would leave snippet Bash unable to run, or need the sandbox off, which removes that block.
- PreToolUse hooks fire on a snippet both as its inner Bash call and as the REPL call.
- Unchecked: whether the failure comes from code mode or from the launch environment. Revisit only with a passing sandboxed snippet Bash on the host.

## Accepted limits (`187`)

Heuristic permission-level checks on the host; Docker is the isolation for workers.

- The landing gate judges one `git merge` as a commit stop: a recorded worker's merge of the handed commit in its merge turn (`297`, `315`; `merge-turn-gate.ts`, rule in `guard-design`). Every other merge is a merge stop.
- It does not cover the ask-here route (with no record, nothing is denied), nor a task with no epic.
- `cherry-pick`, `rebase`, `pull`, `am`, `revert`, `commit-tree` and git aliases are not judged as landing stops.
- Accepted (`427`): one script may write a test file that commits and run it with the test command; no guard reads what a file does.
- Known text-spelling gaps: Bash key globs and path-dot or double-slash forms; `tar`, `curl` or `bun` writes into the approvals dir; `approve` after an option; `echo git commit | sh`; `sh -c "$(...)"`; `node -e` reads of `HOME` through `process.env`; REPL env names built by array join.
- Workers launched before `187` lack these guards: refresh the runtime, then relaunch with `--resume`.

## Hand-back gate (`275`)

`maestro-handback-gate.js` (`core/handback-gate.ts`) judges a hand-back when it is made, with the stop hook's own judgement (`checkHandoff`, then `checkRoute`). A PreToolUse deny on `SubagentHandback` shows the subagent the reason and lets it call again. Confirmed live in installed mode; **not** confirmed in plugin mode or a Docker worker. For a Docker worker, the exact command its container settings register refuses an unrouted label on that worker's folder layout (`457`, `handback-gate-docker-457.test.ts`); that does not show that Claude Code calls the hook in a container. A repeated `HANDOFF:` prefix reads as one, and with verdict SUCCESS the bare name of the step's one success receiver routes as success, recorded as a near miss (`457`, see [`handoff-contract.md`](handoff-contract.md)).

**Refused**, per agent and run:

- a hand-back with no `HANDOFF:` line (a `SendMessage` counts only when it carries one);
- a FAIL verdict paired with `HANDOFF: success`;
- a label that fits no edge of the agent's step in the active workflow.

**Deny reason.** Opens `[maestro-handback-gate]`, names the label written (or the missing line), and lists the accepted labels: `success`, each condition-edge label, `blocked` (`judgeRoute`, shared by `acceptedLabels` and `judgeHandback`). `success` is always listed; on a step with no success edge it reads "this step ends the workflow's path". Near misses and the scribe's deliberately unrouted labels pass but are not listed. It stands alone, because a resumed subagent never saw the routing block.

### Refusals per run (`395`)

The mark is `session.json` `handback_refusals[agent_id]`: `run_since` (the run's start, `runStartedAt`), `count`, `labels`. It is written before the deny; if the write fails, the call goes through. SubagentStart clears it, so a resumed agent can be refused again. Rules (`mayRefuseAgain`, `MAX_HANDBACK_REFUSALS` = 3):

- the first wrong label of a run is refused;
- the same wrong label again is let through and flagged;
- a different wrong label is refused again;
- a channel-file path as a label (`reviewer/test.3.md`, `isChannelPathLabel`) is refused every time;
- no refusal once the run has 3.

**Refused calls are not hand-backs.** Their `tool_result` carries the marker, or their `tool_use_id` is the one in the mark. The stop hook's transcript read, the post-mortem digest and `handoff-issues` skip them, and a refused call does not end the wait for the flush.

**Never refused** (fail open):

| Case | Why |
| --- | --- |
| No `agent_type` or no `agent_id` | The main session, the orchestrator's own `SendMessage`, a worker's message to its manager. A main session started with `--agent` has a type but no id. |
| Agent mapped to no instance of the active workflow | Nothing to judge it against. |
| Team-meeting participant, owner run | Not workflow hand-backs. |
| `SendMessage` with no HANDOFF line | A progress note or an interim stop. |
| Label that fits exactly one edge (`198`), a bare `partial` with one PARTIAL edge included | Already routed. Where two builder edges fit, a bare `partial` is ambiguous and refused, both labels listed. |
| Suffixed `PARTIAL: ... (<builder>)` (`239`) | Routed exactly, like any label. |
| `blocked` | Always accepted. |
| Scribe's `partial` and `test change needed that scribe cannot make` | Deliberately unrouted (`agents/scribe.md`). Exempt only where no edge fits. |
| No active workflow, unreadable config or session, a lib that fails to load, a mark that cannot be written | Fail open. |

## Starting-context budget (`300`)

Claude Code caps each string a hook injects (`additionalContext`, `systemMessage`, plain stdout) at 10,000 characters, each measured on its own (https://code.claude.com/docs/en/hooks). Over the cap the agent gets a 2,000-character preview and is not asked to read the saved file. Whether the JSON wrapping counts is undocumented, hence the margin.

| Constant | Value |
| --- | --- |
| `HOOK_OUTPUT_CAP` | 10,000 characters |
| `CONTEXT_BUDGET` (`core/context-budget.ts`) | 8,500 characters |
| `MAESTRO_CONTEXT_BUDGET` | lowers the budget only; a higher or non-numeric value is ignored |

`fitContext` takes the parts in order. Each has a tier:

| Tier | Parts | Rule |
| --- | --- | --- |
| `required` | warnings, meeting and owner-run notices, resume line, routing lines and the `HANDOFF:` instruction, each route's payload file name, the agent-style text (`415`, first run only), a resume's file lists, channel scope line, worktree and Docker notes | Always inline |
| `spillable` | payload shapes, test-hint shapes, reply format | Moved first, largest first |
| `inline-preferred` | loaded and referenced skills, hand-off and gap-report bodies | Moved after every spillable part, largest first |

- **Moved part.** Written to `<main checkout>/.claude/channels/<scope>/.context/<agent_id>/<id>.md`, leaving a one-line pointer (its `keep` text, such as payload file names, stays inline). A hand-off or gap report already has a lane file, so it leaves that file's absolute path and nothing is written.
- **Over budget with only required parts left.** Sent whole, never truncated, with a stderr warning and a `context_over_budget` log entry (`chars`, `budget`).
- **Spill folder cannot be written.** The whole context is sent, with a stderr line.
- **Lifetime.** Kept for the whole workflow run, so a resumed agent's pointer still resolves. The final `SessionEnd` sweep removes the own scope's `.context/`, `retireScope` a scope's on a task switch; a resumable end keeps them.

## Two copies of every script

**Neither copy updates on its own.** The plugin copy runs from `${CLAUDE_PLUGIN_ROOT}/scripts/`, the **version-keyed marketplace cache**: an edit reaches a project only after a `plugin.json` version bump and re-pull. The installer copies every `HOOK_SCRIPTS` entry into `<project>/.claude/scripts/` as `.cjs`, refreshed only on (re)install or `/maestro-update`. `maestro-set-session-workflow.cjs`, `maestro-render-orchestrator.cjs`, `maestro-task-status.cjs` and `maestro-step1-gates.cjs` exist **only** as project copies. Staleness: `updating-maestro`.

**Which copy runs (`290`).** With the protected plugin installed, its `hooks.json` is the only registration and the project copies run nothing. Without it, the project's `.claude/settings.json` registers the project form, and `projectOwnsHook` (`core/hook-arbitration.ts`) makes the plugin copy stand down:

- It reads only the **session's own** `CLAUDE_PROJECT_DIR` settings (and its checkout root), never the payload `cwd`'s: a session can be in another repository.
- The registration must match the **whole script name** under `.claude/scripts/`, and the twin file must exist where the registered command runs it.
- In a Docker worker, `MAESTRO_WORKER_HOOKS=project` counts only with `MAESTRO_WORKER_RUNTIME=docker`.

Full rule, and `maestro-session-name.js`'s own guard (`185`, `pluginCopyStandsDown`): `installing-maestro`'s hook-arbitration sub-concept.

**The three guards never stand down (`406`)**, on the host or in a Docker worker: channel-write, approval and secret guard. They only deny, so a second run costs a repeated message.

**Docker worker hooks (`290`, `292`, `406`).** The image's plugin folder is writable by the worker, so the launcher registers every Maestro hook in the launch's managed settings file and its `--settings` override, as an absolute path into the main checkout's `.claude/scripts` (mounted read-only). Both must come from `containerProjectHooks`, since Claude Code drops a duplicate by command string. The override sets `disableAllHooks: false`, so a worker's own `true` does not switch them off. The proof that hooks run at the start step and commit stop is in `workers-and-landing`'s `sub-concepts/container.md`: it detects hooks that are off, not a session that forges the files.

**`maestro-session-cleanup` exists twice, on purpose.** The plugin's `.sh` fires from `hooks.json`; the installer copies the `.cjs`. The `.cjs` is node because the `.sh` needs `python3` to parse the payload, which a project cannot assume. Both call the same `removeSessionState`/`resolveSessionId`, so a double fire is unobservable; the `.sh` also stands down through `projectOwnsHook` (`321`).

## Step 0 traps

- **A project that never gets the hook is never checked, silently.** `Maestro:STEPS` mentions neither `maestro-check-runtime.cjs` nor `maestro-agent-forks.cjs`, so the healthy path costs zero tokens. The check has exactly two entrances, a typed `/maestro` and a `Skill` call; a runtime older than `maestro-step0`, or any other route in, gets no check and no warning. An accepted trade: do not put the bash calls back into the template. `maestro-check-runtime.cjs` still prints the same JSON for a person debugging by hand.
- **Step 0 does two checks, and the second must never stop the workflow.** After `checkRuntime()` it calls `computeAgentSync()` (`031`) directly, not by spawning `maestro-agent-forks.cjs`, to find forked agents behind their global template. That half writes nothing (a forked agent's `.md` is usually committed), never blocks, and injects one line only when something diverged; `/maestro-update` is where the review is done. Only the readiness half can block, and only on `install`.
