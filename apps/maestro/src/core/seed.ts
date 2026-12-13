// First-install seeding: the ready-made workflows a brand-new project's canvas opens with.
//
// PORTED VERBATIM (behaviour-wise) FROM apps/ai-tools-manager/src/utils/maestro.ts. Pure — no
// fs, no env. The web app read the implementation-agent chain out of a Docker precompute file;
// here it is just a parameter, and the caller decides where it comes from (M3 replaces the
// ["backend"] default with repo detection).

import { builderFollowupRoutes } from "./builder-followup-routes.js";
import { placeConditionLabels } from "./label-layout.js";
import { MANAGER_DIRECTION_CHANGE_LABEL } from "./manager-review-label.js";
import { SCRIBE_TEST_FOLLOWUP_LABEL } from "./scribe-test-label.js";
import type { SeedSkills } from "./skill-availability.js";
import { DEFAULT_LANDING_SKILL, resolveSkillLists } from "./skill-lists.js";
import type {
  MaestroConfigV3,
  MaestroSkillListsSlice,
  MaestroEdgeV3,
  MaestroInstanceV3,
  MaestroNodeV3,
  MaestroWorkflowV3,
} from "./types.js";

// The non-implementation agents every seeded workflow shares.
const CORE_INSTANCES: MaestroInstanceV3[] = [
  { name: "test", agent: "test", loaded_skills: [], referenced_skills: [] },
  { name: "reviewer", agent: "reviewer", loaded_skills: [], referenced_skills: [] },
  { name: "refactor", agent: "refactor", loaded_skills: [], referenced_skills: [] },
  { name: "scribe", agent: "scribe", loaded_skills: [], referenced_skills: [] },
];

const succ = (from: string, to: string): MaestroEdgeV3 => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});

const cond = (from: string, to: string, label: string, side: "left" | "right" = "right"): MaestroEdgeV3 => ({
  from,
  to,
  kind: "condition",
  label,
  sourceHandle: side,
  targetHandle: "top",
});

/**
 * Which side a condition edge should exit from, given the seeded x positions.
 *
 * A route into a different column exits toward it — rightward when the target sits to the right
 * (e.g. into @refactor's side column), leftward when it sits to the left (e.g. out of @refactor
 * back into the main column). A route within the SAME column — the common case, a
 * reviewer/refactor FAIL routing back up to an earlier step — has no natural side, and every one
 * of them used to exit "right" regardless: that's what piled every back-route's bulge, and then
 * its label, into the same corridor on the right of the canvas. Those alternate left/right per
 * source node instead, so a source with several same-column conditions splits its curves across
 * both sides rather than stacking them all on one.
 */
export function sideTracker(nodes: MaestroNodeV3[]): (from: string, to: string) => "left" | "right" {
  const xById = new Map(nodes.map((n) => [n.id, n.position?.x ?? 0]));
  const sameColumnCount = new Map<string, number>();
  return (from, to) => {
    const a = xById.get(from) ?? 0;
    const b = xById.get(to) ?? 0;
    if (b > a) return "right";
    if (b < a) return "left";
    const n = sameColumnCount.get(from) ?? 0;
    sameColumnCount.set(from, n + 1);
    return n % 2 === 0 ? "left" : "right";
  };
}

// Vertical rhythm for the seeded layout. A skill-less node gets BASE_STEP of room; each
// attached skill chip wraps onto ~its own row in the canvas, so we add PER_SKILL_STEP per
// skill to keep a tall (many-skill) node from overlapping the one below it.
export const BASE_STEP = 140;
export const PER_SKILL_STEP = 30;

// Number of skills attached to a seeded instance — used only to size vertical spacing.
type SkillCount = (instanceName: string) => number;

// Lay out a vertical column of nodes at x:0, each node's y offset by the cumulative height
// of the nodes above it (taller when an instance carries skills). `human_review-1` becomes a
// human_review node; every other id becomes an agent node whose instance == its id.
const MANAGER_REVIEW_ID = "manager_review-1";
const HUMAN_REVIEW_ID = "human_review-1";

