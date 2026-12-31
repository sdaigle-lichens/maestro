// The Maestro v3 config model — the single source of truth persisted at
// <project>/.claude/maestro.json.
//
// Moved here from apps/ai-tools-manager/src/utils/maestro.ts so the desktop app's
// main process, its renderer, and the plugin's standalone hook scripts all describe
// the same shape. `success_path` is DERIVED (see ./success-path.ts) and is never a
// field on any of these types.

export interface MaestroInstanceV3 {
  name: string;
  agent: string;
  /** Skills the SubagentStart hook auto-loads (Skill tool) before the agent starts working. */
  loaded_skills: string[];
  /**
   * Skills surfaced to the agent as available — it loads one only if the task involves the
   * logic that skill describes. Defaults are referenced; promote to loaded in the canvas.
   */
  referenced_skills: string[];
  /**
   * `351`: the named step this instance is (`"cold review"`), in the user's own words. Present means
   * the instance's `name` and `agent` are both `<base>--<stepSlug(step)>`, an agent Maestro generates
   * from the base (`generated-agents.ts`). Absent: an ordinary instance of `agent`.
   */
  step?: string;
  /** `351`: the generated agent's frontmatter description. Absent: the base's plus `Step: <step>.` */
  step_description?: string;
  /**
   * `351`: what the step's senders hand it. `"full"`: the base's pair; `"paths only"`: the four-path
   * overlay; `"none"`: no lane. Absent: `"paths only"` for a channel-only base (reviewer, refactor),
   * else `"full"`.
   */
  payload?: StepPayload;
}

/** `351`: the builder-notes choice of a named step. */
export type StepPayload = "full" | "paths only" | "none";

export interface MaestroNodeV3 {
  id: string;
  type: "agent" | "human_review" | "manager_review" | "skill";
  /** agent nodes only; references MaestroInstanceV3.name */
  instance?: string;
  /** skill nodes only; the skill id run inline by the orchestrator */
  skill?: string;
  position?: { x: number; y: number };
}

export interface MaestroEdgeV3 {
  from: string;
  to: string;
  kind: "success" | "condition";
  label?: string;
  label_offset?: { x: number; y: number };
  sourceHandle?: string;
  targetHandle?: string;
}

export interface MaestroWorkflowV3 {
  name: string;
  nodes: MaestroNodeV3[];
  edges: MaestroEdgeV3[];
}

export interface MaestroRuleV3 {
  id: string;
  scope?: "project";
  paths?: string[];
  /**
   * Origin of the rule, so the apply step knows what to do:
   * "project"    → MOVE the on-disk .claude/rules/<id>.md to the assigned directory;
   * "vibe-rules" → install via `vibe-rules load <id> claude-code -t <dir>/.claude/rules/<id>.md`.
   */
  source?: "project" | "vibe-rules";
  /**
   * How the assignment reaches the filesystem. Absent means "move" (the long-standing default):
   * a `source: "project"` rule's file is relocated into the assigned directory's `.claude/rules/`,
   * a `source: "vibe-rules"` one is installed there.
   *
   * "scope-only" assigns the `paths` scope without creating a `.claude/` directory at the target —
   * for a project a directory-scoped assignment must not physically move a rule into (this repo's
   * own `plugin-publishing` assignment under `plugins/maestro/**` is the motivating case). A
   * `source: "project"` rule under this mode is left exactly where it already sits; a
   * `source: "vibe-rules"` one installs into the project root's `.claude/rules/` instead of the
   * assigned directory's.
   */
  placement?: "move" | "scope-only";
}

