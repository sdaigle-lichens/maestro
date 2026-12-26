// `175` through the REAL installed launcher: maestro-worker-runtime.cjs (image, run), spawned against a
// temp project exactly as the spawn list's printed command would run it. `docker` and `claude` are
// stubs first on PATH that record what they were called with; nothing real is started. Harness rules
// as in epics-cli.test.ts: HOME pinned to a temp dir, CLAUDE_CODE_SESSION_ID deleted, and the child
// environment is built explicitly, never inherited, so a developer's real CLAUDE_CODE_OAUTH_TOKEN or
// real ~/.config/maestro/worker-token can never reach the test.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import {
  containerSettingsOverride,
  containerTranscriptDir,
  CONTAINER_APPROVALS_DIR,
  PROJECT_LABEL,
  TAG_INPUTS_LABEL,
  projectLabelFor,
  workerTranscriptDir,
} from "../../src/core/worker-runtime.js";
import { fromTemplate } from "../helpers/template.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TOKEN = "tok-TEST-ONLY-175-do-not-use";
const LAUNCHER = ".claude/scripts/maestro-worker-runtime.cjs";

let tmp: string;
let home: string;
let bin: string;
let root: string;
let dockerLog: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-175-"));
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  dockerLog = path.join(tmp, "docker.log");
  writeStub("claude", `echo "2.1.322 (Claude Code)"`);
  writeStub(
    "docker",
    [
      `{ echo CALL; for a in "$@"; do printf '%s\\n' "$a"; done; } >> "$DOCKER_LOG"`,
      `case "$1" in`,
      `  --version) exit 0 ;;`,
      `  image)`,
      `    if [ "$2" = "ls" ]; then printf '%s' "$LS_OUT"; exit 0; fi`,
      `    if [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then printf '%s\\n' "$INSPECT_OUT"; exit 0; fi`,
      `    if [ "$3" = "$EXISTING_TAG" ]; then exit 0; else exit 1; fi ;;`,
      `  build) for a in "$@"; do ctx="$a"; done; if [ -n "$CTX_OUT" ]; then cp -R "$ctx" "$CTX_OUT"; fi; exit 0 ;;`,
      `  run)`,
      `    case "$*" in *-prepare*) N=$(echo "$*" | awk '{print $NF}'); N=\${N%%-*}; git -C "$CLAUDE_PROJECT_DIR" worktree add -q "$CLAUDE_PROJECT_DIR-task-$N" -b "task-$N" >/dev/null 2>&1; exit 0 ;; esac`,
      `    if [ "$3" = "--entrypoint" ]; then printf '%s' "$PROBE_OUT"; exit \${PROBE_EXIT:-0}; fi`,
      `    printf '%s' "$CLAUDE_CODE_OAUTH_TOKEN" > "$TOKEN_ENV_OUT"`,
      `    for a in "$@"; do case "$a" in */.claude/settings.local.json:*) if [ -n "$SETTINGS_OUT" ]; then cp "\${a%%:*}" "$SETTINGS_OUT"; fi ;; esac; done`,
      `    for a in "$@"; do case "$a" in */.claude/settings.json:*) if [ -n "$PROJECT_SETTINGS_OUT" ]; then cp "\${a%%:*}" "$PROJECT_SETTINGS_OUT"; fi ;; esac; done`,
      `    if [ -n "$MOUNT_POINT" ] && [ -d "$MOUNT_POINT" ]; then echo present > "$MOUNT_SEEN"; fi`,
      `    if [ -n "$WORKTREE_FILL" ]; then echo work > "$MOUNT_POINT/work.txt"; fi`,
      `    if [ -n "$HANG_UP" ]; then kill -HUP "$PPID"; fi`,
      `    exit \${RUN_EXIT:-0} ;;`,
      `esac`,
      `exit 0`,
    ].join("\n")
  );
  root = path.join(tmp, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeStub(name: string, body: string): void {
  const p = path.join(bin, name);
  fs.writeFileSync(p, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(p, 0o755);
}

async function installed(): Promise<void> {
  // Copied over the `git init`ed root `beforeEach` made.
  await fromTemplate("installed", root, async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "175-x.md"), "# task\n");
  });
}

function writeToken(): void {
  const dir = path.join(home, ".config", "maestro");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "worker-token"), `${TOKEN}\n`, { mode: 0o600 });
}

/** Only what the launcher needs; nothing inherited from the developer's environment. */
function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: home,
    TMPDIR: tmp,
    CLAUDE_PROJECT_DIR: root,
    DOCKER_LOG: dockerLog,
    ...extra,
  };
}

