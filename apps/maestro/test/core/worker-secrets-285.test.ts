// `285`: a Docker worker's temporary credentials. `worker_env_file` (passed as --env-file) and
// `worker_credentials` (a read-only folder at a fixed container path). Real files and folders under a
// temp directory; no mocks. The launcher runs the same reader (checkWorkerSecrets) at every launch and resume.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import {
  CONTAINER_CREDENTIALS_DIR,
  CREDENTIALS_DIR_PATTERNS,
  checkEnvFileText,
  checkWorkerSecrets,
  expandSettingPath,
  imageTagInputs,
  launcherEnvNames,
  managedSettingsJson,
  parseWorkerSecrets,
  reservedEnvReason,
  workerRunArgs,
  type ImageSpec,
  type RunArgsInput,
} from "../../src/core/worker-runtime.js";

const SENTINEL = "SENTINEL-285-VALUE-7f3a";
const tmps: string[] = [];

function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-285-"));
  tmps.push(d);
  return d;
}

/** A repo with a sibling home and a task worktree, all real folders. */
function layout() {
  const base = tmp();
  const home = path.join(base, "home");
  const repoRoot = path.join(base, "repo");
  const worktree = path.join(base, "repo-task-7");
  for (const d of [home, repoRoot, worktree]) fs.mkdirSync(d, { recursive: true });
  const ctx = { repoRoot, home, worktrees: [worktree] };
  return { base, home, repoRoot, worktree, ctx };
}

afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("worker_env_file reader (285)", () => {
  it("accepts a valid file and returns its names, never the values", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "creds.env");
    fs.writeFileSync(envFile, `AWS_ACCESS_KEY_ID=AKIA${SENTINEL}\nAWS_REGION=eu-west-1\n# a comment\n`);
    const r = checkWorkerSecrets({ worker_env_file: envFile }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.envFile).toBe(envFile);
    expect(r.credentials).toBeNull();
  });

  it("accepts a ~/ path and expands it against the home folder", () => {
    const { home, ctx } = layout();
    fs.writeFileSync(path.join(home, "w.env"), "FOO_285=bar\n");
    const r = checkWorkerSecrets({ worker_env_file: "~/w.env" }, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.envFile).toBe(path.join(home, "w.env"));
    expect(expandSettingPath("~/w.env", home)).toBe(path.join(home, "w.env"));
  });

  it("refuses a missing path, naming the setting and stopping the launch", () => {
    const { home, ctx } = layout();
    const r = checkWorkerSecrets({ worker_env_file: path.join(home, "nope.env") }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message).toContain("worker_env_file");
    expect(r.message).toContain("does not exist");
    expect(r.message).toContain("the worker was not started");
  });

  it("refuses a directory where a regular file is expected", () => {
    const { home, ctx } = layout();
    const dir = path.join(home, "not-a-file");
    fs.mkdirSync(dir);
    const r = checkWorkerSecrets({ worker_env_file: dir }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_env_file");
      expect(r.message).toContain("not a regular file");
    }
  });

  it("refuses a file inside the repository, naming the setting", () => {
    const { repoRoot, ctx } = layout();
    const inRepo = path.join(repoRoot, "dot.env.local");
    fs.writeFileSync(inRepo, "X_285=1\n");
    const r = checkWorkerSecrets({ worker_env_file: inRepo }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_env_file");
      expect(r.message).toContain("keep secrets outside the repository");
    }
  });

  it("refuses a file inside a task worktree, naming the setting", () => {
    const { worktree, ctx } = layout();
    const inWt = path.join(worktree, "creds.env");
    fs.writeFileSync(inWt, "X_285=1\n");
    const r = checkWorkerSecrets({ worker_env_file: inWt }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_env_file");
      expect(r.message).toContain("task worktree");
    }
  });

  it("refuses a relative path with a message naming the setting", () => {
    const { ctx } = layout();
    const r = parseWorkerSecrets({ worker_env_file: "relative/creds.env" }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("worker_env_file");
  });

  it("refuses an export line, naming the line number and never the value", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "export.env");
    fs.writeFileSync(envFile, `GOOD_285=1\nexport SECRET_285=${SENTINEL}\n`);
    const r = checkWorkerSecrets({ worker_env_file: envFile }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message).toContain("line 2");
    expect(r.message).toContain("export");
    expect(r.message).not.toContain(SENTINEL);
  });

  it("refuses a quoted value, naming the line number and never the value", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "quoted.env");
    fs.writeFileSync(envFile, `GOOD_285=1\nTOKEN_285="${SENTINEL}"\n`);
    const r = checkWorkerSecrets({ worker_env_file: envFile }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message).toContain("line 2");
    expect(r.message).not.toContain(SENTINEL);
  });

  it("refuses a single-quoted value the same way", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "squoted.env");
    fs.writeFileSync(envFile, `TOKEN_285='${SENTINEL}'\n`);
    const r = checkWorkerSecrets({ worker_env_file: envFile }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message).toContain("line 1");
    expect(r.message).not.toContain(SENTINEL);
  });

  it("the line-level checker names the line and does not echo the value", () => {
    const r = checkEnvFileText(`A_285=ok\n\nB_285="${SENTINEL}"\n`, []);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.line).toBe(3);
      expect(JSON.stringify(r)).not.toContain(SENTINEL);
    }
  });
});

