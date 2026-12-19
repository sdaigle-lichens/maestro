// `355` through the REAL installed launcher and epic CLI: `maestro-worker-runtime.cjs image --check`, the
// `ready` image line, and `prune` updating the image record. A docker stub first on PATH answers from a JSON
// fixture and records each call; nothing real runs. The check must never reach it. HOME is a temp folder,
// CLAUDE_CODE_SESSION_ID is never passed, and the child environment is built explicitly.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { projectLabelFor } from "../../src/core/worker-runtime.js";
import { imageRecordPath } from "../../src/core/worker-image-record.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const EPIC = ".claude/scripts/maestro-epic.cjs";
const STATUS = ".claude/scripts/maestro-task-status.cjs";
const SPAWN = "[spawn]";

// The docker stub: a node script, so its logic is plain. It records each call, answers image ls, the prune's
// inspect (the id|size|config line), ps and rm from the fixture, and answers "image inspect <tag>" by
// EXISTING_TAG. Nothing here touches a daemon.
const DOCKER_STUB = [
  'const fs = require("fs");',
  "const args = process.argv.slice(2);",
  'fs.appendFileSync(process.env.DOCKER_LOG, "CALL\\n" + args.map((a) => a + "\\n").join(""));',
  'const fx = fs.existsSync(process.env.DOCKER_FIXTURE) ? JSON.parse(fs.readFileSync(process.env.DOCKER_FIXTURE, "utf8")) : { images: [], containers: [], rmFail: [] };',
  "const [cmd, sub] = args;",
  "const out = (s) => process.stdout.write(s);",
  'if (cmd === "--version") process.exit(0);',
  'if (cmd === "image" && sub === "ls") { out(fx.images.map((i) => i.ref + "\\n").join("")); process.exit(0); }',
  'if (cmd === "image" && sub === "inspect") {',
  "  const ref = args[args.length - 1];",
  '  if (args.includes("--format")) {',
  "    const im = fx.images.find((i) => i.ref === ref);",
  "    if (!im) process.exit(1);",
  '    const cfg = im.label ? { Cmd: ["node"], Labels: { "maestro.worker.project": im.label } } : { Cmd: ["node"] };',
  '    out(im.id + "|" + im.size + "|" + JSON.stringify(cfg) + "\\n");',
  "    process.exit(0);",
  "  }",
  "  process.exit(ref === process.env.EXISTING_TAG ? 0 : 1);",
  "}",
  'if (cmd === "ps") { out(fx.containers.map((c) => c.name + "|" + c.image + "|" + c.state + "\\n").join("")); process.exit(0); }',
  'if (cmd === "rm" || (cmd === "image" && sub === "rm")) {',
  '  const target = cmd === "rm" ? args[1] : args[2];',
  '  if (fx.rmFail.includes(target)) { process.stderr.write("conflict: cannot remove " + target + "\\n"); process.exit(1); }',
  "  fx.images = fx.images.filter((i) => i.ref !== target);",
  "  fs.writeFileSync(process.env.DOCKER_FIXTURE, JSON.stringify(fx));",
  "  process.exit(0);",
  "}",
  "process.exit(0);",
].join("\n");

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;
let fixture: string;

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-355-img-"));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  fixture = path.join(tmp, "docker-fixture.json");
  fs.writeFileSync(path.join(bin, "claude"), '#!/bin/sh\necho "2.1.322 (Claude Code)"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "docker-stub.cjs"), DOCKER_STUB);
  fs.writeFileSync(
    path.join(bin, "docker"),
    '#!/bin/sh\nexec node "' + path.join(bin, "docker-stub.cjs") + '" "$@"\n',
    { mode: 0o755 }
  );
  root = await project();
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** An installed project with epic e1 holding 001-a.md (ready), docker runtime, and no commits (none are needed). */
async function project(): Promise<string> {
  const dest = path.join(tmp, "p");
  return fromTemplate("installed-355-image", dest, async (r) => {
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: r });
    execFileSync("git", ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"], { cwd: r });
    writeConfig(r, {
      ...defaultish,
      worker_runtime: "docker",
      start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
      end_skills: { maestro: [], maestro_manager: ["sweep"] },
    } as typeof defaultish);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
    const td = path.join(r, ".claude", "maestro-tasks");
    fs.mkdirSync(td, { recursive: true });
    fs.writeFileSync(path.join(td, "001-a.md"), "# a\n\n## Blocked by\n\nNone\n");
    fs.writeFileSync(path.join(td, "002-b.md"), "# b\n\n## Blocked by\n\nNone\n");
    expect(script(r, STATUS, ["sync"]).code).toBe(0);
    expect(script(r, EPIC, ["create", "e1", "--manager", "boss"]).code).toBe(0);
    expect(script(r, EPIC, ["link", "e1", "001-a.md"]).code).toBe(0);
  }).then(() => dest);
}