export interface MaestroConfigV3 {
  version: 3;
  agents_available: string[];
  skills_available: string[];
  workflow_instances: MaestroInstanceV3[];
  workflows: MaestroWorkflowV3[];
  rules: MaestroRuleV3[];
  /**
   * Per-agent report overrides/sync records. Absent, or missing an entry for a given agent, means
   * that agent has no project-level opinion — the SubagentStart hook and `report-resolution.ts`
   * then fall back to the global default tier (`report-defaults.ts`), and finally to no report at
   * all. See `MaestroReportEntry` for what an entry means.
   */
  reports?: MaestroReportsSlice;
  /**
   * Per-route handoff-protocol overrides/sync records, keyed `"<sender>/<receiver>"`. Absent, or
   * missing an entry for a pair, means the project has no opinion about that route — the
   * SubagentStart hook and `handoff-resolution.ts` then fall back to the global default tier
   * (`handoff-defaults.ts`) and finally to the shipped seed (`handoff-seeds.ts`). See
   * `MaestroHandoffEntry` for what an entry means.
   */
  handoffs?: MaestroHandoffsSlice;
  /**
   * The plugin.json `version` of the maestro plugin the last time this project's runtime bundle
   * (the hook scripts under `.claude/scripts/`, their registration in `.claude/settings.json`, and
   * the orchestrator skill's managed regions) was installed or refreshed from it.
   *
   * The one machine-owned field on this file: `installRuntime()` / `maestro-install.js` stamp it on
   * every install/update, and it is the ONLY thing either writes here without being asked to — see
   * `install.ts`'s header. Absent on a project that predates this field, or that has never had its
   * runtime installed.
   */
  runtimeVersion?: string;
  /**
   * `432`: whether the Maestro install and update write the secret scan's pre-commit hook into this repository's
   * git hooks folder. True: every install or update writes or refreshes it. False: nothing is written (an
   * installed hook is kept, and the run says how to remove it). Absent: nothing is installed; an interactive
   * terminal install or update asks once and records the answer (`maestro-install.js --secret-scan on|off`). The
   * app follows it and never asks; it has no switch for it.
   */
  secret_scan?: boolean;
  /**
   * Which Project Tags catalog entries this project belongs to. Absent = none recorded yet
   * (pre-dates this field). Selected once at install (from repo-detection evidence, backend/
   * frontend/mobile only) and editable afterward from /maestro.
   */
  project_tags?: string[];
  /**
   * The ordered skills the orchestrator (`maestro`) and `/to-maestro-tasks` (`to_maestro_tasks`)
   * run at the START of a run, and a maestro-manager (`maestro_manager`) runs once at the start of
   * an epic, by skill id (project or plugin-namespaced, e.g. `some-plugin:some-skill`). A missing
   * key is an empty list. `resolveSkillLists` in `skill-lists.ts` is the one reader.
   */
  start_skills?: { maestro?: string[]; to_maestro_tasks?: string[]; maestro_manager?: string[] };
  /**
   * The ordered skills the orchestrator runs once the success path is complete, and a
   * maestro-manager (`maestro_manager`) runs once an epic is finished. Absent = none.
   */
  end_skills?: { maestro?: string[]; maestro_manager?: string[] };
  /**
   * `192`: the one skill the orchestrator runs last to land a finished task, or `null` for none.
   * Absent (a config that predates it): `maestro:land-the-task` when `end_skills.maestro` lists it,
   * else none. `resolveSkillLists` is the one reader; written by the `skill-lists` slice.
   */
  landing_skill?: string | null;
  /**
   * `193`: the skill `land-the-task-with-pr` invokes to push and open the pull request, by skill id.
   * Absent or unusable: `git:create-pr`. `resolveSkillLists` is the one reader (`prSkill`); written by
   * the `skill-lists` slice.
   */
  pr_skill?: string;
  /**
   * `192`: how `maestro-task-status.cjs` treats files a landing meets. Tracked changes matching
   * `auto_commit_paths` are committed on their own before a merge; changes matching
   * `never_commit_paths` (which wins) are never committed and never block landing; `merge` waits at most
   * `lock_timeout_seconds` (default 90) for `lock_files` to disappear; a conflict confined to a
   * `regenerate` entry's paths is resolved by running its command. Globs are relative to the project.
   * Hand-edited; no slice writes it. `resolveLandingSettings` in `landing.ts` is the one reader.
   */
  landing?: {
    auto_commit_paths?: string[];
    never_commit_paths?: string[];
    lock_files?: string[];
    lock_timeout_seconds?: number;
    regenerate?: { paths: string[]; command: string }[];
    /**
     * `284`: a shell command run in the project root before Maestro removes a task worktree, to delete what
     * the worktree created outside git. `{path}` is the worktree's path. Read from the default branch only.
     */
    worktree_teardown?: string;
  };
  /**
   * Whether the orchestrator's Step 4 should suggest running `/to-maestro-tasks` to queue up
   * follow-up work. A SIBLING of `start_skills`, never nested inside it: this is a Step 4 concern with its own
   * write story. Absent means off, resolved by
   * `resolveUseMaestroTasks` in `config.ts`; `maestro-step4-gate.cjs` mirrors it for the runtime.
   */
  use_maestro_tasks?: boolean;
  /**
   * Run-metrics retention (`080`): `recent_runs` is how many finished workflow runs stay as full
   * records in `.claude/maestro-metrics/metrics.json` before older ones fold into per-workflow and
   * per-agent totals. Absent or invalid means 10; `recentRunsLimit` in `run-metrics.ts` is the reader.
   */
  metrics?: { recent_runs?: number };
  /**
   * The model epic worker sessions launch with: an alias (`sonnet`, `opus`, `haiku`) or a full
   * model id. When set, the launch commands `maestro-epic.cjs ready` prints carry `--model <value>`.
   * Absent, empty or non-string means "the user's default model" and the command is unchanged.
   * `resolveWorkerModel` in `config.ts` is the one reader.
   */
  worker_model?: string;
  /**
   * Where epic worker sessions run (`175`): "host" (the default) or "docker". "docker" makes
   * `maestro-epic.cjs ready` print the containerized launcher's command instead of the plain
   * `claude -n ...`. Any other value means "host". Written by the `worker-runtime` slice (`181`).
   * `resolveWorkerRuntime` in `worker-runtime.ts` is the one reader.
   */
  worker_runtime?: "host" | "docker";
  /**
   * `177`: when `true`, the epic's manager is the approving authority for a CONTAINERIZED worker's
   * human-review, commit and merge stops (an approval record in `~/.config/maestro/approvals/`,
   * mounted read-only into the container); a fixed list of situations still escalates to the user.
   * Absent or anything but `true` means off. Host workers always ask the user. Written by the
   * `worker-runtime` slice (`181`); each worker records the value at launch and the gate uses that
   * record, so a later change affects only workers started afterwards. `resolveManagerApproval` in `manager-approval.ts` is the one reader.
   */
  manager_approval?: boolean;
  /**
   * `194`: when `true`, a worker's human-review, commit and merge approvals are asked to the USER in
   * the epic's manager session instead of the worker's own pane, for host and containerized workers.
   * The manager relays the question and never answers it; a hook signs the user's answer into
   * `~/.config/maestro/approvals/`. With no reachable manager the worker asks as before: a host
   * worker detects a manager session that is not open (`isManagerSessionLive`), a containerized one
   * cannot and may wait, with no timeout, until `approval-request --unreachable` is run in its pane. Where
   * `manager_approval` covers a worker, its rules stay as they are. Absent or anything but `true`
   * means off. Written by the `worker-runtime` slice; each worker records the value at launch.
   * On the host this is permission-level protection, not the isolation a container gives.
   * `resolveApprovalsInManager` in `manager-approval.ts` is the one reader.
   */
  approvals_in_manager?: boolean;
  /**
   * `187`: when `true` (and the runtime is "docker"), a containerized worker starts with Claude Code's
   * experimental Code Mode on (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`, passed by the launcher because
   * project settings ignore it). Needs a full model id: an alias in `worker_model` is resolved or the
   * launch is refused. Absent or anything but `true` means off. Each worker records the value at
   * launch, so a later change affects only workers started afterwards. Written by the `worker-runtime`
   * slice; `resolveWorkerCodeMode` in `worker-runtime.ts` is the one reader.
   */
  worker_code_mode?: boolean;
  /**
   * `262`: extra tools THIS project's Docker worker image carries: `apt` (Debian package names, plain names
   * only) and `rust` (an exact version such as "1.80.0", installed with rustup so cargo exists). Absent
   * means the default image. `node` (`273`) lists extra node majors ("20"), installed at /opt/node/<major>. Part of the image's inputs, so a change makes the launcher report a rebuild.
   * `dockerfile` (`286`) is a repo-relative path to a committed file of Dockerfile instructions (RUN, ENV, ARG,
   * COPY --from=<image>), read from the main checkout at build time and placed before the worker user is made;
   * its bytes are a tag input. `checkDockerfileFragment` checks its content.
   * `parseWorkerImage` in `worker-runtime.ts` is the one reader and validator.
   */
  worker_image?: { apt?: string[]; rust?: string; node?: string[]; dockerfile?: string };
  /**
   * `285`: an absolute or `~/` path to a file of `KEY=VALUE` lines, outside the repository and every task
   * worktree, passed to a Docker worker's `docker run` with `--env-file` (no value in argv). Read at every
   * launch and resume, never an image input. `checkWorkerSecrets` in `worker-runtime.ts` is the one reader.
   */
  worker_env_file?: string;
  /**
   * `285`: a host credentials folder (absolute or `~/`, outside the repository and every task worktree)
   * mounted read-only at `/run/maestro-credentials` in a Docker worker, and `env`, variable names set to
   * the container path of a file in it (`{ "AWS_SHARED_CREDENTIALS_FILE": "credentials" }`). Read at every
   * launch and resume, never an image input. `checkWorkerSecrets` is the one reader.
   */
  worker_credentials?: { dir: string; env?: Record<string, string> };
  /**
   * `287`: service names from the compose file of the MAIN checkout that a Docker worker needs (`["postgres"]`).
   * Before the worker's `docker run` the launcher starts them as a compose project of the worker's own, with
   * no published ports, on a maestro-owned network the worker joins, and waits until they are healthy; the
   * worker gets `MAESTRO_WORKER_SERVICES`. Read at every launch and resume. `parseWorkerServices` (shape) and
   * `checkWorkerServices` (against `docker compose config`) in `worker-services-config.ts` are the one reader.
   */
  worker_services?: string[];
  /**
   * `279`: plugin ids (`name@marketplace`) the Docker worker image leaves out although a settings file enables
   * them (UI mods, themes, host-only tools): not pinned, copied, enabled in the image's user settings or reported
   * missing, so they never refuse a launch and never change the image tag. `@builtin` plugins are always left
   * out and need no entry. The maestro plugin cannot be listed. `parseWorkerSkipPlugins` in `worker-runtime.ts`
   * is the one reader and validator.
   */
  worker_skip_plugins?: string[];
  /**
   * `245`: what a manager does after sending a `--needs-reply` note to an epic whose manager is not
   * live: "ask" the user (default; absent or any unknown value reads as "ask"), "auto" open it, or
   * "never" (the note waits). Written by the `open-closed-managers` slice;
   * `resolveOpenClosedManagers` in `config.ts` is the one reader.
   */
  open_closed_managers?: "ask" | "auto" | "never";
  /**
   * `245`: epic slugs whose closed manager opens without asking ("Yes, always for that epic").
   * Written by the `open-closed-managers` slice and by `maestro-epic.cjs open-always`, never by hand.
   */
  open_closed_managers_always?: string[];
  /**
   * `251`: when `true`, the epic manager starts every `[spawn]` task without asking (on open or
   * resume, and when a finished task frees a slot). Absent or anything but `true` means off (ask).
   * Written by the `manager-spawn` slice; `resolveAutoSpawnWorkers` in `config.ts` is the one reader.
   */
  auto_spawn_workers?: boolean;
  /**
   * `249`: when `true`, every manager launch Maestro makes itself (opening a closed manager) adds
   * `--dangerously-load-development-channels plugin:maestro@<marketplace>`, so the doorbell can wake it.
   * Absent or anything but `true` means off and the launch command is unchanged. The setting means the
   * user wants the doorbell, never that it works. Written by the `manager-channels` slice;
   * `resolveManagerChannels` in `config.ts` is the one reader.
   */
  manager_channels?: boolean;
  /**
   * `266`: when `true`, an epic manager asks the user every question as plain marked text instead of
   * the question menu, and a PreToolUse hook refuses its AskUserQuestion. Absent or anything but `true`
   * means off. Written only by the `manager-plain-questions` slice; `resolveManagerPlainQuestions` in
   * `config.ts` is the one reader.
   */
  manager_plain_questions?: boolean;
  /**
   * `251`: how many workers an epic runs at once; the cap `maestro-epic.cjs ready` uses when `--cap`
   * is not given. A whole number of at least 1; absent or anything else reads as 5. Written by the
   * `manager-spawn` slice; `resolveMaxParallelWorkers` in `config.ts` is the one reader.
   */
  max_parallel_workers?: number;
  /**
   * The project's full verification command (`170`), run by `maestro-task-status.cjs merge` on the
   * merged result, as a shell command line in the main checkout (e.g. `pnpm verify`, `make check`).
   * Absent means "detect it" (`resolveVerifyCommand` in `verify-command.ts`: a package.json `verify`
   * script, then `test`, run with the lockfile's package manager). Blank or non-string is reported
   * as invalid and nothing runs. Hand-edited; no slice writes it. `resolveConfiguredVerifyCommand`
   * in `config.ts` is the one reader.
   */
  verify_command?: string;
}

