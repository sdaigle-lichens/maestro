// `339` through the PINNED forms (`maestro-worker-runtime.cjs --project <main> image|prune`, the protected copy
// the sandbox exclusion runs): the image build reads only what is committed on the default branch and refuses a
// working-tree difference by name; the build refuses to run from a task worktree; the prune removes only this project's
// labelled, stopped worker containers and superseded images, never an image a running container uses. Docker is a
// stub on PATH (`/tmp`-free folder, outside every writable root); nothing real is removed. HOME, TMPDIR and the
// session variables are pinned per spawn (pinnedEnv). Real git repositories throughout.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { committedImageInputs } from "../../src/core/worker-image-inputs.js";
import { projectLabelFor } from "../../src/core/worker-runtime.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { skipInClaudeTemp } from "../helpers/sandbox-skip.js";

// 420: skipped only where it breaks, with this reason (.claude/rules/sandbox-skipped-tests.md).
const CLAUDE_TEMP = skipInClaudeTemp(
  "the pinned run counts it as session-writable and refuses the checkout and the tools these fixtures put there"
);

const RUNTIME = path.join(PLUGIN_ROOT, "scripts", "maestro-worker-runtime.cjs");
const uid = process.getuid?.() ?? 0;

let tmp: string;
let home: string;
let main: string; // the main checkout (its parent is a writable root, so it sits one level down)
let sysbin: string; // stubs for docker and claude: outside every writable root
let wbin: string; // a writable folder holding a planted tool
let dockerLog: string;
let fixturePath: string;

const DOCKER_STUB_LINES = [
  'const fs = require("fs");',
  "const args = process.argv.slice(2);",
  'fs.appendFileSync(process.env.DOCKER_LOG, "CALL\\n" + args.map((a) => a + "\\n").join(""));',
  'const fx = JSON.parse(fs.readFileSync(process.env.DOCKER_FIXTURE, "utf8"));',
  "const cmd = args[0];",
  "const sub = args[1];",
  "const out = (s) => process.stdout.write(s);",
  'if (cmd === "--version") process.exit(0);',
  'if (cmd === "image" && sub === "ls") {',
  '  if (fx.imageLsFails) { process.stderr.write("Cannot connect to the Docker daemon\\n"); process.exit(1); }',
  '  out(fx.images.map((i) => i.ref + "\\n").join(""));',
  "  process.exit(0);",
  "}",
  'if (cmd === "image" && sub === "inspect") {',
  "  const im = fx.images.find((i) => i.ref === args[args.length - 1]);",
  "  if (!im || (fx.inspectFails || []).includes(im.ref)) process.exit(1);",
  "  if (fx.inspectGarbage && fx.inspectGarbage[im.ref] !== undefined) {",
  '    out(fx.inspectGarbage[im.ref] + "\\n");',
  "    process.exit(0);",
  "  }",
  // Like real docker: an image built without labels has NO Config.Labels map, so a template that
  // dereferences it directly (index, bare field) errors; only a tolerant one (json) prints "null".
  '  const tpl = args[args.indexOf("--format") + 1] || "";',
  '  const labels = im.label && im.label !== "<no value>" ? { "maestro.worker.project": im.label } : null;',
  "  let bad = false;",
  "  const text = tpl.replace(/\\{\\{([^}]*)\\}\\}/g, (m, e) => {",
  "    e = e.trim();",
  '    if (e === ".Id") return im.id;',
  '    if (e === ".Size") return String(im.size);',
  '    if (e === "json .Config") return JSON.stringify(labels ? { Cmd: ["node"], Labels: labels } : { Cmd: ["node"] });',
  // Real docker only tolerates a lone `{{json .Config.Labels}}`; beside other fields it errors on a missing map.
  '    if (e === "json .Config.Labels") {',
  '      if (!labels && tpl.trim() !== m) { bad = true; return ""; }',
  "      return JSON.stringify(labels);",
  "    }",
  '    if (/^index \\.Config\\.Labels /.test(e) || e === ".Config.Labels") {',
  '      if (!labels) { bad = true; return ""; }',
  '      return labels["maestro.worker.project"] || "";',
  "    }",
  "    bad = true;",
  '    return "";',
  "  });",
  "  if (bad) {",
  '    process.stderr.write("template parsing error: template: :1:33: executing \\"\\" at <.Config.Labels>: map has no entry for key \\"Labels\\"\\n");',
  "    process.exit(1);",
  "  }",
  '  out(text + "\\n");',
  "  process.exit(0);",
  "}",
  'if (cmd === "ps") {',
  '  if (fx.psFails) { process.stderr.write("Cannot connect to the Docker daemon\\n"); process.exit(1); }',
  '  out(fx.containers.map((c) => c.name + "|" + c.image + "|" + c.state + "\\n").join(""));',
  "  process.exit(0);",
  "}",
  'if (cmd === "rm" || (cmd === "image" && sub === "rm")) {',
  '  const target = cmd === "rm" ? args[1] : args[2];',
  "  if (fx.rmFail.includes(target)) {",
  '    process.stderr.write("Error response from daemon: conflict: cannot remove " + target + "\\n");',
  "    process.exit(1);",
  "  }",
  "  process.exit(0);",
  "}",
  "process.exit(0);",
];

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