/** Runs a plugin script in the project with a pinned environment; `extra` adds to it. */
function script(r: string, name: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(r, name), ...args], {
    encoding: "utf8",
    cwd: r,
    env: env(r, extra),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

function env(r: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: r,
    DOCKER_LOG: dockerLog,
    DOCKER_FIXTURE: fixture,
    ...extra,
  };
}

const launcher = (args: string[], extra: Record<string, string> = {}) => script(root, LAUNCHER, args, extra);
const ready = (extra: Record<string, string> = {}) => script(root, EPIC, ["ready", "e1"], extra);
const readyJson = (extra: Record<string, string> = {}) =>
  JSON.parse(script(root, EPIC, ["ready", "e1", "--json"], extra).stdout) as {
    imageCheck?: { state: string; lines: string[] };
  };

function tagNow(): string {
  return launcher(["image", "--print-tag"]).stdout.trim();
}

/** Builds the image (the stub reports it present), which writes the record. Returns the tag. */
function build(): string {
  const tag = tagNow();
  const r = launcher(["image"], { EXISTING_TAG: tag });
  expect(r.code, r.stderr).toBe(0);
  expect(r.stdout).toContain("up to date");
  return tag;
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), "tok-TEST-ONLY-355-do-not-use\n", { mode: 0o600 });
}

function recordFile(): string {
  return imageRecordPath(home, root);
}

function readRecord(): { tag: string; inputs: Record<string, unknown>; at: string } {
  return JSON.parse(fs.readFileSync(recordFile(), "utf8"));
}

function writeRecord(record: object): void {
  fs.writeFileSync(recordFile(), JSON.stringify(record));
}

function dockerCalls(): string {
  return fs.existsSync(dockerLog) ? fs.readFileSync(dockerLog, "utf8") : "";
}

describe("the image check computes the launch's tag (355)", () => {
  it("the check's tag equals the tag run computes for the same inputs", () => {
    const tag = build();
    const check = launcher(["image", "--check", "--json"]);
    expect(check.code).toBe(0);
    const json = JSON.parse(check.stdout) as { state: string; tag: string };
    expect(json.state).toBe("current");
    expect(json.tag).toBe(tag);
    expect(tagNow()).toBe(tag);
  });

  it("a stale record's check names the same tag a launch would need", () => {
    const tag = build();
    const rec = readRecord();
    writeRecord({ ...rec, tag: "maestro-worker:old-355" });
    const check = launcher(["image", "--check", "--json"]);
    const json = JSON.parse(check.stdout) as { state: string; tag: string };
    expect(json.state).toBe("stale");
    expect(json.tag).toBe(tag);
    // run refuses without an image; its refusal names the tag the check computed.
    writeToken();
    const run = launcher(["run", "--name", "e1-001", ".claude/maestro-tasks/001-a.md"]);
    expect(run.code).not.toBe(0);
    expect(run.stderr).toContain(tag);
  });
});

