// `350`'s renderer side: a project agent that has its own fork record (test, scribe) can be forked
// under a new name from `/workflows`' instance picker and from `/agents`' card; a project agent with
// no record is never offered. Rendered with renderToStaticMarkup, as the other renderer tests.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

import { canForkAgent, forkableAgentIds, recordedForkNames } from "../../src/renderer/src/utils/forkable-agents.js";
import InstancePicker, { blankInstancePicker } from "../../src/renderer/src/components/instance-picker.js";
import AgentCard from "../../src/renderer/src/components/agents/agent-card.js";
import { defaultAvatarLayers } from "../../src/renderer/src/utils/avatar.js";
import type { AgentSyncSummary } from "../../src/shared/ipc.js";

const summary = (names: string[]): AgentSyncSummary =>
  ({
    materialized: [],
    refreshed: [],
    staleCustomized: [],
    unchanged: names,
    diverged: [],
    entries: names.map((agentName) => ({ agentName })),
  }) as unknown as AgentSyncSummary;

const agents = [
  { id: "backend", source: "maestro" },
  { id: "mine", source: "project" },
  { id: "test", source: "project" },
  { id: "scribe", source: "project" },
  { id: "helper", source: "user" },
];

describe("forkable-agents", () => {
  it("reads the recorded names off the sync summary, and none from a failed read", () => {
    expect([...recordedForkNames(summary(["test", "scribe"]))]).toEqual(["test", "scribe"]);
    expect(recordedForkNames(null).size).toBe(0);
  });

  it("offers every non-project agent and only the recorded project agents", () => {
    expect(forkableAgentIds(agents, recordedForkNames(summary(["test", "scribe"])))).toEqual([
      "backend",
      "test",
      "scribe",
      "helper",
    ]);
  });

  it("with no fork records, offers no project agent", () => {
    expect(forkableAgentIds(agents, new Set())).toEqual(["backend", "helper"]);
    expect(canForkAgent({ id: "test", source: "project" }, new Set())).toBe(false);
  });
});

describe("the instance picker's fork block", () => {
  const render = (forkableAgents: string[]) =>
    renderToStaticMarkup(
      createElement(InstancePicker, {
        value: { ...blankInstancePicker(), mode: "create" },
        onChange: () => {},
        availableAgents: [],
        unavailableAgents: ["backend", "test", "mine"],
        availableSkills: [],
        reusableInstances: [],
        onForked: () => {},
        forkableAgents,
      })
    );

  it("lists a recorded project agent (test) as a fork source, never an unrecorded one", () => {
    const html = render(
      forkableAgentIds(
        [
          { id: "backend", source: "maestro" },
          { id: "test", source: "project" },
          { id: "mine", source: "project" },
        ],
        new Set(["test"])
      )
    );
    expect(html).toContain("Fork an agent as new");
    expect(html).toContain('<option value="test">test</option>');
    expect(html).toContain('<option value="backend">backend</option>');
    expect(html).not.toContain('<option value="mine">mine</option>');
  });
});

describe("the /agents card's fork control", () => {
  const render = (source: string, forkRecorded?: boolean) =>
    renderToStaticMarkup(
      createElement(AgentCard, {
        name: "test",
        source,
        description: "QA",
        type: "test" as never,
        projectTag: "",
        projectTagOptions: [],
        layers: defaultAvatarLayers(),
        skills: [],
        editing: false,
        saving: false,
        forking: false,
        activeCat: "hair",
        descriptionEditable: false,
        skillsEditable: false,
        footerNote: null,
        nextSkill: null,
        onActiveCat: () => {},
        onDescription: () => {},
        onType: () => {},
        onProjectTag: () => {},
        onLayers: () => {},
        onToggleSkill: () => {},
        onCycleSkillMode: () => {},
        onAddSkill: () => {},
        onStartEdit: () => {},
        onCancel: () => {},
        onSave: () => {},
        onFork: () => {},
        forkRecorded,
      })
    );

  it("a recorded project agent gets a new-name field, and the fork button waits for a name", () => {
    const html = render("project", true);
    expect(html).toContain('data-testid="agent-fork-rename"');
    expect(html).toContain('data-testid="agent-fork-name"');
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*data-testid="agent-fork-button"/);
  });

  it("a project agent with no record gets no fork control", () => {
    const html = render("project", false);
    expect(html).not.toContain("agent-fork-button");
    expect(html).not.toContain("agent-fork-name");
  });

  it("a global agent keeps its same-name copy button and no name field", () => {
    const html = render("maestro");
    expect(html).toContain('data-testid="agent-fork-button"');
    expect(html).not.toContain("agent-fork-name");
  });
});
