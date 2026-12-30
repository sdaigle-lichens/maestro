// The contextBridge. This is the only thing the renderer can reach node through.
//
// Note what is NOT exposed: no `invoke(channel, …)` escape hatch, no fs, no child_process. The
// renderer can call exactly the operations enumerated in ../shared/ipc.ts and nothing else.

import { contextBridge, ipcRenderer, webUtils } from "electron";
import { IPC, IPC_EVENTS } from "../shared/ipc.js";
import type {
  ClaudeOutputChunk,
  MaestroApi,
  ManagersSnapshot,
  MaestroTask,
  WorkerActivity,
  ProjectState,
  SaveInput,
  SessionEvent,
  SessionLogEndEvent,
  SessionLogEntryEvent,
  SessionLogInitEvent,
  WorktreeLogStateEvent,
} from "../shared/ipc.js";

const api: MaestroApi = {
  project: {
    get: () => ipcRenderer.invoke(IPC.projectGet),
    pick: () => ipcRenderer.invoke(IPC.projectPick),
    open: (root) => ipcRenderer.invoke(IPC.projectOpen, root),
    forget: (root) => ipcRenderer.invoke(IPC.projectForget, root),
    onChanged: (cb) => {
      const listener = (_e: unknown, state: ProjectState) => cb(state);
      ipcRenderer.on(IPC_EVENTS.projectChanged, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.projectChanged, listener);
    },
    tags: {
      set: (tags) => ipcRenderer.invoke(IPC.projectTagsSet, tags),
    },
    skillLists: {
      set: (lists) => ipcRenderer.invoke(IPC.skillListsSet, lists),
    },
    taskRouting: {
      set: (value) => ipcRenderer.invoke(IPC.taskRoutingSet, value),
    },
    workerModel: {
      set: (value) => ipcRenderer.invoke(IPC.workerModelSet, value),
    },
    workerRuntime: {
      set: (value) => ipcRenderer.invoke(IPC.workerRuntimeSet, value),
    },
    workerImageSetting: {
      set: (value) => ipcRenderer.invoke(IPC.workerImageSet, value),
    },
    workerSecrets: {
      set: (value) => ipcRenderer.invoke(IPC.workerSecretsSet, value),
    },
    workerServices: {
      set: (value) => ipcRenderer.invoke(IPC.workerServicesSet, value),
    },
    workerSkipPlugins: {
      set: (value) => ipcRenderer.invoke(IPC.workerSkipPluginsSet, value),
    },
    managerSpawn: {
      set: (value) => ipcRenderer.invoke(IPC.managerSpawnSet, value),
    },
    managerChannels: {
      set: (value) => ipcRenderer.invoke(IPC.managerChannelsSet, value),
    },
    managerPlainQuestions: {
      set: (value) => ipcRenderer.invoke(IPC.managerPlainQuestionsSet, value),
    },
    openClosedManagers: {
      set: (value) => ipcRenderer.invoke(IPC.openClosedManagersSet, value),
    },
    workerImage: {
      rebuild: () => ipcRenderer.invoke(IPC.workerImageRebuild),
      pruneDryRun: () => ipcRenderer.invoke(IPC.workerImagePruneDryRun),
      prune: () => ipcRenderer.invoke(IPC.workerImagePrune),
    },
  },
  data: {
    workflows: () => ipcRenderer.invoke(IPC.workflowsData),
    reseed: (implAgents) => ipcRenderer.invoke(IPC.workflowsReseed, implAgents),
    skillRefs: () => ipcRenderer.invoke(IPC.skillRefReport),
    generatedAgents: () => ipcRenderer.invoke(IPC.generatedAgents),
    namedStep: (req) => ipcRenderer.invoke(IPC.namedStep, req),
    rules: () => ipcRenderer.invoke(IPC.rulesData),
    // `projectRoot` is a VIEWING parameter, forwarded as-is; main validates it against the current
    // + recent project list and falls back to the open project on anything else, so this cannot be
    // steered at an arbitrary directory.
    tools: (projectRoot) => ipcRenderer.invoke(IPC.toolsData, projectRoot),
    docs: () => ipcRenderer.invoke(IPC.docsData),
    // A slug, never a path: main joins it onto the open project's docs directory and refuses
    // anything with a separator or a dot in it, so this cannot be steered at another file.
    doc: (slug) => ipcRenderer.invoke(IPC.docContent, slug),
    // NOT gated on an open project — both read from directories the app ships. See
    // `src/core/global-docs.ts`.
    globalDocs: () => ipcRenderer.invoke(IPC.globalDocsData),
    globalDoc: (group, slug) => ipcRenderer.invoke(IPC.globalDocContent, group, slug),
    projectTags: () => ipcRenderer.invoke(IPC.projectTagsData),
    skillLists: () => ipcRenderer.invoke(IPC.skillListsData),
    taskRouting: () => ipcRenderer.invoke(IPC.taskRoutingData),
    workerModel: () => ipcRenderer.invoke(IPC.workerModelData),
    workerRuntime: () => ipcRenderer.invoke(IPC.workerRuntimeData),
    workerImage: () => ipcRenderer.invoke(IPC.workerImageData),
    workerSecrets: () => ipcRenderer.invoke(IPC.workerSecretsData),
    workerServices: () => ipcRenderer.invoke(IPC.workerServicesData),
    workerSkipPlugins: () => ipcRenderer.invoke(IPC.workerSkipPluginsData),
    openClosedManagers: () => ipcRenderer.invoke(IPC.openClosedManagersData),
    managerSpawn: () => ipcRenderer.invoke(IPC.managerSpawnData),
    managerChannels: () => ipcRenderer.invoke(IPC.managerChannelsData),
    managerPlainQuestions: () => ipcRenderer.invoke(IPC.managerPlainQuestionsData),
    workerReadiness: () => ipcRenderer.invoke(IPC.workerReadiness),
  },
  config: {
    save: (input: SaveInput) => ipcRenderer.invoke(IPC.configSave, input),
    onChanged: (cb) => {
      const listener = () => cb();
      ipcRenderer.on(IPC_EVENTS.configChanged, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.configChanged, listener);
    },
  },
  reports: {
    get: (agentName) => ipcRenderer.invoke(IPC.reportGet, agentName),
    save: (agentName, content) => ipcRenderer.invoke(IPC.reportSave, agentName, content),
  },
  // The same pair for handoff protocols. `routes` reads the open project's graph and resolves each
  // route in one call — the walk is main's, so the renderer never has to know how a route is found.
  handoffs: {
    routes: (agentName) => ipcRenderer.invoke(IPC.handoffRoutes, agentName),
    save: (handoffId, content) => ipcRenderer.invoke(IPC.handoffSave, handoffId, content),
  },
  // The /templates page's write path for the GLOBAL tier — its own namespace, not `reports.*`
  // above, for the same reason that pair is scoped to a project override: conflating the two would
  // mean one function editing either "what this agent shows in this project" or "what every
  // project without an override falls back to", decided only by which page called it.
  templates: {
    reports: {
      list: () => ipcRenderer.invoke(IPC.templateReportsList),
      save: (agentName, content) => ipcRenderer.invoke(IPC.templateReportSave, agentName, content),
    },
    // `remove` refuses a seeded id in MAIN, not here — the tab renders Reset to default for those
    // instead, and this bridge stays a forwarder with no policy of its own.
    handoffs: {
      list: () => ipcRenderer.invoke(IPC.templateHandoffsList),
      save: (handoffId, content) => ipcRenderer.invoke(IPC.templateHandoffSave, handoffId, content),
      remove: (handoffId) => ipcRenderer.invoke(IPC.templateHandoffDelete, handoffId),
    },
    agentsAvailable: (projectRoot) => ipcRenderer.invoke(IPC.templateAgentsAvailable, projectRoot),
    // `projectScoped` is forwarded as a plain flag, never a path — main resolves it against its
    // own `currentRoot()`. See `MaestroApi.templates`'s doc comment.
    agentTypes: {
      list: (projectScoped) => ipcRenderer.invoke(IPC.templateAgentTypesList, projectScoped),
      save: (agentName, tag, projectScoped) =>
        ipcRenderer.invoke(IPC.templateAgentTypeSave, agentName, tag, projectScoped),
    },
    projectTags: {
      list: () => ipcRenderer.invoke(IPC.templateProjectTagsList),
      add: (tag) => ipcRenderer.invoke(IPC.templateProjectTagAdd, tag),
      remove: (tag) => ipcRenderer.invoke(IPC.templateProjectTagRemove, tag),
    },
    agentProjectTags: {
      list: (projectScoped) => ipcRenderer.invoke(IPC.templateAgentProjectTagsList, projectScoped),
      save: (agentName, tag, projectScoped) =>
        ipcRenderer.invoke(IPC.templateAgentProjectTagSave, agentName, tag, projectScoped),
    },
  },
  skillTags: {
    setProjectTags: (skillId, tags) => ipcRenderer.invoke(IPC.skillProjectTagsSet, skillId, tags),
    setAgentTypes: (skillId, tags) => ipcRenderer.invoke(IPC.skillAgentTypesSet, skillId, tags),
  },
  // `projectScoped` — same discipline as `templates` above.
  avatar: {
    get: (agentName, projectScoped) => ipcRenderer.invoke(IPC.avatarGet, agentName, projectScoped),
    set: (agentName, layers, projectScoped) => ipcRenderer.invoke(IPC.avatarSet, agentName, layers, projectScoped),
    list: (projectScoped) => ipcRenderer.invoke(IPC.avatarList, projectScoped),
  },
  agents: {
    describe: (agentName, description) => ipcRenderer.invoke(IPC.agentDescribe, agentName, description),
    fork: (agentName, newName) => ipcRenderer.invoke(IPC.agentFork, agentName, newName),
    sync: () => ipcRenderer.invoke(IPC.agentSync),
    syncApply: (agentName, action) => ipcRenderer.invoke(IPC.agentSyncApply, agentName, action),
    content: (agentName) => ipcRenderer.invoke(IPC.agentContent, agentName),
    saveContent: (agentName, content) => ipcRenderer.invoke(IPC.agentContentSave, agentName, content),
  },
  sessions: {
    clean: () => ipcRenderer.invoke(IPC.sessionsClean),
    delete: (projectRoot, sessionId) => ipcRenderer.invoke(IPC.sessionsDelete, projectRoot, sessionId),
    deletable: () => ipcRenderer.invoke(IPC.sessionsDeletable),
    titles: (list) => ipcRenderer.invoke(IPC.sessionsTitles, list),
  },
  tasks: {
    list: () => ipcRenderer.invoke(IPC.tasksList),
    close: (filename) => ipcRenderer.invoke(IPC.tasksClose, filename),
    delete: (filename) => ipcRenderer.invoke(IPC.tasksDelete, filename),
    subscribe: (handlers) => {
      const onInit = (_e: unknown, tasks: MaestroTask[]) => handlers.onInit(tasks);
      const onUpdate = (_e: unknown, tasks: MaestroTask[]) => handlers.onUpdate(tasks);

      ipcRenderer.on(IPC_EVENTS.tasksInit, onInit);
      ipcRenderer.on(IPC_EVENTS.tasksUpdate, onUpdate);
      void ipcRenderer.invoke(IPC.tasksSubscribe);

      return () => {
        ipcRenderer.removeListener(IPC_EVENTS.tasksInit, onInit);
        ipcRenderer.removeListener(IPC_EVENTS.tasksUpdate, onUpdate);
        void ipcRenderer.invoke(IPC.tasksUnsubscribe);
      };
    },
  },
  epics: {
    list: () => ipcRenderer.invoke(IPC.epicsList),
  },
  managers: {
    snapshot: () => ipcRenderer.invoke(IPC.managersSnapshot),
    copyStartLine: (key) => ipcRenderer.invoke(IPC.managersCopyStartLine, key),
    markSeen: (key) => ipcRenderer.invoke(IPC.managersMarkSeen, key),
    page: (key) => ipcRenderer.invoke(IPC.managersPage, key),
    reply: (key, text) => ipcRenderer.invoke(IPC.managersReply, key, text),
    pick: (key, questionId, number) => ipcRenderer.invoke(IPC.managersPick, key, questionId, number),
    focus: (key) => ipcRenderer.invoke(IPC.managersFocus, key),
    completions: (key) => ipcRenderer.invoke(IPC.managersCompletions, key),
    answer: (key, button, seenScreen) => ipcRenderer.invoke(IPC.managersAnswer, key, button, seenScreen),
    openReview: (key) => ipcRenderer.invoke(IPC.managersOpenReview, key),
    workers: (key) => ipcRenderer.invoke(IPC.managersWorkers, key),
    workerConversation: (key, worker) => ipcRenderer.invoke(IPC.managersWorkerConversation, key, worker),
    focusWorker: (key, worker) => ipcRenderer.invoke(IPC.managersFocusWorker, key, worker),
    unwatchWorkers: (key) => ipcRenderer.invoke(IPC.managersUnwatchWorkers, key),
    onChanged: (cb) => {
      const listener = (_e: unknown, snapshot: ManagersSnapshot) => cb(snapshot);
      ipcRenderer.on(IPC_EVENTS.managersChanged, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.managersChanged, listener);
    },
    onActivity: (cb) => {
      const listener = (_e: unknown, keys: unknown) => {
        if (Array.isArray(keys)) cb(keys.filter((k): k is string => typeof k === "string"));
      };
      ipcRenderer.on(IPC_EVENTS.managersActivity, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.managersActivity, listener);
    },
    onWorkerActivity: (cb) => {
      const listener = (_e: unknown, activity: unknown) => {
        if (!Array.isArray(activity)) return;
        cb(
          activity.filter(
            (a): a is WorkerActivity =>
              !!a && typeof (a as WorkerActivity).key === "string" && typeof (a as WorkerActivity).worker === "string"
          )
        );
      };
      ipcRenderer.on(IPC_EVENTS.managersWorkerActivity, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.managersWorkerActivity, listener);
    },
  },
  create: {
    options: () => ipcRenderer.invoke(IPC.createOptions),
    // A request, never a path and never prompt text — same discipline as the claude channels
    // below, because the create routes reach the model through exactly those.
    scaffold: (request) => ipcRenderer.invoke(IPC.createScaffold, request),
  },
  install: {
    // `projectRoot` on each of these four is the same VIEWING parameter as `data.tools` above —
    // forwarded as-is, validated on the main side against the current + recent project list.
    status: (projectRoot) => ipcRenderer.invoke(IPC.installStatus, projectRoot),
    run: (projectRoot) => ipcRenderer.invoke(IPC.installRun, projectRoot),
    autoRefresh: (projectRoot) => ipcRenderer.invoke(IPC.installAutoRefresh, projectRoot),
    uninstallPlan: (projectRoot) => ipcRenderer.invoke(IPC.installUninstallPlan, projectRoot),
    uninstall: (opts, projectRoot) => ipcRenderer.invoke(IPC.installUninstall, opts, projectRoot),
    acceptUncatalogedProjectTag: (tag) => ipcRenderer.invoke(IPC.installAcceptUncatalogedProjectTag, tag),
  },
  claude: {
    preview: (request) => ipcRenderer.invoke(IPC.claudePreview, request),
    // The token is the ONLY thing that crosses on a run — no prompt, no argv, no cwd. Whatever
    // this renderer believes it is running, what actually runs is the invocation main recorded
    // when it built the preview. Keep it that way: an extra argument here is the whole hole.
    run: (token, onOutput) => {
      // The token doubles as the run's id, so output can be routed before the invoke resolves —
      // there is no window in which a chunk arrives with nothing to attribute it to.
      const listener = (_e: unknown, payload: ClaudeOutputChunk & { token: string }) => {
        if (payload.token === token) onOutput({ stream: payload.stream, chunk: payload.chunk });
      };
      ipcRenderer.on(IPC_EVENTS.claudeOutput, listener);
      return ipcRenderer
        .invoke(IPC.claudeRun, token)
        .finally(() => ipcRenderer.removeListener(IPC_EVENTS.claudeOutput, listener));
    },
    cancel: (token) => ipcRenderer.invoke(IPC.claudeCancel, token),
  },
  session: {
    // No argument: the project comes from main's own state, exactly as `claude:preview` takes its
    // cwd from there. A renderer cannot start a session against a directory of its choosing.
    start: () => ipcRenderer.invoke(IPC.sessionStart),
    // THE TOKEN AND NOTHING ELSE, exactly as on `claude:run` above, and here it is the write scope
    // rather than the prompt that rides on it: the invocation main recorded names the artifact its
    // own resolution chose, so whatever this renderer believes it is handing over, what the session
    // is given is the directory the confirmation displayed. An extra argument here — a path, a name,
    // a "cwd" — is the whole hole, and it is the only hole this channel could have.
    handoff: (token) => ipcRenderer.invoke(IPC.sessionHandoff, token),
    info: () => ipcRenderer.invoke(IPC.sessionInfo),
    // The session id and the USER'S TEXT. Nothing else crosses — no system prompt, no history, no
    // tool list, no directory. Main stamps the turn as human-authored; a preload that let the
    // renderer send anything more would be the renderer authoring a prompt, which is the one thing
    // this app's whole Claude surface is built to prevent.
    say: (id, text) => ipcRenderer.invoke(IPC.sessionSay, id, text),
    stop: (id) => ipcRenderer.invoke(IPC.sessionStop, id),
    // The request id and one of four words (with a grant's scope). NOT a `PermissionResult`: its
    // allow arm carries
    // `updatedPermissions`, which can add allow rules, flip the permission mode or widen the read
    // scope permanently — and write any of that into the user's own settings files. Main builds
    // the answer from this choice, exactly as it builds a prompt from a request above. A `grant`
    // carries `file` or `directory` and NO PATH: main resolves it against the prompt being answered.
    answer: (id, requestId, choice) => ipcRenderer.invoke(IPC.sessionPermission, id, requestId, choice),
    // The request id and a SELECTION: which question, and which of the labels it offered. Never the
    // `answers` map the tool reads — that is built at the far end from the questions the model
    // asked, so a label this side invented is refused rather than delivered. The `reply` arm carries
    // typed text, which is what `say` already carries.
    answerQuestion: (id, requestId, choice) => ipcRenderer.invoke(IPC.sessionQuestion, id, requestId, choice),
    // Narrowing only — see MaestroApi.session.revoke. Main matches the path against the grants it
    // already holds, so nothing here can open a directory that was not opened by an answered prompt.
    revoke: (id, path) => ipcRenderer.invoke(IPC.sessionRevoke, id, path),
    // THE SESSION ID AND NOTHING ELSE. A continuation is the same conversation with a fresh
    // allowance, and every part of it — which transcript to resume, what has been spent so far,
    // what the session had been given — comes off main's own record of the session that stopped.
    // An extra argument here (a ceiling, a session to resume) is the only hole this channel could
    // have, and it is the same hole `claude:run` refuses by taking a token alone.
    continue: (id) => ipcRenderer.invoke(IPC.sessionContinue, id),
    // NO ARGUMENT, then A SESSION ID FROM THE LIST THAT ANSWERED IT (`025`). `resumable` takes
    // nothing for the reason `start` takes nothing — the project is main's — and the two calls that
    // follow carry an id main published on that list and nothing else. No path, no project, no
    // transcript file: this is the one place on the surface where an id names something main has no
    // record of, so main checks it against what it offered THIS window rather than resolving it.
    resumable: () => ipcRenderer.invoke(IPC.sessionResumable),
    resumeDetail: (id) => ipcRenderer.invoke(IPC.sessionResumeDetail, id),
    resume: (id) => ipcRenderer.invoke(IPC.sessionResume, id),
    // A word from a closed set, and a model id from the list main published with the session.
    setEffort: (id, effort) => ipcRenderer.invoke(IPC.sessionEffort, id, effort),
    setModel: (id, model) => ipcRenderer.invoke(IPC.sessionModel, id, model),
    end: () => ipcRenderer.invoke(IPC.sessionEnd),
    subscribe: (onEvent) => {
      const listener = (_e: unknown, event: SessionEvent) => onEvent(event);
      ipcRenderer.on(IPC_EVENTS.sessionEvent, listener);
      return () => ipcRenderer.removeListener(IPC_EVENTS.sessionEvent, listener);
    },
  },
  stats: {
    // A view name, never an argv: main resolves `ccusage` and builds the command, exactly as it
    // builds a prompt for the claude channels. The renderer picks a tab; it cannot pick a binary.
    preview: (view) => ipcRenderer.invoke(IPC.statsPreview, view),
    // The token decides what runs. `view` rides along only so the result can be filed against the
    // tab that asked — the invocation itself comes from the token, same as `claude:run`.
    run: (token, view) => ipcRenderer.invoke(IPC.statsRun, token, view),
  },
  log: {
    subscribe: (handlers) => {
      const onInit = (_e: unknown, payload: SessionLogInitEvent) => handlers.onInit(payload);
      const onEntry = (_e: unknown, payload: SessionLogEntryEvent) => handlers.onEntry(payload);
      const onEnd = (_e: unknown, payload: SessionLogEndEvent) => handlers.onEnd(payload);
      const onReset = () => handlers.onReset();

      ipcRenderer.on(IPC_EVENTS.logInit, onInit);
      ipcRenderer.on(IPC_EVENTS.logEntry, onEntry);
      ipcRenderer.on(IPC_EVENTS.logEnd, onEnd);
      ipcRenderer.on(IPC_EVENTS.logReset, onReset);
      void ipcRenderer.invoke(IPC.logSubscribe);

      return () => {
        ipcRenderer.removeListener(IPC_EVENTS.logInit, onInit);
        ipcRenderer.removeListener(IPC_EVENTS.logEntry, onEntry);
        ipcRenderer.removeListener(IPC_EVENTS.logEnd, onEnd);
        ipcRenderer.removeListener(IPC_EVENTS.logReset, onReset);
        void ipcRenderer.invoke(IPC.logUnsubscribe);
      };
    },
  },
  worktreeLog: {
    list: () => ipcRenderer.invoke(IPC.worktreeLogList),
    open: (p) => ipcRenderer.invoke(IPC.worktreeLogOpen, p),
    close: (p) => ipcRenderer.invoke(IPC.worktreeLogClose, p),
    subscribe: (handlers) => {
      const onState = (_e: unknown, p: WorktreeLogStateEvent) => handlers.onState(p);
      const onInit = (_e: unknown, p: SessionLogInitEvent) => handlers.onInit(p);
      const onEntry = (_e: unknown, p: SessionLogEntryEvent) => handlers.onEntry(p);
      const onEnd = (_e: unknown, p: SessionLogEndEvent) => handlers.onEnd(p);
      ipcRenderer.on(IPC_EVENTS.worktreeLogState, onState);
      ipcRenderer.on(IPC_EVENTS.worktreeLogInit, onInit);
      ipcRenderer.on(IPC_EVENTS.worktreeLogEntry, onEntry);
      ipcRenderer.on(IPC_EVENTS.worktreeLogEnd, onEnd);
      return () => {
        ipcRenderer.removeListener(IPC_EVENTS.worktreeLogState, onState);
        ipcRenderer.removeListener(IPC_EVENTS.worktreeLogInit, onInit);
        ipcRenderer.removeListener(IPC_EVENTS.worktreeLogEntry, onEntry);
        ipcRenderer.removeListener(IPC_EVENTS.worktreeLogEnd, onEnd);
      };
    },
  },
  shell: {
    reveal: (target) => ipcRenderer.invoke(IPC.revealInFolder, target),
    pathForFile: (f) => webUtils.getPathForFile(f),
  },
  channels: {
    pending: () => ipcRenderer.invoke(IPC.channelsPending),
  },
};

contextBridge.exposeInMainWorld("maestro", api);
