// Shared fixtures for the secret scan, hook, installer and version check tests (task 424). Real git in
// scratch repositories under the OS temp folder; scripts run as real processes unless loaded by loadScript.
// Secret-shaped values are assembled from pieces, so this file holds no literal the scan would flag.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

export const ROOT = path.resolve(__dirname, "../../../..");
export const SCAN = path.join(ROOT, "plugins/maestro/scripts/maestro-secret-scan.mjs");
// Task 432: the hook installer is the plugin's shared one (`install [dir]`, `status [dir]`).
export const INSTALLER = path.join(ROOT, "plugins/maestro/scripts/maestro-secret-scan-hook.cjs");
export const VERIFY = path.join(ROOT, "scripts/secret-scan-verify.mjs");
export const VERSION_CHECK = path.join(ROOT, "scripts/plugin-version-check.mjs");

const homes: string[] = [];

/** A fresh scratch HOME (its own global git config, no user state). */
export function newHome(): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g424-")));
  homes.push(dir);
  return dir;
}

export function cleanupHomes(): void {
  for (const dir of homes.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

/** Points this process's git at an empty global config, so a user's hooksPath cannot leak in. */
export function isolateGitConfig(): () => void {
  const saved = { global: process.env.GIT_CONFIG_GLOBAL, nosys: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.GIT_CONFIG_GLOBAL = path.join(newHome(), "gitconfig");
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  return () => {
    for (const [key, value] of [
      ["GIT_CONFIG_GLOBAL", saved.global],
      ["GIT_CONFIG_NOSYSTEM", saved.nosys],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

export function gitEnv(home: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "",
    HOME: home,
    GIT_CONFIG_GLOBAL: path.join(home, "gitconfig"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
    GIT_TERMINAL_PROMPT: "0",
    ...extra,
  };
}

export interface Repo {
  root: string;
  home: string;
  env: Record<string, string>;
  /** git with the repo's environment; throws on a non-zero exit. */
  git(...args: string[]): string;
  /** git with raw result, never throws. */
  raw(...args: string[]): { status: number | null; stdout: string; stderr: string };
  write(rel: string, content: string | Buffer): string;
  commit(message: string): string;
}

export function repoAt(root: string, home: string): Repo {
  const env = gitEnv(home);
  const repo: Repo = {
    root,
    home,
    env,
    raw(...args) {
      const r = spawnSync("git", args, { cwd: root, env, encoding: "utf8" });
      return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
    },
    git(...args) {
      const r = repo.raw(...args);
      if (r.status !== 0) throw new Error("git " + args.join(" ") + " failed: " + r.stderr);
      return r.stdout.trim();
    },
    write(rel, content) {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      return file;
    },
    commit(message) {
      repo.git("add", "-A");
      repo.git("commit", "-q", "--allow-empty", "-m", message);
      return repo.git("rev-parse", "HEAD");
    },
  };
  return repo;
}

/** A new repository on `branch` with no commit yet. */
export function makeRepo(branch = "main", home = newHome()): Repo {
  const root = path.join(home, "repo-" + Math.random().toString(36).slice(2, 8));
  fs.mkdirSync(root, { recursive: true });
  const repo = repoAt(root, home);
  repo.git("init", "-q", "-b", branch);
  repo.git("config", "commit.gpgsign", "false");
  return repo;
}

/** Runs a Node script as a real process inside a repo. */
export function runNode(script: string, args: string[], cwd: string, env: Record<string, string>) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: "utf8" });
}

export function runScan(repo: Repo, args: string[], env: Record<string, string> = {}) {
  return runNode(SCAN, args, repo.root, { ...repo.env, ...env });
}

// ---- in-process loading of a script -------------------------------------------------------------------
/** An installed scan copy without the version line the install adds as its second line (task 432). */
export function withoutVersionLine(text: string): string {
  const lines = text.split("\n");
  return [lines[0], ...lines.slice(2)].join("\n");
}

// The .githooks and scripts files run their main at load time, so they cannot be imported. loadScript
// evaluates the file in a fresh vm context with a fake process (argv, env, cwd, exit code, stderr), turns
// its import lines into require / nested loads and its exports into an object. Its git calls are real.

export interface FakeProcess {
  argv: string[];
  env: Record<string, string | undefined>;
  cwd(): string;
  exitCode: number | undefined;
  stderrText: string;
  stdout: { write(text: string): boolean };
  stderr: { write(text: string): boolean };
}

export interface Loaded {
  exports: Record<string, any>;
  proc: FakeProcess;
}

const requireNode = createRequire(path.join(ROOT, "package.json"));

export function loadScript(
  file: string,
  opts: { argv?: string[]; env?: Record<string, string | undefined>; cwd?: string } = {}
): Loaded {
  const abs = path.resolve(file);
  const src = fs.readFileSync(abs, "utf8").replace(/^#!.*\n/, "");
  const names = [...src.matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]);
  const body =
    src
      .replace(
        /^import\s+(.+?)\s+from\s+"([^"]+)";?[ \t]*$/gm,
        (_m, bind: string, mod: string) =>
          `const ${bind.replace(/\s+as\s+/g, ": ")} = __import(${JSON.stringify(mod)});`
      )
      .replace(/^export (const|function) /gm, "$1 ")
      .replace(/import\.meta\.url/g, JSON.stringify("file://" + abs)) +
    "\n" +
    names.map((n) => `__exports.${n} = ${n};`).join("\n");
  const proc: FakeProcess = {
    argv: opts.argv ?? ["node", ""],
    env: opts.env ?? {},
    cwd: () => opts.cwd ?? os.tmpdir(),
    exitCode: 0,
    stderrText: "",
    stdout: { write: () => true },
    stderr: {
      write: (text: string) => {
        proc.stderrText += text;
        return true;
      },
    },
  };
  const exportsObj: Record<string, any> = {};
  const __import = (mod: string): unknown =>
    mod.startsWith(".") ? loadScript(path.resolve(path.dirname(abs), mod), opts).exports : requireNode(mod);
  const wrapper = vm.runInNewContext(
    `(function (__import, __exports, process, console, Buffer, __filename) {\n${body}\n})`,
    vm.createContext({}),
    { filename: abs }
  );
  wrapper(__import, exportsObj, proc, { log() {}, error() {}, warn() {} }, Buffer, abs);
  return { exports: exportsObj, proc };
}

// ---- secret-shaped samples, assembled from pieces --------------------------------------------------------

/** One shape per content rule; each must be flagged on its line and never printed. */
export const POSITIVE: Array<{ rule: string; value: string }> = [
  { rule: "private-key", value: ["-----BEGIN ", "RSA ", "PRIVATE KEY-----"].join("") },
  { rule: "aws-access-key-id", value: ["AK", "IA", "ABCDEFGHIJKLMNOP"].join("") },
  { rule: "github-token", value: ["gh", "p_", "a".repeat(36)].join("") },
  { rule: "gitlab-token", value: ["gl", "pat-", "x".repeat(20)].join("") },
  { rule: "anthropic-api-key", value: ["sk-", "ant-", "api03-", "a".repeat(80)].join("") },
  { rule: "openai-api-key", value: ["sk-", "proj-", "a".repeat(40)].join("") },
  { rule: "openai-api-key", value: ["sk-", "a".repeat(20), "T3Blbk", "FJ", "b".repeat(20)].join("") },
  { rule: "slack-token", value: ["xox", "b-", "1".repeat(10), "-", "a".repeat(10)].join("") },
  {
    rule: "slack-token",
    value: ["https://hooks.slack", ".com/services/", "T", "A".repeat(8), "/B", "A".repeat(8), "/", "a".repeat(24)].join(
      ""
    ),
  },
  { rule: "google-api-key", value: ["AI", "za", "a".repeat(35)].join("") },
  { rule: "npm-token", value: ["np", "m_", "a".repeat(36)].join("") },
  { rule: "stripe-key", value: ["sk", "_live_", "a".repeat(24)].join("") },
  { rule: "stripe-key", value: ["rk", "_test_", "a".repeat(24)].join("") },
];

/** Shapes one character short, a token character on a side, or the wrong case. Never flagged. */
export const NEGATIVE: string[] = [
  ["-----BEGIN ", "CERTIFICATE-----"].join(""),
  ["AK", "IA", "abcdefghijklmnop"].join(""),
  ["AK", "IA", "ABCDEFGHIJKLMNOPQ"].join(""),
  ["x", "gh", "p_", "a".repeat(36)].join(""),
  ["gh", "p_", "a".repeat(35)].join(""),
  ["gh", "p_", "a".repeat(36), "b"].join(""),
  ["gl", "pat-", "x".repeat(19)].join(""),
  ["sk-", "ant-", "api03-", "a".repeat(79)].join(""),
  ["sk-", "proj-", "a".repeat(39)].join(""),
  ["xox", "b-", "1".repeat(9), "-", "a".repeat(10)].join(""),
  ["AI", "za", "a".repeat(34)].join(""),
  ["np", "m_", "a".repeat(35)].join(""),
  ["sk", "_live_", "a".repeat(23)].join(""),
  "const id = 'ghp_short';",
];