export interface MaestroWorkflowsSlice {
  agents_available: string[];
  skills_available: string[];
  workflow_instances: MaestroInstanceV3[];
  workflows: MaestroWorkflowV3[];
}

export interface MaestroRulesSlice {
  rules: MaestroRuleV3[];
}

export interface MaestroProjectTagsSlice {
  project_tags: string[];
}

/** The user-chosen ordered skill lists, as stored in `maestro.json`. */
export interface MaestroSkillListsSlice {
  start_skills: { maestro: string[]; to_maestro_tasks: string[]; maestro_manager: string[] };
  end_skills: { maestro: string[]; maestro_manager: string[] };
  /** `192`: `null` is "none". Left out, the stored value is not changed. */
  landing_skill?: string | null;
  /** `193`: the pull-request skill. Left out, the stored value is not changed. */
  pr_skill?: string;
}

export interface MaestroTaskRoutingSlice {
  use_maestro_tasks: boolean;
}

/** The `worker-model` slice: writes only `worker_model`. `undefined` or blank removes the key. */
export interface MaestroWorkerModelSlice {
  worker_model?: string;
}

/**
 * The `worker-image` slice (`262`): writes only `worker_image`. The caller validates with `parseWorkerImage`
 * first; an empty `apt` and a missing `rust` remove the key. `node` and `dockerfile` (`286`) are carried as given,
 * so a writer that edits only apt and rust passes them through as the file holds them.
 */
