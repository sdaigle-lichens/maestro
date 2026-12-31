// `/maestro` under `?project=maestro`: an installed, current runtime; `&runtime=stale` or `&runtime=none`
// shows the page with an update available or nothing installed. To open a section, end the hash with `&x=`
// (`#/maestro?section=skills&x=`): the hash router appends the page's own query to it. The values mirror this repo's
// own install: its hook ids, `project_tags` and start/end skill lists.
import { HOOK_REGISTRATIONS } from "../../../core/hook-registrations.js";
import { maestroRoot } from "./projects";

// The ids come from the install's own registration list (a pure core module the renderer may
// import), so the stub's hook set cannot drift from what a real install registers.
const hooks = HOOK_REGISTRATIONS.map((reg) => reg.id);

const runtime = new URLSearchParams(window.location.search).get("runtime");
const absent = runtime === "none";
const stale = runtime === "stale";

// Mutable so the picker round-trips within a browser session, like a save to maestro.json would.
let workerModel = "";
let skillLists = {
  start_skills: {
    maestro: ["confidence-check"],
    to_maestro_tasks: ["confidence-check"],
    maestro_manager: [] as string[],
  },
  end_skills: { maestro: [] as string[], maestro_manager: [] as string[] },
  landing_skill: "maestro:land-the-task" as string | null,
  pr_skill: "git:create-pr",
};

/** One setting that keeps what is saved to it for the browser session, like `maestro.json` would. */
const setting = <T extends object>(initial: T) => {
  let value = initial;
  return {
    get: async () => value,
    set: async (next: T) => (value = { ...value, ...next }),
  };
};

const managerChannels = setting({
  enabled: false,
  marketplace: "lichens-innovation",
  launchPrefix: null,
  manualCommand: null,
  marketplaceWarning: null,
  blockedReport: null,
  blockedWarning: null,
  dialogNotice: "Claude Code asks you to accept the channel when a manager starts.",
  policyNotice: "On a team plan, an administrator may have to allow channels.",
});
const managerPlainQuestions = setting({ enabled: true });
const managerSpawn = setting({ autoSpawnWorkers: true, maxParallelWorkers: 3 });
const openClosedManagers = setting({ mode: "ask", always: [] as string[] });
let useMaestroTasks = true;
const workerImage = setting({ apt: ["jq"], rust: "", dockerfile: "" });
const workerRuntime = setting({ workerRuntime: "docker", managerApproval: true });
const workerSecrets = setting({ envFile: "", credentialsDir: "", credentialsEnv: {} as Record<string, string> });
const workerServices = setting({ services: ["postgres"] });
const workerSkipPlugins = setting({ plugins: [] as string[] });

const sampleSkill = (id: string, source: string) => ({
  id,
  description: "",
  source,
  projectTags: [] as string[],
  agentTypes: [] as string[],
});

export const maestroInstall = {
  install: {
    status: async () => ({
      projectRoot: maestroRoot,
      installed: !absent,
      orchestratorSkill: !absent,
      scriptsDir: !absent,
      configFile: !absent,
      orchestratorSkillOutOfDate: false,
      scriptsMissing: [],
      scriptsOutOfDate: stale ? ["maestro-epic.cjs", "lib/plugin-entries.cjs"] : [],
      hooksRegistered: absent ? [] : hooks,
      hooksMissing: absent ? hooks : [],
      shippedRuntimeId: "3f9a1c7e20b4",
      installedRuntimeId: "3f9a1c7e20b4",
      stale: absent || stale,
      appBehind: null,
      settingsUnreadable: false,
    }),
  },
  agents: {
    sync: async () => ({
      materialized: [],
      refreshed: [],
      staleCustomized: [],
      unchanged: ["backend", "frontend", "test", "reviewer"],
      diverged: [],
      entries: [],
    }),
  },
  data: {
    projectTags: async () => ({
      catalog: ["backend", "frontend", "mobile", "infra"],
      selected: ["backend", "frontend"],
    }),
    skillLists: async () => ({ skillLists }),
    tools: async () => ({
      skills: [
        sampleSkill("test-maestro", "project"),
        sampleSkill("scribe", "project"),
        sampleSkill("confidence-check", "maestro"),
        sampleSkill("land-the-task", "maestro"),
        sampleSkill("code-graph:scribe", "code-graph"),
        sampleSkill("code-graph:use-code-architecture-design-check", "code-graph"),
        sampleSkill("design-sketch", "design"),
      ],
    }),
    taskRouting: async () => ({ useMaestroTasks }),
    managerChannels: managerChannels.get,
    managerPlainQuestions: managerPlainQuestions.get,
    managerSpawn: managerSpawn.get,
    openClosedManagers: openClosedManagers.get,
    workerImage: workerImage.get,
    workerReadiness: async () => ({
      docker: { reachable: true, detail: "Docker is running." },
      token: { exists: true, path: "/home/dev/.config/maestro/worker-token" },
    }),
    workerRuntime: workerRuntime.get,
    workerSecrets: workerSecrets.get,
    workerServices: workerServices.get,
    workerSkipPlugins: workerSkipPlugins.get,
    workerModel: async () => ({ workerModel }),
  },
  // Merged into `project` by index.ts, which already holds `project.get`.
  project: {
    managerChannels,
    managerPlainQuestions,
    managerSpawn,
    openClosedManagers,
    taskRouting: { set: async (next: boolean) => (useMaestroTasks = next) },
    workerImageSetting: workerImage,
    workerRuntime,
    workerSecrets,
    workerServices,
    workerSkipPlugins,
    workerModel: {
      set: async (next: string) => {
        workerModel = next.trim();
        return workerModel;
      },
    },
    skillLists: {
      set: async (next: typeof skillLists) => {
        skillLists = next;
        return skillLists;
      },
    },
  },
};