function columnNodes(ids: string[], skillCount: SkillCount = () => 0): MaestroNodeV3[] {
  let y = BASE_STEP;
  return ids.map((id): MaestroNodeV3 => {
    const position = { x: 0, y };
    const node: MaestroNodeV3 =
      id === HUMAN_REVIEW_ID
        ? { id, type: "human_review", position }
        : id === MANAGER_REVIEW_ID
          ? { id, type: "manager_review", position }
          : { id, type: "agent", instance: id, position };
    const skills = id === HUMAN_REVIEW_ID || id === MANAGER_REVIEW_ID ? 0 : skillCount(id);
    y += BASE_STEP + skills * PER_SKILL_STEP;
    return node;
  });
}

// The happy path as success edges: main-session through every id of the column, in order.
function successChain(column: string[]): MaestroEdgeV3[] {
  const seq = ["main-session", ...column];
  const edges: MaestroEdgeV3[] = [];
  for (let i = 0; i < seq.length - 1; i++) edges.push(succ(seq[i], seq[i + 1]));
  return edges;
}

// A condition-edge builder over `nodes`: each edge gets the side its curve should take from the
// shared `sideTracker`, so one builder per workflow keeps the alternation state in one place.
function conditionEdger(nodes: MaestroNodeV3[]): (from: string, to: string, label: string) => MaestroEdgeV3 {
  const side = sideTracker(nodes);
  return (from, to, label) => cond(from, to, label, side(from, to));
}

// @test's own FAIL route back to the implementer (default and Tests workflows). Without it a test
// that finds a real defect has no route and the run stops for the user (`NO ROUTE for HANDOFF:
// fail`). Not seeded in tdd: there @test runs before any implementation, so failing tests are the
// expected output, not a defect to route.
const TEST_FAIL_LABEL = "FAIL: a test exposes a code defect";
const testFailLabel = (agent: string): string => `FAIL: ${agent} code (a test exposes a defect)`;

// Build a seeded workflow. `impl` is the implementation-agent chain inserted into the
// happy path (e.g. ["backend"], ["frontend"], or ["backend","frontend"] for fullstack).
//   kind "default": impl runs first — main-session → [impl] → human review → test → reviewer → scribe.
//     Test/reviewer/refactor code FAILs route to the impl agent(s); split per-agent when impl.length > 1.
//   kind "tdd": tests first — main-session → test → human review → [impl] → reviewer → scribe.
//     Code FAILs always route to @test (failures drive more tests), so impl never changes the conditions.
export function buildWorkflow(
  name: string,
  kind: "default" | "tdd",
  impl: string[],
  skillCount: SkillCount = () => 0
): MaestroWorkflowV3 {
  const column =
    kind === "tdd"
      ? ["test", MANAGER_REVIEW_ID, ...impl, "reviewer", "scribe"]
      : [...impl, MANAGER_REVIEW_ID, "test", "reviewer", "scribe"];
  const colNodes = columnNodes(column, skillCount);
  const reviewerY = colNodes.find((n) => n.id === "reviewer")?.position?.y ?? BASE_STEP;
  const nodes: MaestroNodeV3[] = [
    ...colNodes,
    { id: "refactor", type: "agent", instance: "refactor", position: { x: 360, y: reviewerY } },
  ];

  const edges = successChain(column);
  const c = conditionEdger(nodes);

  // Code-issue routes vary by workflow kind and impl-agent count.
  const reviewerCode: MaestroEdgeV3[] = [];
  const refactorCode: MaestroEdgeV3[] = [];
  if (kind === "tdd") {
    reviewerCode.push(c("reviewer", "test", "FAIL: style, data layer, error handling, security, or persistence"));
    refactorCode.push(c("refactor", "test", "finding requires code changes"));
  } else if (impl.length === 1) {
    reviewerCode.push(c("reviewer", impl[0], "FAIL: style, data layer, error handling, security, or persistence"));
    refactorCode.push(c("refactor", impl[0], "finding requires code changes"));
    // @test runs after impl here, so a defect it finds has an owner to go back to.
    reviewerCode.push(c("test", impl[0], TEST_FAIL_LABEL));
  } else {
    // Fullstack / multi-agent: split the code FAIL and code-change routes per impl agent.
    for (const a of impl) {
      reviewerCode.push(
        c("reviewer", a, `FAIL: ${a} code (style, data layer, error handling, security, or persistence)`)
      );
    }
    for (const a of impl) {
      refactorCode.push(c("refactor", a, `finding requires ${a} code changes`));
    }
    for (const a of impl) reviewerCode.push(c("test", a, testFailLabel(a)));
  }

  edges.push(
    c("reviewer", "refactor", "FAIL: code pattern violation or code redundancy"),
    c("reviewer", "test", "FAIL: a test"),
    c("scribe", "test", SCRIBE_TEST_FOLLOWUP_LABEL),
    ...reviewerCode,
    c("refactor", "scribe", "finding is a recurring pattern an agent should know going forward"),
    ...refactorCode,
    c(
      "refactor",
      "reviewer",
      "triggered by reviewer on a systemic FAIL; notify when delegation is complete so it can re-review"
    )
  );

  // The manager review is a direction-only check, so every loop-back carries the one shared label.
  // Default flow: one loop-back edge per implementation agent (fullstack: one each). tdd: one edge
  // to @test, since the manager reviews the test plan before any impl runs.
  if (kind === "tdd") {
    edges.push(c(MANAGER_REVIEW_ID, "test", MANAGER_DIRECTION_CHANGE_LABEL));
  } else {
    for (const a of impl) edges.push(c(MANAGER_REVIEW_ID, a, MANAGER_DIRECTION_CHANGE_LABEL));
  }

  // `239`: a partial hand-off from a builder or the scribe, and a fix made after the review. Last, so
  // the sides and label positions of the edges above stay as they were.
  for (const r of builderFollowupRoutes(impl)) edges.push(c(r.from, r.to, r.label));

  return placeConditionLabels({ name, nodes, edges }, skillCount);
}