export interface MaestroWorkerImageSlice {
  worker_image?: { apt?: string[]; rust?: string; node?: string[]; dockerfile?: string };
}

/**
 * The `worker-secrets` slice (`285`): writes only `worker_env_file` and `worker_credentials`. The caller
 * validates with `parseWorkerSecrets` first; a blank path, or a blank credentials folder, removes its key.
 */
export interface MaestroWorkerSecretsSlice {
  worker_env_file?: string;
  worker_credentials?: { dir: string; env?: Record<string, string> };
}

/**
 * The `worker-services` slice (`287`): writes only `worker_services`. The caller validates with
 * `parseWorkerServices` first; an empty list removes the key.
 */
export interface MaestroWorkerServicesSlice {
  worker_services?: string[];
}

/**
 * The `worker-skip-plugins` slice (`279`): writes only `worker_skip_plugins`. The caller validates with
 * `parseWorkerSkipPlugins` first; an empty list removes the key.
 */
export interface MaestroWorkerSkipPluginsSlice {
  worker_skip_plugins?: string[];
}

/**
 * The `worker-runtime` slice (`181`): writes only `worker_runtime` and `manager_approval`. "host"
 * removes `worker_runtime` (host is the default, so a host project's file stays as it was); `false`
 * removes `manager_approval`. Anything else is read as "host" / `false`, the same strictness as the
 * two readers.
 *
 * `194`: `approvals_in_manager` does not depend on the runtime. Omitted keeps the stored value;
 * `true` writes it; `false` removes it.
 */
