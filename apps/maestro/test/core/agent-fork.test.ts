// Forking a global-tier agent into the open project — the /agents card's "Fork into this project"
// button, and /create-subagent's template field's real counterpart. What's worth pinning: a
// same-name fork is byte-for-byte, a renamed one rewrites only the `name:` line and copies the
// three global attribute rows, every fork writes a provenance sidecar, and the baseline hash
// normalises out the description line the way the module header claims.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setAvatar } from "../../src/core/avatar-store.js";
import { setAgentType } from "../../src/core/agent-types.js";
import { setAgentProjectTag } from "../../src/core/agent-project-tags.js";
import { AVATAR_CATEGORIES, AVATAR_PARTS, type AvatarLayers } from "../../src/core/contracts.js";
import {
  agentForksPath,
  bodyForHashing,
  forkAgent,
  hashAgentBody,
  mergeForkBody,
  readAgentForks,
} from "../../src/core/agent-fork.js";

const BODY = "\n# Scribe Agent\n\nYou are the documentation steward.\n\n- one\n- two\n";

function file(frontmatter: string): string {
  return `---\n${frontmatter}\n---\n${BODY}`;
}

function fullLayers(): AvatarLayers {
  const layers = {} as AvatarLayers;
  for (const cat of AVATAR_CATEGORIES) layers[cat] = AVATAR_PARTS[cat][0].id;
  return layers;
}