// Build a simple linear happy-path workflow: main-session → each step in order, success edges only.
// Step ids: "human_review-1" → human_review node; "skill:<id>" → skill node (run inline by the
// orchestrator); anything else → an agent node whose instance == the id.
export function linearWorkflow(name: string, steps: string[], skillCount: SkillCount = () => 0): MaestroWorkflowV3 {
  let y = BASE_STEP;
  const nodes: MaestroNodeV3[] = steps.map((step): MaestroNodeV3 => {
    const position = { x: 0, y };
    let node: MaestroNodeV3;
    let skills = 0;
    if (step === HUMAN_REVIEW_ID) {
      node = { id: step, type: "human_review", position };
    } else if (step === MANAGER_REVIEW_ID) {
      node = { id: step, type: "manager_review", position };
    } else if (step.startsWith("skill:")) {
      const skill = step.slice("skill:".length);
      node = { id: skill, type: "skill", skill, position };
    } else {
      node = { id: step, type: "agent", instance: step, position };
      skills = skillCount(step);
    }
    y += BASE_STEP + skills * PER_SKILL_STEP;
    return node;
  });
  const edges = successChain(nodes.map((n) => n.id));
  return placeConditionLabels({ name, nodes, edges }, skillCount);
}

// "Tests" workflow: happy path @test → @reviewer → @scribe, plus two reviewer fix routes through
// the implementation agent(s), both of which re-run @test once the code changes land:
//   • simple fix: @reviewer → @<impl> directly;
//   • bigger finding: @reviewer → @refactor → @<impl> (delegate the refactor before re-testing).
// Splits per-agent when impl.length > 1 (fullstack).
export function buildTestsWorkflow(name: string, impl: string[], skillCount: SkillCount = () => 0): MaestroWorkflowV3 {
  const column = ["test", "reviewer", "scribe"];
  const colNodes = columnNodes(column, skillCount);
  const reviewerY = colNodes.find((n) => n.id === "reviewer")?.position?.y ?? BASE_STEP;
  // Side column: refactor on the reviewer's row, then the impl agent(s) stacked below it,
  // each offset by its own skill height so a tall impl node doesn't overlap the next.
  const sideNodes: MaestroNodeV3[] = [
    { id: "refactor", type: "agent", instance: "refactor", position: { x: 360, y: reviewerY } },
  ];
  let implY = reviewerY;
  for (const a of impl) {
    sideNodes.push({ id: a, type: "agent", instance: a, position: { x: 720, y: implY } });
    implY += BASE_STEP + skillCount(a) * PER_SKILL_STEP;
  }
  const nodes: MaestroNodeV3[] = [...colNodes, ...sideNodes];

  const edges = successChain(column);
  const c = conditionEdger(nodes);

  // Bigger finding: reviewer delegates to refactor before the impl agent(s) re-do the code.
  edges.push(c("reviewer", "refactor", "FAIL: a finding big enough to delegate to the refactor agent"));
  edges.push(c("scribe", "test", SCRIBE_TEST_FOLLOWUP_LABEL));

  if (impl.length === 1) {
    edges.push(c("test", impl[0], TEST_FAIL_LABEL));
    edges.push(c("reviewer", impl[0], "FAIL: a simple code fix found while testing"));
    edges.push(c("refactor", impl[0], "finding requires code changes"));
    edges.push(c(impl[0], "test", "fix applied; re-run the tests"));
  } else {
    for (const a of impl) edges.push(c("test", a, testFailLabel(a)));
    for (const a of impl) edges.push(c("reviewer", a, `FAIL: a simple ${a} code fix found while testing`));
    for (const a of impl) edges.push(c("refactor", a, `finding requires ${a} code changes`));
    for (const a of impl) edges.push(c(a, "test", `${a} fix applied; re-run the tests`));
  }

  return placeConditionLabels({ name, nodes, edges }, skillCount);
}

