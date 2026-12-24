// Bundle entry for plugins/maestro/scripts/lib/maestro-generated-agents.cjs (`351`).
//
// One agent placed at several named steps of a workflow gets one generated agent per step
// (`<base>--<step slug>`). Two plugin scripts need the generator outside the app:
// `maestro-render-orchestrator.cjs` writes and prunes the generated agents before it renders
// HANDOFFS, and the `maestro-agent-step-guard` PreToolUse hook refuses an Agent call for a step
// whose file this checkout lacks. Copied into projects; must stay free of `node:sqlite`.

export {
  agentFileExistsIn,
  agentStepDenial,
  listGeneratedAgents,
  namedStepInstance,
  planGeneratedAgents,
  readGeneratedSources,
  syncGeneratedAgents,
  type GeneratedAgentsOptions,
  type GeneratedPlan,
  type GeneratedSources,
} from "../generated-agents.js";

export {
  CHANNEL_ONLY_BASES,
  GENERATED_SEPARATOR,
  PATHS_ONLY_PAYLOAD,
  STEP_PAYLOADS,
  baseOfGenerated,
  defaultStepPayload,
  generatedAgentName,
  isGeneratedRecord,
  isStepInstance,
  stepPayloadOf,
  stepSlug,
} from "../step-names.js";

export { generatedStepIssues, validateConfig } from "../config-validate.js";
