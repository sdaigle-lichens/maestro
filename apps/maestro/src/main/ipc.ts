// IPC handlers — the whole node-side surface of the app.
//
// Every handler is a thin adapter over ../core. Deliberately so: the logic is tested under
// test/core/ without an Electron runtime, and this file stays readable as a list of what the
// renderer is allowed to ask for.

import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import os from "node:os";
import path from "node:path";
import {
  sweepAndRetarget,
  deleteAndRetarget,
  titlesForRefs,
  composeAllowedRoots,
  listDeletableSessions,
  readConfig,
  skillListsSlice,
  resolveUseMaestroTasks,
  resolveWorkerModel,
  resolveWorkerRuntime,
  workerRuntimeView,
  parseWorkerSecrets,
  workerImageView,
  workerImageSave,
  parseWorkerServices,
  parseWorkerSkipPlugins,
  resolveManagerApproval,
  resolveOpenClosedManagers,
  resolveAutoSpawnWorkers,
  resolveManagerChannels,
  resolveManagerPlainQuestions,
  resolveMaxParallelWorkers,
  DEFAULT_MAX_PARALLEL_WORKERS,
  installedMaestroMarketplace,
  readChannelsBlocked,
  managerChannelsView,
  resolveOpenClosedManagersAlways,
  computeWorkerReadiness,
  probeDockerDaemon,
  rebuildWorkerImage,
  pruneWorkerImagesDryRun,
  pruneWorkerImages,
  blankConfig,
  defaultV3Config,
  seedSkillsFor,
  skillRefReport,
  seededAgentNames,
  detectImplAgents,
  saveConfig as saveConfigIn,
  discoverAgents,
  discoverSkills,
  validateConfig,
  agentFileExistsIn,
  listGeneratedAgents,
  namedStepInstance,
  defaultStepPayload,
  readAllSkillTags,
  setSkillProjectTags,
  setSkillAgentTypes,
  skillMapFromTags,
  getAvatar,
  setAvatar,
  readAllAvatars,
  setAgentDescription,
  getAgentBody,
  setAgentContent,
  forkAgent,
  computeAgentSync,
  applyAgentSync,
  discoverProjectRules,
  discoverRuleLibrary,
  discoverProjectTree,
  discoverVibeRules,
  hasVibeRules,
  listTasks,
  closeTask,
  deleteTask,
  tailTasks,
  listEpicOverviews,
  watchConfigFile,
  listMarketplaces,
  scaffoldCreate,
  nodeGit,
  tailSessionLogs,
  createWorktreeTabs,
  describeWorktrees,
  readWorktreePointer,
  samePath,
  type WorktreeTabs,
  pendingLanes,
  installStatus,
  installRuntime,
  refreshStaleRuntime,
  uninstallPlan,
  uninstallRuntime,
  listInstalledPlugins,
  readProjectMarketplace,
  listCuratedPlugins,
  readClaudeCommands,
  listDocs,
  readDoc,
  docSections,
  globalDocsData,
  readGlobalDoc,
  previewClaudeRun,
  nodeSettings,
  runPreviewedClaude,
  cancelClaudeRun,
  disposeClaudeRuns,
  clearInvocations,
  previewUsageStats,
  runUsageStats,
  getResolvedReport,
  saveProjectReportOverride,
  readAllAgentReportDefaults,
  writeAgentReportDefault,
  resolvedRoutesFrom,
  saveProjectHandoffOverride,
  readAllHandoffDefaults,
  writeHandoffDefault,
  deleteHandoffDefault,
  isSeededHandoff,
  SEED_HANDOFFS,
  readAgentsAvailable,
  readAllAgentTypes,
  setAgentType,
  readAllProjectTags,
  addProjectTag,
  removeProjectTag,
  readAllAgentProjectTags,
  setAgentProjectTag,
  agentsForProjectTags,
  GLOBAL_TAG,
  type AgentAttrs,
} from "../core/index.js";
import { mainCheckoutRoot } from "../core/worktree.js";
import { IPC, IPC_EVENTS } from "../shared/ipc.js";
import type {
  PermissionChoice,
  QuestionChoice,
  ResumableSession,
  ResumeDisclosure,
  SessionEffort,
  SessionInfo,
  ClaudePreview,
  ClaudeRequest,
  CreateOptions,
  CreateRequest,
  DocContent,
  DocsData,
  GlobalDocsData,
  ScaffoldResult,
  ClaudeRunResult,
  MaestroConfigV3,
  AvatarLayers,
  DiscoveredDefinition,
  ToolsData,
  InstallReport,
  InstallStatus,
  UninstallPlan,
  UninstallReport,
  PendingLane,
  ProjectState,
  ResolvedReport,
  ReportDefault,
  ResolvedHandoff,
  ResolvedHandoffRoute,
  HandoffDefault,
  HandoffDefaultsListing,
  AgentType,
  AgentDescriptionResult,
  AgentContentResult,
  AgentForkResult,
  AgentSyncAction,
  AgentSyncApplyResult,
  AgentSyncSummary,
  ProjectTagsData,
  SkillListsData,
  MaestroSkillListsSlice,
  TaskRoutingData,
  WorkerModelData,
  WorkerRuntimeData,
  WorkerImageData,
  WorkerSecretsData,
  WorkerServicesData,
  WorkerSkipPluginsData,
  OpenClosedManagersData,
  ManagerSpawnData,
  ManagerChannelsData,
  ManagerPlainQuestionsData,
  WorkerReadinessData,
  WorkerLauncherResult,
  WorkerPruneResult,
  RulesData,
  SaveInput,
  UsageStatsPreview,
  UsageStatsResult,
  UsageStatsView,
  WorkflowsData,
  SkillRefReport,
  GeneratedAgentInfo,
  NamedStepRequest,
  MaestroInstanceV3,
} from "../shared/ipc.js";
import { bundledAgentsDir, bundledPluginDir, bundledPluginVersion, maestroAppDocsDirs } from "./bundled-assets.js";

/**
 * Every save from the app (`351`): `saveConfigIn` plus this build's own maestro agents, so a named
 * step of `reviewer` is generated from the same body on every save, whichever slice is saved.
 */
function saveConfig(projectRoot: string, input: SaveInput): ReturnType<typeof saveConfigIn> {
  // Lazy: resolved only when a named step has a base to look up, so a save without one never asks
  // Electron for the app path.
  return saveConfigIn(projectRoot, input, {
    bundled: () => ({ agentsDir: bundledAgentsDir(), version: bundledPluginVersion() }),
  });
}
import {
  answerPermission,
  answerQuestion,
  continueSession,
  describeResume,
  disposeSessions,
  endAllSessions,
  endSession,
  handoffToSession,
  listResumableSessions,
  resumeSession,
  revokeGrant,
  saySession,
  sessionInfo,
  setSessionEffort,
  setSessionModel,
  startSession,
  stopSession,
} from "./claude-session.js";
import { currentRoot, forgetProject, getState, openProject } from "./project-store.js";
import {
  answerManagerMenuPane,
  copyManagerStartLine,
  focusManagerPane,
  focusWorkerPane,
  managerCompletions,
  managerPage,
  managerWorkers,
  managersSnapshot,
  markManagerSeen,
  openManagerReviewFile,
  refreshManagers,
  pickManagerOptionPane,
  replyToManagerPane,
  startManagersPoller,
  stopManagersPoller,
  unwatchManagerWorkers,
  workerConversation,
} from "./managers-rail.js";

/**
 * Active log tails, keyed by the webContents id that asked for one.
 *
 * One tail per window, not per subscriber: `startTail` stops any existing tail for the id first.
 * That makes `log.subscribe` single-owner — a second subscriber in the same renderer would steal
 * the tail, and the first unsubscribe would stop it for both. `SessionLogProvider` is that owner
 * (mounted once in `__root.tsx`) and a test in test/isolation.test.ts holds it to one call site.
 * Refcounting would be the alternative; with a single owner it would be unexercised code.
 */
const tails = new Map<number, () => void>();

/**
 * Windows that asked for a tail, whether or not one is running yet.
 *
 * `tails` answers "which windows have a running watcher", which is the wrong set for
 * `retargetTails` to read: a window that subscribed with no project open has no tail (a null root
 * makes `startTail` send an empty `logInit` and return before ever touching `tails`), so it would
 * never be revisited once a project opened. This set is added to in the `logSubscribe` handler
 * BEFORE `startTail` runs, and removed on unsubscribe/destroy — so it always answers "who asked",
 * independent of whether a watcher is currently running for them.
 */
const logSubscribers = new Set<number>();

/**
 * `075`: worktree-tab tails, one registry per window (each registry holds one tail per tab). Kept
 * apart from `tails` on purpose: `retargetTails` (project switch) must never reach them, because a
 * worktree tab is not following the open project.
 */
const worktreeTabs = new Map<number, WorktreeTabs>();

function worktreeTabsFor(wc: Electron.WebContents): WorktreeTabs {
  let reg = worktreeTabs.get(wc.id);
  if (reg) return reg;
  const send = (channel: string, payload: unknown): void => {
    if (!wc.isDestroyed()) wc.send(channel, payload);
  };
  reg = createWorktreeTabs({
    getOpenProject: () => currentRoot() || null,
    events: {
      state: (root, state) => send(IPC_EVENTS.worktreeLogState, { root, state }),
      init: (projectRoot, sessionId, entries) => send(IPC_EVENTS.worktreeLogInit, { projectRoot, sessionId, entries }),
      entry: (projectRoot, sessionId, entry) => send(IPC_EVENTS.worktreeLogEntry, { projectRoot, sessionId, entry }),
      end: (projectRoot, sessionId) => send(IPC_EVENTS.worktreeLogEnd, { projectRoot, sessionId }),
    },
  });
  worktreeTabs.set(wc.id, reg);
  wc.once("destroyed", () => {
    reg?.closeAll();
    worktreeTabs.delete(wc.id);
  });
  return reg;
}

/**
 * Active task-queue tails, keyed by webContents id — the same one-tail-per-window shape as
 * `tails`/`logSubscribers` above, for the same reason: `tasks:subscribe` is single-owner, and a
 * second subscriber in the same window would steal the poller.
 */
const taskTails = new Map<number, () => void>();