// Best-fit project-skill → seeded-agent assignments discovered at install time by the
// maestro-install skill (one entry per agent the user checked skills for). Empty when no
// skills were found/selected.
export type SkillMap = Record<string, string[]>;

// The ONE profile decision, read by both `seededAgentNames` and `defaultV3Config` so the agent
// list and the workflow set can never disagree about which agents a seed for this chain has
// instances for. A chain that is EXACTLY the infra agent and nothing else gets the simple
// three-workflow profile (see `buildInfraWorkflow`); any other chain — including infra alongside
// an application agent — gets the full six-workflow profile, with infra treated as an ordinary
// implementation step. Kept private: the two entry points widen no signature and the choice is
// never pushed out to a caller, several of which are separately-shipped copies that would drift.
//
// `chainProfile` also owns the other half of "the same decision": the fallback chain (detected agents,
// else ["backend"]) is resolved here, once, so the two entry points cannot drift on it either.
function chainProfile(implAgents: string[]): { impl: string[]; infraOnly: boolean } {
  const impl = implAgents.length > 0 ? implAgents : ["backend"];
  return { impl, infraOnly: impl.length === 1 && impl[0] === "infra" };
}

// The full set of agent names a seed for this impl chain will have instances for. For the
// infra-only profile that's just the impl agent plus @reviewer/@scribe — no @test, no @refactor,
// since neither workflow that profile seeds references them. Exported so a skillMap builder
// (tags→SkillMap, or the terminal install's best-fit flow) has the same "which agents actually
// exist in this seed" answer `defaultV3Config` uses, rather than re-deriving the agent list itself.
export function seededAgentNames(implAgents: string[]): string[] {
  const { impl, infraOnly } = chainProfile(implAgents);
  if (infraOnly) return Array.from(new Set([...impl, "reviewer", "scribe"])).sort();
  return Array.from(new Set([...impl, "test", "reviewer", "refactor", "scribe"])).sort();
}

