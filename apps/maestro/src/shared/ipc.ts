// The IPC contract, shared by main / preload / renderer.
//
// This file is the seam that replaces TanStack Start's server functions. Where the web app had
// `createServerFn().handler()` — a function whose body was stripped from the client bundle by a
// build step — the desktop app has an explicit typed channel. The boundary is now enforced by
// the process split rather than by a convention about which helpers may be exported, which is
// what retires the whole "Server-only code and the client bundle" hazard class.
//
// Mostly type-only, so the renderer can use these types without pulling node in. One deliberate
// exception: a handful of runtime values re-exported from the renderer-safe `contracts.ts`
// (see the re-export below) — the renderer needs the actual arrays, not just their types, to
// render pickers like the Agent Types tab's Select and the Skills tab's tag editor.

// Imported from `../core/contracts.js`, NOT `../core/index.js`. The barrel re-exports fs and
// child_process; pulling a type from it would drag all of that into the renderer's type graph.
// `contracts.ts` is interfaces only. One word apart in an import line, so test/isolation.test.ts
// asserts nothing under src/{shared,preload,renderer} reaches past the renderer-safe modules.
import type {
  PruneReport,
  ManagerChannelsView,
  MaestroConfigV3,
  MaestroInstanceV3,
  MaestroNodeV3,
  MaestroEdgeV3,
  MaestroWorkflowV3,
  MaestroRuleV3,
  MaestroWorkflowsSlice,
  MaestroRulesSlice,
  MaestroSkillListsSlice,
  MaestroTaskRoutingSlice,
  MaestroWorkerModelSlice,
  MaestroWorkerRuntimeSlice,
  MaestroWorkerImageSlice,
  MaestroWorkerSecretsSlice,
  MaestroWorkerServicesSlice,
  MaestroWorkerSkipPluginsSlice,
  MaestroOpenClosedManagersSlice,
  MaestroProjectTagsSlice,
  ConfigSlice,
  MaestroReportEntry,
  MaestroReportsSlice,
  DiscoveredDefinition,
  ProjectRule,
  TreeNode,
  MaestroTask,
  EpicOverview,
  ManagerAvatar,
  ClosedManager,
  ManagersSnapshot,
  ManagerStartLine,
  ManagerTaskRef,
  ManagerPage,
  ManagerPageResult,
  ManagerPickResult,
  ManagerReplyResult,
  ManagerFocusResult,
  ManagerCompletions,
  ManagerCompletionsResult,
  CompletionEntry,
  ManagerAnswerResult,
  ManagerMenu,
  ManagerMenuButton,
  ManagerOpenReviewResult,
  ManagerConversationEntry,
  ManagerPinnedQuestion,
  ManagerQuestionOption,
  ManagerToolCall,
  ManagerWorkerState,
  ManagerWorkerTab,
  ManagerWorkersResult,
  WorkerActivity,
  WorkerConversation,
  WorkerConversationEntry,
  WorkerConversationResult,
  SessionLogEntry,
  SessionLogHandoffIssue,
  WorktreeTabInfo,
  WorktreeTabState,
  WorktreeOpenResult,
  ChannelDelivery,
  PendingLane,
  SaveResult,
  RepoDetection,
  ConfigIssue,
  GeneratedAgentInfo,
  NamedStepRequest,
  StepPayload,
  SkillRefReport,
  DanglingSkillRef,
  UnavailableReason,
  InstallStatus,
  InstallReport,
  ReportSyncSummary,
  ResolvedReport,
  ReportDefault,
  HandoffSyncSummary,
  ResolvedHandoff,
  ResolvedHandoffRoute,
  HandoffDefault,
  HandoffDefaultsListing,
  UninstallPlan,
  UninstallReport,
  ClaudeRequest,
  ClaudePreview,
  ClaudeWriteTarget,
  ClaudeReadScope,
  ClaudeReadDirectory,
  ClaudePermissionRule,
  HandoffContext,
  ReadScopeOrigin,
  SettingsTier,
  SettingsPermissions,
  SettingsSourceInfo,
  ClaudeOutputChunk,
  ClaudeRunResult,
  PermissionAnswer,
  PermissionChoice,
  PermissionDetail,
  PermissionDiff,
  PermissionOutcome,
  PermissionPrompt,
  AgentQuestion,
  AgentQuestionOption,
  QuestionChoice,
  QuestionPrompt,
  QuestionSelection,
  RefusalSource,
  ResumableSession,
  ResumeDisclosure,
  ResumeRead,
  GrantScope,
  SessionGrant,
  SessionGrantOption,
  SessionPermissionUpdate,
  SessionEffort,
  SessionEndReason,
  SessionEvent,
  SessionInfo,
  SessionModel,
  SessionSpend,
  SessionWrite,
  SpendCeiling,
  CreateOptions,
  CreateRequest,
  MarketplaceEntry,
  ScaffoldResult,
  InstalledPluginInfo,
  MarketplacePluginInfo,
  DefinitionSummary,
  CuratedPlugin,
  RuleLibraryEntry,
  ClaudeCommand,
  DocMeta,
  DocSection,
  DocContent,
  GlobalDocsData,
  CcusageSource,
  UsageStats,
  UsageStatsPreview,
  UsageStatsResult,
  UsageStatsView,
  UsageTotals,
  AvatarCategory,
  AvatarPartOption,
  AvatarLayers,
  AgentType,
  AgentDescriptionResult,
  AgentContentResult,
  AgentForkResult,
  AgentForkRecord,
  AgentSyncAction,
  AgentSyncApplyResult,
  AgentSyncEntry,
  AgentSyncSummary,
  DiffLine,
} from "../core/contracts.js";

// The one runtime (non-type) import in this file. `contracts.ts` is renderer-safe — no fs, no
// child_process — so a VALUE from it costs the renderer nothing; the tag editor needs the actual
// seven-entry array to render one toggle per tag, not just the type. `AVATAR_CATEGORIES`/
// `AVATAR_PARTS` are here for the same reason: the avatar picker renders one row per category and
// one swatch per option, not just the types. `AGENT_TYPES` is the Agent Types tab's Select options.
export {
  GLOBAL_TAG,
  AVATAR_CATEGORIES,
  STEP_PAYLOADS,
  AVATAR_PARTS,
  AVATAR_REQUIRED_CATEGORIES,
  EYE_RECOLOR_SHAPES,
  HAIR_RECOLOR_SHAPES,
  HEX_COLOR_RE,
  AGENT_TYPES,
  EDITABLE_AGENT_SOURCES,
  isEditableAgentSource,
} from "../core/contracts.js";

export type {
  MaestroConfigV3,
  MaestroInstanceV3,
  MaestroNodeV3,
  MaestroEdgeV3,
  MaestroWorkflowV3,
  MaestroRuleV3,
  MaestroWorkflowsSlice,
  MaestroRulesSlice,
  MaestroSkillListsSlice,
  MaestroTaskRoutingSlice,
  MaestroWorkerModelSlice,
  MaestroWorkerRuntimeSlice,
  MaestroWorkerImageSlice,
  MaestroWorkerSecretsSlice,
  MaestroWorkerServicesSlice,
  MaestroWorkerSkipPluginsSlice,
  MaestroOpenClosedManagersSlice,
  MaestroProjectTagsSlice,
  ConfigSlice,
  MaestroReportEntry,
  MaestroReportsSlice,
  DiscoveredDefinition,
  ProjectRule,
  TreeNode,
  MaestroTask,
  EpicOverview,
  ManagerAvatar,
  ClosedManager,
  ManagersSnapshot,
  ManagerStartLine,
  ManagerTaskRef,
  ManagerPage,
  ManagerPageResult,
  ManagerPickResult,
  ManagerReplyResult,
  ManagerFocusResult,
  ManagerCompletions,
  ManagerCompletionsResult,
  CompletionEntry,
  ManagerAnswerResult,
  ManagerMenu,
  ManagerMenuButton,
  ManagerOpenReviewResult,
  ManagerConversationEntry,
  ManagerPinnedQuestion,
  ManagerQuestionOption,
  ManagerToolCall,
  ManagerWorkerState,
  ManagerWorkerTab,
  ManagerWorkersResult,
  WorkerActivity,
  WorkerConversation,
  WorkerConversationEntry,
  WorkerConversationResult,
  SessionLogEntry,
  SessionLogHandoffIssue,
  ChannelDelivery,
  PendingLane,
  SaveResult,
  RepoDetection,
  ConfigIssue,
  GeneratedAgentInfo,
  NamedStepRequest,
  StepPayload,
  SkillRefReport,
  DanglingSkillRef,
  UnavailableReason,
  InstallStatus,
  InstallReport,
  ReportSyncSummary,
  ResolvedReport,
  ReportDefault,
  HandoffSyncSummary,
  ResolvedHandoff,
  ResolvedHandoffRoute,
  HandoffDefault,
  HandoffDefaultsListing,
  UninstallPlan,
  UninstallReport,
  ClaudeRequest,
  ClaudePreview,
  ClaudeWriteTarget,
  ClaudeReadScope,
  ClaudeReadDirectory,
  ClaudePermissionRule,
  HandoffContext,
  ReadScopeOrigin,
  SettingsTier,
  SettingsPermissions,
  SettingsSourceInfo,
  ClaudeOutputChunk,
  ClaudeRunResult,
  PermissionAnswer,
  PermissionChoice,
  PermissionDetail,
  PermissionDiff,
  PermissionOutcome,
  PermissionPrompt,
  AgentQuestion,
  AgentQuestionOption,
  QuestionChoice,
  QuestionPrompt,
  QuestionSelection,
  RefusalSource,
  ResumableSession,
  ResumeDisclosure,
  ResumeRead,
  GrantScope,
  SessionGrant,
  SessionGrantOption,
  SessionPermissionUpdate,
  SessionEffort,
  SessionEndReason,
  SessionEvent,
  SessionInfo,
  SessionModel,
  SessionSpend,
  SessionWrite,
  SpendCeiling,
  CreateOptions,
  CreateRequest,
  MarketplaceEntry,
  ScaffoldResult,
  InstalledPluginInfo,
  MarketplacePluginInfo,
  DefinitionSummary,
  CuratedPlugin,
  RuleLibraryEntry,
  ClaudeCommand,
  DocMeta,
  DocSection,
  DocContent,
  GlobalDocsData,
  CcusageSource,
  UsageStats,
  UsageStatsPreview,
  UsageStatsResult,
  UsageStatsView,
  UsageTotals,
  AvatarCategory,
  AvatarPartOption,
  AvatarLayers,
  AgentType,
  AgentDescriptionResult,
  AgentContentResult,
  AgentForkResult,
  AgentForkRecord,
  AgentSyncAction,
  AgentSyncApplyResult,
  AgentSyncEntry,
  AgentSyncSummary,
  DiffLine,
};

/** A project the app has opened, as remembered in the recent-projects list. */
export interface ProjectRef {
  root: string;
  name: string;
  lastOpened: string;
}

export interface ProjectState {
  /** null before the user has picked a project. */
  current: ProjectRef | null;
  recent: ProjectRef[];
}

/** Everything the /workflows route needs to render, in one round trip. */
export interface WorkflowsData {
  projectRoot: string;
  config: MaestroConfigV3;
  /**
   * True when the project has no maestro.json and `config` is the starter seed rather than
   * anything on disk. The canvas opens populated, but nothing is persisted until the user saves.
   */
  seeded: boolean;
  /**
   * How the starter chain was chosen, and why — null once the project has a `maestro.json`, since
   * the config on disk is the user's answer and re-deriving one would be noise.
   *
   * Carried on the same payload as the seed rather than fetched from its own channel: the evidence
   * has to describe the chain the canvas is actually showing, and two round trips could disagree.
   */
  detection: RepoDetection | null;
  agents: DiscoveredDefinition[];
  skills: DiscoveredDefinition[];
  /**
   * Duplicate-agent-type collisions in `config` (`041`) — the canvas itself refuses to create one,
   * so this is what catches a hand-edit or a merge conflict that did. Empty on a healthy config.
   */
  configIssues: ConfigIssue[];
}