function stub(dir: string, name: string, body: string): void {
  const p = path.join(dir, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

function env(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return pinnedEnv(home, {
    TMPDIR: path.join(tmp, "tmpdir"),
    PATH: `${sysbin}${path.delimiter}${process.env.PATH ?? ""}`,
    DOCKER_LOG: dockerLog,
    DOCKER_FIXTURE: fixturePath,
    ...extra,
  });
}

function pinned(cwd: string, args: string[], extra: NodeJS.ProcessEnv = {}) {
  const res = runScript([RUNTIME, "--project", main, ...args], { cwd, encoding: "utf8", env: env(extra) });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

/** The docker calls the stub recorded, each as its argument list. */
function dockerCalls(): string[][] {
  if (!fs.existsSync(dockerLog)) return [];
  return fs
    .readFileSync(dockerLog, "utf8")
    .split("CALL\n")
    .filter(Boolean)
    .map((c) => c.split("\n").filter((l) => l !== ""));
}

beforeEach(() => {
  fs.mkdirSync(`/tmp/claude-${uid}`, { recursive: true });
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "t339-pin-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(tmp, "tmpdir"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "proj", "repo");
  fs.mkdirSync(main, { recursive: true });
  git(main, "init", "-q", "-b", "main");
  fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(main, ".claude", "maestro.json"), JSON.stringify({ worker_image: { apt: ["jq"] } }));
  fs.writeFileSync(path.join(main, "a.txt"), "a\n");
  git(main, "add", "-A");
  git(main, "commit", "-q", "-m", "first");
  sysbin = fs.realpathSync(fs.mkdtempSync(path.join(tmp, "sys-")));
  wbin = fs.realpathSync(fs.mkdtempSync(path.join(`/tmp/claude-${uid}`, "t339-wb-")));
  dockerLog = path.join(tmp, "docker.log");
  fixturePath = path.join(tmp, "fixture.json");
  stub(sysbin, "claude", 'echo "2.1.322 (Claude Code)"');
  fs.writeFileSync(path.join(sysbin, "docker"), `#!${process.execPath}\n${DOCKER_STUB_LINES.join("\n")}\n`);
  fs.chmodSync(path.join(sysbin, "docker"), 0o755);
});

afterEach(() => {
  fs.rmSync(wbin, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("committedImageInputs: the pinned build reads the default branch's commit (339)", () => {
  const readWorking = (rel: string) => {
    const f = path.join(main, rel);
    return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
  };
  const gitRun = (cwd: string, args: string[]) => {
    try {
      return { ok: true, out: execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    } catch {
      return { ok: false, out: "" };
    }
  };
  const commit = (msg: string) => {
    git(main, "add", "-A");
    git(main, "commit", "-q", "-m", msg);
  };

  it("an unchanged working tree is accepted with the committed worker_image", () => {
    const r = committedImageInputs(gitRun, main, readWorking);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.workerImage).toEqual({ apt: ["jq"] });
  });

  it("an uncommitted edit to worker_image is refused, naming the key and .claude/maestro.json", () => {
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { apt: ["jq", "vim"] } })
    );
    const r = committedImageInputs(gitRun, main, readWorking);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.why).toContain("`worker_image`");
      expect(r.why).toContain(".claude/maestro.json");
    }
  });

  it("an uncommitted edit to the Dockerfile fragment is refused, naming the fragment file", () => {
    fs.mkdirSync(path.join(main, "docker"), { recursive: true });
    fs.writeFileSync(path.join(main, "docker", "extra.Dockerfile"), "RUN echo one\n");
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { dockerfile: "docker/extra.Dockerfile" } })
    );
    commit("fragment");
    fs.writeFileSync(path.join(main, "docker", "extra.Dockerfile"), "RUN echo two\n");
    const r = committedImageInputs(gitRun, main, readWorking);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.why).toContain("docker/extra.Dockerfile");
  });

  it("a fragment named in worker_image but not committed is refused, naming the file", () => {
    fs.mkdirSync(path.join(main, "docker"), { recursive: true });
    fs.writeFileSync(path.join(main, "docker", "new.Dockerfile"), "RUN echo x\n");
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { dockerfile: "docker/new.Dockerfile" } })
    );
    git(main, "add", ".claude/maestro.json");
    git(main, "commit", "-q", "-m", "config names an uncommitted fragment");
    const r = committedImageInputs(gitRun, main, readWorking);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.why).toContain("docker/new.Dockerfile");
  });

  it("a committed fragment with a FROM line is refused by the fragment check, not built", () => {
    fs.mkdirSync(path.join(main, "docker"), { recursive: true });
    fs.writeFileSync(path.join(main, "docker", "bad.Dockerfile"), "FROM busybox\n");
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { dockerfile: "docker/bad.Dockerfile" } })
    );
    commit("bad fragment");
    const r = committedImageInputs(gitRun, main, readWorking);
    expect(r.ok).toBe(false);
  });

  it("a working-tree edit to a key the image does not read is not refused (a negative control)", () => {
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { apt: ["jq"] }, other: 1 })
    );
    expect(committedImageInputs(gitRun, main, readWorking).ok).toBe(true);
  });
});