function launcher(args: string[], extra: Record<string, string> = {}) {
  const res = spawnSync("node", [path.join(root, LAUNCHER), ...args], {
    encoding: "utf8",
    env: childEnv(extra),
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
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

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

describe("the launcher run command (175)", () => {
  it("a launch with the install's settings.local.json writes nothing outside the project (197)", async () => {
    await installed();
    writeToken();
    expect(fs.existsSync(path.join(root, ".claude", "settings.local.json"))).toBe(true);
    const stray = path.join(process.cwd(), "settings.local.json");
    const before = fs.existsSync(stray);
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    launcher(["run", "--name", "e1-175", "--model", "sonnet", ".claude/maestro-tasks/175-x.md"], {
      EXISTING_TAG: tag,
      MOUNT_POINT: `${root}-task-175`,
      MOUNT_SEEN: path.join(tmp, "mount-seen"),
    });
    // The stub copies the mounted settings only when a test asks for it (SETTINGS_OUT); unset, the
    // old `cp src ""` dropped the file into the cwd (apps/maestro).
    expect(fs.existsSync(stray)).toBe(before);
  });

  it("with no token file it stops with the setup message and never touches docker", async () => {
    await installed();
    const r = launcher(["run", "--name", "e1-175", ".claude/maestro-tasks/175-x.md"], { EXISTING_TAG: "*" });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("claude setup-token");
    expect(r.stderr).toContain(path.join(home, ".config", "maestro", "worker-token"));
    expect(fs.existsSync(dockerLog)).toBe(false);
    expect(fs.existsSync(`${root}-task-175`)).toBe(false);
  });

  it("with a token it passes the token by environment only, mounts the right paths, and never prints it", async () => {
    await installed();
    writeToken();
    fs.writeFileSync(
      path.join(root, ".claude", "settings.local.json"),
      JSON.stringify({
        permissions: { allow: ["Bash(ls)"] },
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "guard" }] }] },
      })
    );
    const tokenEnv = path.join(tmp, "token-env.txt");
    const settingsOut = path.join(tmp, "settings-seen.json");
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const r = launcher(["run", "--name", "e1-175", "--model", "sonnet", ".claude/maestro-tasks/175-x.md"], {
      EXISTING_TAG: tag,
      TOKEN_ENV_OUT: tokenEnv,
      SETTINGS_OUT: settingsOut,
      MOUNT_POINT: `${root}-task-175`,
      MOUNT_SEEN: path.join(tmp, "mount-seen"),
    });

    expect(r.code).toBe(0);
    expect(r.stdout + r.stderr).not.toContain(TOKEN);

    // The recorded calls are --version, image inspect and run; only the run argv is checked here.
    const argv = dockerCalls().find((c) => c[0] === "run" && c.includes("-it"));
    expect(argv).toBeDefined();
    expect(argv.join("\n")).not.toContain(TOKEN);
    expect(argv).toContain("CLAUDE_CODE_OAUTH_TOKEN");
    // `217`: only the hook command in --settings and the state-file env name herdr: no socket, no mount.
    expect(argv.some((a) => a.includes("herdr.sock") || /^HERDR_/.test(a))).toBe(false);
    expect(argv.filter((a, i) => argv[i - 1] === "-v" && a.includes("herdr"))).toEqual([]);
    expect(argv.some((a) => a.startsWith("--volume") || a.startsWith("--mount"))).toBe(false);

    // The token reached docker through its environment, and only there.
    expect(fs.readFileSync(tokenEnv, "utf8")).toBe(TOKEN);

    // The repo at its real path, the read-only paths over it, and the worktree at its own path.
    const mounts = argv.filter((_, i) => argv[i - 1] === "-v");
    // `256`: the repo root is read-only; the shared folders are writable over it.
    expect(mounts).toContain(`${root}:${root}:ro`);
    expect(mounts).toContain(`${root}/.claude/maestro-tasks:${root}/.claude/maestro-tasks`);
    expect(mounts).toContain(`${root}/.claude/scripts:${root}/.claude/scripts:ro`);
    expect(mounts).toContain(`${root}/.git/config:${root}/.git/config:ro`);
    expect(mounts.some((m) => m.endsWith(`${root}/.claude/settings.local.json:ro`))).toBe(true);
    const worktree = `${root}-task-175`;
    expect(mounts).toContain(`${worktree}:${worktree}`);
    expect(argv).toContain(`MAESTRO_WORKER_WORKTREE=${worktree}`);
    // The mount point exists while the container runs and is removed after, being still empty.
    expect(fs.existsSync(path.join(tmp, "mount-seen"))).toBe(true);
    expect(fs.existsSync(path.join(worktree, ".git"))).toBe(true); // 281: the prepare step made it; it stays

    // The mounted settings.local.json is the copy with hooks removed, everything else kept.
    const seen = JSON.parse(fs.readFileSync(settingsOut, "utf8"));
    expect(seen).toEqual({ permissions: { allow: ["Bash(ls)"] } });

    // `290`: the project ships `.claude/scripts`, so the container runs Maestro's hooks from those
    // read-only copies by absolute path, and the plugin's writable copies stand down.
    expect(argv).toContain("MAESTRO_WORKER_HOOKS=project");

    // The claude invocation is the host launch, verbatim, after the image tag.
    const tail = argv.slice(argv.indexOf(tag));
    expect(tail).toEqual([
      tag,
      "claude",
      "-n",
      "e1-175",
      "--settings",
      containerSettingsOverride(root, null, root),
      "--model",
      "sonnet",
      "/maestro .claude/maestro-tasks/175-x.md",
    ]);
  });
});

describe("the launcher carries the user's status line (283)", () => {
  const TASK = ".claude/maestro-tasks/175-x.md";
  const userSettings = (value: unknown) => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify(value));
  };
  const launch = (args: string[] = []) => {
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const r = launcher(["run", "--name", "e1-283", ...args, TASK], { EXISTING_TAG: tag });
    const argv = dockerCalls()
      .filter((c) => c[0] === "run" && c.includes("-it"))
      .at(-1)!;
    return { r, argv, settings: argv[argv.indexOf("--settings") + 1]! };
  };

  it("passes the exact object on, at a launch and at a resume, with no new image tag", async () => {
    await installed();
    writeToken();
    const before = launcher(["image", "--print-tag"]).stdout;
    const line = { type: "command", command: "jq -r .model.id", padding: 2 };
    userSettings({ statusLine: line, env: { TOKEN_283: "SENTINEL-283" } });
    expect(launcher(["image", "--print-tag"]).stdout).toBe(before);
    const first = launch();
    expect(first.r.code).toBe(0);
    expect(first.settings).toBe(
      containerSettingsOverride(root, line as Parameters<typeof containerSettingsOverride>[1], root)
    );
    expect(JSON.parse(first.settings).statusLine).toEqual(line);
    expect(first.argv.join("\n") + first.r.stdout + first.r.stderr).not.toContain("SENTINEL-283");
    expect(first.r.stderr).not.toContain("status line");

    fs.writeFileSync(
      path.join(workerTranscriptDir(home, root, "e1-283"), "11111111-2222-4333-8444-555555555555.jsonl"),
      `${JSON.stringify({ type: "user", message: { role: "user", content: "x" } })}\n`
    );
    userSettings({ statusLine: { ...line, command: "echo edited" } });
    const resumed = launch(["--resume"]);
    expect(resumed.argv).toContain("--resume");
    // `406`: a resume carries Maestro's hooks and the other protections exactly as a fresh launch does.
    expect(resumed.settings).toBe(containerSettingsOverride(root, { ...line, command: "echo edited" } as never, root));
    expect(resumed.settings).toContain(`${root}/.claude/scripts/maestro-approval-guard.cjs`);
  });

  it("prints one line for a path under the host home and still launches", async () => {
    await installed();
    writeToken();
    const command = `${home}/.claude/line.sh`;
    userSettings({ statusLine: { type: "command", command } });
    const { r, settings } = launch();
    expect(r.code).toBe(0);
    expect(JSON.parse(settings).statusLine.command).toBe(command);
    const lines = r.stderr.split("\n").filter((l) => l.includes("status line"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(command);
    expect(lines[0]).toContain("not available in the container");
  });

  it.each(["settings.json", "settings.local.json"])("leaves a status line set in .claude/%s alone", async (name) => {
    await installed();
    writeToken();
    userSettings({ statusLine: { type: "command", command: "~/user.sh" } });
    const file = path.join(root, ".claude", name);
    const own = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    fs.writeFileSync(file, JSON.stringify({ ...own, statusLine: { type: "command", command: "project" } }));
    const { r, settings } = launch();
    expect(r.code).toBe(0);
    expect(settings).toBe(containerSettingsOverride(root, null, root));
    expect(r.stderr).not.toContain("status line");
  });
});

