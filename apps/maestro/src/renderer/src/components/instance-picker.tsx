import { useEffect, useRef } from "react";
import type { MaestroInstanceV3 } from "../utils/maestro";
import { STEP_PAYLOADS, type StepPayload } from "../../../shared/ipc";
import { callMain } from "../utils/call-main";
import { isStepInstance } from "../utils/named-steps";
import InstanceSkillPicker, { emptySelection, type SkillSelection } from "./instance-skill-picker";

export interface InstancePickerValue {
  mode: "reuse" | "create" | "step";
  reuseInstanceName: string;
  newAgent: string;
  newName: string;
  newSkills: SkillSelection;
  /** `351`: the agent a named step places a second time. */
  stepBase: string;
  /** The step name as typed (`cold review`); the generated agent's name is derived from it in main. */
  stepName: string;
  /** One line on what this step does, kept on the instance as `step_description`. */
  stepDescription: string;
  /** The builder's notes the step receives; `""` means main's default for the base. */
  stepPayload: StepPayload | "";
  /** The instance `config:named-step` returned for the fields above, or null while none (or pending). */
  stepInstance: MaestroInstanceV3 | null;
}

export function blankInstancePicker(defaultAgent = ""): InstancePickerValue {
  return {
    mode: "reuse",
    reuseInstanceName: "",
    newAgent: defaultAgent,
    newName: "",
    newSkills: emptySelection(),
    stepBase: "",
    stepName: "",
    stepDescription: "",
    stepPayload: "",
    stepInstance: null,
  };
}

/** A picker opened straight on "name this step" for `base`, an agent already in the workflow. */
export function namedStepPicker(base: string): InstancePickerValue {
  return { ...blankInstancePicker(), mode: "step", stepBase: base };
}

/**
 * The step instance main returned, when it still matches what the fields say. `config:named-step`
 * answers asynchronously, so a confirm pressed between a keystroke and its answer must not place the
 * previous name.
 */
function currentStepInstance(v: InstancePickerValue): MaestroInstanceV3 | null {
  const inst = v.stepInstance;
  if (!inst || !v.stepBase || !v.stepName.trim()) return null;
  if (inst.step !== v.stepName.trim() || !inst.agent.startsWith(`${v.stepBase}--`)) return null;
  if ((inst.step_description ?? "") !== v.stepDescription.trim()) return null;
  if (v.stepPayload && inst.payload !== v.stepPayload) return null;
  return inst;
}

/**
 * Why a named step can't be placed, or null when it can. A second step with the same name (same
 * generated name) in this workflow is refused; so is a name a hand-made instance already holds.
 */
export function namedStepProblem(
  v: InstancePickerValue,
  opts: { instances: MaestroInstanceV3[]; placedNames: Set<string> }
): string | null {
  const inst = currentStepInstance(v);
  if (!inst) return null;
  if (opts.placedNames.has(inst.name)) return `This workflow already has a step named “${inst.step}” on ${v.stepBase}.`;
  const existing = opts.instances.find((i) => i.name === inst.name);
  if (existing && !isStepInstance(existing))
    return `An instance named “${inst.name}” already exists and is not a named step.`;
  return null;
}

// Resolve the picker into an instance to place. Returns null when the selection
// is invalid (no reuse target, blank/duplicate new name, already-placed instance).
export function resolveInstanceFromPicker(
  v: InstancePickerValue,
  opts: { instances: MaestroInstanceV3[]; placedNames: Set<string>; availableAgents: string[] }
): { instance: MaestroInstanceV3; isNew: boolean } | null {
  if (v.mode === "reuse") {
    if (!v.reuseInstanceName || opts.placedNames.has(v.reuseInstanceName)) return null;
    const inst = opts.instances.find((i) => i.name === v.reuseInstanceName);
    if (!inst) return null;
    return { instance: inst, isNew: false };
  }
  if (v.mode === "step") {
    const inst = currentStepInstance(v);
    if (!inst || namedStepProblem(v, opts)) return null;
    // The same step in another workflow is one instance, so one generated agent: reuse it.
    const existing = opts.instances.find((i) => i.name === inst.name);
    if (existing) return { instance: existing, isNew: false };
    return {
      instance: { ...inst, loaded_skills: v.newSkills.loaded, referenced_skills: v.newSkills.referenced },
      isNew: true,
    };
  }
  const name = v.newName.trim();
  if (!name) return null;
  if (opts.instances.some((i) => i.name === name)) return null; // name already used
  const agent = v.newAgent || opts.availableAgents[0];
  if (!agent) return null; // no subagent picked and none free to fall back on
  return {
    instance: {
      name,
      agent,
      loaded_skills: v.newSkills.loaded,
      referenced_skills: v.newSkills.referenced,
    },
    isNew: true,
  };
}

