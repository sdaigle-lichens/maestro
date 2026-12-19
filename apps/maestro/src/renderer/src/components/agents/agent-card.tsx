// /agents centre pane — the agent card and the Edit / Cancel / Save footer beneath it.
//
// The card's `min-height` is load-bearing, not decoration: view and edit render the same box so
// pressing Edit swaps the controls without the page reflowing under the pointer. The details
// column below the avatar is `justify-between` for the other half of that — when the card is
// taller than its content (which view mode always is, having no category row and no arrows) the
// three groups spread instead of bunching at the top.

import { useState } from "react";
import { CopyIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import {
  AGENT_TYPES,
  GLOBAL_TAG,
  type AgentType,
  type AvatarCategory,
  type AvatarLayers,
} from "../../../../shared/ipc";
import AgentAvatarBlock from "./agent-avatar-block";
import SkillRefMark from "../skill-ref-mark";
import {
  CARD_MIN_HEIGHT,
  DASHED_ADD,
  FIELD_CONTROL,
  FOOTER_BUTTON,
  PRIMARY_CHIP,
  type AgentSkill,
} from "./agent-shared";

/** A chip is "active" when it is in either of the instance's two lists — see `AgentSkill`. */
function activeCount(skills: AgentSkill[]): number {
  return skills.filter((s) => s.mode !== null).length;
}

function SkillChip({
  skill,
  editing,
  onToggle,
  onCycleMode,
}: {
  skill: AgentSkill;
  editing: boolean;
  onToggle: () => void;
  onCycleMode: () => void;
}) {
  const active = skill.mode !== null;
  return (
    <span
      onClick={editing ? onToggle : undefined}
      title={
        active
          ? skill.mode === "loaded"
            ? "Loaded — the SubagentStart hook loads this before the agent works"
            : "Referenced — surfaced as available; the agent loads it only if the task needs it"
          : "Not attached — unticked, and dropped from this instance when you save"
      }
      className={`relative inline-flex items-center gap-[7px] font-mono text-[11.5px] border border-maestro-strong rounded-md px-[9px] py-1 text-maestro-muted ${
        editing ? "cursor-pointer" : "cursor-default"
      }`}
    >
      {active && (
        <span
          aria-hidden
          className="absolute -inset-px rounded-md border border-maestro-primary bg-maestro-primary-subtle pointer-events-none"
        />
      )}
      {editing && (
        <span className="relative w-3 h-3 grid place-items-center border border-maestro-strong rounded-[3px] text-[9px] text-maestro-primary">
          {active ? "✓" : ""}
        </span>
      )}
      <span className={`relative ${active ? "text-maestro-muted" : "text-maestro-muted"}`}>{skill.id}</span>
      <SkillRefMark id={skill.id} className="relative" />
      {/*
        The one control the design didn't draw. A Maestro instance keeps its skills in TWO lists —
        `loaded_skills`, which the SubagentStart hook injects before the agent starts, and
        `referenced_skills`, which are only offered — and a chip that showed neither would let a
        save silently demote every loaded skill to referenced. stopPropagation so switching the
        mode doesn't also untick the chip it sits inside.
      */}
      {active && (
        <button
          type="button"
          disabled={!editing}
          onClick={(e) => {
            e.stopPropagation();
            onCycleMode();
          }}
          title={editing ? "Switch between loaded and referenced" : undefined}
          className={`relative font-mono text-[9px] uppercase tracking-[0.08em] px-1 rounded-[3px] border ${
            skill.mode === "loaded"
              ? "border-maestro-primary text-maestro-primary"
              : "border-maestro-strong text-maestro-muted"
          } ${editing ? "cursor-pointer hover:border-maestro-primary-strong hover:text-maestro-primary" : "cursor-default"}`}
        >
          {skill.mode === "loaded" ? "loaded" : "ref"}
        </button>
      )}
    </span>
  );
}

export default function AgentCard({
  name,
  source,
  description,
  type,
  projectTag,
  projectTagOptions,
  layers,
  skills,
  editing,
  saving,
  forking,
  activeCat,
  descriptionEditable,
  skillsEditable,
  footerNote,
  nextSkill,
  onActiveCat,
  onDescription,
  onType,
  onProjectTag,
  onLayers,
  onToggleSkill,
  onCycleSkillMode,
  onAddSkill,
  onStartEdit,
  onCancel,
  onSave,
  onFork,
  forkRecorded = false,
}: {
  name: string;
  /** The tier this agent resolved from — "project", "user", "maestro", or a plugin name. */
  source: string;
  description: string;
  type: AgentType;
  projectTag: string;
  projectTagOptions: string[];
  layers: AvatarLayers;
  skills: AgentSkill[];
  editing: boolean;
  saving: boolean;
  /** A fork is in flight — disables the fork control the same way `saving` disables Save. */
  forking: boolean;
  activeCat: AvatarCategory;
  descriptionEditable: boolean;
  skillsEditable: boolean;
  /**
   * The one line of edit-mode explanation, rendered in the FOOTER rather than in the card. Inside
   * the card it would change the card's height with its own wrapping, and the card's height is
   * what stops the page reflowing when the user presses Edit.
   */
  footerNote: string | null;
  /** The next catalog skill the `+` would attach, or null when the catalog is exhausted/empty. */
  nextSkill: string | null;
  onActiveCat: (cat: AvatarCategory) => void;
  onDescription: (value: string) => void;
  onType: (value: AgentType) => void;
  onProjectTag: (value: string) => void;
  onLayers: (layers: AvatarLayers) => void;
  onToggleSkill: (index: number) => void;
  onCycleSkillMode: (index: number) => void;
  onAddSkill: () => void;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  /**
   * "Copy into the project" — the read-only card's escape hatch, which shadows under the same name.
   * On a project agent with a fork record (`forkRecorded`) it forks under the typed new name instead.
   */
  onFork: (newName: string) => void;
  /**
   * `350`: this project agent has its own fork record in `.claude/agent-forks.json` (test, scribe),
   * so `forkAgent` accepts it under a new name. A project agent without one gets no fork control.
   */
  forkRecorded?: boolean;
}) {
  const isProjectTier = source === "project";
  const [forkName, setForkName] = useState("");
  const trimmedForkName = forkName.trim();

  return (
    <div className="max-w-[500px] mx-auto px-7 pt-7 pb-14">
      <section
        className="flex flex-col rounded-[14px] border border-maestro p-[22px] shadow-(--shadow-2)"
        style={{
          minHeight: CARD_MIN_HEIGHT,
          background: "linear-gradient(180deg, var(--bg-elevated), var(--bg-faint))",
        }}
      >
        <div className="flex items-center justify-between gap-4 flex-wrap pb-4 border-b border-maestro">
          <div className="flex items-baseline gap-2.5 min-w-0 flex-wrap">
            <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em] text-maestro">{name}</h1>
            {/* Consistent with which of the left pane's two sections this agent is listed under. */}
            <span
              title={isProjectTier ? "Lives in this project's .claude/agents/" : `Resolved from the ${source} tier`}
              className="flex-none font-mono text-[10px] uppercase tracking-[0.08em] border border-maestro-strong rounded pl-[9px] pr-[7px] pt-[2px] pb-[3px] text-maestro-muted"
            >
              {isProjectTier ? "Project" : "Global"}
            </span>
          </div>
          {editing ? (
            <select
              value={type}
              onChange={(e) => onType(e.target.value as AgentType)}
              className={`flex-none cursor-pointer ${FIELD_CONTROL}`}
            >
              {AGENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          ) : (
            <span className={`${PRIMARY_CHIP} flex-none text-[11px] uppercase tracking-[0.06em] px-2.5 pt-1 pb-[5px]`}>
              {type}
            </span>
          )}
        </div>

        <div className="flex-1 flex flex-col gap-4 pt-4">
          <AgentAvatarBlock
            layers={layers}
            editing={editing}
            activeCat={activeCat}
            onActiveCat={onActiveCat}
            onChange={onLayers}
          />

          <div className="w-full min-w-0 flex-1 flex flex-col justify-between gap-4 border-t border-maestro pt-4">
            <div>
              <div className="flex items-center gap-2 mb-[9px]">
                <span className="section-label">Description</span>
              </div>
              {editing && descriptionEditable ? (
                <textarea
                  value={description}
                  onChange={(e) => onDescription(e.target.value)}
                  rows={3}
                  className="w-full resize-none overflow-y-auto px-[11px] py-[9px] rounded-lg bg-maestro-faint border border-maestro-strong text-maestro text-[12.5px] leading-[1.55] outline-none focus:border-maestro-primary-strong focus:bg-maestro-soft"
                />
              ) : (
                <p className="m-0 text-[13px] leading-[1.6] text-maestro-muted text-pretty">{description}</p>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2 mb-[9px]">
                <span className="section-label">Skills</span>
                <span className="font-mono text-[9.5px] text-maestro-muted">
                  {activeCount(skills)} of {skills.length} active
                </span>
              </div>
              <div className="flex flex-wrap gap-[7px]">
                {skills.map((skill, i) => (
                  <SkillChip
                    key={skill.id}
                    skill={skill}
                    editing={editing && skillsEditable}
                    onToggle={() => onToggleSkill(i)}
                    onCycleMode={() => onCycleSkillMode(i)}
                  />
                ))}
                {editing && skillsEditable && (
                  <button
                    type="button"
                    onClick={onAddSkill}
                    disabled={nextSkill === null}
                    title={
                      nextSkill
                        ? `Attach ${nextSkill}`
                        : "Every skill this project makes available is already attached."
                    }
                    className={DASHED_ADD}
                  >
                    +
                  </button>
                )}
                {skills.length === 0 && !editing && (
                  <span className="text-[12px] text-maestro-muted">No skills attached.</span>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 mb-[9px]">
                <span className="section-label">Project tag</span>
              </div>
              <div className="flex flex-wrap gap-[7px]">
                {editing ? (
                  // A single dropdown, not the design's chips-plus-`+`: an agent has exactly ONE
                  // project tag (`agent-project-tags.ts` is keyed by agent name), so there is
                  // never a second one to add — only a different one to pick.
                  <select
                    value={projectTag}
                    onChange={(e) => onProjectTag(e.target.value)}
                    className={`cursor-pointer font-mono text-[11px] ${FIELD_CONTROL}`}
                  >
                    {projectTagOptions.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    title={
                      projectTag === GLOBAL_TAG
                        ? "Matches a skill tagged for any project"
                        : `Matches skills tagged ${projectTag}`
                    }
                    className="inline-flex items-center font-mono text-[11px] border border-maestro-strong bg-maestro-soft rounded-md px-2 py-[3px] text-maestro-muted"
                  >
                    {projectTag}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {editing ? (
        <div className="flex items-center justify-end gap-2.5 mt-[18px]">
          <span className="flex-1 text-[11.5px] leading-[1.4] text-maestro-muted">{footerNote}</span>
          <button type="button" onClick={onCancel} disabled={saving} className={FOOTER_BUTTON}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="h-[34px] px-[18px] rounded-md border border-maestro-primary-strong bg-maestro-primary text-[#1c1917] text-[12.5px] font-medium cursor-pointer transition-colors duration-[120ms] hover:bg-maestro-primary-hover hover:border-maestro-primary-strong disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2.5 mt-[18px]">
          {isProjectTier && forkRecorded ? (
            // A recorded project agent forks under a new name only: the core refuses a same-name
            // fork, and any refusal it makes reaches the user as its own message (a toast).
            <form
              className="flex items-center gap-1.5"
              data-testid="agent-fork-rename"
              onSubmit={(e) => {
                e.preventDefault();
                if (trimmedForkName && !forking) onFork(trimmedForkName);
              }}
            >
              <input
                type="text"
                value={forkName}
                onChange={(e) => setForkName(e.target.value)}
                placeholder={`New name (e.g. ${name}-two)`}
                aria-label={`Fork ${name} under a new name`}
                data-testid="agent-fork-name"
                className={`${FIELD_CONTROL} w-[180px]`}
              />
              <button
                type="submit"
                disabled={forking || !trimmedForkName}
                title={forking ? "Forking…" : "Fork under the new name"}
                data-testid="agent-fork-button"
                className={FOOTER_BUTTON}
              >
                <CopyIcon size={13} />
              </button>
            </form>
          ) : isProjectTier ? (
            <span />
          ) : (
            // "Copy into the project" sits exactly where the read-only description just told the
            // user they'd hit a wall — a next step, not just a refusal. Always shadows the original
            // under the same name.
            <button
              type="button"
              onClick={() => onFork(name)}
              disabled={forking}
              title={forking ? "Copying…" : "Copy into the project"}
              data-testid="agent-fork-button"
              className={FOOTER_BUTTON}
            >
              <CopyIcon size={13} />
            </button>
          )}
          <button type="button" onClick={onStartEdit} title="Edit agent" className={FOOTER_BUTTON}>
            <PencilSimpleIcon size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
