// `283`: a Docker worker's launch-time settings carry the host user's `statusLine`, and nothing else of the
// user's. Real files under a temporary home and project; the launcher's side is in worker-runtime-cli.test.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { hostHomePathsIn, hostStatusLine } from "../../src/core/worker-status-line.js";
import { containerSettingsOverride, workerRunArgs } from "../../src/core/worker-runtime.js";
import { herdrHookSettings } from "../../src/core/worker-herdr-relay.js";

const LINE = {
  type: "command" as const,
  command: `input=$(cat); echo "$input" | jq -r '.model.display_name' | sed "s|$HOME|~|"`,
  padding: 0,
  someLaterKey: { kept: [1, null] },
};

let tmp: string;
let home: string;
let repoRoot: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-283-"));
  home = path.join(tmp, "home");
  repoRoot = path.join(home, "gits", "p");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(repoRoot, ".claude"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (file: string, value: unknown) =>
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
const user = (value: unknown) => write(path.join(home, ".claude", "settings.json"), value);
const project = (name: string, value: unknown) => write(path.join(repoRoot, ".claude", name), value);
const read = () => hostStatusLine({ home, repoRoot, worktreePath: `${repoRoot}-task-283` });

/** The `--settings` text of a real run-args build with what the host files give. */
function launchSettings(): string {
  const args = workerRunArgs({
    tag: "t:1",
    name: "w",
    taskRel: ".claude/maestro-tasks/283-x.md",
    repoRoot,
    mounts: [],
    statusLine: read().statusLine,
  });
  return args[args.indexOf("--settings") + 1]!;
}

/** The settings as they were before 283, spelled out (`292`: the extra directory is the main checkout, the claude starts in the task worktree). */
const before283 = () =>
  JSON.stringify({
    permissions: { additionalDirectories: [repoRoot] },
    sandbox: { enabled: false },
    hooks: herdrHookSettings(),
  });

describe("the launch-time settings carry the user's status line (283)", () => {
  it("adds the exact object when no project file sets one", () => {
    user({ statusLine: LINE });
    project("settings.json", { permissions: {} });
    project("settings.local.json", { env: {} });
    const { statusLine, ...rest } = JSON.parse(launchSettings()) as Record<string, unknown>;
    expect(statusLine).toEqual(LINE);
    expect(JSON.stringify(rest)).toBe(before283());
    expect(read().notice).toBeNull();
  });

  it("reads the files again at each launch", () => {
    user({ statusLine: LINE });
    launchSettings();
    user({ statusLine: { ...LINE, command: "echo edited" } });
    expect((JSON.parse(launchSettings()) as { statusLine: unknown }).statusLine).toEqual({
      ...LINE,
      command: "echo edited",
    });
  });

  it("carries nothing else of the user's settings", () => {
    user({
      statusLine: LINE,
      env: { SECRET_283: "SENTINEL-283" },
      permissions: { allow: ["Bash(SENTINEL-283)"] },
      hooks: { Stop: [{ hooks: [{ type: "command", command: "SENTINEL-283" }] }] },
      apiKeyHelper: "SENTINEL-283",
      model: "SENTINEL-283",
    });
    const text = launchSettings();
    expect(text).not.toContain("SENTINEL-283");
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["permissions", "sandbox", "hooks", "statusLine"]);
  });

  it.each([
    ["no user settings file", undefined],
    ["no statusLine", { model: "opus" }],
    ["malformed JSON", "{ nope"],
    ["an empty file", ""],
    ["not an object", [1]],
    ["a null status line", { statusLine: null }],
    ["a string status line", { statusLine: "echo hi" }],
    ["an array status line", { statusLine: [] }],
    ["no command", { statusLine: { type: "command" } }],
    ["a blank command", { statusLine: { type: "command", command: " " } }],
    ["another type", { statusLine: { type: "text", command: "x" } }],
  ])("is byte-identical to before with %s", (_name, value) => {
    if (value !== undefined) user(value);
    expect(read()).toEqual({ statusLine: null, notice: null });
    expect(launchSettings()).toBe(before283());
    expect(containerSettingsOverride(repoRoot)).toBe(before283());
  });

  it("survives a user settings path that is a folder", () => {
    fs.mkdirSync(path.join(home, ".claude", "settings.json"));
    expect(read()).toEqual({ statusLine: null, notice: null });
  });

  it.each(["settings.json", "settings.local.json"])("never overrides a status line in .claude/%s", (name) => {
    user({ statusLine: { ...LINE, command: "~/x.sh" } });
    for (const own of [{ type: "command", command: "project" }, null]) {
      project(name, { statusLine: own });
      expect(read()).toEqual({ statusLine: null, notice: null });
      expect(launchSettings()).toBe(before283());
    }
  });

  it("does not carry it, and says so, when a project file cannot be read", () => {
    user({ statusLine: LINE });
    project("settings.json", "{ nope");
    const r = read();
    expect(r.statusLine).toBeNull();
    expect(r.notice).toContain(".claude/settings.json");
    expect(launchSettings()).toBe(before283());
  });

  it("ignores a status line that only the task worktree's files set", () => {
    user({ statusLine: LINE });
    fs.mkdirSync(path.join(`${repoRoot}-task-283`, ".claude"), { recursive: true });
    write(path.join(`${repoRoot}-task-283`, ".claude", "settings.json"), { statusLine: { type: "command" } });
    expect(read().statusLine).toEqual(LINE);
  });

  it("carries a command that names a home path, with one line naming it", () => {
    const line = { type: "command", command: "bash ~/.claude/statusline.sh" };
    user({ statusLine: line });
    const r = read();
    expect(r.statusLine).toEqual(line);
    expect(r.notice).toContain("~/.claude/statusline.sh");
    expect(r.notice).toContain("not available in the container");
    expect(r.notice).not.toContain("\n");
  });

  it("gives no notice for a file in the repository or the worktree, which are mounted", () => {
    for (const dir of [repoRoot, `${repoRoot}-task-283`]) {
      user({ statusLine: { type: "command", command: `${dir}/bin/line.sh` } });
      expect(read().notice).toBeNull();
    }
    user({ statusLine: { type: "command", command: `${repoRoot}/../other/line.sh` } });
    expect(read().notice).toContain("other/line.sh");
  });
});

