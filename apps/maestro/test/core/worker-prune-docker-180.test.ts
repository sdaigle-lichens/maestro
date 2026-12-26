// `180` through the INSTALLED launcher: .claude/scripts/maestro-worker-runtime.cjs `prune` and
// .claude/scripts/maestro-epic.cjs `finish-worker`, spawned against a temp project. `docker` and
// `claude` are stubs first on PATH. The docker stub answers `image ls`, `image inspect`, `ps`, `rm`
// and `image rm` from a JSON fixture and records every call, so the prune's parsing and selection
// are checked end to end without a daemon. Nothing real is removed. Harness rules as in
// worker-runtime-cli.test.ts: HOME pinned to a temp dir, CLAUDE_CODE_SESSION_ID deleted, and the
// child environment is built explicitly, never inherited.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { readEpicState } from "../../src/core/epics.js";
import { projectLabelFor } from "../../src/core/worker-runtime.js";
import { runPrune, PRUNE_INSPECT_FORMAT, type DockerRun, type DockerResult } from "../../src/core/worker-prune.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";
const EPIC = ".claude/scripts/maestro-epic.cjs";

interface StubImage {
  ref: string;
  id: string;
  size: number;
  /** The label value `docker image inspect` prints: a project hash, "" or "<no value>" when unset. */
  label: string;
}
interface StubContainer {
  name: string;
  image: string;
  state: "running" | "exited";
}
interface Fixture {
  images: StubImage[];
  containers: StubContainer[];
  /** Names (containers) or refs (images) whose removal fails. */
  rmFail: string[];
  imageLsFails: boolean;
  /** `docker ps` fails (after `image ls` succeeded). */
  psFails?: boolean;
  /** Refs whose `docker image inspect` fails. */
  inspectFails?: string[];
  /** Refs whose inspect succeeds but prints this raw text instead of `id|size|config-json`. */
  inspectGarbage?: Record<string, string>;
}

// A node script, so the stub's logic is plain. Written with concatenation, not template literals,
// because it is embedded in a TypeScript template string below.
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

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;
let fixturePath: string;

function writeStub(name: string, body: string): void {
  const p = path.join(bin, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

async function installed(): Promise<void> {
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "report-defaults.sqlite"),
    path.join(tmp, "project-tags.sqlite"),
    path.join(tmp, "handoff-defaults.sqlite")
  );
}

/** Only what the scripts need; nothing inherited from the developer's environment. */
function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    DOCKER_FIXTURE: fixturePath,
    ...extra,
  };
}