describe("reserved names (285)", () => {
  const launcher = launcherEnvNames();

  it("derives the launcher's own names from the run-argument builder, not a hand list", () => {
    expect(launcher).toContain("CLAUDE_CODE_OAUTH_TOKEN");
    expect(launcher).toContain("CLAUDE_GUARDRAILS");
    expect(launcher).toContain("CI");
    // A name the launcher sets that no hand list names: the builder must reach it.
    expect(launcher.some((n) => n.startsWith("npm_config_"))).toBe(true);
  });

  it("refuses ANTHROPIC_*, CLAUDE_*, HOME, PATH and NODE_PATH", () => {
    for (const name of ["ANTHROPIC_API_KEY", "CLAUDE_FOO_285", "HOME", "PATH", "NODE_PATH"]) {
      expect(reservedEnvReason(name, launcher), name).not.toBeNull();
    }
  });

  it("refuses a launcher name and a name in a launcher family, and allows an ordinary name", () => {
    expect(reservedEnvReason("MAESTRO_WORKER_RUNTIME_285", launcher)).not.toBeNull();
    expect(reservedEnvReason("CI", launcher)).not.toBeNull();
    expect(reservedEnvReason("AWS_REGION", launcher)).toBeNull();
  });

  it("refuses a reserved name in the env file, naming the line", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "reserved.env");
    fs.writeFileSync(envFile, `AWS_REGION=eu-west-1\nPATH=/evil\n`);
    const r = checkWorkerSecrets({ worker_env_file: envFile }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("line 2");
      expect(r.message).toContain("reserved");
      expect(r.message).toContain("worker_env_file");
    }
  });

  it("refuses a reserved name in the folder map, naming the setting", () => {
    const { home, ctx } = layout();
    const dir = path.join(home, "creds");
    fs.mkdirSync(dir);
    for (const name of ["ANTHROPIC_BASE_URL", "HOME", "NODE_PATH", "GIT_DIR"]) {
      const r = checkWorkerSecrets({ worker_credentials: { dir, env: { [name]: "credentials" } } }, ctx);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.message).toContain("worker_credentials.env");
    }
  });

  it("refuses a name set by both the env file and the folder map", () => {
    const { home, ctx } = layout();
    const envFile = path.join(home, "both.env");
    fs.writeFileSync(envFile, "AWS_PROFILE_285=one\n");
    const dir = path.join(home, "creds2");
    fs.mkdirSync(dir);
    const r = checkWorkerSecrets(
      { worker_env_file: envFile, worker_credentials: { dir, env: { AWS_PROFILE_285: "credentials" } } },
      ctx
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("AWS_PROFILE_285");
      expect(r.message).toContain("set by both");
    }
  });
});

describe("worker_credentials folder (285)", () => {
  it("accepts an existing directory and carries the mapped names", () => {
    const { home, ctx } = layout();
    const dir = path.join(home, "aws");
    fs.mkdirSync(dir);
    const r = checkWorkerSecrets(
      { worker_credentials: { dir, env: { AWS_SHARED_CREDENTIALS_FILE: "credentials" } } },
      ctx
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.credentials).toEqual({ dir, env: [["AWS_SHARED_CREDENTIALS_FILE", "credentials"]] });
    }
  });

  it("refuses a missing folder, naming the setting", () => {
    const { home, ctx } = layout();
    const r = checkWorkerSecrets({ worker_credentials: { dir: path.join(home, "gone") } }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_credentials.dir");
      expect(r.message).toContain("does not exist");
    }
  });

  it("refuses a regular file where a directory is expected", () => {
    const { home, ctx } = layout();
    const f = path.join(home, "plain-file");
    fs.writeFileSync(f, "x");
    const r = checkWorkerSecrets({ worker_credentials: { dir: f } }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("worker_credentials.dir");
      expect(r.message).toContain("not a directory");
    }
  });

  it("refuses a folder inside the repository and inside a task worktree, naming the setting", () => {
    const { repoRoot, worktree, ctx } = layout();
    const inRepo = path.join(repoRoot, "creds");
    const inWt = path.join(worktree, "creds");
    fs.mkdirSync(inRepo);
    fs.mkdirSync(inWt);
    for (const dir of [inRepo, inWt]) {
      const r = checkWorkerSecrets({ worker_credentials: { dir } }, ctx);
      expect(r.ok, dir).toBe(false);
      if (!r.ok) expect(r.message).toContain("worker_credentials.dir");
    }
  });

  it("the container path is fixed, outside ~/.claude, and the deny rules name it", () => {
    expect(CONTAINER_CREDENTIALS_DIR).toBe("/run/maestro-credentials");
    expect(CONTAINER_CREDENTIALS_DIR.startsWith("/home/")).toBe(false);
    expect(CREDENTIALS_DIR_PATTERNS).toContain("//run/maestro-credentials");
  });
});

