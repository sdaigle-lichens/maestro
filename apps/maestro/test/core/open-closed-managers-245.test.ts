// `245` through the REAL installed commands: maestro-epic.cjs (create, set-manager, note --needs-reply,
// show, reports, watch, open-policy, open-manager, open-always) spawned against a temp project exactly as a
// session would run them, plus the real config readers and writers in src/core/config.ts. Same harness
// rules as epics-cli.test.ts: HOME pinned, CLAUDE_CODE_SESSION_ID always set or deleted, never inherited.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import {
  writeConfig,
  readConfig,
  mergeSlice,
  resolveOpenClosedManagers,
  resolveOpenClosedManagersAlways,
  resolveOpenClosedManagerPolicy,
  addOpenClosedManagerAlways,
} from "../../src/core/config.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-245-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// One real install per file, copied into each test (the same shape as epics-cli.test.ts).
let templateDir = "";
let template = "";
beforeAll(async () => {
  templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-245-template-"));
  const root = path.join(templateDir, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(templateDir, "report-defaults.sqlite"),
    path.join(templateDir, "project-tags.sqlite"),
    path.join(templateDir, "handoff-defaults.sqlite")
  );
  template = root;
});
afterAll(() => {
  fs.rmSync(templateDir, { recursive: true, force: true });
});

async function installed(): Promise<string> {
  const root = path.join(tmp, "p");
  fs.cpSync(template, root, { recursive: true });
  return root;
}

function env(root: string, sessionId: string | null): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp };
  delete e.MAESTRO_WORKER_RUNTIME;
  if (sessionId === null) delete e.CLAUDE_CODE_SESSION_ID;
  else e.CLAUDE_CODE_SESSION_ID = sessionId;
  return e;
}

/** Run maestro-epic.cjs as the session `session` (SESSION_A by default; null = no session id at all). */
function epicAs(root: string, args: string[], session: string | null = SESSION_A, input = "") {
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), ...args], {
    encoding: "utf8",
    env: env(root, session),
    input,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}
const epic = (root: string, args: string[], input?: string) => epicAs(root, args, SESSION_A, input);