export interface MaestroWorkerRuntimeSlice {
  worker_runtime: "host" | "docker";
  manager_approval: boolean;
  approvals_in_manager?: boolean;
  /**
   * `187`: only with `worker_runtime` "docker". Omitted keeps the stored value; `true` writes
   * `worker_code_mode`; `false` removes it; saving Host removes it.
   */
  worker_code_mode?: boolean;
}

/**
 * The `open-closed-managers` slice (`245`): writes only `open_closed_managers` and
 * `open_closed_managers_always`. "ask" (the default) and an empty list remove their key.
 */
export interface MaestroOpenClosedManagersSlice {
  open_closed_managers: "ask" | "auto" | "never";
  open_closed_managers_always: string[];
}

/**
 * The `manager-spawn` slice (`251`): writes only `auto_spawn_workers` and `max_parallel_workers`.
 * Both defaults (off, 5) are stored as absence.
 */
export interface MaestroManagerSpawnSlice {
  auto_spawn_workers: boolean;
  max_parallel_workers: number;
}

/**
 * The `manager-channels` slice (`249`): writes only `manager_channels`. Off (the default) removes the key.
 */
export interface MaestroManagerChannelsSlice {
  manager_channels: boolean;
}

/**
 * The `manager-plain-questions` slice (`266`): writes only `manager_plain_questions`. Off removes the key.
 */
export interface MaestroManagerPlainQuestionsSlice {
  manager_plain_questions: boolean;
}

/**
 * One save of one slice of `maestro.json`: the input of the config merge in `config.ts` and, as
 * `SaveInput`, of the renderer's save over IPC. Defined once here so a new slice cannot be added to
 * one and missed in the other.
 */
export type ConfigSlice =
  | { sliceType: "workflows"; slice: MaestroWorkflowsSlice }
  | { sliceType: "rules"; slice: MaestroRulesSlice }
  | { sliceType: "project-tags"; slice: MaestroProjectTagsSlice }
  | { sliceType: "skill-lists"; slice: MaestroSkillListsSlice }
  | { sliceType: "task-routing"; slice: MaestroTaskRoutingSlice }
  | { sliceType: "worker-model"; slice: MaestroWorkerModelSlice }
  | { sliceType: "worker-runtime"; slice: MaestroWorkerRuntimeSlice }
  | { sliceType: "worker-image"; slice: MaestroWorkerImageSlice }
  | { sliceType: "worker-secrets"; slice: MaestroWorkerSecretsSlice }
  | { sliceType: "worker-services"; slice: MaestroWorkerServicesSlice }
  | { sliceType: "worker-skip-plugins"; slice: MaestroWorkerSkipPluginsSlice }
  | { sliceType: "open-closed-managers"; slice: MaestroOpenClosedManagersSlice }
  | { sliceType: "manager-spawn"; slice: MaestroManagerSpawnSlice }
  | { sliceType: "manager-channels"; slice: MaestroManagerChannelsSlice }
  | { sliceType: "manager-plain-questions"; slice: MaestroManagerPlainQuestionsSlice };

/**
 * One agent's report entry in the project's `reports` slice.
 *
 * `id` is always the agent's own name when created by the `/agents` page (see that route) — the
 * indirection exists for the global tier's future reuse (a shared id across near-identical
 * agents), not for anything this slice's UI creates. `syncedFrom` is absent for a hand-authored
 * override (the user edited and saved from `/agents`) and present when the project's copy was
 * materialized from a global default — install/update sync's staleness check reads it to decide
 * materialize / refresh / skip-as-customized.
 */
export interface MaestroReportEntry {
  id: string;
  /**
   * `baseHash` (`340`): written only by `/maestro-update`'s reconcile (`report-reconcile.ts`) when the merged copy
   * is not the default verbatim — the hash of the default content it was rebased onto. Present means the copy
   * carries project edits: it is never refreshed silently, and reads stale-customized once the default advances.
   */
  syncedFrom?: { version: number; hash: string; baseHash?: string };
}

/** `<project>/.claude/maestro.json`'s `reports` slice: agent name -> its report entry. */
export type MaestroReportsSlice = Record<string, MaestroReportEntry>;

/**
 * One route's handoff entry in the project's `handoffs` slice.
 *
 * `id` is the `"<sender>/<receiver>"` pair itself — unlike `MaestroReportEntry.id` there is no
 * indirection to a differently-named body, because the global store is one table keyed by the pair
 * (see `handoff-defaults.ts`'s header on why it does not copy the report store's second hop). It
 * is kept as a field anyway so the entry is self-describing when read out of the map.
 *
 * `syncedFrom` is absent for a hand-authored override (`saveProjectHandoffOverride` drops it) and
 * present when the project's copy was materialized from a global default — install/update sync's
 * staleness check reads it to decide materialize / refresh / skip-as-customized.
 */