const PAYLOAD_HINT: Record<StepPayload, string> = {
  full: "the builder's whole handoff",
  "paths only": "only the paths it changed",
  none: "nothing from the builder",
};

const fieldClass =
  "w-full text-[12px] bg-maestro-elevated border border-maestro rounded px-2 py-1.5 text-maestro focus:outline-none focus:border-maestro-primary-strong";

// Reuse-an-existing or create-a-new workflow instance, or (`351`) place an agent again as a named
// step. Shared by the add-step and condition modals in the workflow canvas.
export default function InstancePicker({
  value,
  onChange,
  availableAgents,
  unavailableAgents = [],
  availableSkills,
  reusableInstances,
  existingInstanceNames = [],
  instances = [],
  placedInstanceNames = [],
  onEnter,
  onEscape,
}: {
  value: InstancePickerValue;
  onChange: (next: InstancePickerValue) => void;
  availableAgents: string[];
  // Subagents already placed in this workflow. A new instance of one is a named step, so they are
  // listed with that offer instead of being hidden.
  unavailableAgents?: string[];
  availableSkills: string[];
  reusableInstances: MaestroInstanceV3[];
  // All instance names already in the config — used to flag duplicate new names.
  existingInstanceNames?: string[];
  /** Every instance in the config, to tell a reused step from a clash. */
  instances?: MaestroInstanceV3[];
  /** The instance names placed in this workflow, to refuse a second step of the same name. */
  placedInstanceNames?: string[];
  onEnter?: () => void;
  onEscape?: () => void;
}) {
  const set = (patch: Partial<InstancePickerValue>) => onChange({ ...value, ...patch });
  const trimmedName = value.newName.trim();
  const nameTaken = trimmedName !== "" && existingInstanceNames.includes(trimmedName);
  const allAgents = Array.from(new Set([...availableAgents, ...unavailableAgents]));
  const noFreeAgents = allAgents.length > 0 && allAgents.every((a) => unavailableAgents.includes(a));

  // Ask main for the step's instance whenever its fields change. Main owns the name scheme and the
  // per-base default for the builder's notes; it writes nothing.
  const latest = useRef(value);
  latest.current = value;
  const { mode, stepBase, stepName, stepDescription, stepPayload } = value;
  useEffect(() => {
    if (mode !== "step") return;
    if (!stepBase || !stepName.trim()) {
      if (latest.current.stepInstance) onChange({ ...latest.current, stepInstance: null });
      return;
    }
    let stale = false;
    void callMain(() =>
      window.maestro.data.namedStep({
        base: stepBase,
        step: stepName.trim(),
        ...(stepPayload ? { payload: stepPayload } : {}),
        ...(stepDescription.trim() ? { stepDescription: stepDescription.trim() } : {}),
      })
    ).then((res) => {
      if (stale) return;
      onChange({ ...latest.current, stepInstance: res.ok ? res.value : null });
    });
    return () => {
      stale = true;
    };
    // onChange is a fresh closure each render; the fields are what the request depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, stepBase, stepName, stepDescription, stepPayload]);

  const stepInstance = currentStepInstance(value);
  const placed = new Set(placedInstanceNames);
  const stepProblem = namedStepProblem(value, { instances, placedNames: placed });
  const reusedStep = stepInstance && !stepProblem && instances.some((i) => i.name === stepInstance.name);
  const shownPayload: StepPayload | "" = value.stepPayload || stepInstance?.payload || "";

  const tabClass = (active: boolean) =>
    `flex-1 py-1 text-[11px] font-medium cursor-pointer focus:outline-none transition-colors ${
      active ? "bg-maestro-primary text-white" : "bg-maestro-elevated text-maestro-muted hover:bg-maestro"
    }`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex rounded-lg overflow-hidden border border-maestro">
        <button type="button" onClick={() => set({ mode: "reuse" })} className={tabClass(value.mode === "reuse")}>
          Reuse instance
        </button>
        <button type="button" onClick={() => set({ mode: "create" })} className={tabClass(value.mode === "create")}>
          New instance
        </button>
        <button type="button" onClick={() => set({ mode: "step" })} className={tabClass(value.mode === "step")}>
          Named step
        </button>
      </div>

      {value.mode === "reuse" ? (
        reusableInstances.length === 0 ? (
          <p className="text-[12px] text-maestro-muted">
            No available instances. All existing instances are placed, or none have been created yet. Switch to "New
            instance" to create one.
          </p>
        ) : (
          <select
            value={value.reuseInstanceName}
            onChange={(e) => set({ reuseInstanceName: e.target.value })}
            className={fieldClass}
          >
            <option value="">Select instance…</option>
            {reusableInstances.map((i) => (
              <option key={i.name} value={i.name}>
                {isStepInstance(i) ? `${i.step} (@${i.agent})` : `${i.name} (@${i.agent})`}
              </option>
            ))}
          </select>
        )
      ) : value.mode === "create" ? (
        <>
          <select
            value={value.newAgent}
            onChange={(e) => {
              const a = e.target.value;
              // A placed agent can only come back as a named step: switch to naming it.
              if (unavailableAgents.includes(a)) set({ mode: "step", stepBase: a });
              else set({ newAgent: a });
            }}
            className={fieldClass}
          >
            <option value="">Pick subagent…</option>
            {allAgents.map((a) => (
              <option key={a} value={a}>
                {unavailableAgents.includes(a) ? `${a} (already in this workflow: add as a named step)` : a}
              </option>
            ))}
          </select>
          {noFreeAgents && (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] text-maestro-muted m-0">
                Every available subagent is already placed in this workflow. Add another subagent from the left panel,
                reuse an existing instance, or place one of them again as a named step.
              </p>
              <button
                type="button"
                onClick={() => set({ mode: "step", stepBase: value.stepBase || unavailableAgents[0] || "" })}
                className="self-start px-2.5 py-1.5 text-[12px] rounded-lg bg-maestro-primary text-white cursor-pointer focus:outline-none hover:opacity-90"
              >
                Add as a named step
              </button>
            </div>
          )}
          <input
            type="text"
            placeholder="Instance name (e.g. backend_default)"
            value={value.newName}
            onChange={(e) => set({ newName: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !nameTaken) onEnter?.();
              if (e.key === "Escape") onEscape?.();
            }}
            aria-invalid={nameTaken}
            className={`w-full text-[12px] bg-maestro-elevated border rounded px-2 py-1.5 text-maestro focus:outline-none ${
              nameTaken ? "border-red-400 focus:border-red-500" : "border-maestro focus:border-maestro-primary-strong"
            }`}
          />
          {nameTaken && (
            <p className="text-[11px] text-red-500">
              An instance named “{trimmedName}” already exists. Pick a different name or reuse it instead.
            </p>
          )}
          <InstanceSkillPicker
            skills={availableSkills}
            value={value.newSkills}
            onChange={(newSkills) => set({ newSkills })}
          />
        </>
      ) : (
        <>
          <p className="text-[11px] text-maestro-muted m-0">
            Place an agent at another step of the workflow. Maestro generates and keeps in step an agent for it when you
            save.
          </p>
          <select
            value={value.stepBase}
            onChange={(e) => set({ stepBase: e.target.value })}
            aria-label="Agent"
            className={fieldClass}
          >
            <option value="">Pick subagent…</option>
            {allAgents.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Name this step (e.g. cold review)"
            aria-label="Step name"
            value={value.stepName}
            onChange={(e) => set({ stepName: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && stepInstance && !stepProblem) onEnter?.();
              if (e.key === "Escape") onEscape?.();
            }}
            aria-invalid={Boolean(stepProblem)}
            className={`w-full text-[12px] bg-maestro-elevated border rounded px-2 py-1.5 text-maestro focus:outline-none ${
              stepProblem ? "border-red-400 focus:border-red-500" : "border-maestro focus:border-maestro-primary-strong"
            }`}
          />
          <input
            type="text"
            placeholder="One line on what this step does"
            aria-label="Step description"
            value={value.stepDescription}
            onChange={(e) => set({ stepDescription: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") onEscape?.();
            }}
            className={fieldClass}
          />
          <fieldset className="flex flex-col gap-1 border-0 p-0 m-0">
            <legend className="text-[10px] font-semibold text-maestro-muted uppercase tracking-wide mb-1">
              Builder's notes
            </legend>
            {STEP_PAYLOADS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-[12px] text-maestro cursor-pointer">
                <input
                  type="radio"
                  name="step-payload"
                  value={p}
                  checked={shownPayload === p}
                  onChange={() => set({ stepPayload: p })}
                />
                <span>{p}</span>
                <span className="text-maestro-muted text-[11px]">{PAYLOAD_HINT[p]}</span>
              </label>
            ))}
          </fieldset>
          {stepInstance && (
            <p className="text-[11px] text-maestro-muted m-0" data-testid="named-step-agent">
              Agent: <code>{stepInstance.agent}</code>
              {reusedStep ? " (already a step in another workflow: reused)" : ""}
            </p>
          )}
          {stepProblem && <p className="text-[11px] text-red-500 m-0">{stepProblem}</p>}
          {!reusedStep && (
            <InstanceSkillPicker
              skills={availableSkills}
              value={value.newSkills}
              onChange={(newSkills) => set({ newSkills })}
            />
          )}
        </>
      )}
    </div>
  );
}