const stateOf = (root: string, slug: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", slug, "state.json"), "utf8"));
const configOf = (root: string) => JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"));

/** A session that records `name` as its session name, with a fresh log: a LIVE session of that name. */
function liveManager(root: string, sid: string, name: string) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: "manager" }));
  fs.writeFileSync(path.join(p.dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}

function bodyFile(root: string, text: string): string {
  const f = path.join(root, `body-${Math.random().toString(36).slice(2)}.md`);
  fs.writeFileSync(f, text);
  return f;
}

/** The inbox note file a note to `slug` from `from` was written to. */
function noteFileIn(root: string, slug: string): string {
  const dir = path.join(root, ".claude", "epics", slug, "inbox");
  const files = fs.readdirSync(dir).filter((f) => f.startsWith("n"));
  expect(files).toHaveLength(1);
  return path.join(dir, files[0]);
}

function setupTwoEpics(root: string) {
  epicAs(root, ["create", "billing", "--goal", "billing"], SESSION_A);
  epicAs(root, ["create", "search", "--goal", "search", "--manager", "search-boss"], SESSION_B);
}

describe("note --needs-reply (245)", () => {
  it("records the flag in the note file header and in its log entry, and the reply hint names open-policy", async () => {
    const root = await installed();
    setupTwoEpics(root);
    const r = epic(root, [
      "note",
      "search",
      "--from-epic",
      "billing",
      "--needs-reply",
      "--file",
      bodyFile(root, "ok?\n"),
    ]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("(needs a reply)");
    expect(r.stdout).toContain("open-policy search");
    const file = noteFileIn(root, "search");
    expect(fs.readFileSync(file, "utf8")).toContain("- Needs reply: yes");
    expect(stateOf(root, "search").log).toEqual([
      expect.objectContaining({ kind: "note", id: "n001", needs_reply: true }),
    ]);
  });

  it("show and reports mark the note NEEDS REPLY, and watch names it as needing a reply", async () => {
    const root = await installed();
    setupTwoEpics(root);
    epic(root, [
      "note",
      "search",
      "--from-epic",
      "billing",
      "--needs-reply",
      "--subject",
      "schema",
      "--file",
      bodyFile(root, "ok?\n"),
    ]);

    const shown = epicAs(root, ["show", "search"], SESSION_B);
    expect(shown.stdout).toMatch(/NEEDS REPLY/);
    const reports = epicAs(root, ["reports", "search"], SESSION_B);
    expect(reports.stdout).toMatch(/NEEDS REPLY/);

    const w = epicAs(root, ["watch", "search", "--for", "0.3", "--interval", "0.1"], SESSION_B);
    expect(w.code).toBe(0);
    const line = w.stdout.split("\n").find((l) => l.includes("note n001"));
    expect(line).toBeDefined();
    expect(line).toContain("(NEEDS A REPLY)");
    expect(line).toContain("note, needs a reply");
  });

  it("an unflagged note is written, logged and listed exactly as before: no reply marker anywhere", async () => {
    const root = await installed();
    setupTwoEpics(root);
    const r = epic(root, [
      "note",
      "search",
      "--from-epic",
      "billing",
      "--subject",
      "plain",
      "--file",
      bodyFile(root, "fyi\n"),
    ]);
    expect(r.code).toBe(0);
    expect(r.stdout).not.toContain("needs a reply");
    expect(r.stdout).not.toContain("open-policy");

    const file = noteFileIn(root, "search");
    expect(fs.readFileSync(file, "utf8")).not.toContain("Needs reply");
    const [entry] = stateOf(root, "search").log;
    expect(entry).toMatchObject({ kind: "note", id: "n001" });
    expect(entry).not.toHaveProperty("needs_reply");

    const shown = epicAs(root, ["show", "search"], SESSION_B);
    expect(shown.stdout).not.toMatch(/NEEDS REPLY/);
    const reports = epicAs(root, ["reports", "search"], SESSION_B);
    expect(reports.stdout).not.toMatch(/NEEDS REPLY/);
    const w = epicAs(root, ["watch", "search", "--for", "0.3", "--interval", "0.1"], SESSION_B);
    const line = w.stdout.split("\n").find((l) => l.includes("note n001"));
    expect(line).toBeDefined();
    expect(line).not.toContain("NEEDS A REPLY");
    expect(line).not.toContain("needs a reply");
  });
});

describe("open_closed_managers config (245)", () => {
  it("reads the mode as ask when absent, null or not v3, and an unknown mode as ask", () => {
    expect(resolveOpenClosedManagers(null)).toBe("ask");
    expect(resolveOpenClosedManagers({ version: 3 } as never)).toBe("ask");
    expect(resolveOpenClosedManagers({ version: 3, open_closed_managers: "bogus" } as never)).toBe("ask");
    expect(resolveOpenClosedManagers({ version: 3, open_closed_managers: 7 } as never)).toBe("ask");
    expect(resolveOpenClosedManagers({ version: 3, open_closed_managers: " Auto " } as never)).toBe("auto");
    expect(resolveOpenClosedManagers({ version: 3, open_closed_managers: "never" } as never)).toBe("never");
  });

  it("reads the always-list as empty by default and de-duplicates and trims its slugs", () => {
    expect(resolveOpenClosedManagersAlways(null)).toEqual([]);
    expect(resolveOpenClosedManagersAlways({ version: 3 } as never)).toEqual([]);
    expect(
      resolveOpenClosedManagersAlways({ version: 3, open_closed_managers_always: [" a ", "a", "", 4, "b"] } as never)
    ).toEqual(["a", "b"]);
  });

  it("maps mode and list to the policy the sender acts on (never wins over the list)", () => {
    const cfg = (extra: object) => ({ version: 3, ...extra }) as never;
    expect(resolveOpenClosedManagerPolicy(cfg({}), "e1")).toBe("ask");
    expect(resolveOpenClosedManagerPolicy(cfg({ open_closed_managers: "auto" }), "e1")).toBe("open");
    expect(resolveOpenClosedManagerPolicy(cfg({ open_closed_managers_always: ["e1"] }), "e1")).toBe("open");
    expect(resolveOpenClosedManagerPolicy(cfg({ open_closed_managers_always: ["e1"] }), "e2")).toBe("ask");
    expect(
      resolveOpenClosedManagerPolicy(cfg({ open_closed_managers: "never", open_closed_managers_always: ["e1"] }), "e1")
    ).toBe("never");
  });

  it("saving the slice writes only the two keys and leaves every other key of maestro.json as it was", async () => {
    const root = await installed();
    const before = configOf(root);
    const cfg = readConfig(root)!;
    const next = mergeSlice(cfg, {
      sliceType: "open-closed-managers",
      slice: { open_closed_managers: "auto", open_closed_managers_always: ["billing", "search"] },
    });
    writeConfig(root, next);
    const after = configOf(root);
    expect(after.open_closed_managers).toBe("auto");
    expect(after.open_closed_managers_always).toEqual(["billing", "search"]);
    const strip = (c: Record<string, unknown>) => {
      const { open_closed_managers: _m, open_closed_managers_always: _l, ...rest } = c;
      return rest;
    };
    expect(strip(after)).toEqual(strip(before));
  });

  it("saving ask and an empty list removes the two keys, and an unknown mode saves as ask", async () => {
    const root = await installed();
    writeConfig(
      root,
      mergeSlice(readConfig(root)!, {
        sliceType: "open-closed-managers",
        slice: { open_closed_managers: "never", open_closed_managers_always: ["x"] },
      })
    );
    expect(configOf(root)).toMatchObject({ open_closed_managers: "never", open_closed_managers_always: ["x"] });

    writeConfig(
      root,
      mergeSlice(readConfig(root)!, {
        sliceType: "open-closed-managers",
        slice: { open_closed_managers: "ask", open_closed_managers_always: [] },
      })
    );
    expect(configOf(root)).not.toHaveProperty("open_closed_managers");
    expect(configOf(root)).not.toHaveProperty("open_closed_managers_always");

    const unknown = mergeSlice(readConfig(root)!, {
      sliceType: "open-closed-managers",
      slice: { open_closed_managers: "sometimes" as never, open_closed_managers_always: [] },
    });
    expect(unknown).not.toHaveProperty("open_closed_managers");
  });

  it("open-policy reads the project's mode and list through the CLI", async () => {
    const root = await installed();
    setupTwoEpics(root);
    expect(epic(root, ["open-policy", "search"]).stdout).toContain("ask: ask the user");
    writeConfig(
      root,
      mergeSlice(readConfig(root)!, {
        sliceType: "open-closed-managers",
        slice: { open_closed_managers: "auto", open_closed_managers_always: [] },
      })
    );
    expect(epic(root, ["open-policy", "search"]).stdout).toContain("open: open the manager without asking");
    writeConfig(
      root,
      mergeSlice(readConfig(root)!, {
        sliceType: "open-closed-managers",
        slice: { open_closed_managers: "never", open_closed_managers_always: ["search"] },
      })
    );
    expect(epic(root, ["open-policy", "search"]).stdout).toContain("never: do nothing");
    expect(epic(root, ["open-policy", "ghost"]).code).toBe(1);
  });
});

describe("the session id of the manager (245)", () => {
  it("create records the creating session's id beside the manager name, and show prints it", async () => {
    const root = await installed();
    expect(epicAs(root, ["create", "billing", "--manager", "boss"], SESSION_A).code).toBe(0);
    expect(stateOf(root, "billing").manager).toMatchObject({ name: "boss", session_id: SESSION_A });
    const shown = epicAs(root, ["show", "billing"], SESSION_A);
    expect(shown.stdout).toContain("manager:   boss");
    expect(shown.stdout).toContain(`manager session: ${SESSION_A}`);
    expect(JSON.parse(epicAs(root, ["show", "billing", "--json"], SESSION_A).stdout).managerSessionId).toBe(SESSION_A);
  });

  it("set-manager records the calling session's id, and a rename from the same id keeps it", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], null);
    expect(stateOf(root, "billing").manager).not.toHaveProperty("session_id");

    expect(epicAs(root, ["set-manager", "billing", "boss-2"], SESSION_A).code).toBe(0);
    expect(stateOf(root, "billing").manager).toMatchObject({ name: "boss-2", session_id: SESSION_A });

    // A rename run with no session id (a plain terminal) keeps the id already recorded.
    expect(epicAs(root, ["set-manager", "billing", "boss-3"], null).code).toBe(0);
    expect(stateOf(root, "billing").manager).toMatchObject({ name: "boss-3", session_id: SESSION_A });

    // A different calling session replaces it.
    expect(epicAs(root, ["set-manager", "billing", "boss-4"], SESSION_B).code).toBe(0);
    expect(stateOf(root, "billing").manager).toMatchObject({ name: "boss-4", session_id: SESSION_B });
  });

  it("show prints no session line when none is recorded", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], null);
    const shown = epicAs(root, ["show", "billing"], null);
    expect(shown.stdout).not.toContain("manager session:");
    expect(JSON.parse(epicAs(root, ["show", "billing", "--json"], null).stdout).managerSessionId).toBeNull();
  });
});