/** Windows that asked for a task-queue tail, whether or not one is running yet — see `logSubscribers`. */
const taskSubscribers = new Set<number>();

/**
 * The single watcher on the open project's maestro.json. Owned here, not per window: it broadcasts
 * `configChanged` to every window, so there is no subscribe/unsubscribe to leak or steal.
 */
let stopConfigWatch: (() => void) | null = null;

/** (Re)point the config watcher at the current project; no project open means no watcher. */
function restartConfigWatch(): void {
  stopConfigWatch?.();
  stopConfigWatch = null;
  const root = currentRoot();
  if (root) stopConfigWatch = watchConfigFile(root, () => broadcast(IPC_EVENTS.configChanged));
}

function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload);
  }
}

function stopTail(webContentsId: number): void {
  tails.get(webContentsId)?.();
  tails.delete(webContentsId);
}

/**
 * Restart every open tail against the current project. Called on a project switch — without it a
 * window would keep streaming the previously-opened repo's session log.
 */
function retargetTails(): void {
  for (const id of [...logSubscribers]) {
    stopTail(id);
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.id === id)?.webContents;
    if (wc) startTail(wc.id);
  }
}

/**
 * `065`. One poll loop per window, covering EVERY live session across EVERY project in
 * `allowedProjectRoots()` — not just the currently open one. Discovery is re-derived from that
 * same allow-list on every tick inside `tailSessionLogs`, so a project opened or forgotten after
 * this call, or a sibling session starting in one already covered, is picked up (or dropped)
 * without needing another retarget — `retargetTails` below still exists and is still called on a
 * project switch (announce()), but only to avoid up to one poll interval of staleness, not because
 * discovery would otherwise miss it.
 *
 * `logReset` is sent once up front: every `startTail` call — a fresh subscribe or a forced
 * retarget — is a wholesale change of what this window is watching, and the per-session `init`s
 * that follow are what repopulate it.
 */
function startTail(webContentsId: number): void {
  const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.id === webContentsId)?.webContents;
  if (!wc) return;
  stopTail(webContentsId);
  wc.send(IPC_EVENTS.logReset);
  tails.set(
    webContentsId,
    tailSessionLogs(
      allowedProjectRoots,
      {
        init: (projectRoot, sessionId, entries) =>
          !wc.isDestroyed() && wc.send(IPC_EVENTS.logInit, { projectRoot, sessionId, entries }),
        entry: (projectRoot, sessionId, entry) =>
          !wc.isDestroyed() && wc.send(IPC_EVENTS.logEntry, { projectRoot, sessionId, entry }),
        end: (projectRoot, sessionId) => !wc.isDestroyed() && wc.send(IPC_EVENTS.logEnd, { projectRoot, sessionId }),
      },
      1000,
      (projectRoot, sessionId) => {
        // `075`: a session that moved into a worktree is shown by that worktree's own tab, when this
        // window has one open, instead of a second time under the main project.
        const open = worktreeTabs.get(webContentsId)?.openRoots();
        if (!open?.length) return false;
        const ptr = readWorktreePointer(path.join(projectRoot, ".claude"), sessionId);
        return !!ptr && open.some((r) => samePath(r, ptr.path));
      }
    )
  );
}

/**
 * `068`. Sweep abandoned session directories across the allow-list. When anything was removed the
 * session-log tails are retargeted: `tailSessionLogs` alone would report a vanished directory as a
 * per-session `end` (a greyed tab), but a swept session should have no tab at all, and `startTail`'s
 * `logReset` + fresh `init` burst rebuilds the tab bar from what is still on disk.
 */
function sweepAndRefresh(): number {
  return sweepAndRetarget(allowedProjectRoots(), retargetTails);
}

function stopTaskTail(webContentsId: number): void {
  taskTails.get(webContentsId)?.();
  taskTails.delete(webContentsId);
}

/**
 * Restart every open task-queue tail against the current project. Called on a project switch —
 * without it a window would keep streaming the previously-opened repo's task queue. Mirrors
 * `retargetTails` exactly, over `taskSubscribers`/`taskTails` instead of `logSubscribers`/`tails`.
 */
function retargetTaskTails(): void {
  for (const id of [...taskSubscribers]) {
    stopTaskTail(id);
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.id === id)?.webContents;
    if (wc) startTaskTail(wc.id);
  }
}

function startTaskTail(webContentsId: number): void {
  const root = currentRoot();
  const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.id === webContentsId)?.webContents;
  if (!wc) return;
  if (!root) {
    wc.send(IPC_EVENTS.tasksInit, []);
    return;
  }
  stopTaskTail(webContentsId);
  taskTails.set(
    webContentsId,
    tailTasks(root, {
      init: (tasks) => !wc.isDestroyed() && wc.send(IPC_EVENTS.tasksInit, tasks),
      update: (tasks) => !wc.isDestroyed() && wc.send(IPC_EVENTS.tasksUpdate, tasks),
    })
  );
}

/**
 * The project roots any disk-touching code in this file is allowed to read: the currently open
 * project plus every recent one (`project-store.ts` caps that list at `MAX_RECENT`). One source of
 * truth shared by `resolveProjectRoot` (a renderer-named VIEWING root) and `startTail`'s discovery
 * (`065`) — a root a renderer could not name as a viewing parameter can never sneak in as a root
 * the multi-session tail reads from either.
 */
function allowedProjectRoots(): string[] {
  return composeAllowedRoots(getState());
}

/**
 * Resolve the project root a "viewing" channel should read, when the renderer names one.
 *
 * `projectRoot` is a renderer-side VIEWING parameter, never a switch — see the plan's §6. It is
 * honoured only when it names the currently open project or one from the recent list; anything
 * else (stale, forged, a path that was since forgotten) degrades silently to the open project
 * rather than throwing, so a renderer bug here can only ever narrow back to today's behaviour, not
 * read an arbitrary directory on disk.
 */
function resolveProjectRoot(projectRoot?: string): string {
  if (!projectRoot) return currentRoot();
  if (allowedProjectRoots().includes(projectRoot)) return projectRoot;
  console.warn(`[ipc] ignoring unrecognised projectRoot "${projectRoot}"; falling back to the open project`);
  return currentRoot();
}

/**
 * `313`: the open project's root, or the one "No project is open." rejection every handler that
 * needs a project throws. A `viewingRoot` goes through `resolveProjectRoot` first, so it never
 * widens what that function accepts.
 */
function requireProjectRoot(viewingRoot?: string): string {
  const root = resolveProjectRoot(viewingRoot);
  if (!root) throw new Error("No project is open.");
  return root;
}

/**
 * `313`: the `projectScoped` flag of the agent-type, agent-project-tag and avatar handlers, resolved
 * against main's own open project: the open root when set and a project is open, else `undefined`
 * (the machine-wide store). The renderer only states intent; it never names a path.
 */
function scopedRoot(projectScoped?: boolean): string | undefined {
  return projectScoped ? (currentRoot() ?? undefined) : undefined;
}

/**
 * Every seeded agent name's own two classifications — agent-types.ts's type and
 * agent-project-tags.ts's project tag — for exactly the agents `implAgents`'s seed will have
 * instances for. What a skill's `projectTags`/`agentTypes` get matched against; see
 * `skill-tags.ts`'s `AgentAttrs`. Falls back to `"developer"`/`GLOBAL_TAG` for a name neither
 * store has ever seen (e.g. a custom impl-agent stack), which matches nothing more specific than a
 * skill explicitly tagged `global` on that axis.
 */
function seededAgentAttrs(implAgents: string[]): Record<string, AgentAttrs> {
  const types = readAllAgentTypes();
  const projectTags = readAllAgentProjectTags();
  const attrs: Record<string, AgentAttrs> = {};
  for (const name of seededAgentNames(implAgents)) {
    attrs[name] = { type: types[name] ?? "developer", projectTag: projectTags[name] ?? GLOBAL_TAG };
  }
  return attrs;
}

/**
 * The `SkillMap` a seed for `implAgents` should carry, built from the global skill-tags store —
 * deterministic, no Claude session involved. Bounded to `skills` (this project's discovered set)
 * and to `implAgents`'s seeded agents' own attributes, per `skillMapFromTags`'s guards.
 */
function skillMapForSeed(implAgents: string[], skills: DiscoveredDefinition[]) {
  return skillMapFromTags(
    readAllSkillTags(),
    skills.map((s) => s.id),
    seededAgentAttrs(implAgents)
  );
}

/**
 * Toggle `projectRoot`'s `project_tags` to exactly `tags`, then union in any bundled agent whose
 * stored `agent-project-tags.ts` assignment newly matches one of the ADDED tags — never on one
 * that was already recorded, so this can't silently rip an agent out of a graph the user already
 * wired up (that stays a manual `/workflows` edit). Shared by `project:tags:set` (the `/maestro`
 * checkboxes, which pass the user's exact new selection) and `install:accept-uncataloged-project-tag`
 * (058, which passes the project's current selection plus one accepted category) so the two
 * writers of this slice cannot drift on what "adding a tag" does to `agents_available`.
 */
async function applyProjectTagsSet(projectRoot: string, tags: string[]): Promise<string[]> {
  const before = new Set(readConfig(projectRoot)?.project_tags ?? []);
  await saveConfig(projectRoot, { sliceType: "project-tags", slice: { project_tags: tags } });

  const newlyAdded = tags.filter((t) => !before.has(t));
  if (newlyAdded.length > 0) {
    // Scoped to THIS project (030): otherwise a project-tier agent belonging to some other
    // project, sharing both this agent's name and the newly-added tag, could get pulled into a
    // graph it has nothing to do with.
    const matchingAgents = agentsForProjectTags(newlyAdded, undefined, projectRoot);
    const current = readConfig(projectRoot);
    if (current) {
      const agentsAvailable = new Set(current.agents_available);
      let changed = false;
      for (const agent of matchingAgents) {
        if (!agentsAvailable.has(agent)) {
          agentsAvailable.add(agent);
          changed = true;
        }
      }
      if (changed) {
        await saveConfig(projectRoot, {
          sliceType: "workflows",
          slice: {
            agents_available: Array.from(agentsAvailable),
            skills_available: current.skills_available,
            workflow_instances: current.workflow_instances,
            workflows: current.workflows,
          },
        });
      }
    }
  }

  return tags;
}