describe("ready prints the image state before the launch lines (355)", () => {
  it("with no record it prints one unknown line, exits 0, and never says the image is current", () => {
    const r = ready();
    expect(r.code).toBe(0);
    const lines = r.stdout.split("\n");
    const image = lines.filter((l) => l.includes("worker image:"));
    expect(image).toHaveLength(1);
    expect(image[0]).toContain("state unknown");
    expect(image[0]).not.toContain("current");
    expect(lines.findIndex((l) => l.includes("worker image:"))).toBeLessThan(
      lines.findIndex((l) => l.includes("launch from"))
    );
  });

  it("with the user settings hidden the check prints the unknown line and exits normally", () => {
    build();
    // SANDBOX_RUNTIME=1 makes a missing ~/.claude/settings.json count as hidden (test/helpers/env.ts).
    const check = launcher(["image", "--check"], { SANDBOX_RUNTIME: "1" });
    expect(check.code).toBe(0);
    expect(check.stdout).toContain("state unknown");
    expect(check.stdout).toContain("hides");
    const r = ready({ SANDBOX_RUNTIME: "1" });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("state unknown");
  });

  it("a current record prints nothing about the image", () => {
    build();
    const r = ready();
    expect(r.code).toBe(0);
    expect(r.stdout).not.toContain("worker image:");
    expect(r.stdout).toContain("launch from");
  });

  it("after a tag change it prints the build step exactly as excluded worker-image prints it, and the changed inputs, before the launch lines", () => {
    build();
    const rec = readRecord();
    const key = Object.keys(rec.inputs).find((k) => typeof rec.inputs[k] === "string");
    expect(key, "the record carries a string input to change").toBeTruthy();
    writeRecord({ ...rec, tag: "maestro-worker:old-355", inputs: { ...rec.inputs, [key as string]: "changed-355" } });
    const excluded = script(root, STATUS, ["excluded", "worker-image"]).stdout.trim();
    expect(excluded).toMatch(/^! node .*image$/);
    const r = ready();
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`    ${excluded}`);
    expect(r.stdout).toContain("inputs that changed since then");
    expect(r.stdout).toContain(key as string);
    const lines = r.stdout.split("\n");
    const stepAt = lines.findIndex((l) => l.trim() === excluded);
    expect(stepAt).toBeGreaterThan(-1);
    expect(stepAt).toBeLessThan(lines.findIndex((l) => l.includes("launch from")));
  });

  it("ready's JSON carries the same image check", () => {
    build();
    writeRecord({ ...readRecord(), tag: "maestro-worker:old-355" });
    const v = readyJson();
    expect(v.imageCheck?.state).toBe("stale");
  });

  it("worker_runtime host: no check runs and the output has no image line, even with a stale record", () => {
    build();
    writeRecord({ ...readRecord(), tag: "maestro-worker:old-355" });
    const cfgPath = path.join(root, ".claude", "maestro.json");
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    fs.writeFileSync(cfgPath, JSON.stringify({ ...cfg, worker_runtime: "host" }, null, 2));
    const r = ready();
    expect(r.stdout).not.toContain("worker image:");
    expect(r.stdout).toContain("claude -n 'e1-001'");
    expect(readyJson().imageCheck).toBeUndefined();
  });

  it("no [spawn] line: no check, no image line, even with a stale record", () => {
    build();
    writeRecord({ ...readRecord(), tag: "maestro-worker:old-355" });
    // An epic with no ready task: link nothing new and point the only task at a finished one.
    expect(script(root, EPIC, ["create", "e2", "--manager", "boss"]).code).toBe(0);
    const r = script(root, EPIC, ["ready", "e2"]);
    expect(r.code).toBe(0);
    expect(r.stdout).not.toContain("worker image:");
    expect(r.stdout).not.toContain(SPAWN);
  });

  it("ready and the check never call docker", () => {
    build();
    writeRecord({ ...readRecord(), tag: "maestro-worker:old-355" });
    fs.rmSync(dockerLog, { force: true });
    ready();
    readyJson();
    launcher(["image", "--check"]);
    launcher(["image", "--check", "--json"], { SANDBOX_RUNTIME: "1" });
    expect(dockerCalls()).toBe("");
  });
});

describe("prune updates or removes the image record (355)", () => {
  const OLD = "maestro-worker-p:0ld00000";

  /** The fixture: the project's current image (`current`) and, when given, an older image of the same project. */
  function fixtureWith(images: string[], rmFail: string[] = []) {
    fs.writeFileSync(
      fixture,
      JSON.stringify({
        images: images.map((ref) => ({ ref, id: "sha256:" + ref.length, size: 1000, label: projectLabelFor(root) })),
        containers: [],
        rmFail,
      })
    );
  }

  /** A record that names the older image, as a build left behind before the current one. */
  function recordOld(): void {
    writeRecord({ ...readRecord(), tag: OLD });
  }

  it("a real prune removes the record when the image it names was removed", () => {
    const current = build();
    recordOld();
    fixtureWith([OLD, current]);
    const r = launcher(["prune"]);
    expect(r.code, r.stderr).toBe(0);
    expect(dockerCalls()).toContain(OLD);
    expect(fs.existsSync(recordFile())).toBe(false);
  });

  it("a dry-run prune leaves the record alone", () => {
    const current = build();
    recordOld();
    fixtureWith([OLD, current]);
    const r = launcher(["prune", "--dry-run"]);
    expect(r.code, r.stderr).toBe(0);
    expect(readRecord().tag).toBe(OLD);
  });

  it("a prune whose removal fails keeps the record", () => {
    const current = build();
    recordOld();
    fixtureWith([OLD, current], [OLD]);
    launcher(["prune"]);
    expect(fs.existsSync(recordFile())).toBe(true);
    expect(readRecord().tag).toBe(OLD);
  });

  it("a prune that removes only an older image keeps the record of the current one", () => {
    const current = build();
    fixtureWith([OLD]);
    launcher(["prune"]);
    expect(fs.existsSync(recordFile())).toBe(true);
    expect(readRecord().tag).toBe(current);
  });
});

describe("the check is not a sandbox-exempt form (355)", () => {
  it("the pinned build form (--project <root> image) refuses an extra argument such as --check", () => {
    build();
    const pinned = launcher(["--project", root, "image", "--check"]);
    expect(pinned.code).not.toBe(0);
    expect(pinned.stdout).not.toContain("state");
  });
});