describe("open-manager (245)", () => {
  it("refuses a manager that is live: it never starts a second session of the same manager", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], SESSION_A);
    liveManager(root, SESSION_B, "boss");
    const r = epic(root, ["open-manager", "billing"]);
    expect(r.code).toBe(1);
    expect(r.stdout + r.stderr).toContain("is live");
    expect(r.stdout).not.toContain("claude --resume");
  });

  it("resumes by the recorded session id when the manager is not live", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], SESSION_A);
    const r = epic(root, ["open-manager", "billing", "--json"]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ mode: "resume", sessionId: SESSION_A, manager: "boss" });
    expect(JSON.parse(r.stdout).command).toBe(`claude --resume '${SESSION_A}' --autocompact 140k`);
    expect(JSON.parse(r.stdout).launchFrom).toBe(root);
  });

  it("starts a fresh /maestro-manager session under the recorded name when no session id is recorded", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], null);
    const r = epic(root, ["open-manager", "billing", "--json"]);
    expect(r.code).toBe(0);
    const plan = JSON.parse(r.stdout);
    expect(plan).toMatchObject({ mode: "fresh", sessionId: null, manager: "boss", label: "boss" });
    expect(plan.command).toContain("/maestro-manager billing");
    expect(plan.command).toContain("-n 'boss'");
  });

  it("with no herdr the command is printed for the user, with the directory to run it from", async () => {
    const root = await installed();
    epicAs(root, ["create", "billing", "--manager", "boss"], SESSION_A);
    const r = epic(root, ["open-manager", "billing"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`command:     claude --resume '${SESSION_A}'`);
    expect(r.stdout).toContain(`launch from: ${root}`);
    expect(r.stdout).toContain(`by resuming its recorded session ${SESSION_A}`);
    expect(r.stdout).toContain("Without herdr, print the command for the user to run");
  });

  it("refuses an unknown epic", async () => {
    const root = await installed();
    expect(epic(root, ["open-manager", "ghost"]).code).toBe(1);
  });
});