export interface MaestroHandoffEntry {
  id: string;
  syncedFrom?: { version: number; hash: string };
}

/**
 * `<project>/.claude/maestro.json`'s `handoffs` slice: `"<sender>/<receiver>"` -> its entry.
 *
 * FLAT, not nested by sender: `decideSync` takes one `SyncTracking` per tracked thing, and the
 * thing here is a pair. Both ends are BARE agent names (`maestro:test` is `test`), matching the
 * ids `handoffRoutes()` produces and the `.claude/handoffs/<sender>/<receiver>.md` path.
 */
export type MaestroHandoffsSlice = Record<string, MaestroHandoffEntry>;

/**
 * Ephemeral per-session state written to .claude/maestro_sessions/<session_id>/session.json
 * (`064`; before that, one .claude/maestro_session.json shared by every session in the project).
 *
 * `run_id` (`036`) is minted the first time this file is written in a session — see
 * `ensureSessionRunId` in `session-runtime.ts` — and stamped onto every channel file a subagent
 * writes. `SessionEnd` deletes the session's whole directory, so the next run necessarily mints a
 * different one; that is the whole mechanism that keeps a channel delivery from being inlined into
 * an unrelated, later run as if it were fresh. Since `064` the id is also per SESSION rather than
 * per project, so two concurrent sessions no longer share one and cross-stamp each other's lanes.
 */
export interface MaestroSession {
  workflow: string | null;
  generated_instances: string[];
  run_id?: string | null;
  /**
   * The task-queue file this session runs (`NNN-slug.md`), recorded by
   * `maestro-set-session-workflow.cjs --task`. Its numeric prefix names the session's channel scope
   * (`task-NNN`, `144`); with none the scope is `session-<id8>` — see `channelScopeOf` in
   * `handoff-channels.ts`.
   */
  active_task?: string | null;
  /**
   * Present only while a team meeting runs in this session (`/maestro-team-meeting`). Its
   * `participants` get meeting-mode treatment from the hooks: no HANDOFF routing, no channel
   * delivery or stamping, log entries marked `meeting: true`, writes confined to the meeting
   * directory. Removed by `maestro-team-meeting.cjs end` and by `maestro-set-session-workflow.cjs`.
   * See `meeting-mode.ts`.
   */
  meeting?: MaestroMeetingState | null;
  /**
   * Present only while a closed team meeting's approved changes are being applied by owner runs
   * (`081`). Its `agents` get owner-run treatment from the hooks: their own skills and a notice, but
   * no HANDOFF routing, payload instructions, channel delivery or stamping, log entries marked
   * `owner_run: true` (never a resume target). Removed by `maestro-team-meeting.cjs owner-runs-done`
   * and by `maestro-set-session-workflow.cjs`. See `meeting-mode.ts`.
   */
  owner_runs?: MaestroOwnerRunsState | null;
  /**
   * Handoff problems the SubagentStop hook detected and the orchestrator has not read yet (`083`):
   * a workflow agent that ended with no HANDOFF line, or with a FAIL verdict and HANDOFF: success.
   * Read-and-cleared by `maestro-task-status.cjs handoff-issues`.
   */
  handoff_issues?: HandoffIssueRecord[];
  /**
   * Interim stops awaiting their verdict (`160`), keyed by `agent_id`: a workflow agent stopped with no
   * hand-back, which may be mid-run (waiting on background work) or may be its final stop. Written by
   * the SubagentStop hook, cleared when that agent is resumed (SubagentStart) or stops with a judged
   * hand-back, and promoted to a `missing` issue by `maestro-task-status.cjs handoff-issues` once
   * the orchestrator has moved on. See `interim-stop.ts`.
   */
  pending_interim?: Record<string, PendingInterimStop>;
  /**
   * Hand-backs the hand-back gate refused (`275`), keyed by `agent_id`: one per agent, so a second
   * wrong hand-back in the same run (same `run_since`) goes through and is flagged by the stop hook.
   * Written by `maestro-handback-gate.js`, cleared when that agent is resumed (SubagentStart). See
   * `handback-gate.ts`.
   */
  handback_refusals?: Record<string, HandbackRefusal>;
  /**
   * Channel files handed to a RESUMED agent by path (`088`), keyed by that agent's `agent_id`.
   * Written by `maestro-resume-target.cjs` (which prints them as `deliver:` lines for the
   * orchestrator's SendMessage), retired and removed by the resumed run's own SubagentStop. A resume
   * never receives SubagentStart's `additionalContext`, so the file must survive until then.
   */
  resume_deliveries?: Record<string, ResumeDelivery[]>;
  /**
   * Same-run channel files a COLD start named by path because they did not fit its starting context
   * (`300`), keyed by that agent's `agent_id`, same shape as `resume_deliveries`. Written by
   * SubagentStart, retired and removed by that agent's own SubagentStop (`via: "path"`).
   */
  path_deliveries?: Record<string, ResumeDelivery[]>;
  /**
   * `361` (F9): the channel round each agent run's current stretch was given, keyed by `agent_id`: in
   * its cold route text (SubagentStart) or in the `write:` part of its resume (next-action,
   * `maestro-resume-target.cjs`). The payload checkers count a sender's file only when its round is at
   * least this; no record keeps the older rule (any round written since the run started).
   */
  payload_rounds?: Record<string, number>;
  /** The orchestrator's own success-path tracker, the fallback when TaskCreate is unavailable (`083`). */
  plan?: SessionPlan | null;
  /**
   * Agent runs whose hand-back already advanced the plan (`348`), keyed `<agent_id>@<run start ms>`
   * (`runKey` in `next-action.ts`), valued with when. Keyed per RUN, never per agent id: a resume keeps
   * the id and is a new run. The stop hook skips its interim and issue writes for a settled run.
   */
  settled_runs?: Record<string, string>;
  /**
   * This session's name for cross-session messages (`113`): `maestro-<id8>` / `maestro-mgr-<id8>`
   * recorded by the first /maestro or /maestro-manager entrance, or the user's own custom title.
   * Written by `session-name.ts` only; the epic and claim CLIs prefer it over a passed-in name.
   */
  session_name?: string;
  /** Which entrance recorded `session_name` first. */
  session_name_role?: SessionNameRole;
  /** True when `session_name` is the user's own title (`--name`, `/rename`), not a derived one. */
  session_name_custom?: boolean;
  /** True once a hook applied `session_name` as the session title (UserPromptSubmit applies it once). */
  session_name_applied?: boolean;
}