/** Everything the /rules route needs. */
export interface RulesData {
  projectRoot: string;
  config: MaestroConfigV3;
  seeded: boolean;
  tree: TreeNode[];
  projectRules: ProjectRule[];
  vibeRules: string[];
  /** False when the vibe-rules CLI isn't on PATH — the UI says so instead of listing nothing. */
  vibeRulesAvailable: boolean;
}

/**
 * Everything the /tools dashboard needs, in one round trip.
 *
 * ONE channel for four tabs, not four channels. help-server fetched each of these from its own
 * `createServerFn` and paid for it twice over: `getProjectMarketplace` and `getCuratedPlugins`
 * each re-read `installed_plugins.json` to decide their own `isInstalled` flags. The same lesson
 * as /rules in M2 — a view's tabs are one view, and a payload assembled in one pass cannot have
 * two tabs disagreeing about what is installed.
 */
export interface ToolsData {
  /** "" when no project is open; the route says so rather than rendering four empty tables. */
  projectRoot: string;
  installedPlugins: InstalledPluginInfo[];
  projectMarketplace: MarketplacePluginInfo[];
  curated: CuratedPlugin[];
  ruleLibrary: RuleLibraryEntry[];
  commands: ClaudeCommand[];
  /** The global Marketplace tab's primary content — every marketplace known to this machine. */
  marketplaces: MarketplaceEntry[];
  /** The new Rules tab: local-only, since no global rule tier exists anywhere in this codebase. */
  projectRules: ProjectRule[];
  agents: DiscoveredDefinition[];
  skills: DiscoveredDefinition[];
}

/** The doc list and the search corpus — both of which every docs view needs at once. */
export interface DocsData {
  projectRoot: string;
  docs: DocMeta[];
  /**
   * Every doc split at its headings. Carried alongside the list rather than fetched when the user
   * starts typing: search has to answer on the first keystroke, and the corpus is the same bytes
   * the list was built from, so a second read could only introduce a disagreement.
   */
  sections: DocSection[];
}

/** What `/maestro`'s post-install Project Tags section needs, in one round trip. */
export interface ProjectTagsData {
  /** The full global catalog — every entry the /templates tab has added. */
  catalog: string[];
  /** The open project's own `maestro.json.project_tags`, or `[]` when absent. */
  selected: string[];
}

/**
 * What `/maestro`'s skill pickers need, and what they write back: the ordered Maestro start,
 * To-maestro-tasks start, Maestro end and maestro-manager epic start and end lists. The app writes
 * `maestro.json.start_skills` / `end_skills` here; `maestro-step1-gates.cjs`, `maestro-end-skills.cjs`
 * and `maestro-epic.cjs boundary` read them at invocation time through the SAME `resolveSkillLists`.
 *
 * `192`: `landing_skill` is the one landing skill (a skill id, or `null` for none). A read always
 * carries it and never lists it in `end_skills.maestro`; a write that leaves it out keeps the stored
 * value. `193`: `pr_skill` (the pull-request skill `land-the-task-with-pr` opens its PR with) follows the
 * same rule.
 */
export interface SkillListsData {
  /** Resolved, never raw: a project with no `start_skills` reads back as empty lists. */
  skillLists: MaestroSkillListsSlice;
}

/**
 * What `/maestro`'s Step 4 task-routing checkbox needs, and what it writes back. The sibling of
 * `SkillListsData` for `use_maestro_tasks` (`046`) — the app writes `maestro.json.use_maestro_tasks`
 * here, and `maestro-step4-gate.cjs` reads it at invocation time to print the Step 4 directive.
 */
export interface TaskRoutingData {
  /** Resolved via `resolveUseMaestroTasks`, never raw: absent or non-boolean reads back as false. */
  useMaestroTasks: boolean;
}

/**
 * What the worker-model field needs: the project's `worker_model` (`134`), which the epic tooling
 * turns into `--model <value>` on every worker launch command it prints.
 */
export interface WorkerModelData {
  /** Resolved via `resolveWorkerModel`, never raw: unset, blank or non-string reads back as "". */
  workerModel: string;
}

/**
 * `181`: what the /maestro page's Worker runtime control needs. Both values are RESOLVED, never raw
 * (`resolveWorkerRuntime`, `resolveManagerApproval`): an absent, blank or unknown `worker_runtime`
 * reads back "host", and anything but boolean `true` reads back `managerApproval: false`.
 */
/**
 * `245`: what the /maestro page's "Closed managers" control needs. `mode` is RESOLVED
 * (`resolveOpenClosedManagers`: absent or unknown reads "ask"); `always` is the resolved slug list.
 * `set` writes the `open-closed-managers` slice (only those two keys) and returns what is stored.
 */
export interface OpenClosedManagersData {
  mode: "ask" | "auto" | "never";
  always: string[];
}

/**
 * `251`: what the /maestro page's "Worker spawning" control needs. Both values are RESOLVED
 * (`resolveAutoSpawnWorkers`: only `true` reads true; `resolveMaxParallelWorkers`: a whole number of at
 * least 1, else 5). `set` writes the `manager-spawn` slice (only those two keys) and returns what is stored.
 */
export interface ManagerSpawnData {
  autoSpawnWorkers: boolean;
  maxParallelWorkers: number;
}

/**
 * `249`: what the /maestro page's "Improve manager-worker communication with channels" control needs: the
 * resolved `manager_channels` setting plus every derived value (marketplace, the manual start command, the
 * blocked-channels warning and its source, the dialog notice). `set` writes the `manager-channels` slice
 * (only `manager_channels`) and returns the view as it is now.
 */
export type ManagerChannelsData = ManagerChannelsView;

/**
 * `266`: what the /maestro page's plain-questions toggle needs: the resolved `manager_plain_questions`
 * setting. `set` writes the `manager-plain-questions` slice (only `manager_plain_questions`) and returns
 * the value as it is now.
 */
export interface ManagerPlainQuestionsData {
  enabled: boolean;
}

export interface WorkerRuntimeData {
  workerRuntime: "host" | "docker";
  managerApproval: boolean;
  /**
   * `194`: `approvals_in_manager`, resolved (only boolean `true` reads back true). Independent of
   * `workerRuntime`. Reads always carry it; on `set`, leaving it out keeps the stored value. The
   * control's description must say that on the host this is permission-level protection, not the
   * isolation a Docker worker has. It must also say that a Docker worker cannot detect a dead
   * manager and may wait at the stop, and name `approval-request --unreachable`, run in the
   * worker's own pane, as the way to unblock it.
   */
  approvalsInManager?: boolean;
  /**
   * `187`: `worker_code_mode`, resolved (`resolveWorkerCodeMode`: true only when the runtime is docker
   * and the stored value is boolean `true`). Reads always carry it; on `set`, leaving it out keeps the
   * stored value and Host never keeps it. The control's description must say that Code Mode needs a
   * full model id (an alias in `worker_model` is resolved, anything else refused at launch), that it
   * takes effect for workers launched afterwards, and that a resumed worker keeps the value it started with.
   */
  workerCodeMode?: boolean;
}

/**
 * `262`: the project's `worker_image` as the /maestro page edits it. `apt` is the package names, `rust` an exact
 * version or "". Reads never reject: a stored value that fails `parseWorkerImage` reads back empty with its
 * message in `invalid`. `set` re-validates in main with the same `parseWorkerImage` and rejects with its message.
 * `286`: `dockerfile` is the repo-relative path of the project's Dockerfile fragment, or "". The page shows it
 * read-only; `set` keeps it as the file holds it (`workerImageSave`).
 */
export interface WorkerImageData {
  apt: string[];
  rust: string;
  dockerfile: string;
  invalid?: string;
}

/**
 * `285`: the project's `worker_env_file` and `worker_credentials` as the /maestro page edits them: paths as
 * written ("" for unset) and the variable -> file map. Reads never reject: a stored value that fails
 * `parseWorkerSecrets` reads back empty with its message in `invalid`. `set` re-validates in main with the
 * same `parseWorkerSecrets` (shape, reserved names, a path inside the repository or a task worktree) and
 * rejects with its message. Whether the paths exist is checked by the launcher at every launch and resume.
 * No value from either file ever travels here.
 */
export interface WorkerSecretsData {
  envFile: string;
  credentialsDir: string;
  credentialsEnv: Record<string, string>;
  invalid?: string;
}

/**
 * `287`: the project's `worker_services` as the /maestro page edits it: compose service names of the main
 * checkout's compose file, in order. Reads never reject: a stored value that fails `parseWorkerServices` reads
 * back empty with its message in `invalid`. `set` re-validates the shape in main and rejects with its message.
 */
export interface WorkerServicesData {
  services: string[];
  invalid?: string;
}

/**
 * `279`: the project's `worker_skip_plugins` as the /maestro page edits it: plugin ids (`name@marketplace`) the
 * Docker worker image leaves out, in order. Reads never reject: a stored value that fails `parseWorkerSkipPlugins`
 * reads back empty with its message in `invalid`. `set` re-validates in main and rejects with its message.
 */
export interface WorkerSkipPluginsData {
  plugins: string[];
  invalid?: string;
}

/** `181`: the Docker daemon line of the readiness check. */
export interface WorkerDockerReadiness {
  reachable: boolean;
  /** One short line to show: the server version when reachable, else why not. */
  detail: string;
}

/**
 * `181`: both readiness lines for Docker workers, computed in the MAIN process. The token file is
 * checked by existence only: its contents are never read, so they cannot appear here.
 */
export interface WorkerReadinessData {
  docker: WorkerDockerReadiness;
  token: {
    exists: boolean;
    /** Where the launcher looks for the token file (a path, never the token), e.g. to tell the user where to save it. */
    path: string;
  };
}

/**
 * `181`: the outcome of one run of the project's worker launcher (`image` or `prune --dry-run`).
 * Never a rejection: a missing launcher, a failed build or a locked-out wait all come back here.
 */
export interface WorkerLauncherResult {
  /** The launcher exited 0. */
  ok: boolean;
  /** Its exit code; null when it never ran (launcher not installed) or was killed (timeout). */
  exitCode: number | null;
  /** What it printed, stdout then stderr, only the last ~20000 characters. Show it as preformatted text. */
  output: string;
}

/**
 * `263`: the outcome of the real prune (`prune --build-cache --json`): the launcher's run plus its report as data.
 * Never a rejection. `report` is null when the launcher never ran (not installed, no project, killed) or printed no
 * report; `output` then says why. When `report` is set, show: what was removed, `freedBytes` (worker images plus
 * the build cache Docker reported), `hostFree` labelled "host disk free space", `dockerUsage` labelled "as reported
 * by Docker", and `note`; a null value is shown as "unknown". `report.docker !== "ready"` means nothing changed.
 */
export interface WorkerPruneResult extends WorkerLauncherResult {
  report: PruneReport | null;
}

export type SaveInput = ConfigSlice;