describe("pinned image and prune forms through the protected copy (339)", () => {
  CLAUDE_TEMP("image refuses when run from a task worktree, not the main checkout", () => {
    const wt = path.join(tmp, "proj", "repo-task-1");
    git(main, "worktree", "add", "-q", "-b", "task-1", wt, "main");
    const r = pinned(wt, ["image"]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused");
    expect(r.out).toContain("main checkout");
  });

  it("prune refuses when run from a task worktree too", () => {
    const wt = path.join(tmp, "proj", "repo-task-2");
    git(main, "worktree", "add", "-q", "-b", "task-2", wt, "main");
    const r = pinned(wt, ["prune"]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("refused");
  });

  CLAUDE_TEMP("image refuses an uncommitted worker_image edit before any docker call, naming the file", () => {
    fs.writeFileSync(
      path.join(main, ".claude", "maestro.json"),
      JSON.stringify({ worker_image: { apt: ["jq", "vim"] } })
    );
    const dockerLog = path.join(tmp, "docker.log");
    fs.writeFileSync(path.join(sysbin, "docker"), `#!${process.execPath}\n${DOCKER_STUB_LINES.join("\n")}\n`, {
      mode: 0o755,
    });
    expect({
      stub: fs.existsSync(path.join(sysbin, "docker")),
      first: env({}).PATH.split(path.delimiter)[0] === sysbin,
      sysbin,
    }).toEqual({ stub: true, first: true, sysbin });
    const res = runScript([RUNTIME, "--project", main, "image"], {
      cwd: main,
      encoding: "utf8",
      env: env({ DOCKER_LOG: dockerLog }),
    });
    const r = { status: res.status, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
    expect(r.code).not.toBe(0);
    expect(r.out).toContain(".claude/maestro.json");
    expect(dockerCalls()).toEqual([]);
  });

  it("image refuses a git found through PATH in a writable folder before git runs anything", () => {
    const marker = path.join(tmp, "planted-git-ran");
    stub(wbin, "git", `echo ran > ${marker}\nexit 0`);
    const r = pinned(main, ["image"], {
      PATH: `${wbin}${path.delimiter}${sysbin}${path.delimiter}${process.env.PATH ?? ""}`,
    });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("git");
    expect(r.out).toContain(wbin);
    expect(fs.existsSync(marker)).toBe(false);
  });

  it("prune refuses a docker found through PATH in a writable folder and calls no docker", () => {
    fs.writeFileSync(fixturePath, JSON.stringify({ images: [], containers: [], rmFail: [], imageLsFails: false }));
    fs.copyFileSync(path.join(sysbin, "docker"), path.join(wbin, "docker"));
    fs.chmodSync(path.join(wbin, "docker"), 0o755);
    const r = pinned(main, ["prune"], {
      PATH: `${wbin}${path.delimiter}${sysbin}${path.delimiter}${process.env.PATH ?? ""}`,
    });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("docker");
    expect(r.out).toContain(wbin);
    expect(fs.existsSync(dockerLog)).toBe(false);
  });
});

describe("pinned prune through the protected copy removes only this project's worker images and stopped containers (339)", () => {
  let REPO: string;
  let CURRENT: string;
  const LABEL = () => projectLabelFor(main);
  const OTHER = projectLabelFor("/work/other");

  const calls = (kind: "rm" | "image-rm") =>
    dockerCalls()
      .filter((c) => (kind === "rm" ? c[0] === "rm" : c[0] === "image" && c[1] === "rm"))
      .map((c) => c[c.length - 1]);

  beforeEach(() => {
    // The current tag comes from the protected copy itself (a non-pinned read of the tag), so the fixture matches it.
    const tag = runScript([RUNTIME, "image", "--print-tag"], { cwd: main, encoding: "utf8", env: env() });
    expect(tag.status, `${tag.stderr}`).toBe(0);
    CURRENT = (tag.stdout ?? "").trim();
    expect(CURRENT).toMatch(/^maestro-worker-[^:]+:[^:]+$/);
    REPO = CURRENT.slice(0, CURRENT.lastIndexOf(":"));
    const fx = {
      images: [
        { ref: CURRENT, id: "sha256:cur", size: 100, label: LABEL() },
        { ref: `${REPO}:old-tag`, id: "sha256:old", size: 200, label: LABEL() },
        { ref: `${REPO}:inuse-tag`, id: "sha256:inuse", size: 300, label: LABEL() },
        { ref: `${REPO}:other-tag`, id: "sha256:other", size: 400, label: OTHER },
        { ref: `${REPO}:nolabel-tag`, id: "sha256:nolabel", size: 500, label: "" },
      ],
      containers: [
        { name: "maestro-worker-stopped", image: `${REPO}:old-tag`, state: "exited" },
        { name: "maestro-worker-running", image: `${REPO}:inuse-tag`, state: "running" },
      ],
      rmFail: [],
      imageLsFails: false,
    };
    fs.writeFileSync(fixturePath, JSON.stringify(fx));
  });

  CLAUDE_TEMP("a real run removes the stopped container and the superseded image, and nothing else", () => {
    const r = pinned(main, ["prune"]);
    expect(r.code, r.out).toBe(0);
    expect(calls("rm")).toEqual(["maestro-worker-stopped"]);
    expect(calls("image-rm")).toEqual([`${REPO}:old-tag`]);
  });

  CLAUDE_TEMP(
    "never removes an image a running container uses, nor the current, another project's, or an unlabelled one",
    () => {
      const r = pinned(main, ["prune"]);
      expect(r.code, r.out).toBe(0);
      const removed = [...calls("rm"), ...calls("image-rm")].join("\n");
      expect(removed).not.toContain("inuse-tag");
      expect(removed).not.toContain("other-tag");
      expect(removed).not.toContain("nolabel-tag");
      expect(removed).not.toContain(CURRENT.split(":")[1]);
      expect(removed).not.toContain("maestro-worker-running");
    }
  );

  CLAUDE_TEMP("a dry run through the pinned form removes nothing and says so", () => {
    const r = pinned(main, ["prune", "--dry-run"]);
    expect(r.code, r.out).toBe(0);
    expect(calls("rm")).toEqual([]);
    expect(calls("image-rm")).toEqual([]);
  });
});