describe("hostHomePathsIn (283)", () => {
  const H = "/home/u";
  it.each<[string, string[]]>([
    ["~/.claude/s.sh", ["~/.claude/s.sh"]],
    ["bash ~/s.sh --short", ["~/s.sh"]],
    ["$HOME/.claude/s.sh", ["$HOME/.claude/s.sh"]],
    ["${HOME}/.claude/s.sh", ["${HOME}/.claude/s.sh"]],
    ['bash "$HOME/.claude/s.sh"', ["$HOME/.claude/s.sh"]],
    ['bash "$HOME"/.claude/s.sh', ["$HOME/.claude/s.sh"]],
    ["/home/u/.claude/s.sh", ["/home/u/.claude/s.sh"]],
    ["node '/home/u/a/s.js'", ["/home/u/a/s.js"]],
    ['"/home/u/My Scripts/s.sh" -x', ["/home/u/My Scripts/s.sh"]],
    ["sh -c '~/s.sh --short'", ["~/s.sh"]],
    ["F=~/a.sh; [ -f ~/a.sh ] && ~/b.sh|cat", ["~/a.sh", "~/b.sh"]],
    ["PATH=$HOME/bin:$PATH line", ["$HOME/bin"]],
  ])("finds the path in %s", (command, paths) => {
    expect(hostHomePathsIn(command, H)).toEqual(paths);
  });

  it.each([
    "echo hi",
    'echo "${PWD/#$HOME/~}"',
    'echo "${cwd/#$HOME/home}"',
    'echo "$PWD" | sed "s|$HOME|~|"',
    'echo "$PWD" | sed "s|^$HOME/|~/|"',
    'echo "~/${PWD#$HOME/}"',
    '[[ $PWD == "$HOME"/* ]] && echo x',
    "$HOMEPAGE/x",
    "/home/user/x",
    "/mnt/home/u/x",
    "https://example.com/~/x",
    "a~/x",
    "/usr/bin/line",
  ])("finds none in %s", (command) => {
    expect(hostHomePathsIn(command, H)).toEqual([]);
  });

  it.each<[string, string[]]>([
    ["bash ~/My\\ Scripts/s.sh", ["~/My\\ Scripts/s.sh"]],
    ['bash "~/x.sh"', ["~/x.sh"]],
    ['echo "~/x y"', ["~/x y"]],
    ['sh -c "$HOME/x --y"', ["$HOME/x"]],
    ["~/a.sh:~/b.sh", ["~/a.sh", "~/b.sh"]],
    ["~/s.sh ~/s.sh", ["~/s.sh"]],
    ["$HOME/gits/p/bin/x", ["$HOME/gits/p/bin/x"]],
  ])("grammar edge: finds %s", (command, paths) => {
    expect(hostHomePathsIn(command, H)).toEqual(paths);
  });

  it.each<string>(["echo ~", 'bash "$HOME/"', "/home/u"])("grammar edge: finds none in %s", (command) => {
    expect(hostHomePathsIn(command, H)).toEqual([]);
  });

  it("names a sibling of the repository that shares its prefix, and not a path inside it", () => {
    expect(hostHomePathsIn("/home/u/gits/p-other/x", H, ["/home/u/gits/p"])).toEqual(["/home/u/gits/p-other/x"]);
    expect(hostHomePathsIn("/home/u/gits/p/bin/x", H, ["/home/u/gits/p"])).toEqual([]);
    expect(hostHomePathsIn("/home/u/gits/p/../q/x", H, ["/home/u/gits/p"])).toEqual(["/home/u/gits/p/../q/x"]);
  });

  it("takes a home with a trailing slash or regex characters, and a root home", () => {
    expect(hostHomePathsIn("/home/a.b+c/x", "/home/a.b+c/")).toEqual(["/home/a.b+c/x"]);
    expect(hostHomePathsIn("/home/aXb+c/x", "/home/a.b+c")).toEqual([]);
    expect(hostHomePathsIn("/usr/bin/x", "/")).toEqual([]);
  });
});
