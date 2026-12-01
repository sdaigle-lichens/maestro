// `/maestro` under `?project=maestro`: an installed, current runtime. The values mirror this repo's
// own install: its hook ids, `project_tags` and start/end skill lists.
import { maestroRoot } from "./projects";

const hooks = [
  "UserPromptExpansion:maestro-step0.cjs",
  "UserPromptExpansion:maestro-enable-task-routing.cjs",
  "UserPromptExpansion:maestro-post-mortem-context.cjs",
  "UserPromptExpansion:maestro-session-name.cjs",
  "PreToolUse:maestro-step0.cjs",
  "PreToolUse:maestro-enable-task-routing.cjs",
  "PreToolUse:maestro-post-mortem-context.cjs",
  "PreToolUse:maestro-session-log.cjs",
  "PreToolUse:maestro-session-name.cjs",
  "UserPromptSubmit:maestro-session-name.cjs",
  "SessionStart:maestro-session-name.cjs",
  "SubagentStart:maestro-inject-agent-context.cjs",
  "SubagentStart:maestro-subagent-log.cjs",
  "SubagentStop:maestro-subagent-log.cjs",
  "PostToolUse:maestro-validate-tasks.cjs",
  "SessionEnd:maestro-session-cleanup.cjs",
];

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
      installed: true,
      orchestratorSkill: true,
      scriptsDir: true,
      configFile: true,
      orchestratorSkillOutOfDate: false,
      scriptsMissing: [],
      scriptsOutOfDate: [],
      hooksRegistered: hooks,
      hooksMissing: [],
      shippedRuntimeId: "3f9a1c7e20b4",
      installedRuntimeId: "3f9a1c7e20b4",
      stale: false,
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
    taskRouting: async () => ({ useMaestroTasks: true }),
    workerModel: async () => ({ workerModel }),
  },
  // Merged into `project` by index.ts, which already holds `project.get`.
  project: {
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
  channels: { pending: async () => [] },
};