// Build the infra-only profile's `default` workflow: main-session → infra → human review →
// review → documentation, with no testing or refactor node anywhere. Both the reviewer's
// code-issue route and the human-review correction route loop back to the infra agent — it's the
// only implementation step there is, so both routes have one place to send a fix.
function buildInfraWorkflow(impl: string[], skillCount: SkillCount = () => 0): MaestroWorkflowV3 {
  const infraAgent = impl[0];
  const column = [infraAgent, "human_review-1", "reviewer", "scribe"];
  const nodes = columnNodes(column, skillCount);

  const edges = successChain(column);
  const c = conditionEdger(nodes);

  edges.push(
    c("reviewer", infraAgent, "FAIL: style, data layer, error handling, security, or persistence"),
    c("human_review-1", infraAgent, "human requested corrections")
  );

  return placeConditionLabels({ name: "default", nodes, edges }, skillCount);
}

// Returned on first install (no maestro.json yet). Seeds the bundled agents as reusable
// instances and wires them into ready-to-use workflows so the canvas isn't empty. `implAgents` is
// the repo-detected implementation agent chain in the happy path; falls back to ["backend"].
// `skillMap` attaches the install-time discovered project skills to their best-fit instance.
// `seedSkills` carries the optional skills the project can actually invoke (`skill-availability.ts`):
// the seed names one only when it is there, so a fresh config never starts with a dangling skill id.
//
// A chain that is exactly the infra agent seeds the simple three-workflow profile (`default` +
// `Review` + `Documentation`, no test/refactor anywhere); any other chain seeds the full six.
// Both read `chainProfile` — the same private decision `seededAgentNames` reads —
// so the instances built here always match the agent names that function reports.
export function defaultV3Config(
  implAgents: string[],
  skillMap: SkillMap = {},
  seedSkills: SeedSkills = {}
): MaestroConfigV3 {
  const { impl, infraOnly } = chainProfile(implAgents);
  // Defensive: only attach skills to instances that actually exist in this seed.
  const skillsFor = (agent: string): string[] => Array.from(new Set(skillMap[agent] ?? [])).filter(Boolean);
  // Install-time discovered skills seed as referenced (the default mode); promote in the canvas.
  const coreInstances = infraOnly
    ? CORE_INSTANCES.filter((i) => i.name === "reviewer" || i.name === "scribe")
    : CORE_INSTANCES;
  const instances: MaestroInstanceV3[] = [
    ...impl.map((a) => ({ name: a, agent: a, loaded_skills: [], referenced_skills: skillsFor(a) })),
    ...coreInstances.map((i) => ({ ...i, referenced_skills: skillsFor(i.name) })),
  ];
  const agentsAvailable = seededAgentNames(impl);
  // skills_available = the design-check skill (when the project has one) + every skill assigned to an
  // instance. The design check is seeded because the Refactor workflow below leads with a
  // `skill:<id>` NODE for it — a Step 3 inline skill step, not a Step 1 start skill. The start
  // skills are opt-in and live in `start_skills` below; nothing here makes them run. The infra-only
  // profile has no Refactor workflow, but the skill is still offered — it stays independent of what
  // got seeded.
  const designCheck = seedSkills.designCheck;
  const skillsAvailable = Array.from(
    new Set([
      ...(designCheck ? [designCheck] : []),
      ...instances.flatMap((i) => [...i.loaded_skills, ...i.referenced_skills]),
    ])
  );
  // Vertical spacing in the seeded layout grows with each instance's skill count.
  const skillCount: SkillCount = (name) => skillsFor(name).length;
  const workflows = infraOnly
    ? [
        buildInfraWorkflow(impl, skillCount),
        linearWorkflow("Documentation", ["scribe"], skillCount),
        linearWorkflow("Review", ["reviewer"], skillCount),
      ]
    : [
        buildWorkflow("default", "default", impl, skillCount),
        buildWorkflow("tdd", "tdd", impl, skillCount),
        linearWorkflow(
          "Refactor",
          [...(designCheck ? [`skill:${designCheck}`] : []), MANAGER_REVIEW_ID, "refactor"],
          skillCount
        ),
        linearWorkflow("Documentation", ["scribe"], skillCount),
        linearWorkflow("Review", ["reviewer"], skillCount),
        buildTestsWorkflow("Tests", impl, skillCount),
      ];
  return {
    version: 3,
    agents_available: agentsAvailable,
    skills_available: skillsAvailable,
    workflow_instances: instances,
    workflows,
    rules: [],
    ...defaultSkillLists(seedSkills),
  };
}