describe("the launcher's worktree mount point and settings copies (186)", () => {
  const RUN = ["run", "--name", "e1-186", ".claude/maestro-tasks/175-x.md"];

  async function ready(extra: Record<string, string> = {}) {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const worktree = `${root}-task-175`;
    return {
      worktree,
      env: { EXISTING_TAG: tag, MOUNT_POINT: worktree, MOUNT_SEEN: path.join(tmp, "mount-seen"), ...extra },
    };
  }

  it("keeps a worktree directory that has content when the container exits", async () => {
    const { worktree, env } = await ready({ WORKTREE_FILL: "1" });
    expect(launcher(RUN, env).code).toBe(0);
    expect(fs.readFileSync(path.join(worktree, "work.txt"), "utf8")).toBe("work\n");
  });

  it("keeps the task worktree when the container fails, with its exit code", async () => {
    const { worktree, env } = await ready();
    for (const status of ["1", "125"]) {
      expect(launcher(RUN, { ...env, RUN_EXIT: status }).code).toBe(Number(status));
      // 281: the prepare step made the worktree; a failed container never removes it.
      expect(fs.existsSync(path.join(worktree, ".git"))).toBe(true);
    }
  });

  it("keeps a leftover directory when docker refused to start, and the worktree after a later run", async () => {
    const { worktree, env } = await ready();
    fs.mkdirSync(worktree);
    expect(launcher(RUN, { ...env, RUN_EXIT: "125" }).code).toBe(125);
    expect(fs.existsSync(worktree)).toBe(true);
    expect(launcher(RUN, env).code).toBe(0);
    expect(fs.existsSync(path.join(worktree, ".git"))).toBe(true);
  });

  it("keeps the worktree when the pane closes (SIGHUP) while the container runs", async () => {
    const { worktree, env } = await ready({ HANG_UP: "1" });
    expect(launcher(RUN, env).code).toBe(0);
    expect(fs.existsSync(path.join(tmp, "mount-seen"))).toBe(true);
    expect(fs.existsSync(path.join(worktree, ".git"))).toBe(true);
  });

  it("a launch that stops on a broken settings.local.json creates no directory", async () => {
    const { worktree, env } = await ready();
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), "not json");
    const r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("cannot prepare settings.local.json");
    expect(fs.existsSync(worktree)).toBe(false);
  });

  it("mounts copies without the read block and leaves the host's settings files untouched", async () => {
    const { env } = await ready();
    const shared = path.join(root, ".claude", "settings.json");
    const local = path.join(root, ".claude", "settings.local.json");
    const config = JSON.parse(fs.readFileSync(shared, "utf8"));
    config.permissions = { ...config.permissions, blockReadsOutsideWorkingDirectories: true };
    fs.writeFileSync(shared, JSON.stringify(config));
    fs.writeFileSync(local, JSON.stringify({ permissions: { blockReadsOutsideWorkingDirectories: true } }));
    const before = [shared, local].map((f) => fs.readFileSync(f, "utf8"));
    const sharedSeen = path.join(tmp, "shared-seen.json");
    const localSeen = path.join(tmp, "local-seen.json");

    const r = launcher(RUN, { ...env, PROJECT_SETTINGS_OUT: sharedSeen, SETTINGS_OUT: localSeen });

    expect(r.code).toBe(0);
    const seen = JSON.parse(fs.readFileSync(sharedSeen, "utf8"));
    expect(seen.permissions).not.toHaveProperty("blockReadsOutsideWorkingDirectories");
    // `290`: Maestro's own hooks are left out of the copy; the container registers them by absolute
    // read-only path through --settings instead.
    expect(config.hooks).toBeDefined();
    expect(JSON.stringify(seen)).not.toContain(".claude/scripts/maestro-");
    expect(JSON.parse(fs.readFileSync(localSeen, "utf8"))).toEqual({ permissions: {} });
    expect([shared, local].map((f) => fs.readFileSync(f, "utf8"))).toEqual(before);
  });

  it("mounts a copy of settings.json without Maestro's hooks, keeping the project's own (290)", async () => {
    const { env } = await ready();
    const shared = path.join(root, ".claude", "settings.json");
    const config = JSON.parse(fs.readFileSync(shared, "utf8"));
    const own = { type: "command", command: "node tools/own-hook.js" };
    config.hooks.Stop = [...(config.hooks.Stop ?? []), { hooks: [own] }];
    fs.writeFileSync(shared, JSON.stringify(config));
    const before = fs.readFileSync(shared, "utf8");
    const sharedSeen = path.join(tmp, "shared-seen.json");

    expect(launcher(RUN, { ...env, PROJECT_SETTINGS_OUT: sharedSeen }).code).toBe(0);
    const argv = dockerCalls().find((c) => c.includes("-it"))!;
    expect(argv).not.toContain(`${shared}:${shared}:ro`);
    const seen = JSON.parse(fs.readFileSync(sharedSeen, "utf8"));
    expect(JSON.stringify(seen)).not.toContain(".claude/scripts/maestro-");
    expect(seen.hooks.Stop).toEqual([{ hooks: [own] }]);
    expect(fs.readFileSync(shared, "utf8")).toBe(before);
  });

  it("mounts settings.json itself when it has neither a read block nor Maestro's hooks", async () => {
    const { env } = await ready();
    const shared = path.join(root, ".claude", "settings.json");
    fs.writeFileSync(shared, JSON.stringify({ permissions: { allow: ["Bash(ls)"] } }));
    expect(launcher(RUN, env).code).toBe(0);
    const argv = dockerCalls().find((c) => c.includes("-it"))!;
    expect(argv).toContain(`${shared}:${shared}:ro`);
  });
});