/** The two entrances that name a session (`113`). */
export type SessionNameRole = "worker" | "manager";

export interface MaestroOwnerRunsState {
  meeting_id: string;
  /** BARE agent names whose runs are owner runs. */
  agents: string[];
  started_at: string;
}

/** One interim stop not yet resolved (`160`). */
export interface PendingInterimStop {
  ts: string;
  agent: string;
  agent_id: string;
  /** Set once another agent was dispatched after this stop: the orchestrator moved on. */
  moved_on?: boolean;
  /** Set once `handoff-issues` has shown it once without a resume since. */
  seen?: boolean;
  /** The agent's transcript, re-read at promotion to catch a hand-back flushed after the stop's wait. */
  transcript_path?: string;
  /** This run's dispatch time (ms), the run boundary for that re-read. */
  run_since?: number;
  /** The hook's project dir and channel scope, so the late re-judgement checks the same payload lanes. */
  cwd?: string;
  scope?: string;
}

/** One refused hand-back (`275`): the mark that keeps the gate to one refusal per run. */
export interface HandbackRefusal {
  ts: string;
  agent: string;
  agent_id: string;
  /** The run's start (`runStartedAt`, ms), or null when the log has no dispatch for it. */
  run_since: number | null;
  /** The refused call's id (PreToolUse `tool_use_id`), skipped by the stop hook's transcript read. */
  tool_use_id?: string;
  /** The label written, null when the report had no HANDOFF line. */
  label: string | null;
  /** Why it was refused: `missing`, `contradiction` or `unrouted`. */
  kind: string;
  /** `395`: refusals made in this run (absent on an older mark: one). */
  count?: number;
  /** `395`: every label refused in this run, lower-cased, `""` for no HANDOFF line. */
  labels?: string[];
  /** `395`: every refused call's id in this run; `tool_use_id` stays the first. */
  tool_use_ids?: string[];
}

export interface HandoffIssueRecord {
  ts: string;
  agent: string;
  agent_id: string;
  /** `missing_payload` (`087`/`088`): a route's channel file was not written, or a loop-back's expected file is absent. */
  /** `unrouted` (`108`): a condition label the active workflow has no edge for. */
  /** `blocked`: the agent ended `HANDOFF: blocked` (setup or environment only the user can fix). */
  /** `near_miss` (`198`): the label fits exactly one edge; it was routed there (non-blocking). */
  /** `plan_mismatch` (`348`): a report matched two planned steps of its agent type, so none was marked. */
  kind: "missing" | "contradiction" | "missing_payload" | "unrouted" | "blocked" | "near_miss" | "plan_mismatch";
  verdict: "SUCCESS" | "FAIL" | null;
  label: string | null;
  message: string;
  /** Project-relative channel files a `missing_payload` issue is about. */
  files?: string[];
  /** `near_miss`: the exact label of the edge taken. */
  edge?: string;
  /** `unrouted` with a label that fit two or more edges: those edges' labels. */
  candidates?: string[];
  /** `457`: a `missing_payload` that is reported while the route goes on (a cold review fix's test payload). */
  non_blocking?: true;
}

/** One channel file handed to a resumed agent by path (`088`). */
export interface ResumeDelivery {
  /** Project-relative, e.g. `.claude/channels/task-144/backend/reviewer.1.md`. */
  file: string;
  sender: string;
  /** The session `run_id` the file was stamped with when it was handed over. */
  run_id: string;
}

