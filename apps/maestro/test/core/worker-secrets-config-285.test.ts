// `285`: the config model for the worker-secrets slice. The /maestro page and the IPC handlers both go
// through mergeSlice and parseWorkerSecrets, so a save writes only these two keys and nothing else.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { blankConfig, mergeSlice } from "../../src/core/config.js";
import { parseWorkerSecrets } from "../../src/core/worker-runtime.js";

const tmps: string[] = [];
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("worker-secrets slice (285)", () => {
  it("writes both settings and leaves every other key untouched", () => {
    const current = { ...blankConfig(), worker_image: { apt: ["jq"] } };
    const next = mergeSlice(current, {
      sliceType: "worker-secrets",
      slice: {
        worker_env_file: "/home/u/creds.env",
        worker_credentials: { dir: "/home/u/aws", env: { AWS_SHARED_CREDENTIALS_FILE: "credentials" } },
      },
    } as never);
    expect(next.worker_env_file).toBe("/home/u/creds.env");
    expect(next.worker_credentials).toEqual({
      dir: "/home/u/aws",
      env: { AWS_SHARED_CREDENTIALS_FILE: "credentials" },
    });
    expect(next.worker_image).toEqual({ apt: ["jq"] });
  });

  it("a blank path clears the setting (absence, not an empty string)", () => {
    const set = mergeSlice(blankConfig(), {
      sliceType: "worker-secrets",
      slice: { worker_env_file: "/home/u/creds.env", worker_credentials: { dir: "/home/u/aws", env: {} } },
    } as never);
    const cleared = mergeSlice(set, {
      sliceType: "worker-secrets",
      slice: { worker_env_file: "  ", worker_credentials: undefined },
    } as never);
    expect("worker_env_file" in cleared).toBe(false);
    expect("worker_credentials" in cleared).toBe(false);
  });

  it("the page's round trip: a stored value parses back to the same shape", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-285-cfg-"));
    tmps.push(dir);
    const envFile = path.join(dir, "creds.env");
    fs.writeFileSync(envFile, "AWS_REGION=eu-west-1\n");
    const credsDir = path.join(dir, "aws");
    fs.mkdirSync(credsDir);
    const stored = {
      worker_env_file: envFile,
      worker_credentials: { dir: credsDir, env: { AWS_SHARED_CREDENTIALS_FILE: "credentials" } },
    };
    const parsed = parseWorkerSecrets(stored, { repoRoot: "/nowhere/repo", home: dir });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.setting.envFile).toBe(envFile);
      expect(parsed.setting.credentials).toEqual({
        dir: credsDir,
        env: { AWS_SHARED_CREDENTIALS_FILE: "credentials" },
      });
    }
  });

  it("an invalid stored shape is refused by the same parser the IPC layer uses", () => {
    const r = parseWorkerSecrets({ worker_credentials: "not-an-object" }, { repoRoot: "/r", home: "/h" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("worker_credentials must be an object");
    const rel = parseWorkerSecrets({ worker_env_file: "creds.env" }, { repoRoot: "/r", home: "/h" });
    expect(rel.ok).toBe(false);
  });
});