describe("the launcher names what changed when the image is missing (184)", () => {
  const RUN = ["run", "--name", "e1-184", ".claude/maestro-tasks/175-x.md"];

  async function ready(): Promise<string> {
    await installed();
    writeToken();
    return launcher(["image", "--print-tag"]).stdout.trim();
  }

  function inspectLine(labels: Record<string, string> | null, created = "2026-01-01T00:00:00Z"): string {
    return `${created}|${JSON.stringify({ Labels: labels })}`;
  }

  it("names each differing tag input of the project's older labelled image", async () => {
    const tag = await ready();
    const older = { claude: "2.1.100" };
    const r = launcher(RUN, {
      EXISTING_TAG: "",
      LS_OUT: "maestro-worker-old:abc\n",
      INSPECT_OUT: inspectLine({
        [PROJECT_LABEL]: projectLabelFor(root),
        [TAG_INPUTS_LABEL]: JSON.stringify(older),
      }),
    });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(`the worker image ${tag} does not exist`);
    expect(r.stderr).toContain("maestro-worker-old:abc");
    expect(r.stderr).toContain("claude: 2.1.100 -> 2.1.322");
    expect(dockerCalls().some((c) => c.includes("-it"))).toBe(false);
  });

  it("an older image without the inputs label, or of another project, gets the original message", async () => {
    const tag = await ready();
    const original = `the worker image ${tag} does not exist. Build it first: node .claude/scripts/maestro-worker-runtime.cjs image\n`;
    for (const labels of [{ [PROJECT_LABEL]: projectLabelFor(root) }, null, { [PROJECT_LABEL]: "other-project" }]) {
      const r = launcher(RUN, {
        EXISTING_TAG: "",
        LS_OUT: "maestro-worker-old:abc\n",
        INSPECT_OUT: inspectLine(labels),
      });
      expect(r.code).toBe(1);
      expect(r.stderr).toBe(`maestro-worker-runtime: ${original}`);
    }
    const none = launcher(RUN, { EXISTING_TAG: "" });
    expect(none.stderr).toBe(`maestro-worker-runtime: ${original}`);
  });

  it("the build records the tag inputs and the project on the image as labels", async () => {
    const tag = await ready();
    const r = launcher(["image"], { EXISTING_TAG: "" });
    expect(r.code).toBe(0);
    const build = dockerCalls().find((c) => c[0] === "build")!;
    const labels = build.filter((_, i) => build[i - 1] === "--label");
    expect(labels).toContain(`${PROJECT_LABEL}=${projectLabelFor(root)}`);
    const inputs = labels.find((l) => l.startsWith(`${TAG_INPUTS_LABEL}=`))!;
    const recorded = JSON.parse(inputs.slice(TAG_INPUTS_LABEL.length + 1)) as Record<string, unknown>;
    expect(recorded.claude).toBe("2.1.322");
    expect(build[2]).toBe(tag);
  });
});

describe("the launcher refuses an image missing a host plugin (176)", () => {
  async function withUserPlugin(): Promise<string> {
    await installed();
    writeToken();
    const dir = path.join(home, ".claude", "plugins", "cache", "m", "agents", "1.0.0");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({ enabledPlugins: { "agents@m": true } })
    );
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: { "agents@m": [{ scope: "user", installPath: dir, version: "1.0.0" }] } })
    );
    return launcher(["image", "--print-tag"]).stdout.trim();
  }

  it("a user-scope plugin is in the image tag, and the probe checks it in the image", async () => {
    const tag = await withUserPlugin();
    const r = launcher(["run", "--name", "e1-176", ".claude/maestro-tasks/175-x.md"], { EXISTING_TAG: tag });
    expect(r.code).toBe(0);
    const probe = dockerCalls().find((c) => c[0] === "run" && c[3] === "sh");
    expect(probe).toBeDefined();
    expect(probe![probe!.indexOf("-c") + 1]).toContain("agents@m");
    // The image runs only after the probe.
    expect(dockerCalls().some((c) => c.includes("-it"))).toBe(true);
  });

  it("names the missing plugin and the fix, and starts no worker", async () => {
    const tag = await withUserPlugin();
    const r = launcher(["run", "--name", "e1-176", ".claude/maestro-tasks/175-x.md"], {
      EXISTING_TAG: tag,
      PROBE_OUT: "agents@m\n",
    });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("agents@m");
    expect(r.stderr).toContain("maestro-worker-runtime.cjs image");
    expect(dockerCalls().some((c) => c.includes("-it"))).toBe(false);
    expect(fs.existsSync(`${root}-task-175`)).toBe(false);
  });

  it("refuses when the probe itself fails", async () => {
    const tag = await withUserPlugin();
    const r = launcher(["run", "--name", "e1-176", ".claude/maestro-tasks/175-x.md"], {
      EXISTING_TAG: tag,
      PROBE_EXIT: "3",
    });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("cannot check the plugins");
    expect(dockerCalls().some((c) => c.includes("-it"))).toBe(false);
  });
});

