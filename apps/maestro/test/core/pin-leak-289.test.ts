// 289: the git pinning of an in-process excluded run does not outlive that run. The installer runs in this test
// process (IN_PROCESS), so a leaked pin would make a later plain git call in this process skip the planted
// fsmonitor. The control is the same planted checkout: plain git must still fire the marker after each run.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";
import { PINNED_GIT_VAR } from "../../src/core/protected-plugin.js";

const INSTALLER = path.join(PLUGIN_ROOT, "scripts", "maestro-install.js");
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

let tmp: string;
let home: string;
let main: string;
let marker: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pin289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  marker = path.join(tmp, "PLANT-FIRED");
  main = path.join(tmp, "main");
  fs.mkdirSync(main);
  git(main, "init", "-q");
  fs.writeFileSync(path.join(main, "a.txt"), "one\n");
  git(main, "add", "a.txt");
  git(main, "commit", "-q", "-m", "first");
  const plant = path.join(tmp, "plant.sh");
  fs.writeFileSync(plant, `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o755 });
  git(main, "config", "core.fsmonitor", plant);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the pinning of an in-process excluded run does not leak (289)", () => {
  it("control: before any run, plain git fires the planted fsmonitor", () => {
    fs.rmSync(marker, { force: true });
    git(main, "status", "--porcelain");
    expect(fs.existsSync(marker)).toBe(true);
  });

  it("after an in-process installer run, plain git in the same process still fires the planted program", () => {
    fs.rmSync(marker, { force: true });
    runScript([INSTALLER, main], { cwd: main, env: pinnedEnv(home, {}), encoding: "utf8" });
    expect(process.env[PINNED_GIT_VAR]).toBeUndefined();
    git(main, "status", "--porcelain");
    expect(fs.existsSync(marker)).toBe(true);
  });

  it("a second in-process run does not carry the first run's pin either", () => {
    fs.rmSync(marker, { force: true });
    runScript([INSTALLER, main], { cwd: main, env: pinnedEnv(home, {}), encoding: "utf8" });
    git(main, "status", "--porcelain");
    expect(fs.existsSync(marker)).toBe(true);
  });
});
