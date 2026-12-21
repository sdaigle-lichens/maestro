// `231`: what the approval gate accepts, and what the manager's commands write.
//   (a) A host worker never accepts an unsigned manager record: manager approval applies to a
//       containerized worker only, so a host worker's route is never `manager-judges` and its gate
//       reads only records signed by this machine's recording hook. Pinned at the route, the gate
//       flag and findApproval with the userOnly flag the gate passes.
//   (b) approve and escalate write nothing a worker can reach beyond the approval record, the pending
//       escalation and the stale record they replace; in particular never the epic's state file.
//       `386`: each of those is written twice, as the legacy file and as a numbered file in the stop's folder.
// Real files under os.tmpdir(); nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  approvalFile,
  approvalRecordsFolder,
  approvalRoute,
  approveStop,
  classifyEscalation,
  ensureSigningKey,
  escalateStop,
  escalationRecordsFolder,
  findApproval,
  managerApprovalApplies,
  readApproval,
  writeApproval,
  type ApprovalKey,
} from "../../src/core/manager-approval.js";
import { gateManagerApproval } from "../../src/core/human-review-gate.js";

const COMMIT = "3fa9c1d2e4b5a6978012345678901234abcdef01";
const KEY: ApprovalKey = { project: "proj-231", epic: "epic-231", task: "231-example.md", stop: "commit" };
const MANAGER_ON = { version: 3, manager_approval: true } as unknown as Parameters<typeof managerApprovalApplies>[0];

let tmp: string;
let root: string;
let keys: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-231m-")));
  root = path.join(tmp, "approvals");
  keys = path.join(tmp, "keys");
  fs.mkdirSync(root, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Every file under `dir`, relative to it, sorted. */
function filesUnder(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const next = path.join(rel, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(dir, next));
    else out.push(next);
  }
  return out.sort();
}

const HOST = {
  containerWorker: false,
  managerApproval: true,
  approvalsInManager: true,
  manager: "mgr",
  managerLive: true,
};
const CONTAINER = {
  containerWorker: true,
  managerApproval: true,
  approvalsInManager: false,
  manager: "mgr",
  managerLive: null,
};

describe("a host worker never accepts an unsigned manager record (231)", () => {
  it("a host worker's route is never manager-judges, whatever its settings", () => {
    for (const managerApproval of [true, false])
      for (const approvalsInManager of [true, false])
        for (const manager of ["mgr", null])
          for (const managerLive of [true, false, null])
            for (const unreachable of [true, false])
              for (const userFallback of [true, false]) {
                const route = approvalRoute({
                  containerWorker: false,
                  managerApproval,
                  approvalsInManager,
                  manager,
                  managerLive,
                  unreachable,
                  userFallback,
                });
                expect(route).not.toBe("manager-judges");
              }
  });

  it("the containerized route does reach manager-judges with the same settings (the control)", () => {
    expect(approvalRoute(CONTAINER)).toBe("manager-judges");
  });

  it("manager approval applies to a host worker in no case: the gate flag and the config reader agree", () => {
    expect(gateManagerApproval({ containerWorker: false, recorded: true, live: true })).toBe(false);
    expect(gateManagerApproval({ containerWorker: false, recorded: null, live: true })).toBe(false);
    expect(managerApprovalApplies(MANAGER_ON, false)).toBe(false);
    expect(managerApprovalApplies(MANAGER_ON, true)).toBe(true);
  });

  it("a host worker refuses an unsigned manager record the gate would otherwise accept", () => {
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "manager" });
    const record = readApproval(root, KEY);
    expect(record?.source).toBe("manager");
    expect(record?.signature).toBeUndefined();

    const route = approvalRoute(HOST);
    const check = findApproval(root, KEY, COMMIT, { userOnly: route !== "manager-judges" });
    expect(check).toMatchObject({ ok: false, code: "missing" });
  });

  it("a containerized worker accepts that same unsigned manager record (the contrast)", () => {
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "manager" });
    const route = approvalRoute(CONTAINER);
    const check = findApproval(root, KEY, COMMIT, { userOnly: route !== "manager-judges" });
    expect(check.ok).toBe(true);
  });

  it("a host worker refuses a manager record that carries a signature field anyway", () => {
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "manager" });
    const file = approvalFile(root, KEY);
    const forged = { ...JSON.parse(fs.readFileSync(file, "utf8")), signature: "AAAA" };
    fs.writeFileSync(file, JSON.stringify(forged));
    expect(findApproval(root, KEY, COMMIT, { userOnly: true })).toMatchObject({ ok: false, code: "missing" });
  });

  it("an unsigned user record is refused as unsigned by a host worker and a containerized one", () => {
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "user" });
    expect(findApproval(root, KEY, COMMIT, { userOnly: true })).toMatchObject({ ok: false, code: "unsigned" });
    expect(findApproval(root, KEY, COMMIT, { userOnly: false })).toMatchObject({ ok: false, code: "unsigned" });
  });

  it("a user record signed by this machine's recording key is accepted by a host worker", () => {
    const key = ensureSigningKey(keys, root);
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "user", signWith: key });
    expect(findApproval(root, KEY, COMMIT, { userOnly: true }).ok).toBe(true);
  });

  it("a user record signed with some other key is refused", () => {
    ensureSigningKey(keys, root);
    const other = crypto.generateKeyPairSync("ed25519").privateKey;
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "user", signWith: other });
    expect(findApproval(root, KEY, COMMIT, { userOnly: true })).toMatchObject({ ok: false, code: "unsigned" });
  });
});