describe("open-always (245)", () => {
  it("adds the slug to open_closed_managers_always, writes nothing else, and is idempotent", async () => {
    const root = await installed();
    setupTwoEpics(root);
    const before = configOf(root);

    const first = epic(root, ["open-always", "search"]);
    expect(first.code).toBe(0);
    expect(first.stdout).toContain("added to open_closed_managers_always");
    const after = configOf(root);
    expect(after.open_closed_managers_always).toEqual(["search"]);
    const strip = (c: Record<string, unknown>) => {
      const { open_closed_managers_always: _l, ...rest } = c;
      return rest;
    };
    expect(strip(after)).toEqual(strip(before));

    const second = epic(root, ["open-always", "search"]);
    expect(second.code).toBe(0);
    expect(second.stdout).toContain("already in open_closed_managers_always");
    expect(configOf(root).open_closed_managers_always).toEqual(["search"]);
    expect(epic(root, ["open-policy", "search"]).stdout).toContain("open: open the manager");
  });

  it("refuses an unknown epic and writes nothing", async () => {
    const root = await installed();
    const before = fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8");
    expect(epic(root, ["open-always", "ghost"]).code).toBe(1);
    expect(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8")).toBe(before);
  });

  it("the library writer is idempotent on its own too", async () => {
    const root = await installed();
    setupTwoEpics(root);
    expect(addOpenClosedManagerAlways(root, "billing")).toBe(true);
    expect(addOpenClosedManagerAlways(root, "billing")).toBe(false);
    expect(readConfig(root)!.open_closed_managers_always).toEqual(["billing"]);
  });
});