/**
 * The start/end skill lists a fresh seed writes. Reproduces the pre-`start_skills` defaults: the
 * orchestrator and a maestro-manager run no start or end skill (opt in from the maestro page — a
 * small request should not pay for skill invocations it never asked for), while to-maestro-tasks runs its gate skills
 * as it always did — the design check only when the project has one. Shared by `defaultV3Config`
 * and `seedMissingSkillLists` so a re-install fills in exactly what a first install would.
 */
export function defaultSkillLists(seedSkills: SeedSkills = {}): MaestroSkillListsSlice {
  const designCheck = seedSkills.designCheck;
  return {
    start_skills: {
      maestro: [],
      to_maestro_tasks: ["confidence-check", ...(designCheck ? [designCheck] : [])],
      maestro_manager: [],
    },
    end_skills: { maestro: [], maestro_manager: [] },
    // `192`: only a NEW config gets a landing skill; the repair below never adds one.
    landing_skill: DEFAULT_LANDING_SKILL,
  };
}

/** What `seedMissingSkillLists` filled in or dropped. All false = the config was already complete. */
export interface SkillListsSeeded {
  start_skills: boolean;
  end_skills: boolean;
  /** A leftover pre-`089` `gates` key was removed (nothing reads it any more). */
  gatesRemoved: boolean;
  /** `192`: the landing skill moved out of `end_skills.maestro` into `landing_skill`; absent = not. */
  landingSkillMigrated?: string;
}

const isPresent = (v: unknown): boolean => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Install/update-time repair for a project whose `maestro.json` predates `start_skills` /
 * `end_skills`: fill in whichever is missing with the fresh-seed defaults and drop a leftover
 * `gates` key. A list that is present — even an empty one the user chose — is never touched, and
 * nothing at runtime reads `gates`; this is a one-time write. Pure: returns a new config, or the
 * same object when nothing changed.
 *
 * `192`: the one change to a present list. A config that lists the built-in landing skill in
 * `end_skills.maestro` has it moved to `landing_skill` (or just dropped from the list when
 * `landing_skill` already says something). A config that never listed it gets no landing skill.
 */
export function seedMissingSkillLists(
  cfg: MaestroConfigV3,
  seedSkills: SeedSkills = {}
): { config: MaestroConfigV3; seeded: SkillListsSeeded; changed: boolean } {
  const defaults = defaultSkillLists(seedSkills);
  const seeded: SkillListsSeeded = {
    start_skills: !isPresent(cfg.start_skills),
    end_skills: !isPresent(cfg.end_skills),
    gatesRemoved: Object.prototype.hasOwnProperty.call(cfg, "gates"),
  };
  const listed: unknown = cfg.end_skills?.maestro;
  const migrate = Array.isArray(listed) && listed.some(isBuiltInLandingSkill);
  const landing = migrate ? resolveSkillLists(cfg).landingSkill : null;
  if (migrate) seeded.landingSkillMigrated = DEFAULT_LANDING_SKILL;
  const changed = seeded.start_skills || seeded.end_skills || seeded.gatesRemoved || migrate;
  if (!changed) return { config: cfg, seeded, changed };
  const rest: MaestroConfigV3 & { gates?: unknown } = { ...cfg };
  delete rest.gates;
  return {
    config: {
      ...rest,
      ...(seeded.start_skills ? { start_skills: defaults.start_skills } : {}),
      ...(seeded.end_skills ? { end_skills: defaults.end_skills } : {}),
      ...(Array.isArray(listed) && migrate
        ? {
            end_skills: { ...cfg.end_skills, maestro: listed.filter((id) => !isBuiltInLandingSkill(id)) },
            landing_skill: landing,
          }
        : {}),
    },
    seeded,
    changed,
  };
}

const isBuiltInLandingSkill = (id: unknown): boolean => typeof id === "string" && id.trim() === DEFAULT_LANDING_SKILL;