describe("approve and escalate write nothing else a worker can reach (231)", () => {
  it("approveStop writes only the approval record for the stop", () => {
    const result = approveStop(root, {
      ...KEY,
      commit: COMMIT,
      decision: "approved",
      facts: { suite: "green" },
    });
    expect(result.ok).toBe(true);
    const folder = path.relative(root, approvalRecordsFolder(root, KEY));
    expect(filesUnder(root)).toEqual([
      path.relative(root, approvalFile(root, KEY)),
      path.join(folder, `000000000001-${COMMIT}.json`),
    ]);
  });

  it("approveStop's record is unsigned, the manager's kind of record", () => {
    approveStop(root, { ...KEY, commit: COMMIT, decision: "approved", facts: { suite: "green" } });
    const record = readApproval(root, KEY);
    expect(record?.source).toBe("manager");
    expect(record?.signature).toBeUndefined();
  });

  it("escalateStop writes only the pending escalation and drops a stale record it answers", () => {
    writeApproval(root, { ...KEY, commit: COMMIT, decision: "approved", source: "manager" });
    const [reason] = classifyEscalation({ suite: "red" });
    expect(reason).toBeDefined();

    const result = escalateStop(root, { ...KEY, commit: COMMIT, reason });
    expect(result.ok).toBe(true);
    expect(readApproval(root, KEY)).toBeNull();
    // The legacy escalation, its numbered file, and the tombstone that drops the approval for a stale view.
    const escalations = path.relative(root, escalationRecordsFolder(root, KEY));
    expect(filesUnder(root)).toEqual(
      [
        `${escalations}.json`,
        path.join(escalations, `000000000001-${COMMIT}.json`),
        path.join(path.relative(root, approvalRecordsFolder(root, KEY)), "000000000002-tombstone"),
      ].sort()
    );
  });

  it("neither command writes an epic state file, even when the approvals folder sits in a project", () => {
    const projectLike = path.join(tmp, "repo", ".claude", "epics", "epic-231");
    fs.mkdirSync(projectLike, { recursive: true });
    fs.writeFileSync(path.join(projectLike, "state.json"), "{}");
    const before = fs.readFileSync(path.join(projectLike, "state.json"), "utf8");

    approveStop(root, { ...KEY, commit: COMMIT, decision: "approved", facts: { suite: "green" } });
    escalateStop(root, { ...KEY, stop: "merge", commit: COMMIT, reason: classifyEscalation({ suite: "red" })[0] });

    expect(fs.readFileSync(path.join(projectLike, "state.json"), "utf8")).toBe(before);
    expect(filesUnder(tmp, "repo")).toEqual(["repo/.claude/epics/epic-231/state.json"]);
  });
});