describe("bodyForHashing / hashAgentBody", () => {
  it("pins the full hex sha256 of the normalised body, so stored fork records keep matching (308)", () => {
    // Computed from the inline createHash implementation before 308 moved it onto shared-stamp's
    // sha256. A change here invalidates every templateBodyHash already written to disk.
    expect(hashAgentBody(file("name: scribe\ndescription: Docs.\ntools: Read"))).toBe(
      "135731e315e5b4ffc9e7e816b26ce84052d7adafbd88b2dfeca6b0cec6d8df93"
    );
  });

  // Edge digests below were computed with node:crypto createHash("sha256") over the exact
  // bodyForHashing output, i.e. the pre-308 inline semantics (utf8 of the string, full hex).
  it("pins the digest of an empty string (308)", () => {
    expect(hashAgentBody("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("pins the digest of a file with no frontmatter, hashed whole (308)", () => {
    expect(hashAgentBody("# Just a heading\nNo frontmatter here.\n")).toBe(
      "b6435123e5c918b56f9150a3277c120f433e767658fef904472575d9f8d2047e"
    );
  });

  it("pins the digest of a multibyte body, utf8-encoded before hashing (308)", () => {
    expect(hashAgentBody("Café — 日本語 🚀\n")).toBe(
      "91ec53bdc7a936c262a903dab6782ca1e69c17cb52f5f42e36df4a25f608b6d6"
    );
  });

  it("pins the digest of a frontmatter block with neither name nor description (308)", () => {
    // No span to strip, so bodyForHashing returns the contents unchanged and the whole file is hashed.
    expect(hashAgentBody("---\ntools: Read\n---\n# body\n")).toBe(
      "1904839f1ad1e1fe20b1b19b7983ef8fe6215bee68834fd3a24f8b6b6378eef1"
    );
  });

  it("strips the description line so editing it doesn't change the hash", () => {
    const a = file("name: scribe\ndescription: Old text.\ntools: Read");
    const b = file("name: scribe\ndescription: A totally different sentence.\ntools: Read");
    expect(hashAgentBody(a)).toBe(hashAgentBody(b));
    expect(bodyForHashing(a)).toBe(bodyForHashing(b));
  });

  it("still changes the hash when the body (not the description) changes", () => {
    const a = file("name: scribe\ndescription: Same.");
    const b = `---\nname: scribe\ndescription: Same.\n---\n\nDifferent body entirely.\n`;
    expect(hashAgentBody(a)).not.toBe(hashAgentBody(b));
  });

  it("strips a continued description line too, not just its first line", () => {
    const a = file("name: scribe\ndescription:\n  continued elsewhere\ntools: Read");
    const b = file("name: scribe\ndescription: One line now.\ntools: Read");
    expect(hashAgentBody(a)).toBe(hashAgentBody(b));
  });

  it("strips the name line too, so a RENAMED fork is not modified from birth (031)", () => {
    // `forkAgent` rewrites exactly this line on a rename. Hashing it would put every renamed fork
    // permanently in `staleCustomized` and the refresh branch would never fire for one.
    const template = file("name: reviewer\ndescription: Reviews.\ntools: Read");
    const renamed = file("name: strict-reviewer\ndescription: Reviews.\ntools: Read");
    expect(hashAgentBody(template)).toBe(hashAgentBody(renamed));
  });

  it("hashes the whole file unchanged when there's no frontmatter block", () => {
    const text = "# Just a heading\nNo frontmatter here.\n";
    expect(bodyForHashing(text)).toBe(text);
  });
});

describe("forkAgent", () => {
  let root: string;
  let storeDir: string;
  let dbPaths: { avatar: string; agentTypes: string; agentProjectTags: string };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-agent-fork-"));
    fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
    storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-agent-fork-stores-"));
    dbPaths = {
      avatar: path.join(storeDir, "avatars.sqlite"),
      agentTypes: path.join(storeDir, "agent-types.sqlite"),
      agentProjectTags: path.join(storeDir, "agent-project-tags.sqlite"),
    };
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(storeDir, { recursive: true, force: true });
  });

  it("copies a same-name fork byte-for-byte, including the description line", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    const template = file("name: scribe\ndescription: Documents things.\ntools: Read, Write");
    fs.writeFileSync(path.join(bundled, "scribe.md"), template, "utf8");

    const result = await forkAgent(root, bundled, "1.2.3", "scribe");

    const forkedPath = path.join(root, ".claude", "agents", "scribe.md");
    expect(result).toEqual({ name: "scribe", file: forkedPath });
    expect(fs.readFileSync(forkedPath, "utf8")).toBe(template);
  });

  it("shadows the template — the fork lands under the SAME name it was forked from", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "reviewer.md"), file("name: reviewer\ndescription: Reviews."), "utf8");

    const result = await forkAgent(root, bundled, null, "reviewer");
    expect(result.name).toBe("reviewer");
  });

  it("rewrites only the name: line on a renamed fork, leaving the description untouched", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "reviewer.md"), file("name: reviewer\ndescription: Reviews PRs."), "utf8");

    const result = await forkAgent(root, bundled, null, "reviewer", "strict-reviewer", dbPaths);

    const forkedPath = path.join(root, ".claude", "agents", "strict-reviewer.md");
    expect(result).toEqual({ name: "strict-reviewer", file: forkedPath });
    expect(fs.readFileSync(forkedPath, "utf8")).toBe(file("name: strict-reviewer\ndescription: Reviews PRs."));
  });

  it("copies the template's avatar, type and project tag rows under the new name on a rename, scoped to the fork's own project (030)", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "reviewer.md"), file("name: reviewer\ndescription: Reviews."), "utf8");

    const layers = fullLayers();
    setAvatar("reviewer", layers, dbPaths.avatar);
    setAgentType("reviewer", "reviewer", dbPaths.agentTypes);
    setAgentProjectTag("reviewer", "backend", dbPaths.agentProjectTags);

    await forkAgent(root, bundled, null, "reviewer", "strict-reviewer", dbPaths);

    const { readAllAvatars } = await import("../../src/core/avatar-store.js");
    const { readAllAgentTypes } = await import("../../src/core/agent-types.js");
    const { readAllAgentProjectTags } = await import("../../src/core/agent-project-tags.js");
    // The copy lands on the FORK's own project-tier row, not the global one — reading with no
    // project scope (what the template's own global row would show) must find nothing here.
    expect(readAllAvatars(dbPaths.avatar)["strict-reviewer"]).toBeUndefined();
    expect(readAllAgentTypes(dbPaths.agentTypes)["strict-reviewer"]).toBeUndefined();
    expect(readAllAgentProjectTags(dbPaths.agentProjectTags)["strict-reviewer"]).toBeUndefined();
    expect(readAllAvatars(dbPaths.avatar, root)["strict-reviewer"]).toEqual(layers);
    expect(readAllAgentTypes(dbPaths.agentTypes, root)["strict-reviewer"]).toBe("reviewer");
    expect(readAllAgentProjectTags(dbPaths.agentProjectTags, root)["strict-reviewer"]).toBe("backend");
  });

  it("does NOT touch the attribute stores on a same-name fork — the rows are inherited for free", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "reviewer.md"), file("name: reviewer\ndescription: Reviews."), "utf8");

    await forkAgent(root, bundled, null, "reviewer", undefined, dbPaths);

    // Nothing was ever written for "reviewer" under these override paths, and forking same-name
    // must not have written anything either — the sqlite files shouldn't even exist.
    expect(fs.existsSync(dbPaths.avatar)).toBe(false);
    expect(fs.existsSync(dbPaths.agentTypes)).toBe(false);
    expect(fs.existsSync(dbPaths.agentProjectTags)).toBe(false);
  });

  it("writes a provenance sidecar record — tier, plugin, version, hash, and the template body", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    const template = file("name: reviewer\ndescription: Reviews PRs.");
    fs.writeFileSync(path.join(bundled, "reviewer.md"), template, "utf8");

    await forkAgent(root, bundled, "2.0.0", "reviewer");

    expect(fs.existsSync(agentForksPath(root))).toBe(true);
    const forks = readAgentForks(root);
    expect(forks.reviewer).toEqual({
      agentName: "reviewer",
      sourceTier: "plugin",
      sourcePlugin: "maestro",
      pluginVersion: "2.0.0",
      templateBodyHash: hashAgentBody(template),
      templateBody: template,
      forkedAt: forks.reviewer.forkedAt,
    });
    expect(typeof forks.reviewer.forkedAt).toBe("string");
  });

  it("records a null pluginVersion when the caller has none to give — e.g. no plugin.json found", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "scribe.md"), file("name: scribe\ndescription: Docs."), "utf8");

    await forkAgent(root, bundled, null, "scribe");
    const forks = readAgentForks(root);
    expect(forks.scribe.sourceTier).toBe("plugin");
    expect(forks.scribe.sourcePlugin).toBe("maestro");
    expect(forks.scribe.pluginVersion).toBeNull();
  });

  it("refuses to fork an agent that's already project-tier", async () => {
    fs.writeFileSync(
      path.join(root, ".claude", "agents", "scribe.md"),
      file("name: scribe\ndescription: Already here."),
      "utf8"
    );
    await expect(forkAgent(root, null, null, "scribe")).rejects.toThrow(/already a project agent/);
  });

  it("refuses an agent that resolves nowhere", async () => {
    await expect(forkAgent(root, null, null, "ghost")).rejects.toThrow(/No definition file/);
  });

  it("refuses a non-kebab-case rename", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "scribe.md"), file("name: scribe\ndescription: Docs."), "utf8");
    await expect(forkAgent(root, bundled, null, "scribe", "Not Kebab Case")).rejects.toThrow(/kebab-case/);
  });

  it("refuses a rename that collides with an existing project agent", async () => {
    const bundled = path.join(root, "bundled");
    fs.mkdirSync(bundled);
    fs.writeFileSync(path.join(bundled, "scribe.md"), file("name: scribe\ndescription: Docs."), "utf8");
    fs.writeFileSync(
      path.join(root, ".claude", "agents", "taken.md"),
      file("name: taken\ndescription: Already exists."),
      "utf8"
    );
    await expect(forkAgent(root, bundled, null, "scribe", "taken")).rejects.toThrow(/already exists/);
  });

  it("rejects when no project is open", async () => {
    await expect(forkAgent("", null, null, "scribe")).rejects.toThrow(/No project is open/);
  });
});