describe("the launcher's resume mode and kept transcript (188)", () => {
  const SID = "0b8c2f4e-1111-4222-8333-444455556666";
  const RESUME = ["run", "--name", "e1-188", "--resume", ".claude/maestro-tasks/175-x.md"];
  const FRESH = ["run", "--name", "e1-188", ".claude/maestro-tasks/175-x.md"];

  function keepConversation(name: string): string {
    const dir = workerTranscriptDir(home, root, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${SID}.jsonl`), "{}\n");
    return dir;
  }
  /** Every file under the host's worker transcript area, read as text (for the no-token check). */
  function keptFiles(): string[] {
    const area = path.join(home, ".cache", "maestro");
    return fs.existsSync(area) ? walk(area) : [];
  }

  it("with no kept conversation it stops before docker and starts no container", async () => {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const r = launcher(RESUME, { EXISTING_TAG: tag });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('no kept conversation for worker "e1-188"');
    expect(r.stderr).toContain("Start it fresh without --resume");
    expect(dockerCalls().some((c) => c[0] === "run")).toBe(false);
  });

  it("with a kept conversation it runs claude --resume <session id>, sends no task prompt, mounts only the transcript", async () => {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const dir = keepConversation("e1-188");
    const r = launcher(RESUME, { EXISTING_TAG: tag });

    expect(r.code).toBe(0);
    const argv = dockerCalls().find((c) => c[0] === "run" && c.includes("-it"));
    expect(argv).toBeDefined();
    const tail = argv.slice(argv.indexOf(tag));
    expect(tail.slice(0, 4)).toEqual([tag, "claude", "--resume", SID]);
    expect(tail).toContain("e1-188");
    expect(tail.some((a) => a.startsWith("/maestro"))).toBe(false);

    const mounts = argv.filter((_, i) => argv[i - 1] === "-v");
    expect(mounts).toContain(`${dir}:${containerTranscriptDir(root)}`);
    // the container's home is not mounted beyond the transcript directory and (237) the read-only approvals
    // folder, always mounted so the approval guard sees the container's protections hold: no ~/.claude.json, no plugins
    expect(
      mounts
        .filter((m) => m.includes(":/home/worker"))
        .map((m) => m.split(":")[1])
        .sort()
    ).toEqual([containerTranscriptDir(root), CONTAINER_APPROVALS_DIR].sort());
    expect(mounts.some((m) => m.endsWith(`:${CONTAINER_APPROVALS_DIR}:ro`))).toBe(true);
    expect(mounts.some((m) => m.includes(".claude.json"))).toBe(false);
  });

  it("a fresh launch creates the empty transcript directory, and the token is written to no file under the kept area", async () => {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const r = launcher(FRESH, { EXISTING_TAG: tag });
    expect(r.code).toBe(0);
    const dir = workerTranscriptDir(home, root, "e1-188");
    expect(fs.existsSync(dir)).toBe(true);
    const argv = dockerCalls().find((c) => c[0] === "run" && c.includes("-it"));
    // `292`: a fresh launch starts in the task worktree, so the kept transcript is mounted at that folder's key
    expect(argv).toContain(`${dir}:${containerTranscriptDir(`${root}-task-175`)}`);
    expect(argv.join("\n")).not.toContain(TOKEN);

    // after a run with a token, nothing under ~/.cache/maestro holds the token or a credentials file
    for (const f of keptFiles()) {
      expect(fs.readFileSync(f, "utf8")).not.toContain(TOKEN);
      expect(path.basename(f)).not.toMatch(/credentials|\.claude\.json|worker-token/);
    }
  });
});

describe("the launcher image command (175)", () => {
  it("reuses an existing image for unchanged inputs and rebuilds after a plugin version bump", async () => {
    await installed();
    const installedFile = path.join(home, ".claude", "plugins", "installed_plugins.json");
    const writeInstalled = (version: string) => {
      fs.mkdirSync(path.dirname(installedFile), { recursive: true });
      const dir = path.join(home, ".claude", "plugins", "cache", "m", "p", version);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "hook.cjs"), "module.exports = {};\n");
      fs.writeFileSync(
        installedFile,
        JSON.stringify({ version: 2, plugins: { "p@m": [{ scope: "user", installPath: dir, version }] } })
      );
    };
    writeInstalled("1.0.0");
    fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "p@m": true } }));

    const tag1 = launcher(["image", "--print-tag"]).stdout.trim();
    expect(tag1).toMatch(/^maestro-worker-/);

    const reuse = launcher(["image"], { EXISTING_TAG: tag1 });
    expect(reuse.code).toBe(0);
    expect(reuse.stdout).toContain("reusing");
    expect(dockerCalls().some((c) => c[0] === "build")).toBe(false);

    writeInstalled("1.0.1");
    const tag2 = launcher(["image", "--print-tag"]).stdout.trim();
    expect(tag2).not.toBe(tag1);
    const rebuild = launcher(["image"], { EXISTING_TAG: tag1 });
    expect(rebuild.code).toBe(0);
    const build = dockerCalls().find((c) => c[0] === "build");
    expect(build?.[2]).toBe(tag2);
  });

  it("a rebuild prunes the project's superseded images, never the build cache, and names the command (282)", async () => {
    await installed();
    writeToken();
    const old = "maestro-worker-p:superseded";
    const inspect = `sha256:old|1000|${JSON.stringify({ Labels: { [PROJECT_LABEL]: projectLabelFor(root) } })}`;
    const rebuild = launcher(["image"], { EXISTING_TAG: old, LS_OUT: `${old}\n`, INSPECT_OUT: inspect });
    expect(rebuild.code, rebuild.stdout + rebuild.stderr).toBe(0);
    const calls = dockerCalls();
    expect(calls.some((c) => c[0] === "build")).toBe(true);
    expect(calls.some((c) => c[0] === "image" && c[1] === "rm" && c[2] === old)).toBe(true);
    expect(calls.some((c) => c[0] === "builder")).toBe(false);
    expect(rebuild.stdout).toContain("prune --build-cache");
    expect(rebuild.stdout).toContain("shared by every project");
  });

  it("an up-to-date image is reused with no prune (282)", async () => {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const reuse = launcher(["image"], { EXISTING_TAG: tag });
    expect(reuse.stdout).toContain("reusing");
    expect(dockerCalls().some((c) => (c[0] === "image" && c[1] === "rm") || c[0] === "builder")).toBe(false);
  });

  it("a failed prune after a rebuild leaves the build's exit code at 0 (282)", async () => {
    await installed();
    writeToken();
    const old = "maestro-worker-p:superseded-fail";
    const inspect = `sha256:old|1000|${JSON.stringify({ Labels: { [PROJECT_LABEL]: projectLabelFor(root) } })}`;
    // no EXISTING_TAG: the tag is not there, so it builds; every 'image rm' of the old tag fails in the stub
    const rebuild = launcher(["image"], { LS_OUT: `${old}\n`, INSPECT_OUT: inspect });
    expect(rebuild.stdout, rebuild.stderr).toContain("built");
    expect(rebuild.code, rebuild.stdout + rebuild.stderr).toBe(0);
    expect(dockerCalls().some((c) => c[0] === "image" && c[1] === "rm" && c[2] === old)).toBe(true);
  });

  it("the build context carries no token: no file in it contains the worker token", async () => {
    await installed();
    writeToken();
    const pluginDir = path.join(home, ".claude", "plugins", "cache", "m", "p", "1.0.0");
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, "hook.cjs"), "module.exports = {};\n");
    fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: { "p@m": [{ scope: "user", installPath: pluginDir, version: "1.0.0" }] } })
    );
    fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "p@m": true } }));

    const ctxOut = path.join(tmp, "ctx-copy");
    const r = launcher(["image"], { EXISTING_TAG: "", CTX_OUT: ctxOut });
    expect(r.code).toBe(0);
    expect(r.stdout + r.stderr).not.toContain(TOKEN);

    const files = walk(ctxOut);
    expect(files.length).toBeGreaterThan(0);
    expect(files.some((f) => path.basename(f) === "Dockerfile")).toBe(true);
    expect(files.some((f) => f.endsWith(path.join("plugins", "m", "p", "1.0.0", "hook.cjs")))).toBe(true);
    for (const f of files) {
      expect(path.basename(f)).not.toMatch(/worker-token|credentials|\.env/);
      expect(fs.readFileSync(f, "utf8")).not.toContain(TOKEN);
    }
  });
});

describe("the launcher accepts a repository reached through a symlinked path (317)", () => {
  // The test makes its own link, so git (which records resolved paths) and the launcher (which is given
  // the link) disagree on every platform, not only where the temp folder is itself a link (macOS).
  let realBase: string;
  beforeEach(() => {
    realBase = path.join(fs.realpathSync(tmp), "real");
    fs.mkdirSync(realBase);
    const link = path.join(tmp, "link");
    fs.symlinkSync(realBase, link);
    root = path.join(link, "p");
    fs.mkdirSync(root);
    execFileSync("git", ["init", "-q"], { cwd: root });
  });

  const tryLaunch = () => {
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    const r = launcher(["run", "--name", "e1-175", "--model", "sonnet", ".claude/maestro-tasks/175-x.md"], {
      EXISTING_TAG: tag,
    });
    const agent = dockerCalls().find((c) => c[0] === "run" && c.includes("-it"));
    const mounts = agent ? agent.filter((_, i) => agent[i - 1] === "-v") : [];
    return { r, agent, mounts };
  };

  it("launches, with .git/worktrees read-only and only the task's own entry writable, both under the given root", async () => {
    await installed();
    writeToken();
    const { r, agent, mounts } = tryLaunch();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("could not create the task worktree");
    expect(agent).toBeDefined();
    // git recorded the resolved path; the launcher still mounts at the path it was given.
    const gitFile = fs.readFileSync(path.join(`${root}-task-175`, ".git"), "utf8");
    expect(gitFile).toContain(path.join(realBase, "p", ".git", "worktrees", "p-task-175"));
    const worktrees = path.join(root, ".git", "worktrees");
    const own = path.join(worktrees, "p-task-175");
    expect(mounts).toContain(`${worktrees}:${worktrees}:ro`);
    expect(mounts).toContain(`${own}:${own}`);
    expect(mounts.filter((m) => m.startsWith(`${worktrees}`) && !m.endsWith(":ro"))).toEqual([`${own}:${own}`]);
  });

  it("still refuses a task worktree whose .git names a sibling worktree's entry, and starts no agent", async () => {
    await installed();
    writeToken();
    const sibling = `${root}-task-999`;
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "i"], {
      cwd: root,
    });
    execFileSync("git", ["worktree", "add", "-q", "-b", "task-999", sibling], { cwd: root });
    const siblingAdmin = path.join(realBase, "p", ".git", "worktrees", "p-task-999");
    expect(fs.existsSync(siblingAdmin)).toBe(true);
    const task = `${root}-task-175`;
    fs.mkdirSync(task);
    fs.writeFileSync(path.join(task, ".git"), `gitdir: ${siblingAdmin}\n`);
    const { r, agent } = tryLaunch();
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("could not create the task worktree");
    expect(agent).toBeUndefined();
    expect(fs.readFileSync(path.join(siblingAdmin, "gitdir"), "utf8").trim()).toBe(
      path.join(realBase, "p-task-999", ".git")
    );
  });
});

describe("the launcher starts the worker in its own task worktree (292)", () => {
  const RUN = ["run", "--name", "e1-292", ".claude/maestro-tasks/175-x.md"];

  async function ready() {
    await installed();
    writeToken();
    const tag = launcher(["image", "--print-tag"]).stdout.trim();
    return { worktree: `${root}-task-175`, env: { EXISTING_TAG: tag } };
  }
  const runArgv = () => dockerCalls().find((c) => c[0] === "run" && c.includes("-it"))!;
  /** The docker stub also copies the managed settings file it is given (read at the `run`) into `MANAGED_OUT`. */
  const captureManaged = () => {
    fs.writeFileSync(
      path.join(bin, "docker"),
      fs
        .readFileSync(path.join(bin, "docker"), "utf8")
        .replace(
          "    printf '%s' \"$CLAUDE_CODE_OAUTH_TOKEN\"",
          '    for a in "$@"; do case "$a" in *:/etc/claude-code/managed-settings.json:ro) cp "${a%%:*}" "$MANAGED_OUT" ;; esac; done\n    printf \'%s\' "$CLAUDE_CODE_OAUTH_TOKEN"'
        )
    );
  };
  const recordFiles = () => {
    const dir = path.join(home, ".config", "maestro", "launches");
    return fs.existsSync(dir) ? walk(dir).filter((f) => f.endsWith(".json")) : [];
  };
  /** Commits the install; the git-ignored settings.local.json stays untracked unless `trackLocal`. */
  const commitAll = (trackLocal = false) => {
    execFileSync("git", ["add", "-f", "-A"], { cwd: root });
    if (!trackLocal)
      execFileSync("git", ["rm", "-q", "--cached", "--ignore-unmatch", ".claude/settings.local.json"], { cwd: root });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x"], { cwd: root });
  };

  it("starts in the worktree with CLAUDE_PROJECT_DIR set, the main checkout as the extra directory, and records launch_dir", async () => {
    const { worktree, env } = await ready();
    expect(launcher(RUN, env).code).toBe(0);
    const argv = runArgv();
    expect(argv[argv.indexOf("-w") + 1]).toBe(worktree);
    expect(argv).toContain(`CLAUDE_PROJECT_DIR=${worktree}`);
    const settings = JSON.parse(argv[argv.indexOf("--settings") + 1]!);
    expect(settings.permissions.additionalDirectories).toEqual([root]);
    // `406`: Maestro's hooks are in the launch settings too, from the main checkout, never the worktree's copies.
    expect(JSON.stringify(settings)).toContain(`${root}/.claude/scripts/maestro-`);
    expect(JSON.stringify(settings)).not.toContain(`${worktree}/.claude/scripts/`);
    const files = recordFiles();
    expect(files).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(files[0]!, "utf8"))).toMatchObject({
      runtime: "docker",
      launch_dir: "task-worktree",
    });
  });

  it("mounts Maestro's hooks as a managed settings file, read-only, by absolute path under the main checkout", async () => {
    const { env } = await ready();
    expect(launcher(RUN, env).code).toBe(0);
    const argv = runArgv();
    const mount = argv
      .filter((_, i) => argv[i - 1] === "-v")
      .find((m) => m.endsWith(":/etc/claude-code/managed-settings.json:ro"));
    expect(mount).toBeDefined();
    expect(argv).toContain("MAESTRO_WORKER_HOOKS=project");
  });

  it("mounts the filtered settings.local.json over the worktree's own ignored copy, only where one exists", async () => {
    const { worktree, env } = await ready();
    // the prepare step copies nothing here, so create the file the way a project with a git-ignored copy has it
    const seen = path.join(tmp, "wt-local-seen.json");
    const stub = (n: string) => path.join(worktree, ".claude", n);
    expect(launcher(RUN, env).code).toBe(0);
    expect(runArgv().some((a) => a.endsWith(`:${stub("settings.local.json")}:ro`))).toBe(false);
    fs.rmSync(path.join(tmp, "docker.log"));
    fs.mkdirSync(path.join(worktree, ".claude"), { recursive: true });
    fs.writeFileSync(
      stub("settings.local.json"),
      JSON.stringify({ hooks: { Stop: [] }, permissions: { allow: ["Bash(x)"] } })
    );
    expect(launcher(RUN, { ...env, SETTINGS_OUT: seen }).code).toBe(0);
    const targets = runArgv()
      .filter((_, i) => runArgv()[i - 1] === "-v")
      .filter((m) => m.endsWith(`:${stub("settings.local.json")}:ro`));
    expect(targets).toHaveLength(1);
    // the file mounted over it is main's filtered copy: no hooks, no read block
    expect(JSON.parse(fs.readFileSync(seen, "utf8"))).not.toHaveProperty("hooks");
  });

  it("refuses, with the way out, when the worktree's tracked settings.json carries the read block", async () => {
    const { env } = await ready();
    const shared = path.join(root, ".claude", "settings.json");
    const config = JSON.parse(fs.readFileSync(shared, "utf8"));
    config.permissions = { ...config.permissions, blockReadsOutsideWorkingDirectories: true };
    fs.writeFileSync(shared, JSON.stringify(config));
    commitAll();
    const r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("blockReadsOutsideWorkingDirectories");
    expect(r.stderr).toContain("settings.local.json");
    expect(runArgv()).toBeUndefined();
  });

  it("a record with no launch_dir (a worker from before 292) resumes in the old layout, and a new one resumes where it began", async () => {
    const { env } = await ready();
    expect(launcher(RUN, env).code).toBe(0);
    const [file] = recordFiles();
    const record = JSON.parse(fs.readFileSync(file!, "utf8"));
    const transcript = workerTranscriptDir(home, root, "e1-292");
    fs.mkdirSync(transcript, { recursive: true });
    fs.writeFileSync(path.join(transcript, "11111111-2222-3333-4444-555555555555.jsonl"), "{}\n");
    const RESUME = ["run", "--name", "e1-292", "--resume", ".claude/maestro-tasks/175-x.md"];

    // new record: the resume starts in the worktree and mounts the worktree's transcript key
    fs.rmSync(dockerLog);
    expect(launcher(RESUME, env).code).toBe(0);
    let argv = runArgv();
    expect(argv[argv.indexOf("-w") + 1]).toBe(`${root}-task-175`);
    expect(argv).toContain(`${transcript}:${containerTranscriptDir(`${root}-task-175`)}`);

    // old record: no launch_dir, so the repo root and its transcript key, as before
    delete record.launch_dir;
    fs.writeFileSync(file!, JSON.stringify(record));
    fs.rmSync(dockerLog);
    expect(launcher(RESUME, env).code).toBe(0);
    argv = runArgv();
    expect(argv[argv.indexOf("-w") + 1]).toBe(root);
    expect(argv.some((a) => a.startsWith("CLAUDE_PROJECT_DIR="))).toBe(false);
    expect(argv).toContain(`${transcript}:${containerTranscriptDir(root)}`);
    // the record's layout is not rewritten by a resume
    expect(JSON.parse(fs.readFileSync(file!, "utf8"))).not.toHaveProperty("launch_dir");
  });

  it("mounts nothing over the worktree's tracked .claude/settings.json or .claude/scripts, and no Maestro record folder is in its .claude", async () => {
    const { worktree, env } = await ready();
    commitAll(); // the worktree is created from HEAD at launch, so its settings and scripts are tracked there
    expect(launcher(RUN, env).code).toBe(0);
    // precondition: the worktree is a checkout that carries its tracked settings and scripts mirror
    expect(fs.existsSync(path.join(worktree, ".claude", "settings.json"))).toBe(true);
    expect(fs.existsSync(path.join(worktree, ".claude", "scripts"))).toBe(true);
    // a mount argument is source:target[:ro]; no path here has a colon
    const targets = runArgv()
      .filter((_, i, a) => a[i - 1] === "-v")
      .map((m) => m.split(":")[1]!);
    const tracked = [path.join(worktree, ".claude", "settings.json"), path.join(worktree, ".claude", "scripts")];
    expect(targets.filter((t) => tracked.some((p) => t === p || t.startsWith(`${p}/`)))).toEqual([]);
    // every record the launcher or its hooks write lands in main; none is created under the worktree's .claude
    for (const name of ["status.json", "epics", "channels", "maestro-metrics", "logs", "maestro_sessions"])
      expect(fs.existsSync(path.join(worktree, ".claude", name)), name).toBe(false);
  });
  it("refuses when an overlay target, or a folder above it, in the worktree is a symbolic link", async () => {
    const { worktree, env } = await ready();
    expect(launcher(RUN, env).code).toBe(0); // the first launch makes the worktree
    const guard = path.join(root, ".claude", "scripts", "maestro-approval-guard.cjs");
    fs.mkdirSync(path.join(worktree, ".claude"), { recursive: true });
    fs.rmSync(dockerLog);
    const local = path.join(worktree, ".claude", "settings.local.json");
    fs.symlinkSync(guard, local);
    let r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("symbolic link");
    expect(r.stderr).toContain("settings.local.json");
    expect(runArgv()).toBeUndefined();
    fs.unlinkSync(local);
    fs.rmSync(dockerLog);
    // the settings.json target
    fs.rmSync(path.join(worktree, ".claude", "settings.json"), { force: true });
    fs.symlinkSync(guard, path.join(worktree, ".claude", "settings.json"));
    r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("settings.json");
    expect(runArgv()).toBeUndefined();
    fs.rmSync(dockerLog);
    // a link for the .claude folder itself
    fs.rmSync(path.join(worktree, ".claude"), { recursive: true, force: true });
    fs.symlinkSync(path.join(root, ".claude"), path.join(worktree, ".claude"));
    r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("symbolic link");
    expect(runArgv()).toBeUndefined();
  });

  it("refuses when the worktree's settings.local.json is tracked by git", async () => {
    const { env } = await ready();
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), JSON.stringify({ permissions: {} }));
    commitAll(true);
    const r = launcher(RUN, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("tracked by git");
    expect(runArgv()).toBeUndefined();
  });

  it("refuses, and starts no agent, when git ls-files exits 128 (not 1) for an overlay target: not 'untracked'", async () => {
    const { worktree, env } = await ready();
    expect(launcher(RUN, env).code).toBe(0); // the first launch makes the worktree
    // a git stub on PATH: ls-files fails with status 128, every other git call is the real one
    const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
    writeStub(
      "git",
      `case " $* " in *" ls-files "*) echo "fatal: simulated" >&2; exit 128 ;; esac\nexec ${realGit} "$@"`
    );
    fs.mkdirSync(path.join(worktree, ".claude"), { recursive: true });
    for (const rel of ["settings.local.json", "settings.json"]) {
      fs.rmSync(dockerLog, { force: true });
      fs.writeFileSync(path.join(worktree, ".claude", rel), JSON.stringify({ permissions: { allow: [] } }));
      const r = launcher(RUN, env);
      expect(r.code, rel).toBe(1);
      expect(r.stderr, rel).toContain("git ls-files failed");
      expect(r.stderr, rel).toContain("the worker was not started");
      expect(runArgv(), rel).toBeUndefined();
      fs.rmSync(path.join(worktree, ".claude", rel));
    }
  });

  it("mounts the managed settings with the launch's pins when the project has no Maestro hooks, and no hooks in it", async () => {
    const { env } = await ready();
    fs.rmSync(path.join(root, ".claude", "scripts", "maestro-step0.cjs"), { force: true });
    const managed = path.join(tmp, "managed-seen-nohooks.json");
    captureManaged();
    expect(launcher(RUN, { ...env, MANAGED_OUT: managed }).code).toBe(0);
    const argv = runArgv();
    expect(argv.some((a) => a.endsWith(":/etc/claude-code/managed-settings.json:ro"))).toBe(true);
    const json = JSON.parse(fs.readFileSync(managed, "utf8"));
    expect(json).not.toHaveProperty("hooks");
    expect(json.env.MAESTRO_WORKER_RUNTIME).toBe("docker");
    expect(argv).toContain("MAESTRO_WORKER_RUNTIME=docker");
  });

  it("pins the launch's guard variables in the managed settings env", async () => {
    const { env } = await ready();
    const managed = path.join(tmp, "managed-seen.json");
    captureManaged();
    expect(launcher(RUN, { ...env, MANAGED_OUT: managed }).code).toBe(0);
    const argv = runArgv();
    const pinned = JSON.parse(fs.readFileSync(managed, "utf8")).env as Record<string, string>;
    expect(pinned.MAESTRO_WORKER_RUNTIME).toBe("docker");
    expect(pinned.MAESTRO_WORKER_HOOKS).toBe("project");
    for (const [k, v] of Object.entries(pinned)) expect(argv).toContain(`${k}=${v}`);
    expect(Object.keys(pinned).every((k) => /^(MAESTRO_|GIT_|CLAUDE_GUARDRAILS$)/.test(k))).toBe(true);
    expect(JSON.stringify(pinned)).not.toContain(TOKEN);
  });
});
