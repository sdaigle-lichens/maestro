// `194`: the `approvals_in_manager` setting on the /maestro page must carry the host-protection
// caveat (permission-level, not Docker isolation), name the Docker dead-manager unblock command,
// and the shipped manager skill and orchestrator template must say the same. No jsdom here, so
// the wiring is pinned at source level, the way the other renderer tests pin their wiring.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stopText } from "../helpers/stop-text.js";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const flat = (text: string) => text.replace(/\s+/g, " ");

const ROUTE = read("../../src/renderer/src/components/maestro-settings/workers-section.tsx");
const MANAGER_SKILL = read("../../../../plugins/maestro/skills/maestro-manager/SKILL.md");
// 412: the full approvals_in_manager rule lives in the manager skill's references/approvals.md; the core keeps it short.
const MANAGER_APPROVALS = read("../../../../plugins/maestro/skills/maestro-manager/references/approvals.md");
const TEMPLATE = read("../../../../plugins/maestro/templates/maestro/SKILL.md");

const HOST_CAVEAT = "permission-level protection (a deny rule and a hook), not the isolation a Docker worker has";
const DOCKER_UNBLOCK = "approval-request --unreachable";

describe("the approvals_in_manager setting on /maestro (194)", () => {
  it("is editable under its own description id, carrying the host-protection caveat", () => {
    expect(ROUTE).toContain("approvals_in_manager");
    expect(ROUTE).toContain('id="approvals-in-manager-description"');
    expect(flat(ROUTE)).toContain(HOST_CAVEAT);
  });

  it("names the Docker dead-manager limit and the command that unblocks it, with no timeout", () => {
    const text = flat(ROUTE);
    expect(text).toContain("A Docker worker cannot detect a dead manager and may wait at the stop, with no timeout");
    expect(ROUTE).toContain(DOCKER_UNBLOCK);
  });

  it("says that a change affects only workers started afterwards", () => {
    expect(flat(ROUTE)).toContain("changing this affects only workers started afterwards");
  });
});

describe("the shipped manager skill and orchestrator template state the same host caveat (194)", () => {
  it("the manager skill names the host caveat and the Docker unblock command", () => {
    expect(flat(MANAGER_APPROVALS)).toContain("permission-level protection, not the isolation a Docker worker has");
    expect(MANAGER_APPROVALS).toContain(DOCKER_UNBLOCK);
    expect(flat(MANAGER_SKILL)).toContain("Host guards are permission-level, not isolation.");
    expect(MANAGER_SKILL).toContain(DOCKER_UNBLOCK);
  });

  it("the orchestrator template names the host caveat", () => {
    // 373: the caveat moved to the approval stop's output; the template names the command that prints it.
    expect(flat(TEMPLATE)).toContain("node .claude/scripts/maestro-task-status.cjs stop approval");
    expect(flat(stopText("approval"))).toContain("On the host this is permission-level protection");
  });
});