describe("mergeForkBody", () => {
  it("takes the template's body and carries the fork's own name and description over verbatim", () => {
    const template = `---\nname: reviewer\ndescription: Reviews PRs.\ntools: Read\n---\n\nNew body.\n`;
    const fork = file("name: strict-reviewer\ndescription: 'My own words.'\ntools: Read");
    expect(mergeForkBody(template, fork)).toBe(
      `---\nname: strict-reviewer\ndescription: 'My own words.'\ntools: Read\n---\n\nNew body.\n`
    );
  });

  it("is the inverse of bodyForHashing — merging never changes the hash", () => {
    const template = `---\nname: reviewer\ndescription: Reviews PRs.\n---\n\nNew body.\n`;
    const fork = file("name: strict-reviewer\ndescription: Mine.");
    expect(hashAgentBody(mergeForkBody(template, fork))).toBe(hashAgentBody(template));
  });

  it("returns the template untouched when either side has no frontmatter", () => {
    const template = "# no frontmatter\n";
    expect(mergeForkBody(template, file("name: a\ndescription: b"))).toBe(template);
  });
});

// `148`: the shipped test and scribe agents declare a Haiku model; `157`: the plan-reviewer is
// pinned to Opus; no other shipped agent declares one. A fork copies the template's bytes and a sync
// takes the template's frontmatter, so the line must survive both.
describe("shipped model frontmatter (148)", () => {
  const agentsDir = path.resolve(__dirname, "../../../../plugins/maestro/agents");

  it("only the test and scribe agents declare model: claude-haiku-5-5, and plan-reviewer model: opus", () => {
    for (const f of fs.readdirSync(agentsDir).filter((n) => n.endsWith(".md"))) {
      const head = fs.readFileSync(path.join(agentsDir, f), "utf8").split("\n---")[0];
      const hasModel = /^model:/m.test(head);
      if (f === "test.md" || f === "scribe.md") expect(head).toMatch(/^model: claude-haiku-5-5$/m);
      else if (f === "plan-reviewer.md") expect(head).toMatch(/^model: opus$/m);
      else expect(hasModel, f).toBe(false);
    }
  });

  it.each(["test", "scribe"])("forking %s keeps the model line", async (name) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-agent-fork-model-"));
    try {
      fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
      const forked = await forkAgent(root, agentsDir, "1.0.0", name);
      expect(fs.readFileSync(forked.file, "utf8")).toMatch(/^model: claude-haiku-5-5$/m);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.each(["test", "scribe"])("syncing %s onto an older fork WITHOUT a model line adds the template's", (name) => {
    const template = fs.readFileSync(path.join(agentsDir, `${name}.md`), "utf8");
    const fork = file(`name: my-${name}\ndescription: Mine.`);
    const merged = mergeForkBody(template, fork);
    expect(merged).toMatch(/^model: claude-haiku-5-5$/m);
    expect(merged).toMatch(new RegExp(`^name: my-${name}$`, "m"));
    expect(merged).toMatch(/^description: Mine\.$/m);
  });

  it("syncing a template with no model line does not invent one", () => {
    const template = fs.readFileSync(path.join(agentsDir, "backend.md"), "utf8");
    expect(mergeForkBody(template, file("name: my-be\ndescription: Mine."))).not.toMatch(/^model:/m);
  });

  it.each(["test", "scribe"])("syncing the %s template body keeps the model line", (name) => {
    const template = fs.readFileSync(path.join(agentsDir, `${name}.md`), "utf8");
    const fork = file(`name: my-${name}\ndescription: Mine.\nmodel: claude-haiku-5-5`);
    expect(mergeForkBody(template, fork)).toMatch(/^model: claude-haiku-5-5$/m);
  });
});