function run(script: string, args: string[], extra: Record<string, string> = {}) {
  const res = runScript([path.join(root, script), ...args], { encoding: "utf8", env: childEnv(extra) });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

function writeFixture(fx: Fixture): void {
  fs.writeFileSync(fixturePath, JSON.stringify(fx));
}

/** Each docker call the stub recorded, as its argv. */
function dockerCalls(): string[][] {
  if (!fs.existsSync(dockerLog)) return [];
  const calls: string[][] = [];
  for (const line of fs.readFileSync(dockerLog, "utf8").split("\n")) {
    if (line === "CALL") calls.push([]);
    else if (line !== "" && calls.length) calls[calls.length - 1]!.push(line);
  }
  return calls;
}

/** The removal calls only, in the order docker received them, as "rm x" / "image rm x". */
function removalCalls(): string[] {
  return dockerCalls()
    .filter((c) => c[0] === "rm" || (c[0] === "image" && c[1] === "rm"))
    .map((c) => c.join(" "));
}

// ------------------------------------------------------------------ prune decisions, in-process (180)
// These call runPrune with a fake docker runner (src/core/worker-prune.ts): every decision, every
// parse, every refused removal runs without spawning a process. The launcher's own wiring is covered
// by the spawned section below.

const PROJECT = "aaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbb";
const REPO = "maestro-worker-proj";
const CURRENT = `${REPO}:cur1`;
const OTHER_REF = "maestro-worker-other:abc";
const GB_ = 1024 ** 3;

function buildFixture(
  p: { repo: string; current: string; label: string; other: string },
  over: Partial<Fixture> = {}
): Fixture {
  const r = (t: string) => `${p.repo}:${t}`;
  return {
    images: [
      { ref: p.current, id: "sha256:c0ffee000001", size: GB_, label: p.label },
      { ref: r("old1"), id: "sha256:0a0a0a0a0a01", size: 2 * GB_, label: p.label },
      { ref: r("old2"), id: "sha256:0b0b0b0b0b02", size: GB_, label: p.label },
      { ref: r("unl"), id: "sha256:0c0c0c0c0c03", size: GB_, label: "<no value>" },
      { ref: r("unl2"), id: "sha256:0d0d0d0d0d04", size: GB_, label: "" },
      { ref: `${p.repo}:<none>`, id: "sha256:0e0e0e0e0e05", size: GB_, label: "" },
      { ref: "<none>:<none>", id: "sha256:0f0f0f0f0f06", size: GB_, label: "" },
      { ref: OTHER_REF, id: "sha256:1a1a1a1a1a07", size: GB_, label: p.other },
      { ref: "node:22-bookworm-slim", id: "sha256:1b1b1b1b1b08", size: GB_, label: "" },
    ],
    containers: [
      { name: "maestro-worker-done", image: r("old1"), state: "exited" },
      { name: "maestro-worker-live", image: r("old2"), state: "running" },
      { name: "maestro-worker-theirs", image: OTHER_REF, state: "exited" },
    ],
    rmFail: [],
    imageLsFails: false,
    ...over,
  };
}

type InFixture = Fixture & { noDocker?: boolean };

/** A fake `docker` answering from the fixture, recording every call. Same answers as the node stub below. */
function fakeDocker(fx: InFixture) {
  const calls: string[][] = [];
  const templates: string[] = [];
  const ok = (stdout = ""): DockerResult => ({ status: 0, stdout, stderr: "" });
  const fail = (stderr: string): DockerResult => ({ status: 1, stdout: "", stderr });
  const run: DockerRun = (args) => {
    calls.push(args);
    const [cmd, sub] = args;
    if (cmd === "--version")
      return fx.noDocker
        ? { status: null, stdout: "", stderr: "", error: "spawn docker ENOENT" }
        : ok("Docker version 27\n");
    if (cmd === "image" && sub === "ls")
      return fx.imageLsFails
        ? fail("Cannot connect to the Docker daemon")
        : ok(fx.images.map((i) => `${i.ref}\n`).join(""));
    if (cmd === "image" && sub === "inspect") {
      const ref = args[args.length - 1]!;
      templates.push(args[args.indexOf("--format") + 1]!);
      const im = fx.images.find((i) => i.ref === ref);
      if (!im || (fx.inspectFails || []).includes(ref)) return fail(`Error: No such image: ${ref}`);
      if (fx.inspectGarbage && fx.inspectGarbage[ref] !== undefined) return ok(`${fx.inspectGarbage[ref]}\n`);
      // An image built without labels has no Labels map at all.
      const labels = im.label && im.label !== "<no value>" ? { "maestro.worker.project": im.label } : undefined;
      return ok(
        `${im.id}|${im.size}|${JSON.stringify(labels ? { Cmd: ["node"], Labels: labels } : { Cmd: ["node"] })}\n`
      );
    }
    if (cmd === "ps")
      return fx.psFails
        ? fail("Cannot connect to the Docker daemon")
        : ok(fx.containers.map((c) => `${c.name}|${c.image}|${c.state}\n`).join(""));
    if (cmd === "rm" || (cmd === "image" && sub === "rm")) {
      const target = cmd === "rm" ? args[1]! : args[2]!;
      return fx.rmFail.includes(target) ? fail(`Error response from daemon: conflict: cannot remove ${target}`) : ok();
    }
    return ok();
  };
  return {
    run,
    calls,
    templates,
    inspected: () => calls.filter((c) => c[0] === "image" && c[1] === "inspect").map((c) => c[c.length - 1]),
    removals: () => calls.filter((c) => c[0] === "rm" || (c[0] === "image" && c[1] === "rm")).map((c) => c.join(" ")),
  };
}

function prune(fx: InFixture, o: { dryRun?: boolean; currentTag?: string | null } = {}) {
  const fake = fakeDocker(fx);
  const out = runPrune(fake.run, {
    dryRun: o.dryRun === true,
    projectLabel: PROJECT,
    currentTag: () => (o.currentTag === undefined ? CURRENT : o.currentTag),
  });
  return { ...out, ...fake };
}

const fx = (over: Partial<Fixture> = {}) =>
  buildFixture({ repo: REPO, current: CURRENT, label: PROJECT, other: OTHER }, over);
const R = (t: string) => `${REPO}:${t}`;
const BOTH = [false, true];

describe("prune decisions, in-process (180)", () => {
  it("parses image ls, inspect and ps: <none> rows are never inspected, only worker images are", () => {
    const p = prune(fx());
    expect(p.exitCode).toBe(0);
    expect(p.inspected()).toEqual([CURRENT, R("old1"), R("old2"), R("unl"), R("unl2"), OTHER_REF]);
    expect(p.inspected().some((ref) => ref!.includes("<none>"))).toBe(false);
    expect(p.inspected()).not.toContain("node:22-bookworm-slim");
  });

  // Real docker errors on a direct `.Config.Labels` template for an unlabelled image; the launcher
  // reads `json .Config` and takes Labels in code. The fake above models that failure, so pin the template.
  it("inspects with the json .Config template only (a direct Labels template errors on an unlabelled image)", () => {
    const p = prune(fx());
    expect(new Set(p.templates)).toEqual(new Set(["{{.Id}}|{{.Size}}|{{json .Config}}"]));
    expect(PRUNE_INSPECT_FORMAT).toBe("{{.Id}}|{{.Size}}|{{json .Config}}");
  });

  it("real run: removes the stopped container, then the superseded image, keeps current and in-use, skips unlabelled", () => {
    const p = prune(fx());
    expect(p.exitCode).toBe(0);
    expect(p.removals()).toEqual(["rm maestro-worker-done", `image rm ${R("old1")}`]);
    expect(p.stdout).toContain("removed stopped container maestro-worker-done");
    expect(p.stdout).toContain(`removed image ${R("old1")} (2.0 GB)`);
    expect(p.stdout).toContain("freed 2.0 GB");
    expect(p.stdout).toContain(`kept ${CURRENT} (current tag)`);
    expect(p.stdout).toContain(`kept ${R("old2")} (in use by a running container)`);
    expect(p.stdout).toContain(`skipped ${R("unl")} (1.0 GB)`);
    expect(p.stdout).toContain(`skipped ${R("unl2")} (1.0 GB)`);
    expect(p.stdout).toContain(`to remove it yourself run: docker rmi ${R("unl")}`);
    expect(p.stdout).not.toContain("maestro-worker-other");
    expect(p.stdout).not.toContain("node:22");
    expect(p.stdout).not.toContain("maestro-worker-theirs");
  });

  it("dry run removes nothing: no rm or image rm reaches docker, and it says so", () => {
    const p = prune(fx(), { dryRun: true });
    expect(p.exitCode).toBe(0);
    expect(p.removals()).toEqual([]);
    expect(p.stdout).toContain("would remove stopped container maestro-worker-done");
    expect(p.stdout).toContain(`would remove image ${R("old1")} (2.0 GB)`);
    expect(p.stdout).toContain("would free 2.0 GB (dry run: nothing was removed)");
    expect(p.stdout).not.toMatch(/^removed /m);
  });

  it("images built before the label (no Labels map) are skipped with their docker rmi and exit 0, real and dry run", () => {
    for (const dryRun of BOTH) {
      const p = prune(
        fx({
          containers: [],
          images: [
            { ref: CURRENT, id: "sha256:c0ffee000001", size: GB_, label: PROJECT },
            { ref: `${REPO}:a35a50566c04`, id: "sha256:0c0c0c0c0c03", size: GB_, label: "" },
            { ref: `${REPO}:bf3bc6f5215e`, id: "sha256:0d0d0d0d0d04", size: GB_, label: "" },
          ],
        }),
        { dryRun }
      );
      expect(p.exitCode).toBe(0);
      expect(p.stdout).not.toContain("could not inspect");
      expect(p.stdout).toContain(`docker rmi ${REPO}:a35a50566c04`);
      expect(p.stdout).toContain(`docker rmi ${REPO}:bf3bc6f5215e`);
      expect(p.removals()).toEqual([]);
    }
  });

  it("an unlabelled image is never removed, in a real run or a dry run, and is listed with its docker rmi", () => {
    for (const dryRun of BOTH) {
      const p = prune(fx(), { dryRun });
      expect(p.removals().some((c) => c.includes(R("unl")))).toBe(false);
      expect(p.stdout).toContain(`docker rmi ${R("unl")}`);
      expect(p.stdout).toContain(`docker rmi ${R("unl2")}`);
    }
  });

  it("a failing docker rm of a stopped container is not reported as removed, and exits 1", () => {
    const p = prune(fx({ rmFail: ["maestro-worker-done"] }));
    expect(p.exitCode).toBe(1);
    expect(p.stdout).not.toContain("removed stopped container maestro-worker-done");
    expect(p.stdout).toContain("could not remove stopped container maestro-worker-done");
    expect(p.stdout).toContain(`removed image ${R("old1")}`);
  });

  // DEFECT (180): a failed `docker image rm` used to be dropped silently. Expected: the report names it.
  it("a failing docker image rm is named in the report, not silently dropped", () => {
    const p = prune(fx({ containers: [], rmFail: [R("old2")] }));
    expect(p.exitCode).toBe(1);
    expect(p.stdout).toContain(`removed image ${R("old1")} (2.0 GB)`);
    expect(p.stdout).toContain("freed 2.0 GB");
    expect(p.stdout).not.toContain(`removed image ${R("old2")}`);
    expect(p.stdout).toContain(`could not remove image ${R("old2")}`);
  });

  it("a failed image rm is excluded from freed: old1 refused, old2 removed, freed is 1.0 GB not 3.0 GB", () => {
    const p = prune(fx({ containers: [], rmFail: [R("old1")] }));
    expect(p.exitCode).toBe(1);
    expect(p.stdout).toContain(`removed image ${R("old2")} (1.0 GB)`);
    expect(p.stdout).toContain("freed 1.0 GB");
    expect(p.stdout).not.toContain("freed 3.0 GB");
    expect(p.stdout).not.toContain(`removed image ${R("old1")}`);
    expect(p.stdout).toContain(`could not remove image ${R("old1")}`);
  });

  it("a failed container rm and a failed image rm are each named, and the successful image is still removed and counted", () => {
    const p = prune(fx({ rmFail: ["maestro-worker-done", R("old2")] }));
    expect(p.exitCode).toBe(1);
    expect(p.stdout).toContain("could not remove stopped container maestro-worker-done");
    expect(p.stdout).not.toContain("removed stopped container maestro-worker-done");
    expect(p.stdout).toContain(`removed image ${R("old1")} (2.0 GB)`);
    expect(p.stdout).toContain("freed 2.0 GB");
    expect(p.stdout).toContain(`kept ${R("old2")} (in use by a running container)`);
  });

  // DEFECT (180): with every removal refused, the plan was emptied and "nothing needed removing" printed above the failures.
  it("when every removal is refused the report names each one and does not claim nothing needed removing", () => {
    const p = prune(fx({ containers: [], rmFail: [R("old1"), R("old2")] }));
    expect(p.exitCode).toBe(1);
    expect(p.stdout).toContain(`could not remove image ${R("old1")}`);
    expect(p.stdout).toContain(`could not remove image ${R("old2")}`);
    expect(p.stdout).not.toContain("nothing needed removing");
    expect(p.stdout).not.toContain("freed");
  });

  it("exits 0 on every no-failure path: nothing to remove, only unlabelled images, and a dry run that would fail", () => {
    const nothing = prune(
      fx({ containers: [], images: [{ ref: CURRENT, id: "sha256:c0ffee000001", size: GB_, label: PROJECT }] })
    );
    expect(nothing.exitCode).toBe(0);
    expect(nothing.stdout).toContain("nothing needed removing");

    const skippedOnly = prune(
      fx({
        containers: [],
        images: [
          { ref: CURRENT, id: "sha256:c0ffee000001", size: GB_, label: PROJECT },
          { ref: `${REPO}:unl`, id: "sha256:0c0c0c0c0c03", size: GB_, label: "" },
        ],
      })
    );
    expect(skippedOnly.exitCode).toBe(0);
    expect(skippedOnly.stdout).toContain(`docker rmi ${REPO}:unl`);

    const dry = prune(fx({ containers: [], rmFail: [R("old1")] }), { dryRun: true });
    expect(dry.exitCode).toBe(0);
    expect(dry.removals()).toEqual([]);
  });

  // DEFECT (180, QA re-test): the daemon unreachable made prune say "nothing needed removing" about a check it never made.
  it("with the daemon unreachable it says docker could not be reached, not nothing needed removing, and calls no removal", () => {
    const p = prune(fx({ imageLsFails: true }));
    expect(p.exitCode).toBe(0);
    expect(p.stdout).not.toContain("nothing needed removing");
    expect(p.stdout).toMatch(/docker/i);
    expect(p.removals()).toEqual([]);
  });

  it("with docker not installed it says so and exits 0, without listing images", () => {
    const p = prune(fx({ images: [] }), {});
    expect(p.exitCode).toBe(0);
    const absent = prune({ ...fx(), noDocker: true });
    expect(absent.stdout).toBe("maestro worker prune: nothing needed removing (docker is not available)\n");
    expect(absent.calls).toEqual([["--version"]]);
  });

  describe("garbled inspect output", () => {
    const cases: Record<string, string> = {
      "no separators": "garbage",
      "invalid json": "sha256:0a0a0a0a0a01|2000000000|{not json",
      "non-object json": "sha256:0a0a0a0a0a01|2000000000|[1,2]",
      "empty id": "|2000000000|{}",
    };
    for (const [label, text] of Object.entries(cases)) {
      for (const dryRun of BOTH) {
        it(`${label}, ${dryRun ? "dry run" : "real run"}: names the image, exits 1, removes nothing`, () => {
          const p = prune(fx({ containers: [], inspectGarbage: { [R("old1")]: text } }), { dryRun });
          expect(p.exitCode).toBe(1);
          expect(p.stdout).toContain(`could not inspect image ${R("old1")}: unreadable inspect output`);
          expect(p.stdout).not.toContain("nothing needed removing");
          expect(p.removals().some((c) => c.includes(R("old1")))).toBe(false);
        });
      }
    }

    it("a garbled current image removes no image at all, real and dry run", () => {
      for (const dryRun of BOTH) {
        const p = prune(fx({ containers: [], inspectGarbage: { [CURRENT]: "garbage" } }), { dryRun });
        expect(p.exitCode).toBe(1);
        expect(p.stdout).toContain(`could not inspect image ${CURRENT}: unreadable inspect output`);
        expect(p.removals()).toEqual([]);
      }
    });

    it("a valid config with no Labels key is unlabelled, not an error", () => {
      const p = prune(fx({ containers: [], inspectGarbage: { [R("old1")]: "sha256:0a0a0a0a0a01|2000000000|{}" } }), {
        dryRun: true,
      });
      expect(p.exitCode).toBe(0);
      expect(p.stdout).toContain(`docker rmi ${R("old1")}`);
    });
  });

  // DEFECT (180, QA re-test of item 3): `docker ps` failed after `image ls` succeeded and the container list silently became [].
  it("a failing docker ps is not reported as nothing needed removing", () => {
    const p = prune(
      fx({
        containers: [],
        psFails: true,
        images: [{ ref: CURRENT, id: "sha256:c0ffee000001", size: GB_, label: PROJECT }],
      })
    );
    expect(p.stdout).not.toContain("nothing needed removing");
    expect(p.stdout).toMatch(/container[^\n]*could not|could not[^\n]*container/i);
    expect(p.removals()).toEqual([]);
  });

  // DEFECT (180, QA re-test of item 3): an image docker could not inspect was dropped without a word.
  it("an image docker could not inspect is named, not reported as nothing needed removing", () => {
    const p = prune(
      fx({
        containers: [],
        inspectFails: [R("old1")],
        images: [
          { ref: CURRENT, id: "sha256:c0ffee000001", size: GB_, label: PROJECT },
          { ref: R("old1"), id: "sha256:0a0a0a0a0a01", size: 2 * GB_, label: PROJECT },
        ],
      })
    );
    expect(p.stdout).not.toContain("nothing needed removing");
    expect(p.stdout).toContain(R("old1"));
    expect(p.stdout).toMatch(/could not/i);
    expect(p.removals()).toEqual([]);
  });

  it("with the current tag uncomputable it removes no image, says so, and calls no removal", () => {
    const p = prune(fx(), { currentTag: null });
    expect(p.exitCode).toBe(0);
    expect(p.stdout).toContain("no image removed: this project's current image tag could not be computed");
    expect(p.removals()).toEqual([]);
  });

  // 180 QA round 2: every failed docker query exits 1, dry run included, and no removal reaches docker.
  it("a failing docker ps exits 1 on a real run and on a dry run, and no removal reaches docker", () => {
    for (const dryRun of BOTH) {
      const p = prune(fx({ containers: [], psFails: true }), { dryRun });
      expect(p.exitCode).toBe(1);
      expect(p.stdout).toContain("docker ps failed");
      expect(p.stdout).toContain("could not list containers, so no image removed");
      expect(p.stdout).not.toContain("nothing needed removing");
      expect(p.removals()).toEqual([]);
    }
  });

  it("a failing docker image inspect exits 1 on a real run and on a dry run, and that image is never removed", () => {
    for (const dryRun of BOTH) {
      const p = prune(fx({ containers: [], inspectFails: [R("old1")] }), { dryRun });
      expect(p.exitCode).toBe(1);
      expect(p.stdout).toContain(`could not inspect image ${R("old1")}`);
      expect(p.stdout).not.toContain("nothing needed removing");
      expect(p.removals().some((c) => c.includes(R("old1")))).toBe(false);
    }
  });

  it("a failing inspect of the current tag exits 1 on a real run and on a dry run, and no image is removed", () => {
    for (const dryRun of BOTH) {
      const p = prune(fx({ inspectFails: [CURRENT] }), { dryRun });
      expect(p.exitCode).toBe(1);
      expect(p.stdout).toContain(`could not inspect image ${CURRENT}`);
      expect(p.stdout).toContain("the current image could not be inspected; no image removed");
      expect(p.stdout).not.toContain("nothing needed removing");
      expect(p.removals()).toEqual([]);
    }
  });
});

describe("installed launcher (180)", () => {
  beforeEach(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-180-prune-"));
    home = path.join(tmp, "home");
    bin = path.join(tmp, "bin");
    fs.mkdirSync(home, { recursive: true });
    fs.mkdirSync(bin, { recursive: true });
    dockerLog = path.join(tmp, "docker.log");
    fixturePath = path.join(tmp, "fixture.json");
    writeStub("claude", `if [ -n "$CLAUDE_FAIL" ]; then exit 1; fi\necho "2.1.322 (Claude Code)"`);
    fs.writeFileSync(path.join(bin, "docker"), `#!${process.execPath}\n${DOCKER_STUB_LINES.join("\n")}\n`);
    fs.chmodSync(path.join(bin, "docker"), 0o755);
    root = path.join(tmp, "proj");
    fs.mkdirSync(root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    await installed();
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  describe("prune through the installed launcher (180)", () => {
    let current: string;
    let repo: string;
    let LABEL: string;
    let OTHER_LABEL: string;

    beforeEach(() => {
      // The current tag comes from the launcher itself, so the fixture matches what prune computes.
      const tag = run(LAUNCHER, ["image", "--print-tag"]);
      expect(tag.code).toBe(0);
      current = tag.stdout.trim();
      expect(current).toMatch(/^maestro-worker-[^:]+:[^:]+$/);
      repo = current.slice(0, current.lastIndexOf(":"));
      LABEL = projectLabelFor(root);
      OTHER_LABEL = projectLabelFor("/work/other");
    });

    const spawnFixture = (over: Partial<Fixture> = {}): Fixture =>
      buildFixture({ repo, current, label: LABEL, other: OTHER_LABEL }, over);

    it("real run through the launcher: removes the stopped container, then the superseded image, and reports it", () => {
      writeFixture(spawnFixture());
      const r = run(LAUNCHER, ["prune"]);
      expect(r.code).toBe(0);
      expect(removalCalls()).toEqual(["rm maestro-worker-done", `image rm ${repo}:old1`]);
      expect(r.stdout).toContain("removed stopped container maestro-worker-done");
      expect(r.stdout).toContain(`removed image ${repo}:old1 (2.0 GB)`);
      expect(r.stdout).toContain("freed 2.0 GB");
      expect(r.stdout).toContain(`kept ${current} (current tag)`);
      expect(r.stdout).toContain(`skipped ${repo}:unl (1.0 GB)`);
      expect(r.stdout).not.toContain("maestro-worker-theirs");
      expect(r.stdout).not.toContain("node:22");
    });

    it("dry run through the launcher removes nothing: no rm or image rm reaches docker, and it says so", () => {
      writeFixture(spawnFixture());
      const r = run(LAUNCHER, ["prune", "--dry-run"]);
      expect(r.code).toBe(0);
      expect(removalCalls()).toEqual([]);
      expect(r.stdout).toContain(`would remove image ${repo}:old1 (2.0 GB)`);
      expect(r.stdout).toContain("would free 2.0 GB (dry run: nothing was removed)");
      expect(r.stdout).not.toMatch(/^removed /m);
    });

    // The launcher's exit status follows the runner's: a refused removal reaches the process as exit 1.
    it("a refused image rm through the launcher is named and exits 1, the other image still removed", () => {
      writeFixture(spawnFixture({ containers: [], rmFail: [`${repo}:old2`] }));
      const r = run(LAUNCHER, ["prune"]);
      expect(r.code).toBe(1);
      expect(r.stdout).toContain(`removed image ${repo}:old1 (2.0 GB)`);
      expect(r.stdout).toContain(`could not remove image ${repo}:old2`);
      expect(r.stdout).not.toContain(`removed image ${repo}:old2`);
    });
  });

  describe("finish-worker through the installed maestro-epic.cjs (180)", () => {
    beforeEach(() => {
      expect(run(EPIC, ["create", "e1"]).code).toBe(0);
      expect(run(EPIC, ["add-worker", "e1", "e1-177", "--task", "177-x.md", "--pane", "1-2"]).code).toBe(0);
      expect(run(EPIC, ["add-worker", "e1", "e1-178", "--task", "178-y.md", "--pane", "1-3"]).code).toBe(0);
    });

    it("finishing a worker drops its pane from show and keeps the record", () => {
      const r = run(EPIC, ["finish-worker", "e1", "e1-177"]);
      expect(r.code).toBe(0);
      expect(r.stdout).toContain('worker "e1-177" on "e1" is finished');
      const show = run(EPIC, ["show", "e1"]);
      expect(show.code).toBe(0);
      expect(show.stdout).toContain("workers:   e1-178 (pane 1-3)");
      expect(show.stdout).not.toContain("1-2");
      // 403: the default show counts finished workers; --all names them.
      const all = run(EPIC, ["show", "e1", "--all"]);
      expect(all.code).toBe(0);
      expect(all.stdout).toContain("finished:  e1-177 (session stopped)");
      expect(all.stdout).not.toContain("1-2");
      const rec = readEpicState(root, "e1")!.workers.find((w) => w.name === "e1-177")!;
      expect(rec.pane).toBeUndefined();
      expect(rec.finished_at).toBeTruthy();
    });

    it("finishing the same worker twice exits 0 both times and keeps the first time", () => {
      expect(run(EPIC, ["finish-worker", "e1", "e1-177"]).code).toBe(0);
      const first = readEpicState(root, "e1")!.workers.find((w) => w.name === "e1-177")!.finished_at;
      const again = run(EPIC, ["finish-worker", "e1", "e1-177"]);
      expect(again.code).toBe(0);
      expect(readEpicState(root, "e1")!.workers.find((w) => w.name === "e1-177")!.finished_at).toBe(first);
    });

    it("an unknown worker is refused with a readable message, and the record is unchanged", () => {
      const r = run(EPIC, ["finish-worker", "e1", "nope"]);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('epic "e1" has no worker "nope"');
      expect(readEpicState(root, "e1")!.workers.every((w) => !w.finished_at)).toBe(true);
    });

    it("an unknown epic is refused with a readable message", () => {
      const r = run(EPIC, ["finish-worker", "zz", "e1-177"]);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('no epic "zz"');
    });
  });
});