function announce(state: ProjectState): ProjectState {
  broadcast(IPC_EVENTS.projectChanged, state);
  retargetTails();
  retargetTaskTails();
  restartConfigWatch();
  // `267`: the rail's snapshot is kept (it is cross-project); only its "Not running" group follows the switch.
  void refreshManagers().catch(() => undefined);
  // Outstanding previews name the OUTGOING project's working directory. A modal left open across
  // a project switch would otherwise still hold a runnable token, and pressing Run would spawn
  // Claude against the repo the window is no longer showing — the same class of bug the workflow
  // store's projectRoot key exists for. Runs already in flight keep their own cwd and are left alone.
  clearInvocations();
  // A live session ENDS on a switch, and nothing is started against the new project. Not a
  // retarget, unlike the tails above: a tail has no state to lose and a conversation does, so
  // silently re-pointing a transcript about repository A at repository B would be worse than
  // losing it — and starting one implicitly would spend the user's subscription on a project they
  // have only just opened. Same failure class as `seedWorkflowStore`'s keying; both prior
  // instances of it were silent.
  endAllSessions();
  return state;
}

/** `249`: the /maestro page's channels values for one project: the setting, the install's marketplace, the recorded report. */
function channelsViewFor(projectRoot: string): ManagerChannelsData {
  return managerChannelsView(
    resolveManagerChannels(readConfig(projectRoot)),
    installedMaestroMarketplace(projectRoot, os.homedir()),
    // The same root `channel-blocked` writes (the main checkout), so a worktree's page shows the warning too.
    readChannelsBlocked(mainCheckoutRoot(projectRoot))
  );
}