export const IPC = {
  projectGet: "project:get",
  projectPick: "project:pick",
  projectOpen: "project:open",
  projectForget: "project:forget",

  workflowsData: "data:workflows",
  workflowsReseed: "data:reseed",
  skillRefReport: "data:skill-refs",
  /** `351`: the open project's named steps and their generated agents. */
  generatedAgents: "data:generated-agents",
  /** `351`: build the instance for a named step (pure; a workflows save writes it). */
  namedStep: "config:named-step",
  rulesData: "data:rules",
  toolsData: "data:tools",
  docsData: "data:docs",
  docContent: "data:doc",
  // The global Docs page's two corpora, NOT gated on an open project — see `src/core/global-docs.ts`.
  // A separate pair from `docsData`/`docContent` rather than the same channel widened, because the
  // per-project reader's slug space and the global one's are different files on disk; a single
  // channel would have to smuggle "which corpus" into what is otherwise the same shape.
  globalDocsData: "data:global-docs",
  globalDocContent: "data:global-doc",
  configSave: "config:save",

  // `/maestro`'s post-install Project Tags section: the global catalog plus the OPEN project's own
  // selection, in one round trip — no route loader here, this page fetches imperatively like its
  // existing `install:status` call. `project:tags:set` is the write path: saves the project-tags
  // slice, then unions in any bundled agent that newly matches one of the ADDED tags (never removes
  // one on uncheck — that stays a manual /workflows edit). See `project:tags:set` in `main/ipc.ts`.
  projectTagsData: "data:project-tags",
  projectTagsSet: "project:tags:set",

  // `/maestro`'s three skill pickers (Maestro start, To-maestro-tasks start, Maestro end).
  // `data:skill-lists` reads the project's resolved lists (the empty lists when no
  // project is open, so the card can render on a route reachable in that state);
  // `project:skill-lists:set` saves the `skill-lists` slice and returns what was saved. No second
  // cross-slice write: a start/end skill implies nothing about which agents the project has.
  skillListsData: "data:skill-lists",
  skillListsSet: "project:skill-lists:set",

  // `/maestro`'s Step 4 task-routing checkbox — the `use_maestro_tasks` sibling of the pair above
  // (`046`, `048`). `data:task-routing` reads the project's resolved value (false when no project
  // is open, same fallback as `data:skill-lists`); `project:task-routing:set` saves the `task-routing`
  // slice and returns what was saved. Also no second cross-slice write, same reasoning as the skill lists.
  taskRoutingData: "data:task-routing",
  taskRoutingSet: "project:task-routing:set",

  // The worker-model setting (`134`): the model epic worker sessions launch with. `data:worker-model`
  // reads the resolved value ("" when unset or no project is open); `project:worker-model:set` saves
  // the `worker-model` slice (blank clears it) and returns the resolved value that was stored.
  workerModelData: "data:worker-model",
  workerModelSet: "project:worker-model:set",

  // `181`: Docker workers and manager approval. `data:worker-runtime` reads the resolved pair;
  // `project:worker-runtime:set` writes the `worker-runtime` slice (only `worker_runtime` and
  // `manager_approval`) and returns the resolved pair now stored. `data:worker-readiness` computes the
  // daemon and token-file lines in the main process. `project:worker-image:rebuild` runs the launcher's
  // `image` for the open project and `project:worker-image:prune-dry-run` its `prune --dry-run`; both
  // resolve a `WorkerLauncherResult` and never reject on a failed run.
  workerRuntimeData: "data:worker-runtime",
  workerRuntimeSet: "project:worker-runtime:set",
  // `262`: the project's extra Docker worker image tools (`worker_image`: apt packages, a Rust version).
  // `data:worker-image` reads it; `project:worker-image:set` validates, writes the `worker-image` slice.
  workerImageData: "data:worker-image",
  workerImageSet: "project:worker-image:set",
  // `285`: a Docker worker's secrets (`worker_env_file`, `worker_credentials`). `data:worker-secrets` reads
  // them; `project:worker-secrets:set` validates and writes the `worker-secrets` slice.
  workerSecretsData: "data:worker-secrets",
  workerSecretsSet: "project:worker-secrets:set",
  // `287`: a Docker worker's compose services (`worker_services`). `data:worker-services` reads them;
  // `project:worker-services:set` validates the shape and writes the `worker-services` slice.
  workerServicesData: "data:worker-services",
  workerServicesSet: "project:worker-services:set",
  // `279`: plugins the Docker worker image leaves out (`worker_skip_plugins`). `data:worker-skip-plugins` reads
  // them; `project:worker-skip-plugins:set` validates and writes the `worker-skip-plugins` slice.
  workerSkipPluginsData: "data:worker-skip-plugins",
  workerSkipPluginsSet: "project:worker-skip-plugins:set",
  // `245`: opening a closed epic manager. `data:open-closed-managers` reads the resolved mode and
  // always-list; `project:open-closed-managers:set` writes the `open-closed-managers` slice (only
  // `open_closed_managers` and `open_closed_managers_always`) and returns what is now stored.
  openClosedManagersData: "data:open-closed-managers",
  openClosedManagersSet: "project:open-closed-managers:set",
  // `251`: `data:manager-spawn` reads the resolved auto-spawn flag and parallel-worker cap;
  // `project:manager-spawn:set` writes the `manager-spawn` slice (only `auto_spawn_workers` and
  // `max_parallel_workers`) and returns what is now stored.
  managerSpawnData: "data:manager-spawn",
  managerSpawnSet: "project:manager-spawn:set",
  // `249`: `data:manager-channels` reads the setting with its derived values; `project:manager-channels:set`
  // writes the `manager-channels` slice (only `manager_channels`) and returns the view as it is now.
  managerChannelsData: "data:manager-channels",
  managerChannelsSet: "project:manager-channels:set",
  // `266`: `data:manager-plain-questions` reads the setting; `project:manager-plain-questions:set` writes the
  // `manager-plain-questions` slice (only `manager_plain_questions`) and returns the value as it is now.
  managerPlainQuestionsData: "data:manager-plain-questions",
  managerPlainQuestionsSet: "project:manager-plain-questions:set",
  workerReadiness: "data:worker-readiness",
  workerImageRebuild: "project:worker-image:rebuild",
  workerImagePruneDryRun: "project:worker-image:prune-dry-run",
  workerImagePrune: "project:worker-image:prune",

  // The /agents page. `reportGet` resolves what's in effect for one agent (project override, else
  // global default, else none) — the SAME resolution `report-resolution.ts` gives the
  // SubagentStart hook, so the page can never show something other than what a run would actually
  // receive. `reportSave` is a plain file write, no Claude session, no token — same shape as the
  // /rules save path: it always writes a PROJECT override keyed by the agent's own name.
  reportGet: "report:get",
  reportSave: "report:save",

  // The /templates page's Reports tab — the GLOBAL tier's own write path, distinct from the pair
  // above. `reportGet`/`reportSave` always resolve/write a PROJECT override for one agent in the
  // OPEN project; these edit the machine-wide fallback every project without an override receives,
  // and need no project open at all. `templateReportsList` wraps `readAllAgentReportDefaults` —
  // every agent with a global default, keyed by agent name. `templateReportSave` calls the new
  // `writeAgentReportDefault`: a plain sqlite write, no Claude session, no token, same as
  // `reportSave` — it just bumps the edited report's `version` in the `reports` table instead of
  // writing a project file, which is what lets `report-sync.ts`'s existing staleness check pick up
  // the change on a project's next install/update.
  templateReportsList: "template:reports:list",
  templateReportSave: "template:reports:save",

  // The /templates page's Handoffs tab — the same pair one tier over, plus a DELETE, because a
  // handoff default has a full lifecycle where a report default does not: the pair roster is the
  // bundled agents crossed with themselves, so the user can create one Maestro never shipped, and
  // anything creatable has to be removable. `templateHandoffDelete` refuses a SEEDED id (main's
  // check, not the tab's) — `SEED_HANDOFFS` is the store's floor and `seedIfEmpty` only fires on a
  // store that has never been written to, so deleting a shipped pair would be irreversible. The
  // tab offers "Reset to default" for those instead, which is an ordinary save of the seed body.
  //
  // `templateHandoffsList` returns the rows AND the seeded id list (`HandoffDefaultsListing`):
  // `isSeededHandoff` lives in `handoff-seeds.ts`, which the renderer cannot import.
  templateHandoffsList: "template:handoffs:list",
  templateHandoffSave: "template:handoffs:save",
  templateHandoffDelete: "template:handoffs:delete",

  // The Handoffs tab's own project picker (`043`): a LOCAL "which project am I viewing" the tab
  // added for itself, distinct from every other channel on this page, which stays global. Reads
  // the project's `agents_available` (`readAgentsAvailable`) — no new store. `projectRoot` is validated the same way `data:tools`'s is: it must name the current
  // or a recent project, or the call falls back to the open project (or `[]` with none open).
  templateAgentsAvailable: "template:agents-available",

  // /agents' Interactions pane — the PROJECT tier for handoffs, exactly as `reportGet`/`reportSave`
  // are for reports. `handoffRoutes` answers "which routes leave this agent, and what template is
  // in effect for each" in one round trip, because the graph walk (`handoff-routes.ts`) is not
  // renderer-safe and a per-route resolve would reopen the global store once per row.
  // `handoffSave` always writes `.claude/handoffs/<sender>/<receiver>.md` and DROPS `syncedFrom`.
  handoffRoutes: "handoff:routes",
  handoffSave: "handoff:save",

  // The /templates page's Agent Types tab — backed by `agent-types.ts`'s own
  // `~/.claude/maestro-agent-types.sqlite`. `templateAgentTypesList` wraps `readAllAgentTypes`;
  // `templateAgentTypeSave` wraps `setAgentType` — a plain replace, not a version bump, since an
  // agent type has no project-tier counterpart for any sync step to compare against.
  //
  // ALSO the channel `/agents` reads/writes an agent's type through (`030`) — see `MaestroApi`'s
  // `templates` doc comment for the `projectScoped` flag that tells the two apart.
  templateAgentTypesList: "template:agent-types:list",
  templateAgentTypeSave: "template:agent-types:save",

  // The /templates page's Project Tags tab — a global CATALOG (add/remove, not per-item
  // assignment like the Reports/Agent Types pairs above), backed by `project-tags.ts`'s own
  // `~/.claude/maestro-project-tags.sqlite`. Seeded with backend/frontend/mobile — the same three
  // categories detect.ts's evidence matching looks for. Consumed by a project's own `project_tags`
  // (see `projectTagsData`/`projectTagsSet` above) and by the per-agent assignment below.
  templateProjectTagsList: "template:project-tags:list",
  templateProjectTagAdd: "template:project-tags:add",
  templateProjectTagRemove: "template:project-tags:remove",

  // The SAME tab's second section: which of the catalog's tags (or "global") each bundled/project
  // agent belongs to — a one-per-agent assignment backed by its own
  // `~/.claude/maestro-agent-project-tags.sqlite` (agent-project-tags.ts). Distinct from the
  // Agent Types tab's unrelated developer/planner/reviewer/annotator/tester classification, and
  // called "project tag" rather than "agent type" for exactly that reason — that name was taken.
  //
  // ALSO the channel `/agents` reads/writes an agent's project tag through (`030`) — see
  // `MaestroApi`'s `templates` doc comment for the `projectScoped` flag that tells the two apart.
  templateAgentProjectTagsList: "template:agent-project-tags:list",
  templateAgentProjectTagSave: "template:agent-project-tags:save",

  // Set one skill's two tag dimensions in the global (`~/.claude/maestro-skill-tags.sqlite`)
  // store — see `src/core/skill-tags.ts`. No project involved: a skill's tags are the same in
  // every project. Two channels, mirroring the two independent pill rows in the Skills tab.
  skillProjectTagsSet: "skill-tags:project-tags:set",
  skillAgentTypesSet: "skill-tags:agent-types:set",

  // An agent's cosmetic avatar in the `~/.claude/maestro-avatars.sqlite` store — see
  // `src/core/avatar-store.ts`. No token: purely cosmetic, keyed by the agent's name, same as
  // `skillProjectTagsSet` is keyed by skill id — global by default, project-scoped (`030`) when
  // called with `projectScoped: true`. All three of get/set/list take it, so a project-tier
  // agent's avatar cannot be written to one tier and read back from the other.
  // See `MaestroApi.avatar`'s doc comment.
  avatarGet: "avatar:get",
  avatarSet: "avatar:set",
  // Every stored avatar in one round trip — the /agents list draws a thumb per row, and a per-row
  // `avatar:get` would open the sqlite store once per agent on every render.
  avatarList: "avatar:list",

  // The /agents card's Description field. The ONE channel that edits a subagent definition in
  // place: unlike an agent's type, project tag or avatar — Maestro's own metadata, kept in global
  // sqlite stores keyed by agent name — a description is the frontmatter line Claude Code itself
  // reads to decide when to dispatch the agent, so an override kept beside the file would make
  // this page show one sentence while every run used another. Resolves the file through
  // `discoverAgents`' own tier order and refuses any tier this app does not own — see
  // `src/core/agent-descriptions.ts`.
  agentDescribe: "agent:describe",

  // "Fork into this project" — the card's escape hatch for the three tiers `agent:describe`
  // refuses. A read (resolve the template through `discoverAgents`' own tier order) plus a write
  // to `.claude/agents/<name>.md`, no Claude session, no token — same shape as `reportSave`. See
  // `src/core/agent-fork.ts`.
  agentFork: "agent:fork",

  // `031` — keeping a fork in step with the template it came from. TWO channels for the same
  // reason install/status and install/run are two: `agent:sync` is a pure READ that computes a
  // summary on project selection and writes nothing to `.claude/agents/` (those files may be
  // committed, and a diff nobody asked for is hard to explain), while `agent:sync:apply` writes
  // exactly one agent, for exactly one explicit review action. See `src/core/agent-sync.ts`.
  agentSync: "agent:sync",
  agentSyncApply: "agent:sync:apply",

  // The /agents page's Content tab — the selected agent's markdown BODY (everything after the
  // closing frontmatter `---`), read-only, resolved through the same tier order `agentDescribe`
  // walks. See `src/core/agent-descriptions.ts`'s `getAgentBody`.
  agentContent: "agent:content",

  // The Content tab's write path (`045`) — the eighth write path in the /agents edit session,
  // gated on the SAME `isEditableAgentSource` check as `agentDescribe`. Preserves the frontmatter
  // block byte-for-byte and rewrites only the body beneath it — the inverse of what `agentDescribe`
  // does. See `src/core/agent-descriptions.ts`'s `setAgentContent`.
  agentContentSave: "agent:content:save",

  tasksList: "tasks:list",
  tasksClose: "tasks:close",
  // Permanently removes a task file (distinct from `tasksClose`, which marks it done and keeps
  // the file) — extracts its `## Post-Mortem` section into `.claude/postmortems.log` first, if any.
  tasksDelete: "tasks:delete",
  // Manual run of the stale-session sweep (`068`) over the current + recent projects. Resolves to
  // the number of session directories removed.
  sessionsClean: "sessions:clean",
  // Explicit delete of one non-running session directory (the x on a Session Log tab), and the
  // list of on-disk sessions that delete would currently accept.
  sessionsDelete: "sessions:delete",
  sessionsDeletable: "sessions:deletable",
  // Batch title lookup for Session Log tabs: task H1, else the `claude --resume` title.
  sessionsTitles: "sessions:titles",
  // Live tail of the on-disk task queue (`.claude/maestro-tasks/`), mirroring `log:subscribe`/
  // `log:unsubscribe` — one poller per subscribing window, retargeted on a project switch, pushing
  // over the `tasks:init`/`tasks:update` events below rather than being polled by the renderer.
  tasksSubscribe: "tasks:subscribe",
  tasksUnsubscribe: "tasks:unsubscribe",
  // `236`: the open project's epics for the Epics tab of /maestro-tasks. Never writes epic state.
  epicsList: "epics:list",
  // `267`: the managers rail. `snapshot` = the cached cross-project snapshot (main follows herdr's agent-status events, with a 15 s backstop poll: `363`);
  // `copyStartLine` writes a "Not running" manager's start line to the clipboard in MAIN and returns it;
  // `markSeen` records that the user opened a manager (clears its unread dot, survives a restart).
  managersSnapshot: "managers:snapshot",
  managersCopyStartLine: "managers:copyStartLine",
  managersMarkSeen: "managers:markSeen",
  // `268`: the manager page. `page` = one manager's conversation, pinned question, herdr state and (blocked)
  // screen, read fresh for that key; `reply` types the user's text into its pane verbatim while it waits or
  // works (`414`); `focus` = "Open in herdr". Any project's manager, not the open project's.
  // `414`: `pick` types the pinned question's option, only while the manager waits and the question is still open.
  managersPage: "managers:page",
  managersReply: "managers:reply",
  managersPick: "managers:pick",
  managersFocus: "managers:focus",
  // `270`: the reply box's completion lists (skills and commands, agents, git-tracked files) for the manager's
  // own project, resolved from the key like `page`. The renderer never sends a path.
  managersCompletions: "managers:completions",
  // `269`: `answer` presses a recognised menu's button (approve, reject, allow, deny) in the pane, refused when the
  // screen changed since the page read it; `openReview` opens the pending approval's latest review file.
  managersAnswer: "managers:answer",
  managersOpenReview: "managers:openReview",
  // `442`: the manager page's worker tabs, read only. `workers` = the manager's ongoing workers (header tabs) and
  // starts watching their panes; `workerConversation` = one worker's conversation (only the open tab's); `focusWorker`
  // = "Open in herdr" on a worker tab; `unwatchWorkers` = the page closed. The renderer sends the manager key and the
  // worker's recorded name, never a pane id or path. No reply, pick or menu channel takes a worker.
  managersWorkers: "managers:workers",
  managersWorkerConversation: "managers:workerConversation",
  managersFocusWorker: "managers:focusWorker",
  managersUnwatchWorkers: "managers:unwatchWorkers",

  createOptions: "create:options",
  createScaffold: "create:scaffold",

  installStatus: "install:status",
  installRun: "install:run",
  // Task 027: the cheap runtimeVersion check + refresh, run automatically on project selection.
  // A separate channel from installRun so `install:status` stays a pure read — see InstallProvider.
  installAutoRefresh: "install:auto-refresh",
  installUninstallPlan: "install:uninstall-plan",
  installUninstall: "install:uninstall",
  // 058: accept one category `install:run`'s `configSeeded.uncatalogedProjectTags` reported —
  // adds it to the global Project Tags catalog AND records it on the OPEN project, in one round
  // trip. See `applyProjectTagsSet` in `main/ipc.ts` for the shared write path with
  // `project:tags:set`. Declining calls nothing; the category stays dropped from `project_tags`.
  installAcceptUncatalogedProjectTag: "install:accept-uncataloged-project-tag",

  // Two channels, deliberately not one. `claude:preview` builds the prompt and cannot spawn;
  // `claude:run` spawns and cannot build. See MaestroApi.claude below.
  claudePreview: "claude:preview",
  claudeRun: "claude:run",
  claudeCancel: "claude:cancel",

  // The session pane. NOT a third half of the bridge above: a previewed run needs a token because
  // main authored the prompt and the user approved it, and a session turn needs none because the
  // user typed it. `session:say` therefore carries a user input value and nothing else — that is
  // the invariant, restated, and `test/isolation.test.ts` pins the call site.
  sessionStart: "session:start",
  // Continue a create-* form's work in the pane. It takes the PREVIEW TOKEN and nothing else — the
  // same discipline as `claude:run`, applied to the one thing that can widen what a session may
  // write. See `MaestroApi.session.handoff`.
  sessionHandoff: "session:handoff",
  sessionSay: "session:say",
  sessionStop: "session:stop",
  // The answer to one parked permission request. A CHOICE, not a permission result — see
  // `PermissionChoice`, and `MaestroApi.session.answer` below.
  sessionPermission: "session:permission",
  // The answer to one parked QUESTION. Its own channel rather than a fifth arm of `PermissionChoice`
  // — the two asks share a registry and nothing else, and a channel that meant "allow this write"
  // and "I pick option B" would be one field pulling in two directions. What crosses is a SELECTION
  // (which question, which labels), never an answers payload — see `MaestroApi.session.answerQuestion`.
  sessionQuestion: "session:question",
  // Take back a directory the user granted earlier in this session. Narrows only: it can remove an
  // entry from the grant list and has no shape by which it could add one.
  sessionRevoke: "session:revoke",
  // THE DOOR IN THE SPEND CEILING (`024`). A session that reached its ceiling ended cleanly and left
  // its transcript on disk; this resumes THAT conversation with a fresh allowance. It carries the
  // session id and nothing else — the id to resume against, the figures and the scope all come off
  // the record main is already holding, so a renderer can no more choose what a continuation
  // inherits than it can choose a prompt.
  sessionContinue: "session:continue",
  // PICKING UP A CONVERSATION THIS APP DID NOT START (`025`) — three channels, in the order the user
  // meets them. `session:resumable` lists what the CLI's own store holds for the open project;
  // `session:resume-detail` walks ONE transcript and says what it already read and what replaying it
  // costs; `session:resume` attaches to it, forking so the terminal session keeps its own history.
  // All three carry a session ID and nothing else, and the id must be one main published on the
  // list — this is the one place on the surface where an id names something main has no record of,
  // which is exactly why it is checked rather than resolved.
  sessionResumable: "session:resumable",
  sessionResumeDetail: "session:resume-detail",
  sessionResume: "session:resume",
  // The two levers the header can move on a live session. Both carry a value from a list MAIN
  // published — an effort level from a closed set, a model id from the CLI's own `supportedModels()`
  // — and both leave the conversation exactly where it is.
  sessionEffort: "session:effort",
  sessionModel: "session:model",
  sessionEnd: "session:end",
  sessionInfo: "session:info",

  // Usage stats, in the same two halves and for the same reason: with no local `ccusage`, running
  // one means fetching a package from npm and executing it, so what would run is returned before
  // anything does. See src/core/ccusage.ts.
  statsPreview: "stats:preview",
  statsRun: "stats:run",

  logSubscribe: "log:subscribe",
  logUnsubscribe: "log:unsubscribe",

  // `075`: worktree tabs in the Session Log. `list` = linked worktrees of the OPEN project;
  // `open`/`close` start/stop one tail for one worktree for the asking window. `open` rejects any
  // path git does not list as a linked worktree of the open project.
  worktreeLogList: "worktree-log:list",
  worktreeLogOpen: "worktree-log:open",
  worktreeLogClose: "worktree-log:close",

  // `/maestro`'s Channels block (`037`) — every `.claude/channels/<scope>/<receiver>/` lane (`144`; a legacy unscoped one has `scope: null`) holding at
  // least one undelivered file, right now. READ-ONLY: `036`'s hooks are the only thing that
  // delivers, retires or sweeps a channel file; this just reads `handoff-channels.ts`'s
  // `pendingLanes()`, the same functions those hooks use, re-exported to the app.
  channelsPending: "channels:pending",

  revealInFolder: "shell:reveal",
} as const;