/** `348`: `skipped` is finished like `done` (a step a conditional edge or the model passed over). */
export type PlanStepStatus = "pending" | "done" | "skipped";

export interface SessionPlan {
  steps: { label: string; status: PlanStepStatus }[];
  updated_at: string;
  /** When the plan was built (`348`): hand-backs logged before it never advance it. */
  created_at?: string;
  /** The workflow it was built from (`348`), so a re-record of the same workflow keeps it. */
  workflow?: string;
  /** Loop-backs applied; each starts a new review round (`130`). */
  loopbacks?: number;
  /**
   * `361` (F12): the highest channel round any sender had used in the scope when this plan was built
   * fresh over existing lane files, so channel file names (`channelRound`) continue above it. Never
   * read by the review stop's round.
   */
  round_base?: number;
  /** `348`: the step a condition edge routed to, while it is unfinished; the next action names it. */
  route_target?: number;
  /**
   * `401`: the `@<instance>` label a condition edge routed to that has no plan step (`@refactor`, a cold
   * reviewer). Its only home: the hook, `next` and `plan-step` all read it, so the next action names it
   * (or WAITs while it runs) until any report of that target's agent clears it.
   */
  off_plan_target?: string;
  /**
   * `373`: the orchestrator stops whose full instructions `maestro-task-status.cjs stop <name>` already
   * printed in this run, valued with when. A later call prints one reminder line instead.
   */
  stops_shown?: Record<string, string>;
  /**
   * `373`: the `active_task` (or null) `stops_shown` was recorded for. A different active task is a new
   * run: its stops print in full again (`stopShownAt`).
   */
  stops_task?: string | null;
}

export interface MaestroMeetingState {
  id: string;
  mode: "review" | "post-mortem";
  /** Absolute path of `<session dir>/meeting/` — informational; the write guard recomputes it. */
  dir: string;
  /** BARE agent names that take part. Only these get meeting-mode treatment. */
  participants: string[];
  started_at: string;
}

/** What a manager recorded when it saw its channel blocked. */
export interface ChannelsBlockedReport {
  reportedAt: string;
  /** The epic whose manager reported it. */
  epic: string;
  /** The manager's session name, when it gave one. */
  by: string | null;
}

/** The values the /maestro page shows for the setting; every one is derived here, none in the renderer. */
export interface ManagerChannelsView {
  /** The resolved `manager_channels` setting. */
  enabled: boolean;
  /** The marketplace the maestro plugin is installed from, or null (then no flag is added). */
  marketplace: string | null;
  /** The bare start command with the flag, or null without a marketplace. */
  launchPrefix: string | null;
  /** The full manual start command with an `<epic>` placeholder (flag last), or null without a marketplace. */
  manualCommand: string | null;
  /** Set while enabled and the marketplace cannot be found: the manager starts without the flag. */
  marketplaceWarning: string | null;
  /** The recorded blocked report, whatever the setting says. */
  blockedReport: ChannelsBlockedReport | null;
  /** Set only while enabled and a manager reported the channel blocked. */
  blockedWarning: string | null;
  dialogNotice: string;
  policyNotice: string;
}

// `263`: the real prune's report (see worker-prune.ts); here so the renderer-safe shared/ipc.ts can name it.
/** Free space on the host volume holding Docker's data. `path` is the folder that was measured. */
export interface HostFree {
  path: string;
  bytes: number;
}

/** One `docker system df` row as Docker prints it (human units, e.g. "1.2GB"); null when unreadable. */
export interface DockerUsage {
  images: string | null;
  containers: string | null;
  buildCache: string | null;
}

/** What one prune run did, as data. Every number that could not be read is null (shown as "unknown"). */
export interface PruneReport {
  /** "ready": docker answered; "missing": the docker command is not installed; "not-running": it is, the daemon did not answer. */
  docker: "ready" | "missing" | "not-running";
  dryRun: boolean;
  /** Stopped worker containers removed (or, in a dry run, that would be). */
  removedContainers: string[];
  /** Worker images removed (or that would be), with their size in bytes. */
  removedImages: Array<{ ref: string; bytes: number }>;
  /** Bytes freed by the removed images (worker-prune's byte total). */
  imageBytes: number;
  /** The build cache step: `requested` false when the option was not given or it was a dry run. */
  buildCache: { requested: boolean; ran: boolean; reclaimedBytes: number | null; error?: string };
  /** imageBytes plus the build cache bytes Docker reported; null bytes count as unknown only when the cache step ran and reported none. */
  freedBytes: number | null;
  /** Host disk free space after the run (label it so), or null = unknown. */
  hostFree: HostFree | null;
  /** `docker system df` after the run, as reported by Docker. */
  dockerUsage: DockerUsage;
  /** Failures a person should see: refused removals, failed queries, a failed cache prune. */
  problems: string[];
  /** The one-line lag note; always present. */
  note: string;
}
