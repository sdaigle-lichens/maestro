import { Fragment, useEffect, useState } from "react";
import { ListChecksIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { callMain } from "../../utils/call-main";
import {
  DEFAULT_PR_SKILL,
  PR_LANDING_SKILL,
  bareSkillName,
  endSkillChoices,
  withLandingSkill,
  withPrSkill,
} from "../../utils/landing-skill";
import type { MaestroSectionProps } from "../../utils/maestro-sections";
import { useSettingsSlice } from "../../utils/settings-slice";
import { knownSkillIds, offeredSkillIds } from "../../utils/skill-list-ids";
import { useSkillRefs } from "../../utils/skill-ref-context";
import { getToolsData } from "../../utils/tools";
import LandingSkillPicker from "../landing-skill-picker";
import PrSkillPicker from "../pr-skill-picker";
import SettingsCard from "../settings-card";
import { SkillRefNotice, SkillRefRecheck } from "../skill-ref-mark";
import SkillDiagram, { type DiagramStep } from "./skill-diagram";
import SkillListPicker from "./skill-list-picker";
import type { DiscoveredDefinition, MaestroSkillListsSlice, TaskRoutingData } from "../../../../shared/ipc";

type ListKey = "maestroStart" | "toMaestroTasksStart" | "maestroEnd" | "managerStart" | "managerEnd";
/** Every step of the diagrams that has a picker. */
type SkillStepKey = ListKey | "landing" | "pr";

const SKILL_LISTS: Record<ListKey, { label: string; blurb: React.ReactNode }> = {
  maestroStart: {
    label: "Maestro start",
    blurb: "Run in order before the request is matched to a workflow.",
  },
  toMaestroTasksStart: {
    label: "To-maestro-tasks start",
    blurb: "Run in order before the work is sized.",
  },
  maestroEnd: {
    label: "Maestro end",
    blurb: "Run in order once the workflow is complete.",
  },
  managerStart: {
    label: "Maestro-manager epic start",
    blurb: "Run in order once, before an epic's first workers. You get their output as a backlog to triage.",
  },
  managerEnd: {
    label: "Maestro-manager epic end",
    blurb: "Run in order once, when every task of an epic is merged. You get their output as a backlog to triage.",
  },
};

/** The fixed runs. A step with a `key` is edited here; the others only show where it falls. */
const DIAGRAMS: { id: string; title: string; steps: { label: string; key?: SkillStepKey }[] }[] = [
  {
    id: "skill-diagram-maestro",
    title: "/maestro",
    steps: [
      { label: "Start skills", key: "maestroStart" },
      { label: "Match the workflow" },
      { label: "Run the workflow" },
      { label: "Mark the task done" },
      { label: "End skills", key: "maestroEnd" },
      { label: "Landing skill", key: "landing" },
      { label: "Pull request skill", key: "pr" },
    ],
  },
  {
    id: "skill-diagram-maestro-manager",
    title: "maestro-manager",
    steps: [
      { label: "Epic start skills", key: "managerStart" },
      { label: "Spawn the workers" },
      { label: "Review and merge" },
      { label: "Epic end skills", key: "managerEnd" },
    ],
  },
  {
    id: "skill-diagram-to-maestro-tasks",
    title: "/to-maestro-tasks",
    steps: [
      { label: "Start skills", key: "toMaestroTasksStart" },
      { label: "Size the work" },
      { label: "Write the tasks" },
    ],
  },
];

function listsOf(lists: MaestroSkillListsSlice): Record<ListKey, string[]> {
  return {
    maestroStart: lists.start_skills.maestro,
    toMaestroTasksStart: lists.start_skills.to_maestro_tasks,
    maestroEnd: lists.end_skills.maestro,
    managerStart: lists.start_skills.maestro_manager,
    managerEnd: lists.end_skills.maestro_manager,
  };
}

function withList(lists: MaestroSkillListsSlice, key: ListKey, ids: string[]): MaestroSkillListsSlice {
  switch (key) {
    case "maestroStart":
      return { ...lists, start_skills: { ...lists.start_skills, maestro: ids } };
    case "toMaestroTasksStart":
      return { ...lists, start_skills: { ...lists.start_skills, to_maestro_tasks: ids } };
    case "maestroEnd":
      return { ...lists, end_skills: { ...lists.end_skills, maestro: ids } };
    case "managerStart":
      return { ...lists, start_skills: { ...lists.start_skills, maestro_manager: ids } };
    case "managerEnd":
      return { ...lists, end_skills: { ...lists.end_skills, maestro_manager: ids } };
  }
}

/**
 * The start, end, landing and pull request skills, drawn as the three runs they belong to. Clicking a
 * step opens its picker; every pick writes `maestro.json` at once, with no Save button.
 *
 * What it writes is read by nothing in this app: `maestro-step1-gates.cjs` and
 * `maestro-end-skills.cjs` read the lists at `/maestro` invocation time (and `/to-maestro-tasks`
 * through the plugin's own copy) and print the one line the skill injects; `maestro-epic.cjs boundary`
 * reads the manager lists when an epic boundary runs. So a change here shows up in the NEXT run.
 */
function SkillListsCard({ viewedRoot }: { viewedRoot: string }) {
  const [skills, setSkills] = useState<DiscoveredDefinition[]>([]);
  const [skillsLoaded, setSkillsLoaded] = useState(false);
  const [selected, setSelected] = useState<SkillStepKey | null>(null);
  const { refresh: refreshSkillRefs } = useSkillRefs();
  // Every pick saves at once, as before: the draft is only the slice being sent.
  const slice = useSettingsSlice<MaestroSkillListsSlice, MaestroSkillListsSlice>({
    viewedRoot,
    load: async () => (await window.maestro.data.skillLists()).skillLists,
    save: (next) => window.maestro.project.skillLists.set(next),
    toDraft: (value) => value,
    isDirty: () => true,
    what: "the skill settings",
    // The report reads the file just written; don't wait for the watcher's poll to clear marks.
    onSaved: () => void refreshSkillRefs(),
  });

  // The skills on offer are read-only context for the pickers, not part of the slice.
  useEffect(() => {
    let cancelled = false;
    void callMain(() => getToolsData(viewedRoot)).then((res) => {
      if (cancelled || !res.ok) return;
      setSkills(res.value.skills);
      setSkillsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [viewedRoot]);

  if (!slice) return null;

  const available = offeredSkillIds(skills);
  const known = knownSkillIds(skills);
  // Until the installed skills are read, nothing can be called missing.
  const checkable = skillsLoaded ? known : null;

  const { saved: lists, busy } = slice;
  const save = (next: MaestroSkillListsSlice) => slice.save(next);

  const current = listsOf(lists);
  const landingSkill = lists.landing_skill ?? null;
  const prSkill = lists.pr_skill ?? DEFAULT_PR_SKILL;
  const landsByPr = landingSkill !== null && bareSkillName(landingSkill) === bareSkillName(PR_LANDING_SKILL);

  const stepSkills = (key: SkillStepKey): NonNullable<DiagramStep<SkillStepKey>["skills"]> => {
    if (key === "landing") return { key, ids: landingSkill ? [landingSkill] : [] };
    if (key === "pr") return { key, ids: [prSkill], unused: !landsByPr };
    return { key, ids: current[key] };
  };

  const picker = (key: SkillStepKey) => {
    if (key === "landing") {
      return (
        <LandingSkillPicker
          value={landingSkill}
          available={available}
          known={checkable}
          busy={busy}
          onChange={(next) => void save(withLandingSkill(lists, next))}
        />
      );
    }
    if (key === "pr") {
      return (
        <PrSkillPicker
          value={prSkill}
          available={available}
          known={checkable}
          busy={busy}
          onChange={(next) => void save(withPrSkill(lists, next))}
        />
      );
    }
    return (
      <SkillListPicker
        key={key}
        testId={`skill-list-${key}`}
        label={SKILL_LISTS[key].label}
        blurb={SKILL_LISTS[key].blurb}
        ids={current[key]}
        available={key === "maestroEnd" ? endSkillChoices(available, landingSkill) : available}
        known={checkable}
        busy={busy}
        onChange={(ids) => void save(withList(lists, key, ids))}
      />
    );
  };

  return (
    <SettingsCard
      data-testid="maestro-skill-lists"
      data-skills={skills.length}
      icon={<ShieldCheckIcon size={12} />}
      title={
        <>
          Skills of a run
          <span className="ml-auto">
            <SkillRefRecheck />
          </span>
        </>
      }
    >
      <p className="text-[12px] text-maestro-muted m-0">
        Select a coloured step to choose its skills. Every change is saved to{" "}
        <span className="font-mono">.claude/maestro.json</span> at once and used by the next run.
      </p>
      {DIAGRAMS.map((diagram) => (
        <SkillDiagram
          key={diagram.id}
          id={diagram.id}
          title={diagram.title}
          steps={diagram.steps.map(({ label, key }) => ({ label, skills: key && stepSkills(key) }))}
          selected={selected}
          known={checkable}
          onSelect={setSelected}
        >
          {selected && picker(selected)}
        </SkillDiagram>
      ))}
    </SettingsCard>
  );
}

/**
 * The post-install Step 4 task-routing section. Structurally `SkillListsCard` above — a single checkbox
 * that writes `maestro.json` on every click with no Save button — for the same reason: it is the
 * same kind of thing (`046`, `048`).
 *
 * What it writes is read by nothing in this app: `maestro-step4-gate.cjs` reads `use_maestro_tasks`
 * at `/maestro` invocation time and prints the Step 4 directive line the orchestrator injects. So a
 * change here shows up in the NEXT orchestration, not in anything on screen.
 */
function TaskRoutingCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<TaskRoutingData, boolean>({
    viewedRoot,
    load: () => window.maestro.data.taskRouting(),
    save: async (useMaestroTasks) => ({
      useMaestroTasks: await window.maestro.project.taskRouting.set(useMaestroTasks),
    }),
    toDraft: (value) => value.useMaestroTasks,
    isDirty: (useMaestroTasks, saved) => useMaestroTasks !== saved.useMaestroTasks,
    what: "task routing",
  });

  if (!slice) return null;

  const { saved: data, busy } = slice;
  const toggle = () => slice.save(!data.useMaestroTasks);

  return (
    <SettingsCard icon={<ListChecksIcon size={12} />} title="Task routing">
      <p className="text-[12px] text-maestro-muted m-0">
        Whether the <span className="font-mono">/maestro</span> orchestrator's Step 4 suggests running{" "}
        <span className="font-mono">/to-maestro-tasks</span> to queue up follow-up work after a rough session. Off by
        default. Saved to <span className="font-mono">.claude/maestro.json</span> on every click and read at the start
        of the next orchestration.
      </p>
      <label
        className={`flex items-start gap-2 text-[12px] text-maestro-muted ${
          busy ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
        }`}
      >
        <input
          type="checkbox"
          checked={data.useMaestroTasks}
          disabled={busy}
          onChange={() => void toggle()}
          className="mt-0.5 accent-maestro-primary cursor-pointer"
        />
        <span>
          Use maestro tasks
          <span className="block text-maestro-muted">Nudge toward queuing follow-up work with /to-maestro-tasks.</span>
        </span>
      </label>
    </SettingsCard>
  );
}

/** Which skills the runs use, and whether a run suggests queuing follow-up work. */
export default function SkillsSection({ status, viewedRoot }: MaestroSectionProps) {
  if (!status?.installed || !viewedRoot) return null;
  return (
    <Fragment key={viewedRoot}>
      <div className="rounded-lg overflow-hidden">
        <SkillRefNotice />
      </div>
      <SkillListsCard viewedRoot={viewedRoot} />
      <TaskRoutingCard viewedRoot={viewedRoot} />
    </Fragment>
  );
}