/** Push channels: main → renderer. */
export const IPC_EVENTS = {
  claudeOutput: "claude:output",
  sessionEvent: "session:event",
  logInit: "log:init",
  logEntry: "log:entry",
  logEnd: "log:end",
  logReset: "log:reset",
  // `075`: pushes for an opened worktree tab. Same payload shapes as `log:*`, with `projectRoot`
  // = the worktree root. NEVER cleared by `log:reset` or a project switch.
  worktreeLogInit: "worktree-log:init",
  worktreeLogEntry: "worktree-log:entry",
  worktreeLogEnd: "worktree-log:end",
  worktreeLogState: "worktree-log:state",
  // Pushed by the task-queue poller — see `IPC.tasksSubscribe` above. `tasksInit` is the full
  // snapshot on subscribe; `tasksUpdate` is the full re-derived list, pushed whenever the queue
  // changed (a status flip, a task file's content, or a new task file appearing). There is no
  // per-entry event: unlike the append-only session log there is no meaningful "diff" to emit, and
  // `listTasks` already re-derives the whole list cheaply.
  tasksInit: "tasks:init",
  tasksUpdate: "tasks:update",
  projectChanged: "project:changed",
  // Pushed to EVERY window when the open project's .claude/maestro.json text changed on disk —
  // our own save included. Carries no payload: the renderer re-reads via `data:workflows`.
  configChanged: "config:changed",
  // `267`: the managers rail's snapshot, pushed to every window whenever it changed. NOT cleared by a project switch.
  managersChanged: "managers:changed",
  // `363`: the manager keys herdr reported activity for (after their event-driven refresh), sent whether or not the
  // snapshot changed: a fast turn can leave the snapshot as it was while the manager's page has a new message.
  managersActivity: "managers:activity",
  // `442`: the worker tabs to reload (`{key, worker}[]`): an event for a shown worker's pane (about 0.3-1 s), a newer
  // transcript stamp while it works (within 5 s), or the 15 s backstop poll (every shown worker).
  managersWorkerActivity: "managers:workerActivity",
} as const;

// `065`. One tab per live session across every project the app knows about, so every push off
// `log.subscribe` (other than `onReset`, which is deliberately untagged — see there) says which
// project and which session it belongs to.
export interface SessionLogInitEvent {
  projectRoot: string;
  sessionId: string;
  entries: SessionLogEntry[];
}
export interface SessionLogEntryEvent {
  projectRoot: string;
  sessionId: string;
  entry: SessionLogEntry;
}
export interface SessionLogEndEvent {
  projectRoot: string;
  sessionId: string;
}

/** `075`: a worktree tab's state changed (also pushed once when the tab opens). */
export interface WorktreeLogStateEvent {
  /** The worktree root - the tab id. */
  root: string;
  state: WorktreeTabState;
}