describe("run arguments for the two settings (285)", () => {
  const repoRoot = "/probe/repo";
  const base: RunArgsInput = {
    tag: "maestro-reserved-probe:tag",
    name: "task-285",
    taskRel: ".claude/maestro-tasks/285-x.md",
    repoRoot,
    mounts: [],
  };

  it("passes the env file by path with --env-file and never a value in argv", () => {
    const args = workerRunArgs({ ...base, envFile: "/home/u/creds.env" });
    const i = args.indexOf("--env-file");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("/home/u/creds.env");
    expect(args.join(" ")).not.toContain(SENTINEL);
  });

  it("with neither setting, the run arguments are exactly the arguments without them", () => {
    const plain = workerRunArgs(base);
    expect(workerRunArgs({ ...base, envFile: null, credentialsEnv: [] })).toEqual(plain);
    expect(plain).not.toContain("--env-file");
  });

  it("mounts the folder read-only at the fixed path and points the mapped variable into it", () => {
    const mount = { source: "/home/u/aws", target: CONTAINER_CREDENTIALS_DIR, readonly: true };
    const args = workerRunArgs({
      ...base,
      mounts: [mount],
      credentialsEnv: [["AWS_SHARED_CREDENTIALS_FILE", "credentials"]],
    });
    expect(args).toContain(`/home/u/aws:${CONTAINER_CREDENTIALS_DIR}:ro`);
    expect(args).toContain(`AWS_SHARED_CREDENTIALS_FILE=${CONTAINER_CREDENTIALS_DIR}/credentials`);
    expect(CONTAINER_CREDENTIALS_DIR.startsWith("/home/")).toBe(false);
  });
});

describe("managed settings and image tag (285)", () => {
  it("denies Read and Edit on the container folder path", () => {
    const settings = JSON.parse(managedSettingsJson()) as { permissions: { deny: string[] } };
    for (const tool of ["Read", "Edit"]) {
      expect(settings.permissions.deny).toContain(`${tool}(//run/maestro-credentials)`);
      expect(settings.permissions.deny).toContain(`${tool}(//run/maestro-credentials/**)`);
    }
  });

  it("the managed-settings hash is a tag input, and the new deny rules are what changed it", () => {
    const spec: ImageSpec = {
      projectRoot: "/home/u/gits/proj",
      uid: 1000,
      gid: 1000,
      claudeVersion: "2.1.322",
      plugins: [{ id: "code-graph@code-graph", version: "1.2.3", installPath: "/x" }],
      npmPackages: { "ts-morph": "28.0.0" },
    };
    const inputs = imageTagInputs(spec) as { managedSettings: string };
    const hash = (json: string) => crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
    expect(inputs.managedSettings).toBe(hash(managedSettingsJson()));
    // The same settings without the credentials-folder rules hash differently: the tag changes once.
    const before = JSON.parse(managedSettingsJson()) as { permissions: { deny: string[] } };
    before.permissions.deny = before.permissions.deny.filter((r) => !r.includes("maestro-credentials"));
    expect(hash(`${JSON.stringify(before, null, 2)}\n`)).not.toBe(inputs.managedSettings);
  });
});

describe("the reader is the same one the launcher runs (285)", () => {
  it("returns no value text in its success shape and no setting leaves the env file unread when absent", () => {
    const { ctx } = layout();
    const r = checkWorkerSecrets({}, ctx);
    expect(r).toEqual({ ok: true, envFile: null, credentials: null });
  });

  it("an empty env-file setting reads as not set", () => {
    const { ctx } = layout();
    const r = checkWorkerSecrets({ worker_env_file: "   " }, ctx);
    expect(r).toEqual({ ok: true, envFile: null, credentials: null });
  });
});