export function registerIpc(): void {
  // App-start sweep (`068`). Before any window subscribes, so no tail needs refreshing.
  try {
    sweepAndRefresh();
  } catch (e) {
    console.warn("[ipc] stale-session sweep failed", e);
  }

  // The project restored from the previous run is already open; the watcher follows later opens
  // through announce().
  restartConfigWatch();

  // `267`: one app-wide herdr poll for the managers rail, running while the app is open.
  startManagersPoller(() => currentRoot() || null);

  // ── project ──────────────────────────────────────────────────────────
  ipcMain.handle(IPC.projectGet, (): ProjectState => getState());

  ipcMain.handle(IPC.projectPick, async (): Promise<ProjectState | null> => {
    const res = await dialog.showOpenDialog({
      title: "Open project",
      properties: ["openDirectory", "createDirectory"],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return announce(openProject(res.filePaths[0]));
  });

  ipcMain.handle(IPC.projectOpen, (_e, root: string): ProjectState => announce(openProject(root)));
  ipcMain.handle(IPC.projectForget, (_e, root: string): ProjectState => announce(forgetProject(root)));

  // ── loaders ──────────────────────────────────────────────────────────
  ipcMain.handle(IPC.workflowsData, async (): Promise<WorkflowsData> => {
    const projectRoot = currentRoot();
    if (!projectRoot) {
      return {
        projectRoot: "",
        config: blankConfig(),
        seeded: false,
        detection: null,
        agents: [],
        skills: [],
        configIssues: [],
      };
    }
    const [agents, skills] = await Promise.all([
      discoverAgents(projectRoot, bundledAgentsDir()),
      discoverSkills(projectRoot),
    ]);
    const onDisk = readConfig(projectRoot);
    // Duplicate-agent-type collisions (`041`) — the canvas refuses to create one, so this catches
    // a hand-edit or a merge conflict. Only meaningful against an on-disk config: a freshly seeded
    // one is always canvas-safe, and `duplicateAgentTypes` reports nothing for it either way.
    if (onDisk) {
      return {
        projectRoot,
        config: onDisk,
        seeded: false,
        detection: null,
        agents,
        skills,
        configIssues: validateConfig(onDisk, agentFileExistsIn(projectRoot)),
      };
    }

    // First open of an unconfigured project: hand back the starter workflows so the canvas isn't
    // empty — with the implementation chain READ OFF THE REPO rather than hardcoded to
    // ["backend"], which gave a frontend project a backend agent and made the first thing the
    // user saw wrong about their own codebase. The detection travels with the seed so the UI can
    // show what it matched and let the user correct the chain before anything is written.
    const detection = detectImplAgents(projectRoot);
    return {
      projectRoot,
      config: defaultV3Config(
        detection.implAgents,
        skillMapForSeed(detection.implAgents, skills),
        seedSkillsFor(projectRoot)
      ),
      seeded: true,
      detection,
      agents,
      skills,
      configIssues: [],
    };
  });

  // Dangling skill references in the open project's config (`091`). Detection lives in core.
  ipcMain.handle(IPC.skillRefReport, async (): Promise<SkillRefReport> => skillRefReport(currentRoot()));
  // `351`: the named steps of the open project's saved config and their generated agents.
  ipcMain.handle(IPC.generatedAgents, (): GeneratedAgentInfo[] => {
    const projectRoot = currentRoot();
    return projectRoot ? listGeneratedAgents(readConfig(projectRoot), projectRoot) : [];
  });
  // `351`: the instance a named step is placed with. Pure: the canvas adds it to its instances and
  // a workflows save writes it, which generates the agent. Null for an empty base or step.
  ipcMain.handle(IPC.namedStep, (_e, req: NamedStepRequest): MaestroInstanceV3 | null =>
    namedStepInstance(String(req?.base ?? ""), String(req?.step ?? ""), {
      // The default for the base (paths only for a channel-only base) is main's, so the picker shows it.
      payload: req?.payload ?? defaultStepPayload(String(req?.base ?? "")),
      stepDescription: req?.stepDescription,
    })
  );

  // The user amending the detection. Pure — nothing is written, so the chain can be corrected as
  // many times as it takes and the project stays unconfigured until Save.
  ipcMain.handle(IPC.workflowsReseed, async (_e, implAgents: string[]): Promise<MaestroConfigV3> => {
    const clean = (Array.isArray(implAgents) ? implAgents : []).map((a) => String(a).trim()).filter(Boolean);
    const projectRoot = currentRoot();
    const skills = projectRoot ? await discoverSkills(projectRoot) : [];
    return defaultV3Config(clean, skillMapForSeed(clean, skills), projectRoot ? seedSkillsFor(projectRoot) : {});
  });

  ipcMain.handle(IPC.rulesData, async (): Promise<RulesData> => {
    const projectRoot = currentRoot();
    if (!projectRoot) {
      return {
        projectRoot: "",
        config: blankConfig(),
        seeded: false,
        tree: [],
        projectRules: [],
        vibeRules: [],
        vibeRulesAvailable: false,
      };
    }
    const [vibeRules, vibeRulesAvailable] = await Promise.all([discoverVibeRules(), hasVibeRules()]);
    const onDisk = readConfig(projectRoot);
    return {
      projectRoot,
      config: onDisk ?? blankConfig(),
      seeded: onDisk === null,
      tree: discoverProjectTree(projectRoot),
      projectRules: discoverProjectRules(projectRoot),
      vibeRules,
      vibeRulesAvailable,
    };
  });

  // `/maestro`'s post-install Project Tags section. No route loader — fetched imperatively, same
  // as that page's existing `install:status` call.
  ipcMain.handle(IPC.projectTagsData, (): ProjectTagsData => {
    const catalog = readAllProjectTags();
    const projectRoot = currentRoot();
    if (!projectRoot) return { catalog, selected: [] };
    return { catalog, selected: readConfig(projectRoot)?.project_tags ?? [] };
  });

  // `/maestro`'s skill pickers. Never rejects: the card renders on a route that is reachable with
  // no project open, and the resolver's degenerate answer is honest there — the same answer an
  // absent or corrupt config resolves to, via the same resolver (`skillListsSlice`).
  ipcMain.handle(IPC.skillListsData, (): SkillListsData => {
    const projectRoot = currentRoot();
    return { skillLists: skillListsSlice(projectRoot ? readConfig(projectRoot) : null) };
  });

  // `/maestro`'s Step 4 task-routing checkbox. Never rejects, same reasoning as `data:gates`: no
  // project open, or an absent/non-boolean `use_maestro_tasks`, both resolve to false via
  // `resolveUseMaestroTasks`.
  ipcMain.handle(IPC.taskRoutingData, (): TaskRoutingData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { useMaestroTasks: false };
    return { useMaestroTasks: resolveUseMaestroTasks(readConfig(projectRoot)) };
  });

  // The worker-model setting (`134`). Never rejects: no project open, or an unset/blank/non-string
  // `worker_model`, resolves to "" via `resolveWorkerModel`.
  ipcMain.handle(IPC.workerModelData, (): WorkerModelData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { workerModel: "" };
    return { workerModel: resolveWorkerModel(readConfig(projectRoot)) ?? "" };
  });

  // `181`: the resolved worker runtime and manager approval. Never rejects: no project open reads
  // back the defaults (host, off).
  ipcMain.handle(IPC.workerRuntimeData, (): WorkerRuntimeData => {
    const projectRoot = currentRoot();
    return workerRuntimeView(projectRoot ? readConfig(projectRoot) : null);
  });

  // `262`: the project's `worker_image`. Never rejects: an invalid stored value reads empty with the
  // `parseWorkerImage` message so the page can show it. `286`: carries the dockerfile fragment path.
  ipcMain.handle(IPC.workerImageData, (): WorkerImageData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { apt: [], rust: "", dockerfile: "" };
    return workerImageView((readConfig(projectRoot) as { worker_image?: unknown } | null)?.worker_image);
  });

  // `285`: the project's `worker_env_file` and `worker_credentials`, as written. Never rejects: an invalid
  // stored value reads empty with the `parseWorkerSecrets` message. Neither file is opened here.
  ipcMain.handle(IPC.workerSecretsData, (): WorkerSecretsData => {
    const empty: WorkerSecretsData = { envFile: "", credentialsDir: "", credentialsEnv: {} };
    const projectRoot = currentRoot();
    if (!projectRoot) return empty;
    const parsed = parseWorkerSecrets(readConfig(projectRoot));
    if (!parsed.ok) return { ...empty, invalid: parsed.message };
    const { envFile, credentials } = parsed.setting;
    return { envFile: envFile ?? "", credentialsDir: credentials?.dir ?? "", credentialsEnv: credentials?.env ?? {} };
  });

  // `287`: the project's `worker_services`, as written. Never rejects: an invalid stored value reads empty with
  // the `parseWorkerServices` message. The compose file is not read here: unknown names are the launcher's check.
  ipcMain.handle(IPC.workerServicesData, (): WorkerServicesData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { services: [] };
    const parsed = parseWorkerServices(
      (readConfig(projectRoot) as { worker_services?: unknown } | null)?.worker_services
    );
    if (!parsed.ok) return { services: [], invalid: parsed.message };
    return { services: parsed.services };
  });

  // `279`: the project's `worker_skip_plugins`, as written. Never rejects: an invalid stored value reads empty
  // with the `parseWorkerSkipPlugins` message. Whether each id is enabled anywhere is not checked: an id that is
  // not enabled has no effect on the image.
  ipcMain.handle(IPC.workerSkipPluginsData, (): WorkerSkipPluginsData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { plugins: [] };
    const parsed = parseWorkerSkipPlugins(
      (readConfig(projectRoot) as { worker_skip_plugins?: unknown } | null)?.worker_skip_plugins
    );
    if (!parsed.ok) return { plugins: [], invalid: parsed.message };
    return { plugins: parsed.plugins };
  });

  // `245`: the resolved closed-manager mode and always-list. Never rejects: no project reads the defaults.
  ipcMain.handle(IPC.openClosedManagersData, (): OpenClosedManagersData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { mode: "ask", always: [] };
    const cfg = readConfig(projectRoot);
    return { mode: resolveOpenClosedManagers(cfg), always: resolveOpenClosedManagersAlways(cfg) };
  });

  // `251`: the resolved auto-spawn flag and parallel-worker cap. Never rejects: no project reads the defaults.
  ipcMain.handle(IPC.managerSpawnData, (): ManagerSpawnData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return { autoSpawnWorkers: false, maxParallelWorkers: DEFAULT_MAX_PARALLEL_WORKERS };
    const cfg = readConfig(projectRoot);
    return { autoSpawnWorkers: resolveAutoSpawnWorkers(cfg), maxParallelWorkers: resolveMaxParallelWorkers(cfg) };
  });

  // `249`: the setting and everything derived from it. Never rejects: no project reads off, no report.
  ipcMain.handle(IPC.managerChannelsData, (): ManagerChannelsData => {
    const projectRoot = currentRoot();
    if (!projectRoot) return managerChannelsView(false, null, null);
    return channelsViewFor(projectRoot);
  });

  // `266`: the resolved setting. Never rejects: no project reads off.
  ipcMain.handle(IPC.managerPlainQuestionsData, (): ManagerPlainQuestionsData => {
    const projectRoot = currentRoot();
    return { enabled: projectRoot ? resolveManagerPlainQuestions(readConfig(projectRoot)) : false };
  });

  // `181`: Docker readiness, computed here in the main process. Never rejects (a failed probe is a
  // "not reachable" line). The token file is stat-ed, never read.
  ipcMain.handle(IPC.workerReadiness, (): Promise<WorkerReadinessData> =>
    computeWorkerReadiness({ home: os.homedir(), probeDocker: probeDockerDaemon })
  );

  // `181`: the launcher's image build and prune dry-run for the open project. They never reject: the
  // result carries the launcher's exit code and output, or a sentence when no project is open.
  const noProjectResult: WorkerLauncherResult = { ok: false, exitCode: null, output: "No project is open." };
  ipcMain.handle(IPC.workerImageRebuild, (): Promise<WorkerLauncherResult> => {
    const projectRoot = currentRoot();
    return projectRoot ? rebuildWorkerImage(projectRoot) : Promise.resolve(noProjectResult);
  });
  ipcMain.handle(IPC.workerImagePrune, (): Promise<WorkerPruneResult> => {
    const projectRoot = currentRoot();
    return projectRoot ? pruneWorkerImages(projectRoot) : Promise.resolve({ ...noProjectResult, report: null });
  });
  ipcMain.handle(IPC.workerImagePruneDryRun, (): Promise<WorkerLauncherResult> => {
    const projectRoot = currentRoot();
    return projectRoot ? pruneWorkerImagesDryRun(projectRoot) : Promise.resolve(noProjectResult);
  });

  // ── the read-only surface folded in from help-server ──────────────────
  // Two loaders, four tabs and two doc views. help-server ran six server functions for the same
  // screens, two of which each re-read `installed_plugins.json` to compute their own `isInstalled`
  // column; here the machine is read once per view and the tabs cannot disagree.
  //
  // Neither of these rejects. Every part is optional in a real project — no `.claude-plugin/`, no
  // `rules/`, no `docs/` — so an absent directory is an empty section, and the route says which
  // parts are empty. `data:doc` below is the exception, and deliberately so.
  ipcMain.handle(IPC.toolsData, async (_e, viewingRoot?: string): Promise<ToolsData> => {
    const projectRoot = resolveProjectRoot(viewingRoot);
    const [installedPlugins, projectMarketplace, curated, agents, skills] = await Promise.all([
      listInstalledPlugins(),
      readProjectMarketplace(projectRoot),
      listCuratedPlugins(),
      discoverAgents(projectRoot, bundledAgentsDir()),
      discoverSkills(projectRoot),
    ]);
    return {
      projectRoot,
      installedPlugins,
      projectMarketplace,
      curated,
      ruleLibrary: discoverRuleLibrary(projectRoot),
      commands: readClaudeCommands(projectRoot),
      marketplaces: listMarketplaces({ includeRemote: true }),
      projectRules: discoverProjectRules(projectRoot),
      agents,
      skills,
    };
  });

  ipcMain.handle(IPC.docsData, (): DocsData => {
    const projectRoot = currentRoot() ?? "";
    return { projectRoot, docs: listDocs(projectRoot), sections: docSections(projectRoot) };
  });

  // Throws on an invalid slug, a missing file and an unreadable one — three states a reader that
  // returned "" would render identically, as an empty page with no explanation. `readDoc` also
  // refuses any slug carrying a separator or a dot, so the only file this can open is one directly
  // inside the open project's `docs/`.
  ipcMain.handle(IPC.docContent, (_e, slug: string): DocContent => {
    const root = requireProjectRoot();
    return readDoc(root, slug);
  });

  // ── the global docs page ────────────────────────────────────────────
  // NOT gated on `currentRoot()` — the corpus is read from a directory the app SHIPS, resolved
  // fresh on every call (never cached at module load) so an env override set between calls, e.g. in
  // a test, is honoured immediately.
  ipcMain.handle(IPC.globalDocsData, (): GlobalDocsData => {
    return globalDocsData({ app: maestroAppDocsDirs() });
  });

  // Throws on an invalid slug, a missing file, and an unreadable one — same discipline as `data:doc`
  // above.
  ipcMain.handle(IPC.globalDocContent, (_e, group: "app", slug: string): DocContent => {
    return readGlobalDoc(group, slug, { app: maestroAppDocsDirs() });
  });

  // ── save ─────────────────────────────────────────────────────────────
  // The milestone in one handler: write maestro.json, re-render the orchestrator, apply the rule
  // placements. No Claude session, no result file, no container.
  ipcMain.handle(IPC.configSave, async (_e, input: SaveInput) => {
    const projectRoot = requireProjectRoot();
    return saveConfig(projectRoot, input);
  });

  // `/maestro`'s Project Tags checkboxes. Saves the project-tags slice, then unions in any bundled
  // agent whose stored `agent-project-tags.ts` assignment newly matches one of the ADDED tags —
  // never on an unchecked one, so unchecking a tag can't silently rip an agent out of a graph the
  // user has already wired up; that stays a manual /workflows edit.
  // `/maestro`'s skill pickers. One slice write and nothing else — a start/end skill says which
  // skills the ORCHESTRATOR runs in its own context, which implies nothing about the project's
  // agents or skills, so there is no cross-slice follow-up here of the kind `project:tags:set`
  // below has to make.
  ipcMain.handle(IPC.skillListsSet, async (_e, lists: MaestroSkillListsSlice): Promise<MaestroSkillListsSlice> => {
    const projectRoot = requireProjectRoot();
    // Resolved, not trusted: the renderer's payload is cleaned by the same resolver the runtime
    // scripts use, so a bad payload can only ever write lists of non-empty, unique string ids.
    // `192`: this save also migrates a landing skill still listed in `end_skills.maestro`.
    const resolved = skillListsSlice({
      version: 3,
      start_skills: lists?.start_skills ?? {},
      end_skills: lists?.end_skills ?? {},
      landing_skill: lists?.landing_skill !== undefined ? lists.landing_skill : readConfig(projectRoot)?.landing_skill,
      pr_skill: lists?.pr_skill !== undefined ? lists.pr_skill : readConfig(projectRoot)?.pr_skill,
    });
    await saveConfig(projectRoot, { sliceType: "skill-lists", slice: resolved });
    return resolved;
  });

  // `/maestro`'s Step 4 task-routing checkbox. One slice write and nothing else — same reasoning
  // as `project:skill-lists:set` above.
  ipcMain.handle(IPC.taskRoutingSet, async (_e, value: boolean): Promise<boolean> => {
    const projectRoot = requireProjectRoot();
    // Resolved, not trusted: mirrors the skill-lists handler's discipline of re-checking the renderer's
    // payload the same way the runtime script checks the file's.
    const resolved = resolveUseMaestroTasks({ version: 3, use_maestro_tasks: value } as MaestroConfigV3);
    await saveConfig(projectRoot, { sliceType: "task-routing", slice: { use_maestro_tasks: resolved } });
    return resolved;
  });

  // The worker-model setting. One slice write and nothing else. `mergeSlice` trims the value and
  // deletes the key when blank; the resolved value is what the file now holds.
  ipcMain.handle(IPC.workerModelSet, async (_e, value: string): Promise<string> => {
    const projectRoot = requireProjectRoot();
    const resolved = resolveWorkerModel({ version: 3, worker_model: value } as MaestroConfigV3);
    await saveConfig(projectRoot, { sliceType: "worker-model", slice: { worker_model: resolved } });
    return resolved ?? "";
  });

  // `262`: worker_image. Re-validated here with the same `parseWorkerImage` the launcher uses; an invalid
  // value rejects with its message and nothing is written.
  ipcMain.handle(IPC.workerImageSet, async (_e, value: { apt?: unknown; rust?: unknown }): Promise<WorkerImageData> => {
    const projectRoot = requireProjectRoot();
    // `273`, `286`: the page does not edit `node` or `dockerfile`; `workerImageSave` keeps what the file holds.
    const saved = workerImageSave(value, (readConfig(projectRoot) as { worker_image?: unknown } | null)?.worker_image);
    if (!saved.ok) throw new Error(saved.message);
    await saveConfig(projectRoot, { sliceType: "worker-image", slice: { worker_image: saved.slice } });
    return saved.view;
  });

  // `285`: worker_env_file and worker_credentials. Re-validated here with the same `parseWorkerSecrets` the
  // launcher runs (shape, reserved names, a path inside the repository or a task worktree); an invalid value
  // rejects with its message and nothing is written. Existence is the launcher's check, at every launch.
  ipcMain.handle(
    IPC.workerSecretsSet,
    async (
      _e,
      value: { envFile?: unknown; credentialsDir?: unknown; credentialsEnv?: unknown }
    ): Promise<WorkerSecretsData> => {
      const projectRoot = requireProjectRoot();
      const dir = typeof value?.credentialsDir === "string" ? value.credentialsDir.trim() : "";
      const env = value?.credentialsEnv ?? {};
      const hasEnv = typeof env === "object" && env !== null && Object.keys(env).length > 0;
      const parsed = parseWorkerSecrets(
        {
          worker_env_file: value?.envFile,
          worker_credentials: dir || hasEnv ? { dir, env } : undefined,
        },
        { repoRoot: mainCheckoutRoot(projectRoot), home: os.homedir() }
      );
      if (!parsed.ok) throw new Error(parsed.message);
      const { envFile, credentials } = parsed.setting;
      await saveConfig(projectRoot, {
        sliceType: "worker-secrets",
        slice: {
          ...(envFile ? { worker_env_file: envFile } : {}),
          ...(credentials ? { worker_credentials: { dir: credentials.dir, env: credentials.env } } : {}),
        },
      });
      return { envFile: envFile ?? "", credentialsDir: credentials?.dir ?? "", credentialsEnv: credentials?.env ?? {} };
    }
  );

  // `287`: worker_services. Re-validated here with the same `parseWorkerServices` the launcher runs (the shape:
  // a list of compose service names); an invalid value rejects with its message and nothing is written. Whether
  // each name is a service of the main checkout's compose file is the launcher's check, at every launch.
  ipcMain.handle(IPC.workerServicesSet, async (_e, value: { services?: unknown }): Promise<WorkerServicesData> => {
    const projectRoot = requireProjectRoot();
    const raw = Array.isArray(value?.services)
      ? value.services.map((s: unknown) => (typeof s === "string" ? s.trim() : s)).filter((s: unknown) => s !== "")
      : value?.services;
    const parsed = parseWorkerServices(raw);
    if (!parsed.ok) throw new Error(parsed.message);
    await saveConfig(projectRoot, { sliceType: "worker-services", slice: { worker_services: parsed.services } });
    return { services: parsed.services };
  });

  // `279`: worker_skip_plugins. Re-validated here with the same `parseWorkerSkipPlugins` the launcher runs; a
  // malformed id or the maestro plugin rejects with its message and nothing is written.
  ipcMain.handle(IPC.workerSkipPluginsSet, async (_e, value: { plugins?: unknown }): Promise<WorkerSkipPluginsData> => {
    const projectRoot = requireProjectRoot();
    const raw = Array.isArray(value?.plugins)
      ? value.plugins.map((s: unknown) => (typeof s === "string" ? s.trim() : s)).filter((s: unknown) => s !== "")
      : value?.plugins;
    const parsed = parseWorkerSkipPlugins(raw);
    if (!parsed.ok) throw new Error(parsed.message);
    await saveConfig(projectRoot, {
      sliceType: "worker-skip-plugins",
      slice: { worker_skip_plugins: parsed.plugins },
    });
    return { plugins: parsed.plugins };
  });

  // `181`: worker runtime + manager approval. One slice write (only those two fields) through the
  // same `mergeSlice` path as `worker_model`; the resolved pair now stored is returned. The payload is
  // re-resolved here, not trusted, so a malformed renderer value is stored as host / off.
  ipcMain.handle(IPC.workerRuntimeSet, async (_e, value: WorkerRuntimeData): Promise<WorkerRuntimeData> => {
    const projectRoot = requireProjectRoot();
    const asked = { version: 3, worker_runtime: value?.workerRuntime, manager_approval: value?.managerApproval };
    const runtime = resolveWorkerRuntime(asked as unknown as MaestroConfigV3);
    const approval = runtime === "docker" && resolveManagerApproval(asked as unknown as MaestroConfigV3);
    // `194`: left out by the caller means "keep what is stored".
    const inManager: unknown = value?.approvalsInManager;
    // `187`: same rule for Code Mode.
    const codeMode: unknown = value?.workerCodeMode;
    await saveConfig(projectRoot, {
      sliceType: "worker-runtime",
      slice: {
        worker_runtime: runtime,
        manager_approval: approval,
        ...(inManager === undefined ? {} : { approvals_in_manager: inManager === true }),
        ...(codeMode === undefined ? {} : { worker_code_mode: codeMode === true }),
      },
    });
    // `313`: read back through the same view as `data:worker-runtime`; `mergeSlice` stores exactly the
    // `runtime` and `approval` resolved above, so the reply carries them unchanged.
    return workerRuntimeView(readConfig(projectRoot));
  });

  // `245`: one slice write (only open_closed_managers and open_closed_managers_always). The payload is
  // re-resolved here, not trusted: an unknown mode is stored as ask, a non-list as empty.
  ipcMain.handle(
    IPC.openClosedManagersSet,
    async (_e, value: OpenClosedManagersData): Promise<OpenClosedManagersData> => {
      const projectRoot = requireProjectRoot();
      const asked = {
        version: 3,
        open_closed_managers: value?.mode,
        open_closed_managers_always: value?.always,
      } as unknown as MaestroConfigV3;
      await saveConfig(projectRoot, {
        sliceType: "open-closed-managers",
        slice: {
          open_closed_managers: resolveOpenClosedManagers(asked),
          open_closed_managers_always: resolveOpenClosedManagersAlways(asked),
        },
      });
      const saved = readConfig(projectRoot);
      return { mode: resolveOpenClosedManagers(saved), always: resolveOpenClosedManagersAlways(saved) };
    }
  );

  // `251`: one slice write (only auto_spawn_workers and max_parallel_workers), re-resolved, not trusted.
  ipcMain.handle(IPC.managerSpawnSet, async (_e, value: ManagerSpawnData): Promise<ManagerSpawnData> => {
    const projectRoot = requireProjectRoot();
    const asked = {
      version: 3,
      auto_spawn_workers: value?.autoSpawnWorkers,
      max_parallel_workers: value?.maxParallelWorkers,
    } as unknown as MaestroConfigV3;
    await saveConfig(projectRoot, {
      sliceType: "manager-spawn",
      slice: {
        auto_spawn_workers: resolveAutoSpawnWorkers(asked),
        max_parallel_workers: resolveMaxParallelWorkers(asked),
      },
    });
    const saved = readConfig(projectRoot);
    return { autoSpawnWorkers: resolveAutoSpawnWorkers(saved), maxParallelWorkers: resolveMaxParallelWorkers(saved) };
  });

  // `249`: one slice write (only manager_channels), re-resolved, not trusted.
  ipcMain.handle(IPC.managerChannelsSet, async (_e, value: { enabled: boolean }): Promise<ManagerChannelsData> => {
    const projectRoot = requireProjectRoot();
    const asked = { version: 3, manager_channels: value?.enabled } as unknown as MaestroConfigV3;
    await saveConfig(projectRoot, {
      sliceType: "manager-channels",
      slice: { manager_channels: resolveManagerChannels(asked) },
    });
    return channelsViewFor(projectRoot);
  });

  // `266`: one slice write (only manager_plain_questions), re-resolved, not trusted.
  ipcMain.handle(
    IPC.managerPlainQuestionsSet,
    async (_e, value: ManagerPlainQuestionsData): Promise<ManagerPlainQuestionsData> => {
      const projectRoot = requireProjectRoot();
      const asked = { version: 3, manager_plain_questions: value?.enabled } as unknown as MaestroConfigV3;
      await saveConfig(projectRoot, {
        sliceType: "manager-plain-questions",
        slice: { manager_plain_questions: resolveManagerPlainQuestions(asked) },
      });
      return { enabled: resolveManagerPlainQuestions(readConfig(projectRoot)) };
    }
  );

  ipcMain.handle(IPC.projectTagsSet, async (_e, tags: string[]): Promise<string[]> => {
    const projectRoot = requireProjectRoot();
    return applyProjectTagsSet(projectRoot, tags);
  });

  // 058: the write half of "accept" for a category `install:run`'s `configSeeded
  // .uncatalogedProjectTags` reported — detection produced it, but the catalog had never held it,
  // so the seed dropped it rather than deciding on the user's behalf. This is the caller WITH a
  // user in front of it (the renderer's consent dialog calls this on "yes, add it"); a decline, or
  // any non-interactive install, calls nothing and the category stays dropped exactly as before.
  // Two writes, both required — adding to only the catalog would leave this project still
  // recording nothing, the same bug with an extra step:
  //   1. `addProjectTag` — the category joins the machine-wide catalog, global from here on.
  //   2. `applyProjectTagsSet` — the SAME union-and-save path the `/maestro` checkboxes use, so the
  //      newly-recorded tag also pulls in any bundled agent already assigned to it, unioned rather
  //      than replacing whatever this project already recorded.
  // Never reads the catalog to decide what the repo IS — that direction stays detection-only; this
  // only decides what a category the user already confirmed gets written to.
  ipcMain.handle(IPC.installAcceptUncatalogedProjectTag, async (_e, tag: string): Promise<ProjectTagsData> => {
    const projectRoot = requireProjectRoot();
    const clean = tag.trim().toLowerCase();
    if (!clean) throw new Error("A project tag can't be empty.");
    const catalog = addProjectTag(clean);
    const current = new Set(readConfig(projectRoot)?.project_tags ?? []);
    current.add(clean);
    const selected = await applyProjectTagsSet(projectRoot, Array.from(current));
    return { catalog, selected };
  });

  // ── reports (/agents page) ──────────────────────────────────────────
  // Resolution reads whatever project is open; a plain read, never rejects on no project (an
  // agent with no project open just resolves against the global tier alone).
  ipcMain.handle(IPC.reportGet, (_e, agentName: string): ResolvedReport => {
    const projectRoot = currentRoot();
    return getResolvedReport(projectRoot ?? "", agentName);
  });
  // Plain file write — no Claude session, no claude:preview/run, no token. Always writes a
  // PROJECT override keyed by the agent's own name (see saveProjectReportOverride's header).
  ipcMain.handle(IPC.reportSave, (_e, agentName: string, content: string): ResolvedReport => {
    const projectRoot = requireProjectRoot();
    return saveProjectReportOverride(projectRoot, agentName, content);
  });

  // ── handoffs (/agents page, Interactions pane) ──────────────────────
  // The pair above, one tier over. `routes` is a READ of the open project's graph plus the
  // resolution of each route it finds — never rejects on no project, exactly as `reportGet`
  // doesn't: with nothing open there is no graph, so there are no routes, and an empty pane is the
  // honest answer rather than an error.
  ipcMain.handle(IPC.handoffRoutes, (_e, agentName: string): ResolvedHandoffRoute[] => {
    return resolvedRoutesFrom(currentRoot() ?? "", agentName);
  });
  // Plain file write. Always a PROJECT override for the open project, and it drops `syncedFrom` —
  // see saveProjectHandoffOverride's header.
  ipcMain.handle(IPC.handoffSave, (_e, handoffId: string, content: string): ResolvedHandoff => {
    const projectRoot = requireProjectRoot();
    return saveProjectHandoffOverride(projectRoot, handoffId, content);
  });

  // ── templates (/templates page — the GLOBAL tier's write path — AND /agents' per-agent
  //    classification, which shares these same three stores with a different intent) ──────
  //
  // `/templates` never sends `projectScoped`, so it always sees/edits the machine-wide fallback —
  // no `currentRoot()` involved on that path, and nothing on that page needs a project open.
  // `/agents` sends `projectScoped: true` only for a `project`-tier agent (never for a
  // `user`/`maestro`/plugin one, which still resolves to the one shared global row from any
  // project — `030`). The renderer never sends a path: `projectScoped` is a plain flag, and main
  // resolves it against ITS OWN `currentRoot()`, the same "a caller states intent, never nominates
  // a directory" discipline `scaffold.ts`'s create-* flows already follow.
  ipcMain.handle(IPC.templateReportsList, (): Record<string, ReportDefault> => readAllAgentReportDefaults());
  ipcMain.handle(IPC.templateReportSave, (_e, agentName: string, content: string): ReportDefault => {
    return writeAgentReportDefault(agentName, content);
  });
  // Same tier, one store over. The seeded id list travels WITH the rows rather than as its own
  // channel: they are read together and rendered together, and a tab that had the rows but not
  // the list would render Delete on a pair the store refuses to delete.
  ipcMain.handle(IPC.templateHandoffsList, (): HandoffDefaultsListing => {
    return { rows: readAllHandoffDefaults(), seeded: SEED_HANDOFFS };
  });
  ipcMain.handle(IPC.templateHandoffSave, (_e, handoffId: string, content: string): HandoffDefault => {
    return writeHandoffDefault(handoffId, content);
  });
  // THE REFUSAL LIVES HERE, not in the tab. `deleteHandoffDefault` re-seeds the whole table when a
  // delete empties it, and `seedIfEmpty` fires on nothing else — so a delete of a shipped pair on a
  // store with other rows in it is permanent, and no tier below would answer for that route again.
  // The tab offers Reset to default for those instead; this makes that the only way, whoever calls.
  ipcMain.handle(IPC.templateHandoffDelete, (_e, handoffId: string): void => {
    if (isSeededHandoff(handoffId)) {
      throw new Error(`${handoffId} is one of Maestro's own handoff protocols — reset it to the default instead.`);
    }
    deleteHandoffDefault(handoffId);
  });
  // The tab's own project picker (`043`), not the app's open project — `resolveProjectRoot`
  // validates `viewingRoot` against current+recent the same way `data:tools` does, and a project
  // with no `maestro.json` (or none picked yet, so main sees no root at all) reads back `[]`.
  ipcMain.handle(IPC.templateAgentsAvailable, (_e, viewingRoot?: string): string[] => {
    const root = resolveProjectRoot(viewingRoot);
    return root ? readAgentsAvailable(root) : [];
  });
  ipcMain.handle(IPC.templateAgentTypesList, (_e, projectScoped?: boolean): Record<string, AgentType> => {
    return readAllAgentTypes(undefined, scopedRoot(projectScoped));
  });
  ipcMain.handle(
    IPC.templateAgentTypeSave,
    (_e, agentName: string, tag: AgentType, projectScoped?: boolean): AgentType => {
      return setAgentType(agentName, tag, undefined, scopedRoot(projectScoped));
    }
  );
  ipcMain.handle(IPC.templateProjectTagsList, (): string[] => readAllProjectTags());
  ipcMain.handle(IPC.templateProjectTagAdd, (_e, tag: string): string[] => addProjectTag(tag));
  ipcMain.handle(IPC.templateProjectTagRemove, (_e, tag: string): string[] => removeProjectTag(tag));
  ipcMain.handle(IPC.templateAgentProjectTagsList, (_e, projectScoped?: boolean): Record<string, string> => {
    return readAllAgentProjectTags(undefined, scopedRoot(projectScoped));
  });
  ipcMain.handle(
    IPC.templateAgentProjectTagSave,
    (_e, agentName: string, tag: string, projectScoped?: boolean): string => {
      return setAgentProjectTag(agentName, tag, undefined, scopedRoot(projectScoped));
    }
  );

  // ── skill tags ───────────────────────────────────────────────────────
  // Global, keyed by skill id — no project involved. Two independent dimensions, two independent
  // setters (mirroring the two independent pill rows in the Skills tab), each returning the stored
  // (deduped, sorted) values back so the tab renders what's actually on disk rather than its own
  // optimistic guess.
  ipcMain.handle(IPC.skillProjectTagsSet, (_e, skillId: string, tags: string[]): string[] => {
    return setSkillProjectTags(skillId, tags);
  });
  ipcMain.handle(IPC.skillAgentTypesSet, (_e, skillId: string, tags: string[]): string[] => {
    return setSkillAgentTypes(skillId, tags);
  });

  // ── agent avatars ───────────────────────────────────────────────────
  // Global by default, keyed by agent name, no token: purely cosmetic. Same `projectScoped`
  // discipline as the templates handlers above — `/agents` and `create-subagent`'s `target:
  // "project"` field pass it for a project-tier agent; everything else (including `/templates`,
  // were it ever to grow an avatar tab) omits it and stays global.
  ipcMain.handle(IPC.avatarGet, (_e, agentName: string, projectScoped?: boolean): AvatarLayers | null => {
    return getAvatar(agentName, undefined, scopedRoot(projectScoped));
  });
  ipcMain.handle(
    IPC.avatarSet,
    (_e, agentName: string, layers: AvatarLayers, projectScoped?: boolean): AvatarLayers => {
      return setAvatar(agentName, layers, undefined, scopedRoot(projectScoped));
    }
  );
  ipcMain.handle(IPC.avatarList, (_e, projectScoped?: boolean): Record<string, AvatarLayers> => {
    return readAllAvatars(undefined, scopedRoot(projectScoped));
  });

  // ── agent descriptions ──────────────────────────────────────────────
  // The one handler that edits a subagent definition in place. `currentRoot()` matters here even
  // though the other per-agent attributes ignore it: the project tier outranks the user, bundled
  // and plugin ones, so which file this writes depends on which project is open — exactly as the
  // list the user is looking at does. Every refusal is a throw with a reason (see
  // `setAgentDescription`), so a read-only or plugin-owned agent reports why rather than appearing
  // to save.
  ipcMain.handle(IPC.agentDescribe, (_e, agentName: string, description: string): Promise<AgentDescriptionResult> => {
    return setAgentDescription(currentRoot() ?? "", bundledAgentsDir(), agentName, description);
  });

  // The Content tab's one round trip — the same tier order as `agentDescribe`, read-only.
  ipcMain.handle(IPC.agentContent, (_e, agentName: string): Promise<string> => {
    return getAgentBody(currentRoot() ?? "", bundledAgentsDir(), agentName);
  });

  // The Content tab's write path (`045`) — the eighth write path in the /agents edit session, same
  // `currentRoot()` and editability discipline as `agentDescribe` above.
  ipcMain.handle(IPC.agentContentSave, (_e, agentName: string, content: string): Promise<AgentContentResult> => {
    return setAgentContent(currentRoot() ?? "", bundledAgentsDir(), agentName, content);
  });

  // "Fork into this project" — the card's escape hatch for the three tiers `agent:describe`
  // refuses. Same `currentRoot()` discipline as above: which project's `.claude/agents/` the copy
  // lands in depends on which project is open.
  ipcMain.handle(IPC.agentFork, (_e, agentName: string, newName?: string): Promise<AgentForkResult> => {
    return forkAgent(currentRoot() ?? "", bundledAgentsDir(), bundledPluginVersion(), agentName, newName);
  });

  // ── forked-agent sync (031) ─────────────────────────────────────────
  // A read and a write, deliberately two channels: `agent:sync` runs on every project selection
  // and must be incapable of touching `.claude/agents/`, while `agent:sync:apply` writes one file
  // for one named action the user pressed a button for.
  //
  // `bundled` is this build's own `plugins/maestro`, handed in so a dev checkout resolves the
  // `maestro` plugin's templates even when no marketplace ever installed it; every other plugin
  // falls through to `~/.claude/plugins/installed_plugins.json` — which is what a bare terminal
  // session reads too, so the two paths compare against the same files.
  const agentSyncOptions = () => ({ bundled: { agentsDir: bundledAgentsDir(), version: bundledPluginVersion() } });
  ipcMain.handle(IPC.agentSync, (): Promise<AgentSyncSummary> => {
    return computeAgentSync(currentRoot() ?? "", agentSyncOptions());
  });
  ipcMain.handle(
    IPC.agentSyncApply,
    (_e, agentName: string, action: AgentSyncAction): Promise<AgentSyncApplyResult> => {
      return applyAgentSync(currentRoot() ?? "", agentName, action, agentSyncOptions());
    }
  );

  // ── tasks ────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.tasksList, () => listTasks(currentRoot()));
  ipcMain.handle(IPC.tasksClose, (_e, filename: string) => closeTask(currentRoot(), filename));
  ipcMain.handle(IPC.tasksDelete, (_e, filename: string) => deleteTask(currentRoot(), filename));
  ipcMain.handle(IPC.sessionsDelete, (_e, projectRoot: string, sessionId: string) => {
    return deleteAndRetarget(allowedProjectRoots(), projectRoot, sessionId, retargetTails);
  });
  ipcMain.handle(IPC.sessionsDeletable, () => listDeletableSessions(allowedProjectRoots()));
  ipcMain.handle(IPC.sessionsTitles, (_e, list: Array<{ projectRoot: string; sessionId: string }>) => {
    return titlesForRefs(allowedProjectRoots(), list);
  });
  ipcMain.handle(IPC.sessionsClean, () => sweepAndRefresh());

  // Live tail of the task queue — same subscribe/unsubscribe shape as the session log's
  // `log:subscribe`/`log:unsubscribe` above. No separate snapshot channel: subscribing emits the
  // full list as its first `tasks:init`.
  ipcMain.handle(IPC.tasksSubscribe, (e) => {
    taskSubscribers.add(e.sender.id);
    startTaskTail(e.sender.id);
    e.sender.once("destroyed", () => {
      taskSubscribers.delete(e.sender.id);
      stopTaskTail(e.sender.id);
    });
  });

  ipcMain.handle(IPC.tasksUnsubscribe, (e) => {
    taskSubscribers.delete(e.sender.id);
    stopTaskTail(e.sender.id);
  });

  // ── epics ────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.epicsList, () => listEpicOverviews(currentRoot()));

  // ── managers rail (267) ──────────────────────────────────────────────
  ipcMain.handle(IPC.managersSnapshot, () => managersSnapshot());
  ipcMain.handle(IPC.managersCopyStartLine, (_e, key: unknown) => copyManagerStartLine(key));
  ipcMain.handle(IPC.managersMarkSeen, (_e, key: unknown) => markManagerSeen(key));
  // `268`: the manager page. Each handler re-derives the pane from the key through the join; the renderer
  // never names a pane id.
  ipcMain.handle(IPC.managersPage, (_e, key: unknown) => managerPage(key));
  ipcMain.handle(IPC.managersReply, (_e, key: unknown, text: unknown) => replyToManagerPane(key, text));
  // `414`: a pick of the pinned question's option, by question id and option number; core re-judges both.
  ipcMain.handle(IPC.managersPick, (_e, key: unknown, questionId: unknown, number: unknown) =>
    pickManagerOptionPane(key, questionId, number)
  );
  ipcMain.handle(IPC.managersFocus, (_e, key: unknown) => focusManagerPane(key));
  ipcMain.handle(IPC.managersCompletions, (_e, key: unknown) => managerCompletions(key));
  // `269`: a recognised menu's button (core re-reads the screen and refuses a changed one) and "Open review
  // file" (the path is re-derived from the key in core, never taken from the renderer).
  ipcMain.handle(IPC.managersAnswer, (_e, key: unknown, button: unknown, seenScreen: unknown) =>
    answerManagerMenuPane(key, button, seenScreen)
  );
  ipcMain.handle(IPC.managersOpenReview, (_e, key: unknown) => openManagerReviewFile(key));
  // `442`: the worker tabs, read only. The key and worker name are checked in core against the recorded state.
  ipcMain.handle(IPC.managersWorkers, (_e, key: unknown) => managerWorkers(key));
  ipcMain.handle(IPC.managersWorkerConversation, (_e, key: unknown, worker: unknown) =>
    workerConversation(key, worker)
  );
  ipcMain.handle(IPC.managersFocusWorker, (_e, key: unknown, worker: unknown) => focusWorkerPane(key, worker));
  ipcMain.handle(IPC.managersUnwatchWorkers, (_e, key: unknown) => unwatchManagerWorkers(key));

  // ── create-* ─────────────────────────────────────────────────────────
  // The deterministic half of the four create forms. `create:scaffold` is the ONLY channel in the
  // app that writes an artifact from a form, and it cannot reach a model — `scaffoldCreate` is a
  // pure function of the request plus the filesystem. Whatever it leaves unfinished goes back out
  // through `claude:preview` below, so the model half is confirmed like every other one.
  //
  // Note what does not cross this wire: a destination path. The renderer sends a marketplace NAME
  // it picked out of `create:options`, and `target: "project"` means the project THIS process has
  // open — so main resolves every path it writes to. The one exception is create-marketplace's
  // target directory, which is the whole point of that form and is validated as absolute and shown
  // in the scaffold's report.
  ipcMain.handle(IPC.createOptions, async (): Promise<CreateOptions> => ({
    marketplaces: listMarketplaces(),
    projectRoot: currentRoot() ?? "",
    agentTemplates: await discoverAgents(currentRoot() ?? "", bundledAgentsDir()),
  }));

  // Throws on an invalid request or a failed write, so the caller must go through `callMain` —
  // "the write failed and here is why" has to reach the user, not an unhandled rejection.
  //
  // `nodeGit()` is the composition root for the one create step that is not `fs`: a new marketplace
  // is initialised as a repository and committed here, rather than by asking a model to run `git`.
  // The scaffold takes it as a port so its import graph stays spawn-free (see `GitPort`), which
  // means THIS line is what makes a new marketplace a repository — `test/isolation.test.ts` pins it.
  ipcMain.handle(IPC.createScaffold, (_e, request: CreateRequest): ScaffoldResult => {
    const result = scaffoldCreate(currentRoot() ?? "", request, { git: nodeGit() });
    if (!result.scaffolded) throw new Error(result.reason ?? "Nothing was written.");
    return result;
  });

  // ── install ──────────────────────────────────────────────────────────
  // The other half of the milestone: a project's Maestro runtime — the orchestrator skill, the
  // hook scripts, and the hook registrations in the project's OWN .claude/settings.json — is
  // installed and updated from here rather than by /maestro-install in a Claude session.
  ipcMain.handle(IPC.installStatus, async (_e, viewingRoot?: string): Promise<InstallStatus> => {
    const root = requireProjectRoot(viewingRoot);
    return installStatus(root);
  });

  ipcMain.handle(IPC.installRun, async (_e, viewingRoot?: string): Promise<InstallReport> => {
    const root = requireProjectRoot(viewingRoot);
    return installRuntime(root);
  });

  // Task 027. Called on project selection (see ProjectProvider/InstallProvider on the renderer
  // side) rather than folded into installStatus above: status stays a pure read, this is the one
  // channel allowed to write as a side effect of "the user looked at a project."
  ipcMain.handle(IPC.installAutoRefresh, async (_e, viewingRoot?: string): Promise<InstallReport | null> => {
    const root = resolveProjectRoot(viewingRoot);
    if (!root) return null;
    return refreshStaleRuntime(root);
  });

  ipcMain.handle(IPC.installUninstallPlan, (_e, viewingRoot?: string): UninstallPlan => {
    const root = requireProjectRoot(viewingRoot);
    return uninstallPlan(root);
  });

  // Two levels, and the destructive one is opt-in on this side of the boundary as well: `purge`
  // and `deleteMaestroTasks` both come off the payload with an explicit `=== true`, so a malformed
  // or absent argument can only ever produce the level that keeps maestro.json and the task queue.
  ipcMain.handle(
    IPC.installUninstall,
    async (
      _e,
      opts?: { purge?: boolean; deleteMaestroTasks?: boolean },
      viewingRoot?: string
    ): Promise<UninstallReport> => {
      const root = requireProjectRoot(viewingRoot);
      return uninstallRuntime(root, {
        purge: opts?.purge === true,
        deleteMaestroTasks: opts?.deleteMaestroTasks === true,
      });
    }
  );

  // ── the claude -p bridge ─────────────────────────────────────────────
  // Two handlers, and which one can spawn is the point. `previewClaudeRun` comes from a module
  // that imports no child_process (asserted by test/core/claude.test.ts), so the channel the
  // renderer calls to BUILD a prompt has no path to a process. `runPreviewedClaude` takes the
  // token that preview issued and nothing else — there is no argument on this channel by which a
  // renderer could describe a different run, which is why "the only executable prompts are ones
  // the user was shown" is a property of the wiring rather than of the UI behaving itself.
  //
  // `nodeSettings()` is the second capability this file supplies, alongside `nodeGit()` above and
  // for the same structural reason: resolving the settings cascade lives in the Agent SDK, which
  // can start processes, and `claude-preview.ts` may import nothing that can. Injected here, the
  // preview reports what a run will ACTUALLY be able to read — including directories and permission
  // rules contributed by settings files the app never chose — instead of echoing its own arguments.
  // Drop this argument and the disclosure does not break: it correctly starts saying the settings
  // were not consulted, which is a quieter regression than a missing repository, so
  // `test/isolation.test.ts` pins this line too.
  ipcMain.handle(IPC.claudePreview, async (_e, request: ClaudeRequest): Promise<ClaudePreview> => {
    const root = requireProjectRoot();
    return previewClaudeRun(root, request, { settings: nodeSettings() });
  });

  ipcMain.handle(IPC.claudeRun, async (e, token: string): Promise<ClaudeRunResult> =>
    runPreviewedClaude(token, {
      // Chunk by chunk, as it arrives. The token identifies the run on both sides, so the renderer
      // can route output from the first byte without waiting for this handler to resolve.
      output: (chunk) => {
        if (!e.sender.isDestroyed()) e.sender.send(IPC_EVENTS.claudeOutput, { token, ...chunk });
      },
      // The same plugin the pane loads, for the same reason and with the same caveat: without it
      // the create-* skills the prompt names resolve to nothing at all. `026` deleted the inlined
      // copies of that guidance, so this line is what a headless run finishes an artifact with.
      pluginDir: bundledPluginDir(),
    })
  );

  ipcMain.handle(IPC.claudeCancel, (_e, token: string): void => {
    cancelClaudeRun(token);
  });

  // ── the session pane ─────────────────────────────────────────────────
  // The app's second way to reach a model, and the difference from the bridge above is who wrote
  // the prompt. A turn needs no preview and no token, because there is nothing for main to have
  // authored: `session:say` forwards TEXT THE USER TYPED and the SDK is told so
  // (`origin: { kind: "human" }`). What the session may do is decided entirely in main — the cwd
  // comes from the open project and the readable directories from `known_marketplaces.json`.
  //
  // The write scope starts empty and ONE channel can append to it: `session:handoff`, which takes a
  // preview token and continues a create-* form's work here. It borrows the bridge's token for the
  // bridge's reason — the directory that becomes writable is the one main resolved and the
  // confirmation displayed, and no argument on this surface can name another.
  //
  // One session per window, ended on a project switch (see `announce`) and reaped on quit.
  ipcMain.handle(IPC.sessionStart, async (e): Promise<SessionInfo> => {
    // The window going away is the case that leaves a detached `claude` running against the user's
    // repo with nothing left to stop it from — a reload counts, and there is no prompt timeout to
    // rescue it.
    e.sender.once("destroyed", () => endSession(e.sender.id));
    return startSession(e.sender.id, currentRoot() ?? "");
  });

  // The one channel that can widen what a session may WRITE, and it takes a preview token exactly
  // as `claude:run` does. Everything it opens comes off the invocation main recorded when it built
  // that preview — the artifact's own directory, resolved by the same `resolveCreateTarget` the
  // scaffold wrote with — so the renderer nominates no directory here any more than it nominates a
  // prompt above. Claiming the token consumes it: a preview is spent headlessly or in the pane.
  ipcMain.handle(IPC.sessionHandoff, async (e, token: string): Promise<SessionInfo> => {
    e.sender.once("destroyed", () => endSession(e.sender.id));
    return handoffToSession(e.sender.id, currentRoot() ?? "", token);
  });

  ipcMain.handle(IPC.sessionInfo, async (e): Promise<SessionInfo> => sessionInfo(e.sender.id, currentRoot() ?? ""));

  ipcMain.handle(IPC.sessionSay, (e, id: string, text: string): boolean => saySession(e.sender.id, id, text));

  ipcMain.handle(IPC.sessionStop, async (e, id: string): Promise<boolean> => stopSession(e.sender.id, id));

  // A parked permission request, answered. The renderer sends a CHOICE — allow, deny, stop, or a
  // grant's scope word, plus the reason the model is told — and `answerPermission` builds the
  // SDK-shaped result from it, so no permission RULE, mode or destination can be authored on this
  // side of the wire. A grant's one permitted update is `addDirectories` with
  // `destination: "session"`, which never reaches disk.
  ipcMain.handle(
    IPC.sessionPermission,
    async (e, id: string, requestId: string, choice: PermissionChoice): Promise<boolean> =>
      answerPermission(e.sender.id, id, requestId, choice)
  );

  // A parked question, answered. The renderer sends a SELECTION — which question, which of the
  // labels it offered, or a freeform reply — and nothing on this path builds the payload the tool
  // reads: `answerQuestion` forwards, and the session validates every label against the options the
  // model actually sent before writing them into the call.
  ipcMain.handle(
    IPC.sessionQuestion,
    async (e, id: string, requestId: string, choice: QuestionChoice): Promise<boolean> =>
      answerQuestion(e.sender.id, id, requestId, choice)
  );

  // A grant taken back. It removes an entry main is already holding and can only ever NARROW what
  // the session may read — which is why a path is allowed to cross here while granting sends a
  // scope word and lets main resolve the path from the prompt it asked.
  ipcMain.handle(IPC.sessionRevoke, async (e, id: string, target: string): Promise<boolean> =>
    revokeGrant(e.sender.id, id, target)
  );

  // The door in the spend ceiling. A session that reached it ended cleanly and kept its record —
  // the id to resume, what it had spent, what it had been given — so continuing takes the session
  // id and nothing else, and the allowance it gets is `paneBudget()`'s, never a caller's.
  ipcMain.handle(IPC.sessionContinue, async (e, id: string): Promise<SessionInfo> => {
    e.sender.once("destroyed", () => endSession(e.sender.id));
    return continueSession(e.sender.id, id);
  });

  // Picking up a conversation this app did not start (`025`) — the list, the disclosure, the attach.
  // Each takes what main published: the list takes nothing (the project is main's own state), and
  // the other two take an id that must have been on a list this window was given. That check is the
  // whole difference from `session:continue`, where an id is a key into main's own record and here
  // it names a file in the CLI's store.
  ipcMain.handle(IPC.sessionResumable, async (e): Promise<ResumableSession[]> =>
    listResumableSessions(e.sender.id, currentRoot() ?? "")
  );

  ipcMain.handle(IPC.sessionResumeDetail, async (e, id: string): Promise<ResumeDisclosure> =>
    describeResume(e.sender.id, currentRoot() ?? "", id)
  );

  // The attach itself, and the one call on this surface that opens a session against a transcript
  // the app never wrote. It forks, so the terminal session the user started keeps its own history.
  ipcMain.handle(IPC.sessionResume, async (e, id: string): Promise<SessionInfo> => {
    e.sender.once("destroyed", () => endSession(e.sender.id));
    return resumeSession(e.sender.id, currentRoot() ?? "", id);
  });

  // The two header controls that change a LIVE session without ending it. Both values are checked
  // in main against a list main itself produced — the effort levels the query is configured from,
  // and the models the CLI reported — so neither can put an arbitrary string into the session.
  ipcMain.handle(IPC.sessionEffort, async (e, id: string, effort: SessionEffort): Promise<boolean> =>
    setSessionEffort(e.sender.id, id, effort)
  );

  ipcMain.handle(IPC.sessionModel, async (e, id: string, model: string | null): Promise<boolean> =>
    setSessionModel(e.sender.id, id, model)
  );

  ipcMain.handle(IPC.sessionEnd, (e): void => endSession(e.sender.id));

  // ── usage stats ──────────────────────────────────────────────────────
  // The same two-handler shape, and for a reason of its own: with no `ccusage` installed locally,
  // answering this question DOWNLOADS A PACKAGE FROM NPM AND EXECUTES IT. help-server did that on
  // every view of its Stats tab, silently, on `@latest`. Here `stats:preview` reads the machine
  // and reports what would run — including `network: true` and the pinned version — without
  // spawning, and `stats:run` accepts only the token it issued. src/core/ccusage.ts has the
  // decision in full.
  //
  // Never rejects: a machine with neither ccusage nor npx is a normal machine, and the tab says so
  // rather than handing the renderer an error boundary.
  ipcMain.handle(IPC.statsPreview, (_e, view: UsageStatsView): UsageStatsPreview =>
    previewUsageStats(currentRoot() ?? "", view)
  );

  ipcMain.handle(IPC.statsRun, async (_e, token: string, view: UsageStatsView): Promise<UsageStatsResult> =>
    runUsageStats(token, view)
  );

  // ── session log ──────────────────────────────────────────────────────
  // No separate snapshot channel: `subscribe` emits the full snapshot as its first `init`, so a
  // second way to ask for the same bytes is surface with no consumer.
  ipcMain.handle(IPC.logSubscribe, (e) => {
    logSubscribers.add(e.sender.id);
    startTail(e.sender.id);
    e.sender.once("destroyed", () => {
      logSubscribers.delete(e.sender.id);
      stopTail(e.sender.id);
    });
  });

  ipcMain.handle(IPC.logUnsubscribe, (e) => {
    logSubscribers.delete(e.sender.id);
    stopTail(e.sender.id);
  });

  // ── worktree tabs (075) ──────────────────────────────────────────────
  ipcMain.handle(IPC.worktreeLogList, () => describeWorktrees(currentRoot() || null));
  ipcMain.handle(IPC.worktreeLogOpen, (e, p: unknown) => {
    const res = worktreeTabsFor(e.sender).open(p);
    // The main tail may be showing this worktree's session under the main project; rebuild it so
    // the session appears once, under the tab.
    if (res.ok && logSubscribers.has(e.sender.id)) startTail(e.sender.id);
    return res;
  });
  ipcMain.handle(IPC.worktreeLogClose, (e, p: unknown) => {
    if (typeof p !== "string") return;
    worktreeTabs.get(e.sender.id)?.close(p);
    if (logSubscribers.has(e.sender.id)) startTail(e.sender.id);
  });

  // ── channels (037) ───────────────────────────────────────────────────
  // Read-only: every receiver lane holding at least one undelivered file, right now. No project
  // open reads back `[]`, matching `reportGet`'s "an empty answer is honest, not an error".
  ipcMain.handle(IPC.channelsPending, (): PendingLane[] => {
    const root = currentRoot();
    return root ? pendingLanes(root) : [];
  });

  // ── shell ────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.revealInFolder, (_e, target: string) => {
    if (target) shell.showItemInFolder(target);
  });
}

export function disposeIpc(): void {
  for (const id of [...tails.keys()]) stopTail(id);
  logSubscribers.clear();
  for (const reg of worktreeTabs.values()) reg.closeAll();
  worktreeTabs.clear();
  for (const id of [...taskTails.keys()]) stopTaskTail(id);
  taskSubscribers.clear();
  stopConfigWatch?.();
  stopConfigWatch = null;
  stopManagersPoller();
  // A cancelled run's child is spawned detached, so it outlives us by design unless it is killed.
  // Without this, quitting the app leaves Claude running against the user's repo with no window
  // left to stop it from.
  disposeClaudeRuns();
  // And the pane's sessions, which are detached for the same reason and outlive us the same way.
  disposeSessions();
}