export type { WorktreeTabInfo, WorktreeTabState, WorktreeOpenResult };

/** The surface exposed on `window.maestro` by the preload script. */
export interface MaestroApi {
  project: {
    get(): Promise<ProjectState>;
    /** Opens a native directory picker. Resolves null if the user cancels. */
    pick(): Promise<ProjectState | null>;
    open(root: string): Promise<ProjectState>;
    forget(root: string): Promise<ProjectState>;
    onChanged(cb: (state: ProjectState) => void): () => void;
    skillLists: {
      /**
       * Set the OPEN project's start / end skill lists to exactly `lists` — `/maestro`'s skill
       * pickers call this on every change, with no Save button. Ids are cleaned (non-empty,
       * de-duplicated) before saving; saves the `skill-lists` slice and nothing else, and returns
       * what was saved. Rejects when no project is open.
       */
      set(lists: MaestroSkillListsSlice): Promise<MaestroSkillListsSlice>;
    };
    taskRouting: {
      /**
       * Set the OPEN project's `use_maestro_tasks` to exactly `value` — `/maestro`'s task-routing
       * checkbox calls this on EVERY click, with no Save button. Saves the `task-routing` slice and
       * nothing else, and returns what was saved. Rejects when no project is open.
       */
      set(value: boolean): Promise<boolean>;
    };
    workerModel: {
      /**
       * Set the OPEN project's `worker_model` — the model epic worker sessions launch with. A blank
       * or whitespace-only value clears the setting. Saves the `worker-model` slice and nothing else
       * and returns the resolved value stored ("" when cleared). Rejects when no project is open.
       */
      set(value: string): Promise<string>;
    };
    workerRuntime: {
      /**
       * `181`: set the OPEN project's `worker_runtime` and `manager_approval` together. Saves the
       * `worker-runtime` slice and nothing else ("host" removes `worker_runtime`, a false
       * `managerApproval` removes `manager_approval`). When the page has Host selected, pass the
       * `managerApproval` it loaded so a hidden value is preserved. `194`: `approvalsInManager`
       * applies to both runtimes; a false one removes `approvals_in_manager`, an omitted one keeps
       * it. Returns what is now stored, resolved. Rejects when no project is open. Takes effect for
       * workers launched afterwards only: each worker records the values at launch.
       */
      set(value: WorkerRuntimeData): Promise<WorkerRuntimeData>;
    };
    workerImageSetting: {
      /**
       * `262`: set the OPEN project's `worker_image` (extra apt packages, a Rust version). Validated in main
       * with `parseWorkerImage`; an invalid value rejects with its message and writes nothing. Empty values
       * remove the key. Saves the `worker-image` slice and nothing else; returns what is now stored. Takes
       * effect at the next image rebuild.
       */
      set(value: { apt: string[]; rust: string }): Promise<WorkerImageData>;
    };
    workerSecrets: {
      /**
       * `285`: set the OPEN project's `worker_env_file` and `worker_credentials` together. Validated in main
       * with `parseWorkerSecrets`; an invalid value rejects with its message and writes nothing. A blank path
       * removes its key. Saves the `worker-secrets` slice and nothing else; returns what is now stored. Takes
       * effect at the next launch or resume, with no image rebuild.
       */
      set(value: Omit<WorkerSecretsData, "invalid">): Promise<WorkerSecretsData>;
    };
    workerServices: {
      /**
       * `287`: set the OPEN project's `worker_services` (compose service names). Validated in main with
       * `parseWorkerServices` (the shape only; whether each is a service of the main checkout's compose file is
       * checked by the launcher at every launch); an invalid value rejects with its message and writes nothing.
       * An empty list removes the key. Saves the `worker-services` slice and nothing else; returns what is now
       * stored. Takes effect at the next launch or resume, with no image rebuild.
       */
      set(value: Omit<WorkerServicesData, "invalid">): Promise<WorkerServicesData>;
    };
    workerSkipPlugins: {
      /**
       * `279`: set the OPEN project's `worker_skip_plugins` (plugin ids the Docker worker image leaves out).
       * Entries are trimmed and blanks dropped, then validated in main with `parseWorkerSkipPlugins`: a malformed
       * id or the maestro plugin rejects with its message (naming `worker_skip_plugins`) and writes nothing. An id
       * no settings file enables is accepted (it has no effect). An empty list removes the key. Saves the
       * `worker-skip-plugins` slice and nothing else; returns what is now stored. A change to which enabled
       * plugins are skipped changes the image tag, so the launcher reports a rebuild.
       */
      set(value: Omit<WorkerSkipPluginsData, "invalid">): Promise<WorkerSkipPluginsData>;
    };
    openClosedManagers: {
      /**
       * `245`: set the OPEN project's `open_closed_managers` mode and `open_closed_managers_always`
       * list together. Saves the `open-closed-managers` slice and nothing else ("ask" and an empty
       * list remove their keys). Removing an epic from the list is a save without it. Returns what is
       * now stored, resolved. Rejects when no project is open.
       */
      set(value: OpenClosedManagersData): Promise<OpenClosedManagersData>;
    };
    managerSpawn: {
      /**
       * `251`: set the OPEN project's `auto_spawn_workers` and `max_parallel_workers` together. Saves
       * the `manager-spawn` slice and nothing else (off and 5 remove their keys). The payload is
       * re-resolved, not trusted. Returns what is now stored, resolved. Rejects when no project is open.
       */
      set(value: ManagerSpawnData): Promise<ManagerSpawnData>;
    };
    managerChannels: {
      /**
       * `249`: turn the OPEN project's `manager_channels` on or off. Saves the `manager-channels` slice and
       * nothing else (off removes the key); the payload is re-resolved, not trusted. Returns the view as it
       * is now. Rejects when no project is open.
       */
      set(value: { enabled: boolean }): Promise<ManagerChannelsData>;
    };
    managerPlainQuestions: {
      /**
       * `266`: turn the OPEN project's `manager_plain_questions` on or off. Saves the `manager-plain-questions`
       * slice and nothing else (off removes the key); the payload is re-resolved, not trusted. Returns the
       * value as it is now. Rejects when no project is open.
       */
      set(value: ManagerPlainQuestionsData): Promise<ManagerPlainQuestionsData>;
    };
    workerImage: {
      /**
       * `181`: build (or reuse) the open project's worker image through the project's launcher
       * (`maestro-worker-runtime.cjs image`). Takes the per-project lock, so a build already running
       * is waited for and its image reused. Can take minutes: show a busy state. Never rejects; with
       * no project open it resolves `{ ok: false, exitCode: null, output: <sentence> }`.
       */
      rebuild(): Promise<WorkerLauncherResult>;
      /**
       * `181`: the launcher's `prune --dry-run` for the open project: lists what a prune would remove
       * and removes nothing. `output` is the report text. Never rejects.
       */
      pruneDryRun(): Promise<WorkerLauncherResult>;
      /**
       * `263`: the real prune for the open project: this project's old worker images and stopped worker
       * containers under the launcher's rules, then Docker's build cache (shared by every project on the
       * machine, so ask the user to confirm first). Waits for an image build in progress. Can take a
       * while: show a busy state. Never rejects.
       */
      prune(): Promise<WorkerPruneResult>;
    };
    tags: {
      /**
       * Toggle the OPEN project's `project_tags` to exactly `tags` — `/maestro`'s post-install
       * section calls this on every checkbox change. Saves the project-tags slice, then unions in
       * any agent whose stored `agent-project-tags.ts` assignment newly matches one of the ADDED
       * tags into `agents_available` (never removes one on uncheck — that stays a manual
       * `/workflows` edit). Returns the resulting `project_tags`. Rejects when no project is open.
       */
      set(tags: string[]): Promise<string[]>;
    };
  };
  data: {
    workflows(): Promise<WorkflowsData>;
    /**
     * Rebuild the starter config around a different implementation-agent chain — what the user
     * corrected the detection to. Pure: it writes nothing, so the canvas can be re-seeded as often
     * as the user changes their mind, and the project stays unconfigured until they press Save.
     */
    reseed(implAgents: string[]): Promise<MaestroConfigV3>;
    /**
     * Skill ids the open project's maestro.json names that do not resolve (plugin not installed /
     * not enabled / skill not in plugin / not found), each with where it is referenced, plus
     * one-sentence project-level suggestions. Advisory and never rejects: no project, or a
     * missing/corrupt config, is an empty report. Re-asked on save, project switch and on demand.
     */
    skillRefs(): Promise<SkillRefReport>;
    /**
     * `351`: every instance with a `step` in the open project's SAVED config, with its generated
     * agent's name, base, step, payload choice and whether the agent's file exists. Never rejects:
     * no project or no config is an empty list.
     */
    generatedAgents(): Promise<GeneratedAgentInfo[]>;
    /**
     * `351`: the instance a named step of `base` is placed with (`name` and `agent` both
     * `<base>--<step-slug>`, `step`, `payload` (the base's default when not given) and `step_description` when given). Writes nothing:
     * add it to `workflow_instances` and a node, then save the workflows slice, which generates the
     * agent. Null when the base or the step has no usable characters.
     */
    namedStep(req: NamedStepRequest): Promise<MaestroInstanceV3 | null>;
    rules(): Promise<RulesData>;
    /**
     * The /tools dashboard's four tabs. Never rejects: an absent file is an empty section.
     *
     * `projectRoot`, when given, must name the CURRENT project or one from the recent list — main
     * validates it against that allowlist and falls back to the open project on anything else. It
     * is how a view-without-switching UI asks about a project other than the one this window has
     * open; omit it and this behaves exactly as before.
     */
    tools(projectRoot?: string): Promise<ToolsData>;
    /** The doc list plus the search corpus. Never rejects; a project with no docs/ returns []. */
    docs(): Promise<DocsData>;
    /**
     * One doc's body. REJECTS — on a bad slug, a missing file, or an unreadable one — because a
     * reader that renders a blank page for all three tells the user nothing. Call it through
     * `callMain` and show the reason.
     */
    doc(slug: string): Promise<DocContent>;
    /**
     * The global Docs page's landing data: both corpora's doc lists plus the combined search
     * index. NOT gated on an open project — see `GlobalDocsData`. Never rejects; a corpus whose
     * directory hasn't resolved in this build contributes an empty list rather than failing the
     * whole page.
     */
    globalDocs(): Promise<GlobalDocsData>;
    /**
     * One doc's body from the global corpus. REJECTS on an invalid slug, a missing file, or an
     * unreadable one — same discipline as `doc` above, and for the same reason.
     */
    globalDoc(group: "app", slug: string): Promise<DocContent>;
    /**
     * `/maestro`'s post-install Project Tags section: the global catalog plus the OPEN project's
     * own `project_tags` selection, in one round trip. Never rejects; no project open reads back
     * `selected: []`.
     */
    projectTags(): Promise<ProjectTagsData>;
    /**
     * `/maestro`'s skill pickers: the open project's RESOLVED lists. Never rejects — no project
     * open, or an absent/corrupt config, reads back as empty lists,
     * exactly what the runtime scripts resolve them to as well.
     */
    skillLists(): Promise<SkillListsData>;
    /**
     * `/maestro`'s Step 4 task-routing checkbox: the open project's RESOLVED `use_maestro_tasks`.
     * Never rejects — no project open, or an absent/non-boolean value, both read back as false,
     * exactly what `maestro-step4-gate.cjs` resolves them to as well.
     */
    taskRouting(): Promise<TaskRoutingData>;
    /**
     * The open project's RESOLVED `worker_model`. Never rejects — no project open, or an
     * unset/blank/non-string value, reads back as "".
     */
    workerModel(): Promise<WorkerModelData>;
    /**
     * `181`, `194`: the open project's RESOLVED `worker_runtime`, `manager_approval` and
     * `approvals_in_manager`. Never rejects: no project open, or absent values, read back
     * `{ workerRuntime: "host", managerApproval: false, approvalsInManager: false }`.
     */
    workerRuntime(): Promise<WorkerRuntimeData>;
    /** `262`: the open project's `worker_image`. Never rejects; an invalid stored value reads empty with `invalid`. */
    workerImage(): Promise<WorkerImageData>;
    /** `285`: the open project's `worker_env_file` and `worker_credentials`. Never rejects; an invalid stored value reads empty with `invalid`. */
    workerSecrets(): Promise<WorkerSecretsData>;
    /** `287`: the open project's `worker_services`. Never rejects; an invalid stored value reads empty with `invalid`. */
    workerServices(): Promise<WorkerServicesData>;
    /** `279`: the open project's `worker_skip_plugins`. Never rejects; an invalid stored value reads empty with `invalid`. */
    workerSkipPlugins(): Promise<WorkerSkipPluginsData>;
    /**
     * `245`: the open project's RESOLVED `open_closed_managers` and `open_closed_managers_always`.
     * Never rejects: no project open, or absent values, read back `{ mode: "ask", always: [] }`.
     */
    openClosedManagers(): Promise<OpenClosedManagersData>;
    /**
     * `251`: the open project's RESOLVED `auto_spawn_workers` and `max_parallel_workers`. Never
     * rejects: no project open, or absent values, read back `{ autoSpawnWorkers: false, maxParallelWorkers: 5 }`.
     */
    managerSpawn(): Promise<ManagerSpawnData>;
    /**
     * `249`: the open project's `manager_channels` setting and the values derived from it: the marketplace read
     * from the install, the manual start command prefix, the warning once a manager reported its channel
     * blocked (the app cannot read the org policy itself) and the start-dialog notice. Never rejects: no
     * project open reads as off with no report.
     */
    managerChannels(): Promise<ManagerChannelsData>;
    /** `266`: the open project's `manager_plain_questions` setting. Never rejects: no project open reads as off. */
    managerPlainQuestions(): Promise<ManagerPlainQuestionsData>;
    /**
     * `181`: Docker readiness, computed in the main process: whether the Docker daemon answers
     * (`docker info`) and whether the worker token file exists (existence only; the token is never
     * read or sent). Never rejects: a failed probe is `docker.reachable: false` with the reason in
     * `detail`. Takes up to ~8s when the daemon hangs, so call it when Docker is chosen and on a
     * "Check again" action, not on every render.
     */
    workerReadiness(): Promise<WorkerReadinessData>;
  };
  config: {
    save(input: SaveInput): Promise<SaveResult>;
    /** Fires in every window when the open project's maestro.json changed on disk (own saves too). */
    onChanged(cb: () => void): () => void;
  };
  /**
   * The /agents page. `get` resolves what's in effect for one agent — project override, else
   * global default, else none. `save` is a plain file write (no Claude session, no
   * `claude:preview`/`run`, no token): it always writes `.claude/reports/<agentName>.md` and
   * records the entry keyed by that SAME agent name, never an inherited global id.
   */
  reports: {
    get(agentName: string): Promise<ResolvedReport>;
    save(agentName: string, content: string): Promise<ResolvedReport>;
  };
  /**
   * The /agents page's Interactions pane — the same pair as `reports` above, one tier over.
   *
   * `routes` is deliberately not a `get(handoffId)`: the pane lists one entry per outgoing route
   * from the project's graph, and the walk that produces that list (`handoff-routes.ts`) is not
   * renderer-safe. It comes back already resolved, so the pane makes ONE round trip per selection
   * rather than one plus one per row.
   *
   * `save` takes the `"<sender>/<receiver>"` id the route it came from carries, and always writes
   * this project's own `.claude/handoffs/<sender>/<receiver>.md`, dropping `syncedFrom` — a
   * hand-authored save stops tracking the global default and becomes the project's answer.
   */
  handoffs: {
    routes(agentName: string): Promise<ResolvedHandoffRoute[]>;
    save(handoffId: string, content: string): Promise<ResolvedHandoff>;
  };
  /**
   * The /templates page — the GLOBAL tier's write path, and the reason it is its own namespace
   * rather than a widened `reports.*` above: that pair always resolves/writes a PROJECT override
   * for the OPEN project, and this always edits the machine-wide fallback tier every project
   * without an override falls back to. No project needed — nothing here is gated on one being open.
   *
   * `agentTypes` and `agentProjectTags` are also where `/agents` reads and writes an agent's
   * classification, with a different intent (`030`): a `user`/`maestro`/plugin-tier agent is the
   * same agent everywhere, so editing it from either page writes the one shared global row — but a
   * `project`-tier agent is one project's own file, and `/agents` passes `projectScoped: true` for
   * one of those so its row can't be read back from, or overwritten by, another project. `/templates`
   * never passes it and always sees/edits the global tier, exactly as before.
   */
  templates: {
    reports: {
      /** Every agent with a global default, keyed by agent name. */
      list(): Promise<Record<string, ReportDefault>>;
      /**
       * Upsert one agent's global default. A plain write — no Claude session, no
       * `claude:preview`/`run`, no token — that bumps the report's `version`.
       */
      save(agentName: string, content: string): Promise<ReportDefault>;
    };
    /**
     * The Handoffs tab. Same tier and same intent as `reports` above, plus the lifecycle a report
     * default has no need of: the pair roster is a user-picked project's own `agents_available`
     * (`043`; `agentsAvailable` below is how the tab reads it), so a user can author a route for
     * agents Maestro never shipped, and anything creatable must be removable.
     *
     * `list` carries the seeded id set alongside the rows because `isSeededHandoff` lives behind
     * the `src/core` boundary. `save` upserts — writing an id with no row inserts it at version 1,
     * which is how a pair is created. `remove` REFUSES a seeded id: `SEED_HANDOFFS` is the store's
     * floor and a delete of a shipped pair could not be undone, so the tab offers those a Reset to
     * default (an ordinary `save` of the seed body) instead.
     */
    handoffs: {
      list(): Promise<HandoffDefaultsListing>;
      save(handoffId: string, content: string): Promise<HandoffDefault>;
      remove(handoffId: string): Promise<void>;
    };
    /**
     * The Handoffs tab's pair-roster source (`043`). Reads ONE project's `agents_available` — the
     * project is whichever one the tab is locally viewing, never the app's globally-open project
     * (picking one here must not call `project.open`/`pick`). `projectRoot` must name the current
     * or a recent project; anything else falls back to the open project, and no project open (or
     * none picked yet) reads back `[]` rather than rejecting — the tab disables Create on empty.
     */
    agentsAvailable(projectRoot: string): Promise<string[]>;
    /** The Agent Types tab: one type per agent, global by default — see the namespace doc above. */
    agentTypes: {
      /**
       * Every agent's type, keyed by agent name. `projectScoped: true` (only ever from `/agents`)
       * overlays the OPEN project's own project-tier rows on top of the global ones.
       */
      list(projectScoped?: boolean): Promise<Record<string, AgentType>>;
      /**
       * Replace one agent's type with `tag`. `projectScoped: true` writes the OPEN project's own
       * row instead of the global one — pass it only when the agent being edited is project-tier.
       */
      save(agentName: string, tag: AgentType, projectScoped?: boolean): Promise<AgentType>;
    };
    /**
     * The Project Tags tab: a global catalog, not a per-item assignment — add/remove a tag name,
     * seeded with backend/frontend/mobile. `add`/`remove` both return the full catalog after the
     * change, so the tab renders the store's own echo rather than predicting it from the click.
     */
    projectTags: {
      list(): Promise<string[]>;
      add(tag: string): Promise<string[]>;
      remove(tag: string): Promise<string[]>;
    };
    /**
     * The SAME tab's second section: one project tag (or "global") per agent — the OTHER half of
     * the project ↔ agent mapping, distinct from `agentTypes` above. `save` returns the stored
     * value back, same echo discipline as `agentTypes.save`. Same `projectScoped` discipline too.
     */
    agentProjectTags: {
      /** Every agent's project tag, keyed by agent name. */
      list(projectScoped?: boolean): Promise<Record<string, string>>;
      /** Replace one agent's project tag with `tag` (a catalog entry, or "global"). */
      save(agentName: string, tag: string, projectScoped?: boolean): Promise<string>;
    };
  };
  /**
   * Skill tags — global, keyed by skill id, edited from the /skills page. Two independent
   * dimensions (project tags, agent types), each returning the stored (deduped, sorted) values
   * back so the page trusts the store's echo over its own click.
   */
  skillTags: {
    setProjectTags(skillId: string, tags: string[]): Promise<string[]>;
    setAgentTypes(skillId: string, tags: string[]): Promise<string[]>;
  };
  /**
   * An agent's cosmetic avatar — global by default, keyed by agent name, edited from the
   * create-subagent form and the /agents detail pane. `get` resolves null when nothing has been
   * saved for that name yet.
   *
   * `projectScoped: true` (`030`) scopes all three calls to the OPEN project instead of the global
   * tier — pass it only when the agent is project-tier (a `target: "project"` create-subagent, or
   * an `/agents` edit of a project agent); a `user`/`maestro`/plugin-tier agent's avatar stays the
   * one shared global row.
   */
  avatar: {
    get(agentName: string, projectScoped?: boolean): Promise<AvatarLayers | null>;
    set(agentName: string, layers: AvatarLayers, projectScoped?: boolean): Promise<AvatarLayers>;
    /** Every agent with a saved avatar, keyed by agent name. Agents without one are simply absent. */
    list(projectScoped?: boolean): Promise<Record<string, AvatarLayers>>;
  };
  /**
   * An agent's own `description`, written back into the `.md` it was discovered in. REJECTS rather
   * than no-opping when the agent has no definition file, when its tier is not one of
   * `EDITABLE_AGENT_SOURCES` (an installed plugin's agents live in a cache the next update
   * overwrites), when the file is read-only (a packaged build's bundled agents), or when its
   * frontmatter uses a description shape this app can't rewrite without corrupting it. Echoes back
   * the normalized description and the file it changed.
   */
  agents: {
    describe(agentName: string, description: string): Promise<AgentDescriptionResult>;
    /**
     * Fork a `user`/`maestro`/plugin-tier agent into this project's `.claude/agents/`. `newName`
     * defaults to the template's own name — shadowing, not a rival: a project agent with the same
     * name wins `discoverAgents`' own tier order, so the list shows one row, sourced from the
     * project. A different `newName` writes a coexisting agent instead, with its frontmatter
     * `name:` rewritten to match.
     *
     * Rejects when the agent is already project-tier (nothing to fork FROM), when `newName` isn't
     * kebab-case, or when it collides with a file already in `.claude/agents/`.
     */
    fork(agentName: string, newName?: string): Promise<AgentForkResult>;
    /**
     * Which of this project's forked agents are still in step with their template (`031`).
     *
     * A pure read — it writes nothing, so it is safe to run on every project selection. The verdict
     * per agent comes from the same `decideSync` the report sync uses, so this page, the `/maestro`
     * count and the `maestro`/`maestro-update` skills cannot disagree about whether a fork is stale.
     * An agent with no provenance record — hand-authored, or detached — is not in the result at all.
     */
    sync(): Promise<AgentSyncSummary>;
    /**
     * Apply ONE review action to ONE forked agent: `update` (take the new body, keep my
     * description), `keep` (leave it, stay tracked, ask again next version) or `detach` (drop the
     * provenance record — it is just a project agent now). The only call in this namespace that
     * rewrites an agent's `.md`, and it does so one agent at a time on purpose.
     */
    syncApply(agentName: string, action: AgentSyncAction): Promise<AgentSyncApplyResult>;
    /**
     * The Content tab's one round trip: the selected agent's markdown BODY — everything after the
     * closing frontmatter `---`, for a file resolved through the same tier order `describe` walks
     * (project, user, maestro/bundled, then every installed plugin). Rejects when no tier has a
     * definition file for the name, the same "a stale list" failure `describe` reports.
     */
    content(agentName: string): Promise<string>;
    /**
     * The Content tab's write path (`045`) — the eighth write path in the /agents edit session.
     * Rejects on the same grounds as `describe` (no definition file, an un-editable tier, a
     * read-only file), and preserves the frontmatter block byte-for-byte, rewriting only the body
     * beneath it — the inverse of what `describe` rewrites. The body is written verbatim, with no
     * normalization: unlike a description it is not a single frontmatter line.
     */
    saveContent(agentName: string, content: string): Promise<AgentContentResult>;
  };
  tasks: {
    list(): Promise<MaestroTask[]>;
    close(filename: string): Promise<MaestroTask[]>;
    /**
     * Permanently delete a task file. If it carries a `## Post-Mortem` section, that section is
     * appended to `.claude/postmortems.log` before the file is removed. Returns the full
     * recomputed list, same reasoning as `close`.
     */
    delete(filename: string): Promise<MaestroTask[]>;
    /**
     * Start a live tail of the on-disk task queue and receive pushes. Mirrors `log.subscribe`'s
     * shape: `onInit` is the full snapshot at subscribe time, `onUpdate` is the full re-derived
     * list whenever the queue changes on disk (a status change, or a new task file appearing).
     * Returns an unsubscribe function.
     */
    subscribe(handlers: { onInit(tasks: MaestroTask[]): void; onUpdate(tasks: MaestroTask[]): void }): () => void;
  };
  epics: {
    /** `236`: every epic of the open project, sorted by slug; empty when no project is open. */
    list(): Promise<EpicOverview[]>;
  };
  /**
   * `267`: the managers rail. Cross-project and main-owned: it survives a project switch; only `notRunning`
   * follows the open project.
   */
  managers: {
    /** The cached snapshot (the first poll's when none ran yet). `herdr: "unavailable"` = show "herdr isn't running". */
    snapshot(): Promise<ManagersSnapshot>;
    /**
     * Copies the start line of a manager from `notRunning` (by its `key`) to the clipboard. Main writes the
     * clipboard; the result says what was copied (`ok`), or why nothing was (`live`, `error`).
     */
    copyStartLine(key: string): Promise<ManagerStartLine>;
    /** The user opened this avatar's manager: clears its unread dot (persisted). Returns the updated snapshot. */
    markSeen(key: string): Promise<ManagersSnapshot>;
    /**
     * Every new snapshot main publishes, only when it changed: within about a second of a herdr agent-status event,
     * else from the 15 s backstop poll. Returns the unsubscribe.
     */
    onChanged(cb: (snapshot: ManagersSnapshot) => void): () => void;
    /**
     * `363`: the keys of managers herdr reported activity for, after main refreshed them. Fires even when the
     * snapshot did not change (a fast turn), so an open page for one of these keys should re-read `page(key)`.
     * Returns the unsubscribe.
     */
    onActivity(cb: (keys: string[]) => void): () => void;
    /**
     * `268`: one manager's page (conversation, pinned question, state, a blocked manager's screen, the
     * plain-questions hint), read fresh. Not cached or pushed: re-call it (e.g. on `onChanged`) to refresh.
     */
    page(key: string): Promise<ManagerPageResult>;
    /**
     * `268`: sends `text` verbatim to the manager's herdr pane while it waits (idle/done) or, since `414`, works.
     * Blocked, not live or blank: refused with `message`, nothing typed. Judged by main at send time.
     */
    reply(key: string, text: string): Promise<ManagerReplyResult>;
    /**
     * `414`: picks option `number` of the pinned question `questionId` (`page.pinnedQuestion.id`): main types that
     * option's `reply`, only while the manager waits and that question is still the open one. Working, blocked,
     * not live or a changed question: refused with `message`, nothing typed.
     */
    pick(key: string, questionId: string, number: number): Promise<ManagerPickResult>;
    /** `268`: "Open in herdr": herdr jumps to the manager's pane. */
    focus(key: string): Promise<ManagerFocusResult>;
    /**
     * `270`: what the reply box completes for this manager's project (not the open project): `slash` (skills,
     * then commands), `agents`, and the files git tracks there. Read fresh at each call; call it once per page
     * open. `unknown`: the key names no epic.
     */
    completions(key: string): Promise<ManagerCompletionsResult>;
    /**
     * `269`: presses `button` on the menu the page recognised (`page.menu`). `seenScreen` is the `page.screen` the
     * page showed: main re-reads the screen and refuses, pressing nothing, when it changed, when the manager is
     * no longer blocked or the menu is no longer recognised. The app writes no approval record.
     */
    answer(key: string, button: ManagerMenuButton, seenScreen: string): Promise<ManagerAnswerResult>;
    /** `269`: opens the latest review file of the pending approval (`page.menu.reviewFile`) with the OS's default app. */
    openReview(key: string): Promise<ManagerOpenReviewResult>;
    /**
     * `442`: the manager's ongoing workers, as the header's tabs (task number, title, state from herdr or
     * `not-running`), read fresh. Also starts watching them for this key: their panes join herdr's event
     * subscription, and `onWorkerActivity` names a tab to reload. Re-call it on `onWorkerActivity` and `onChanged`.
     * `unknown`: the key names no manager.
     */
    workers(key: string): Promise<ManagerWorkersResult>;
    /**
     * `442`: one ongoing worker's conversation (`worker` = its tab's `name`), read fresh and read only. Call it only
     * for the open tab. `finished`: the worker finished (drop its tab, show the manager's); `unknown`: no such
     * manager or worker. A readable-false conversation shows `unreadableReason` and disables "Open in herdr".
     */
    workerConversation(key: string, worker: string): Promise<WorkerConversationResult>;
    /** `442`: "Open in herdr" on a worker tab: focuses its recorded pane after the same checks. Nothing is typed. */
    focusWorker(key: string, worker: string): Promise<ManagerFocusResult>;
    /** `442`: the manager page for `key` closed (or left): stop watching its workers. */
    unwatchWorkers(key: string): Promise<void>;
    /**
     * `442`: worker tabs to reload: re-read `workers(key)` for the header, and `workerConversation` when one of them
     * is the open tab. Expected delay: about 0.3-1 s after a status change, within about 5 s for new messages while
     * the worker works, 15 s at most otherwise. Returns the unsubscribe.
     */
    onWorkerActivity(cb: (activity: WorkerActivity[]) => void): () => void;
  };
  /**
   * The four create-* forms. Two operations, mirroring the bridge's own split for the same reason:
   * one of them writes, and it is not the one that can reach a model.
   *
   * `scaffold` does everything deterministic — the directory, the frontmatter, the manifest, the
   * marketplace registration — and returns what it wrote. No model is involved and none can be:
   * the module behind it calls nothing. The artifact exists the moment the user presses Create.
   *
   * Whatever is left (a skill's prose, an agent's system prompt) is a `ClaudeRequest` like any
   * other, so it goes out through `claude.preview` and the confirmation dialog. These routes have
   * no spawn path of their own; that is the point, since a route that shelled out directly would
   * have opted out of the preview the user is owed.
   */
  create: {
    /** The marketplaces and plugins the selectors offer, read from ~/.claude at call time. */
    options(): Promise<CreateOptions>;
    /**
     * Write the deterministic part. Rejects on an invalid request and on a failed write — and a
     * failed write leaves the disk as it found it, so the caller reports a reason rather than
     * discovering a half-made artifact later.
     */
    scaffold(request: CreateRequest): Promise<ScaffoldResult>;
  };
  install: {
    /**
     * `projectRoot`, when given on any of these four, must name the CURRENT project or one from
     * the recent list — main validates it against that allowlist and falls back to the open
     * project on anything else, never throwing over a bad or stale one. Omit it and every one of
     * these behaves exactly as before, against the open project.
     */
    status(projectRoot?: string): Promise<InstallStatus>;
    /**
     * Install or update Maestro's runtime in the open project. Idempotent, and rejects (rather
     * than half-writing) when it cannot proceed — so the caller must go through `callMain`.
     */
    run(projectRoot?: string): Promise<InstallReport>;
    /**
     * Task 027: refresh the runtime IFF it's already installed and its stamped `runtimeVersion`
     * is OLDER than what the app ships (`087`: compared semantically; an unstamped or unparseable
     * stamp still refreshes on any difference) — the cheap comparison, decoupled from `status()`'s
     * content hashes, that lets a project already current cost zero file writes. Never installs
     * fresh, and never refreshes a project stamped NEWER than the app down to the older runtime —
     * `status().appBehind` is how the renderer tells the user the app needs updating instead.
     * Resolves `null` when there was nothing to refresh (including "not installed at all").
     */
    autoRefresh(projectRoot?: string): Promise<InstallReport | null>;
    /**
     * What each level of an uninstall would remove, right now. Reads only — this is what fills
     * the purge confirmation, so it can name the files before anything is deleted.
     */
    uninstallPlan(projectRoot?: string): Promise<UninstallPlan>;
    /**
     * Remove the runtime. `purge` is the destructive level: it also deletes the orchestrator
     * skill, the copied scripts and `maestro.json`. `deleteMaestroTasks` is a second, independent
     * opt-in on top of that — it takes `.claude/maestro-tasks/` too, and only if `purge` is also
     * true. Both default to false ON THE MAIN SIDE too — the renderer has to ask for each
     * explicitly, so no call can turn into a purge, or take the task queue, by accident.
     *
     * `projectRoot` trails `opts` here rather than leading, so the existing
     * `uninstall({ purge, deleteMaestroTasks })` call sites keep type-checking untouched.
     */
    uninstall(opts?: { purge?: boolean; deleteMaestroTasks?: boolean }, projectRoot?: string): Promise<UninstallReport>;
    /**
     * 058: accept ONE category from `run()`'s `configSeeded.uncatalogedProjectTags` — detection
     * produced it, but the global catalog had never held it, so the seed dropped it rather than
     * deciding on the user's behalf. Adds it to the catalog AND records it on the OPEN project's
     * `project_tags`, in one round trip — accepting means both writes, not one. Rejects when no
     * project is open. Declining the offer calls nothing; the category stays dropped exactly as a
     * non-interactive install leaves it.
     */
    acceptUncatalogedProjectTag(tag: string): Promise<ProjectTagsData>;
  };
  /**
   * The `claude -p` bridge. Two operations, and the split is the security design.
   *
   * `preview` builds the prompt from a REQUEST — never from prompt text the renderer supplies —
   * and hands back the exact argv, the working directory, what may be written, whether the CLI
   * was found, and a single-use token. It cannot spawn: the main-process module behind it imports
   * no child_process, and `test/core/claude.test.ts` walks its import graph to keep it that way.
   *
   * `run` takes that token and NOTHING ELSE, so there is no argument by which a caller could make
   * the run differ from the preview the user confirmed. The property this buys is that the only
   * executable prompts are ones the user was shown; a renderer bug cannot invent one and run it.
   * Collapsing these into a single "run this prompt" call looks like a simplification and is the
   * removal of that guarantee.
   */
  claude: {
    preview(request: ClaudeRequest): Promise<ClaudePreview>;
    /**
     * Start the previewed run. `onOutput` fires as output arrives — these runs are minutes long,
     * so the UI must never wait for the resolve to show anything. Resolves with how it ended;
     * rejects only when the token is refused (forged, replayed, or expired).
     */
    run(token: string, onOutput: (chunk: ClaudeOutputChunk) => void): Promise<ClaudeRunResult>;
    /** Stop a run. Signals the child's whole process group, so the CLI's own children go too. */
    cancel(token: string): Promise<void>;
  };
  /**
   * The session pane — one live, multi-turn conversation per open project.
   *
   * The bridge above and this are the app's two ways to reach a model, and they differ in who
   * authored the prompt. A run executes a string MAIN built and the user approved, so it needs a
   * token to prove the two are the same string. A session turn is a string the USER TYPED, so
   * there is nothing to prove and nothing to preview — the guarantee restates as: `say` carries a
   * user input value and nothing else, and main stamps it as human-authored at the SDK boundary.
   *
   * What a session may do is fixed before it starts and reported by `start`: it reads the open
   * project and the marketplaces the app resolved, and it writes NOTHING. There is no call here by
   * which a renderer could widen either.
   */
  session: {
    /**
     * Start a session against the open project, replacing any this window already had. Rejects
     * when no project is open. Resolves with `id: null` when the CLI could not be found — the pane
     * says so rather than failing on the first send.
     */
    start(): Promise<SessionInfo>;
    /**
     * Continue a create-\* form's work here, with the token its confirmation dialog was built from.
     *
     * A TOKEN AND NOTHING ELSE — the only call on this surface that widens what the session may
     * write, and the reason it takes what `claude:run` takes. The invocation the token names carries
     * the artifact main resolved when it built the preview, so the directory that becomes writable
     * is the one the confirmation displayed and there is no argument here by which it could be
     * another. Single-use: a preview is spent headlessly or in the pane, never both.
     *
     * Starts a session if the window has none. Rejects on a refused token (forged, replayed,
     * expired) and on a preview that did not come from a create-\* form.
     */
    handoff(token: string): Promise<SessionInfo>;
    /** What a session in this window can see and do right now. Reads only; starts nothing. */
    info(): Promise<SessionInfo>;
    /** One turn, as the user typed it. False when the session is gone. */
    say(id: string, text: string): Promise<boolean>;
    /** Interrupt the turn in flight. The session stays usable. */
    stop(id: string): Promise<boolean>;
    /**
     * Answer a parked permission request.
     *
     * A CHOICE crosses, never a permission result. The SDK's own allow shape carries
     * `updatedPermissions` — blanket allow rules, `bypassPermissions`, a permanently widened read
     * scope, any of it saved into the user's repository or home directory — so the renderer sends
     * one of three words plus its reason and main constructs the answer. Same discipline as
     * `claude:run` taking a token: the boundary carries a decision, never a payload.
     *
     * False when the request is no longer pending — answered already, or the session ended under
     * it, both of which are ordinary rather than errors.
     */
    answer(id: string, requestId: string, choice: PermissionChoice): Promise<boolean>;
    /**
     * Answer a parked structured question.
     *
     * A SELECTION crosses — which question, which option labels — and never the payload the tool
     * reads. That payload is the one this app authors, and it is authored at the far end, inside
     * `startPaneSession`, out of the questions the SDK actually delivered: every label is checked
     * against the options the model offered and an unoffered one is refused rather than forwarded.
     * So the renderer picks from a list; it cannot write into it. Same shape as a grant carrying a
     * scope word and no path.
     *
     * The freeform arm (`{ choice: "reply", text }`) carries typed text, which this surface is
     * already allowed to carry — it is the same thing `say` carries, routed into the answer instead
     * of into a new turn.
     *
     * False when the question is no longer pending, and also when the selection was REJECTED; the
     * two are distinguished in the transcript, where a rejection arrives as a notice saying why.
     */
    answerQuestion(id: string, requestId: string, choice: QuestionChoice): Promise<boolean>;
    /**
     * Revoke a directory this session granted, naming it by path.
     *
     * A PATH crosses here and that is not the hole it looks like: main matches it against the grants
     * it is already holding and removes one, so an unrecognised path does nothing. The direction is
     * the guarantee — this call can only ever narrow what the session may read. Granting still goes
     * through `answer`, where the renderer sends a scope word and main resolves the path itself.
     *
     * False when no grant matches, or when the session is gone. Both are ordinary.
     */
    revoke(id: string, path: string): Promise<boolean>;
    /**
     * Continue a session that stopped at its spend or turn ceiling, with a fresh allowance.
     *
     * THE ID AND NOTHING ELSE, for the reason `handoff` takes only a token: what the continuation
     * inherits — the transcript to resume, the lifetime figures, the grants and the write scope —
     * is main's own record of the conversation that stopped, and there is no argument here by which
     * a renderer could name a different one or a larger allowance.
     *
     * Rejects when the id names no stopped session, and when it names one that ended some other way:
     * a session that failed is not a session that ran out of allowance.
     */
    continue(id: string): Promise<SessionInfo>;
    /**
     * The conversations Claude Code's own store holds for the open project, newest first (`025`).
     *
     * Reads only; starts nothing and costs nothing. Main asks the CLI for the store rather than
     * walking `~/.claude/projects` itself, drops everything whose recorded working directory is not
     * this project, and drops this window's own conversation — Continue is the door to that one.
     * The renderer names no directory and no file here: it gets a list, and may later send back one
     * `id` FROM that list.
     */
    resumable(): Promise<ResumableSession[]>;
    /**
     * What one of those conversations already read, and what replaying it costs.
     *
     * THE DISCLOSURE, AND IT IS ABOUT THE PAST. Every other disclosure in this app describes a
     * boundary in force; this one describes context that already exists and that the boundary cannot
     * retract — a transcript produced under the terminal session's rules can hold the contents of
     * files from anywhere on disk, and resuming puts them back in front of the model. The user is
     * shown this and can decline.
     *
     * Rejects on an id this window was not offered, and on one whose transcript has since gone.
     */
    resumeDetail(id: string): Promise<ResumeDisclosure>;
    /**
     * Attach to it, FORKING: the session the user started keeps its own history.
     *
     * An id and nothing else, and the id must be one `resumable()` published. What the new session
     * gets is what a fresh one gets — same tools, same read boundary, same `settingSources: []`,
     * same prompts — plus the transcript. What it does NOT get is anything about the old session's
     * permissions: no grants, nothing writable, and a fresh allowance, because none of that was
     * agreed to here.
     */
    resume(id: string): Promise<SessionInfo>;
    /**
     * Change how hard the model thinks, from the next turn. The transcript is untouched.
     *
     * A word from a closed set (`SessionEffort`), checked in main against the same list the session
     * was configured from. False when the session is gone or the word is not one of them.
     */
    setEffort(id: string, effort: SessionEffort): Promise<boolean>;
    /**
     * Change the model mid-conversation, from the list `SessionInfo.models` published.
     *
     * The id is validated against that list on the main side, so what crosses is a choice from
     * something this process produced rather than a model name the renderer invented — the same
     * discipline as a grant's scope word. `null` resets to the CLI's own default.
     */
    setModel(id: string, model: string | null): Promise<boolean>;
    /** End the session and reap the CLI's process group. */
    end(): Promise<void>;
    /**
     * Everything that happens in this window's session, in order.
     *
     * SINGLE-OWNER, like `log.subscribe` and for the same reason: main keys one session per
     * `webContents.id`, so a second subscriber would receive another owner's transcript. The owner
     * is `SessionProvider`, mounted once in `__root.tsx`.
     */
    subscribe(onEvent: (event: SessionEvent) => void): () => void;
  };
  /**
   * Usage stats, behind the same preview-then-run split as the bridge.
   *
   * The split is not ceremony copied from above: with no local `ccusage`, answering "what have I
   * spent?" downloads a package from npm and executes it on this machine. `preview` says so —
   * `network: true`, plus the exact argv and the PINNED version — and spawns nothing. `run` takes
   * the token that preview issued and nothing else, so the command that executes is the one that
   * was on screen. help-server did neither: `npx ccusage@latest` on every view, unannounced.
   */
  stats: {
    /** What would run, and whether it touches the network. Never rejects. */
    preview(view: UsageStatsView): Promise<UsageStatsPreview>;
    /**
     * Run the previewed command and reduce its output. Rejects only when the token is refused
     * (forged, replayed, expired, or issued for a Claude run rather than this one); a ccusage that
     * fails or answers in an unrecognised shape resolves with `ok: false` and a reason.
     */
    run(token: string, view: UsageStatsView): Promise<UsageStatsResult>;
  };
  log: {
    /**
     * Start the tail and receive pushes. Returns an unsubscribe function.
     * Replaces the SSE route + EventSource the web app used.
     *
     * SINGLE-OWNER. The main process keys one tail per `webContents.id` and stops any existing
     * tail before starting a new one, so a second subscriber in the same window silently steals
     * the tail from the first, and whichever unsubscribes first kills it for both. The one owner
     * is `SessionLogProvider`, mounted once in `__root.tsx`; read from it via `useSessionLog()`
     * rather than subscribing again. A test asserts there is exactly one call site.
     *
     * `065` widens this from one log per project to one stream per LIVE SESSION across every
     * project the app knows about (current + recent). `onInit`/`onEntry`/`onEnd` are now tagged
     * with which `(projectRoot, sessionId)` they belong to, so a subscriber can fan them out per
     * tab; `onReset` is unchanged and still means "drop everything" — main sends it once, at
     * subscribe time and whenever the whole target changes wholesale (e.g. a forced retarget),
     * never per-session (that is what `onEnd` is for).
     */
    subscribe(handlers: {
      onInit(payload: SessionLogInitEvent): void;
      onEntry(payload: SessionLogEntryEvent): void;
      onEnd(payload: SessionLogEndEvent): void;
      onReset(): void;
    }): () => void;
  };
  /**
   * `075`: Session Log tabs for the git worktrees of the open project. One tail per (window, tab),
   * independent of the app-wide `log.subscribe` stream: a project switch or `onReset` never
   * touches an opened worktree tab; only `close`, the worktree disappearing, or window close does.
   * Events carry `projectRoot` = the worktree root, so they fold with the same reducer as `log`.
   */
  worktreeLog: {
    /** Linked worktrees of the OPEN project (main checkout excluded), with `hasLog`. `[]` with no project/git. Re-query to refresh. */
    list(): Promise<WorktreeTabInfo[]>;
    /**
     * Start (idempotently) the tail for one worktree. Resolves `{ok:false}` - and starts nothing -
     * when `path` is not a linked worktree of the OPEN project; there is no fallback to the main
     * log. Validated against the open project at call time, so a tab opened before a project switch
     * keeps running, but cannot be re-opened after the switch.
     */
    open(path: string): Promise<WorktreeOpenResult>;
    close(path: string): Promise<void>;
    /** Listen for pushes of opened tabs. Returns an unsubscribe function; does not open anything. */
    subscribe(handlers: {
      onState(payload: WorktreeLogStateEvent): void;
      onInit(payload: SessionLogInitEvent): void;
      onEntry(payload: SessionLogEntryEvent): void;
      onEnd(payload: SessionLogEndEvent): void;
    }): () => void;
  };
  sessions: {
    /**
     * Run the stale-session sweep (`068`) now - the same one that runs at app start - across the
     * open project and every recent one. Resolves to how many session directories were removed
     * (0 is a normal answer). A directory is only removed when its session shows no activity for
     * 24h; anything ambiguous is kept. The session-log tabs of removed sessions are dropped.
     */
    clean(): Promise<number>;
    /**
     * Delete one session's directory. Refuses (removed:false) when the session is running (activity
     * within 15 min, or ambiguous), is this app's own session, or the ids are invalid. reason
     * "not-found" means it is already gone - just drop the tab. On removal the log tails are reset,
     * so the tab disappears via the normal onReset/onInit burst.
     */
    delete(
      projectRoot: string,
      sessionId: string
    ): Promise<
      { removed: true } | { removed: false; reason: "invalid" | "not-found" | "running" | "own-session" | "failed" }
    >;
    /**
     * Sessions currently on disk that `delete` would accept (idle >15 min). A tab whose
     * {projectRoot, sessionId} is in this list is not running and should show the x, even though
     * the renderer's own status is still "live" (a crashed session never emits onEnd). Re-query
     * periodically (e.g. every 30s) and after each delete.
     */
    deletable(): Promise<Array<{ projectRoot: string; sessionId: string }>>;
    /**
     * Summary titles for tabs, batched. Returns a record keyed `${projectRoot}::${sessionId}`; the
     * value is (1) the H1 of the session's active maestro task (filename if it has no H1), else
     * (2) the title `claude --resume` shows (user rename beats AI title), else null - apply your own
     * fallback. Every asked-for key is present. Refs outside the known project roots resolve to null.
     * Cheap enough to re-query on each onInit and every ~30s; titles change while a session runs.
     */
    titles(list: Array<{ projectRoot: string; sessionId: string }>): Promise<Record<string, string | null>>;
  };
  shell: {
    reveal(target: string): Promise<void>;
    /**
     * `270`: the absolute path of a file dropped on the window (Electron's `webUtils.getPathForFile`; `File.path` is
     * gone since Electron 32). "" for a file that has no path on disk. Synchronous, no IPC.
     */
    pathForFile(file: File): string;
  };
  /**
   * `/maestro`'s Channels block (`037`) — every receiver lane in `.claude/channels/<scope>/`
   * (`144`; plus any legacy unscoped one) holding at least one undelivered file, right now.
   *
   * READ-ONLY, and there is exactly one call because there is exactly one thing to ask: `036`'s
   * hooks are the only code that delivers (`SubagentStart`), retires (the same hook, by moving a
   * file to `.consumed/`) or sweeps (`SessionEnd`) a channel file. This never does any of that —
   * it is the read `pendingLanes()` already computes, so a second implementation of the lifetime
   * rule never has the chance to drift from the hooks'.
   */
  channels: {
    pending(): Promise<PendingLane[]>;
  };
}
