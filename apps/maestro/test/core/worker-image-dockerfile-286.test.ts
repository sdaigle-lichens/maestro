// `286`: worker_image.dockerfile, a committed fragment of Dockerfile instructions placed in the worker image.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EMPTY_TOOLCHAIN,
  checkDockerfileFragment,
  diffTagInputs,
  dockerfileFor,
  gatherImageSpec,
  imageTag,
  imageTagInputs,
  parseWorkerImage,
  readDockerfileFragment,
  workerImageSave,
  workerImageView,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";
import { blankConfig, mergeSlice } from "../../src/core/config.js";

const ROOT = path.join(path.sep, "home", "u", "proj");

function spec(extra: Partial<ImageSpec> = {}): ImageSpec {
  return { projectRoot: ROOT, uid: 1000, gid: 1000, claudeVersion: "2.1.322", plugins: [], npmPackages: {}, ...extra };
}

/** Every toolchain layer at once, so the fragment's place is checked against the last of them. */
const full = (extra: Partial<ImageSpec> = {}) =>
  spec({
    npmPackages: { tsx: "4.19.0" },
    toolchain: {
      ...EMPTY_TOOLCHAIN,
      packageManager: "pnpm@10.0.0",
      just: true,
      extraApt: ["jq"],
      rust: "1.80.0",
      node: ["20"],
      playwright: "1.50.0",
      browsers: ["chromium"],
    },
    ...extra,
  });

const REL = "docker/worker.Dockerfile";
const frag = (text: string) => ({ path: REL, text });

const TERRAFORM = [
  "# terraform from its official image",
  "ARG TF_VERSION=1.9.8",
  "COPY --from=hashicorp/terraform:1.9.8 /bin/terraform /usr/local/bin/terraform",
  "RUN apt-get update \\",
  "  && apt-get install -y --no-install-recommends unzip \\",
  "  && rm -rf /var/lib/apt/lists/*",
  "ENV TF_IN_AUTOMATION=1 PATH=/opt/tools/bin:${PATH}",
  "",
].join("\n");

describe("no fragment: the Dockerfile and the tag are unchanged by the key's absence", () => {
  // No fixed golden values here: tasks 279/283/285 change the no-fragment image on purpose, so this block
  // proves the property that holds whatever the layers are. The pre-286 bytes are pinned by the suites that own
  // the layers (262, 273), not by this file.
  it("a spec with no dockerfile key and one with the key set to undefined give the same tag and Dockerfile", () => {
    expect(imageTag(spec({ dockerfileFragment: undefined }))).toBe(imageTag(spec()));
    expect(dockerfileFor(spec({ dockerfileFragment: undefined }))).toBe(dockerfileFor(spec()));
    expect(imageTag(full({ dockerfileFragment: undefined }))).toBe(imageTag(full()));
    expect(dockerfileFor(full({ dockerfileFragment: undefined }))).toBe(dockerfileFor(full()));
  });

  it("is deterministic: the same no-fragment spec always gives the same tag and Dockerfile", () => {
    expect(imageTag(full())).toBe(imageTag(full()));
    expect(dockerfileFor(full())).toBe(dockerfileFor(full()));
  });

  it("has no dockerfile tag input and no fragment line", () => {
    expect("dockerfile" in imageTagInputs(full())).toBe(false);
    expect("dockerfile" in imageTagInputs(spec())).toBe(false);
    expect(dockerfileFor(full())).not.toContain("worker_image.dockerfile");
    expect(dockerfileFor(spec())).not.toContain("worker_image.dockerfile");
  });

  it("a fragment adds only its own lines: removing them gives the no-fragment Dockerfile", () => {
    const withFrag = dockerfileFor(full({ dockerfileFragment: frag(TERRAFORM) })).split("\n");
    const start = withFrag.indexOf(`# worker_image.dockerfile: ${REL}`);
    expect(start).toBeGreaterThan(0);
    // the naming comment plus the checked instructions, counted from the checker rather than a literal
    const checked = checkDockerfileFragment(TERRAFORM, REL);
    const block = 1 + (checked.ok ? checked.instructions.length : 0);
    expect(block).toBeGreaterThan(1);
    withFrag.splice(start, block);
    expect(withFrag.join("\n")).toBe(dockerfileFor(full()));
  });
});

describe("where the fragment goes", () => {
  const lines = dockerfileFor(full({ dockerfileFragment: frag(TERRAFORM) })).split("\n");
  const at = (pred: (l: string) => boolean) => lines.findIndex(pred);

  it("after the test-browser layer and before the user creation", () => {
    const browser = at((l) => l.includes("playwright@1.50.0"));
    const marker = at((l) => l === `# worker_image.dockerfile: ${REL}`);
    const userCreation = at((l) => l.startsWith("RUN (userdel -r node"));
    expect(browser).toBeGreaterThan(0);
    expect(marker).toBeGreaterThan(browser);
    expect(userCreation).toBeGreaterThan(marker);
    // every other toolchain layer comes before the fragment too
    for (const layer of [
      "corepack prepare",
      "rustup",
      "COPY --from=node:20",
      "apt-get install -y --no-install-recommends git",
    ])
      expect(at((l) => l.includes(layer))).toBeLessThan(marker);
  });

  it("the managed settings, the herdr and plugin copies and the final USER still follow it", () => {
    const marker = at((l) => l === `# worker_image.dockerfile: ${REL}`);
    for (const line of [
      "COPY managed-settings.json /etc/claude-code/managed-settings.json",
      "COPY herdr-state.cjs",
      "USER 1000:1000",
      "COPY --chown=1000:1000 plugins/",
      "COPY --chown=1000:1000 user-settings.json",
    ])
      expect(at((l) => l.startsWith(line))).toBeGreaterThan(marker);
    expect(lines.filter((l) => l.startsWith("USER "))).toEqual(["USER 1000:1000"]);
  });

  it("the instructions go in as checked: comments dropped, a continued RUN joined on one line", () => {
    const marker = at((l) => l === `# worker_image.dockerfile: ${REL}`);
    expect(lines.slice(marker + 1, marker + 5)).toEqual([
      "ARG TF_VERSION=1.9.8",
      "COPY --from=hashicorp/terraform:1.9.8 /bin/terraform /usr/local/bin/terraform",
      "RUN apt-get update   && apt-get install -y --no-install-recommends unzip   && rm -rf /var/lib/apt/lists/*",
      "ENV TF_IN_AUTOMATION=1 PATH=/opt/tools/bin:${PATH}",
    ]);
    expect(lines).not.toContain("# terraform from its official image");
  });

  it("dockerfileFor re-checks a hand-built fragment", () => {
    expect(() => dockerfileFor(full({ dockerfileFragment: frag("USER root\n") }))).toThrow(/line 1: USER/);
    expect(() => dockerfileFor(full({ dockerfileFragment: { path: "../x", text: "RUN true\n" } }))).toThrow(
      /worker_image\.dockerfile/
    );
  });
});

describe("checkDockerfileFragment", () => {
  const refused = (text: string) => {
    const r = checkDockerfileFragment(text, REL);
    expect(r.ok).toBe(false);
    return r.ok ? "" : r.message;
  };

  it("accepts RUN, ENV, ARG and COPY --from=<image>", () => {
    const r = checkDockerfileFragment(TERRAFORM, REL);
    expect(r).toEqual({
      ok: true,
      instructions: [
        "ARG TF_VERSION=1.9.8",
        "COPY --from=hashicorp/terraform:1.9.8 /bin/terraform /usr/local/bin/terraform",
        "RUN apt-get update   && apt-get install -y --no-install-recommends unzip   && rm -rf /var/lib/apt/lists/*",
        "ENV TF_IN_AUTOMATION=1 PATH=/opt/tools/bin:${PATH}",
      ],
    });
    expect(checkDockerfileFragment("run echo hi\nENV LEGACY value with spaces\n", REL).ok).toBe(true);
  });

  it.each([
    ["FROM debian:trixie", "FROM"],
    ["USER root", "USER"],
    ['ENTRYPOINT ["sh"]', "ENTRYPOINT"],
    ['CMD ["sh"]', "CMD"],
    ["WORKDIR /tmp", "WORKDIR"],
    ['SHELL ["/bin/bash", "-c"]', "SHELL"],
    ["ONBUILD RUN true", "ONBUILD"],
    ["LABEL a=b", "LABEL"],
    ["HEALTHCHECK NONE", "HEALTHCHECK"],
    ["COPY tool /usr/local/bin/tool", "COPY"],
    ["COPY --chown=1:1 tool /usr/local/bin/tool", "COPY"],
    ["ADD https://example.com/x.tgz /opt/", "ADD"],
    ["ADD tool /opt/", "ADD"],
  ])("refuses %s, naming the setting, the file and the line", (line, word) => {
    const message = refused(`RUN true\n\n${line}\n`);
    expect(message).toContain(`worker_image.dockerfile (${REL}) line 3`);
    expect(message).toContain(word);
  });

  it("refuses an instruction found after joining backslash-continued lines, at its first line", () => {
    const message = refused("RUN true\nUS\\\nER root\n");
    expect(message).toContain(`worker_image.dockerfile (${REL}) line 2`);
    expect(message).toContain("USER");
    // a continued ENV is checked as a whole
    expect(refused("ENV A=1 \\\n  # a comment inside\n  HOME=/root\n")).toMatch(/line 1: ENV HOME is reserved/);
  });

  it("refuses a heredoc, whatever its form, but not a bash here-string", () => {
    for (const h of ["RUN <<EOF\necho hi\nEOF\n", "RUN cat <<-'EOT' > /x\nhi\nEOT\n", 'COPY --from=a <<"E" /x\nE\n'])
      expect(refused(h)).toMatch(/line 1: a heredoc/);
    expect(checkDockerfileFragment('RUN grep x <<< "$Y"\n', REL).ok).toBe(true);
  });

  it.each([
    "HOME=/root",
    "NODE_PATH=/x",
    "CLAUDE_CODE_USE_BEDROCK=1",
    "ANTHROPIC_API_KEY=x",
    "npm_config_prefix=/x",
    "NPM_CONFIG_REGISTRY=http://x",
    "COREPACK_HOME=/x",
    "OK=1 CLAUDE_CONFIG_DIR=/x",
  ])("refuses the reserved ENV %s", (pair) => {
    expect(refused(`ENV ${pair}\n`)).toMatch(
      new RegExp(`worker_image\\.dockerfile \\(${REL.replace(".", "\\.")}\\) line 1: ENV .* is reserved`)
    );
  });

  it("refuses the legacy ENV form and a variable-built name for a reserved name", () => {
    expect(refused("ENV HOME /root\n")).toContain("ENV HOME is reserved");
    expect(refused("ENV ${X}=1\n")).toContain("not a plain variable name");
  });

  it("PATH may only prepend absolute folders to the existing PATH", () => {
    for (const ok of [
      "PATH=/opt/a/bin:${PATH}",
      "PATH=/opt/a/bin:/opt/b/bin:$PATH",
      'PATH="/opt/a/bin:${PATH}"',
      "PATH /opt/a:$PATH",
    ])
      expect(checkDockerfileFragment(`ENV ${ok}\n`, REL).ok).toBe(true);
    for (const bad of [
      "PATH=/opt/a/bin",
      "PATH=${PATH}:/opt/a/bin",
      "PATH=/opt/a/bin:${PATH}:/x",
      "PATH=relative/bin:${PATH}",
      "PATH=$HOME/bin:${PATH}",
      "PATH=${PATH}",
      "PATH=",
    ])
      expect(refused(`ENV ${bad}\n`)).toMatch(/line 1: ENV PATH may only prepend/);
  });

  it("refuses a continuation left open at the end of the file", () => {
    expect(refused("RUN true \\\n")).toMatch(/line 1: .*backslash/);
  });

  // Review round 1: three ways past the check that Docker would read differently.
  it("refuses a backslash followed by other whitespace, which would emit a line ending in a backslash", () => {
    for (const ws of ["\u00a0", "\v", "\f", "\u2003"]) {
      const message = refused(`RUN true\nRUN echo hi \\${ws}\nRUN next\n`);
      expect(message).toContain(`worker_image.dockerfile (${REL}) line 2`);
    }
    // the emitted Dockerfile can never end a fragment line in a continuation
    const ok = checkDockerfileFragment("RUN echo a \\\n  && echo b\t \n", REL);
    expect(ok).toEqual({ ok: true, instructions: ["RUN echo a   && echo b"] });
    expect(() => dockerfileFor(full({ dockerfileFragment: frag("RUN echo hi \\\u00a0\n") }))).toThrow(/line 1/);
  });

  it("refuses a PATH whose $PATH Docker would not expand (single quotes or a backslash)", () => {
    for (const bad of [
      "PATH='/opt/bin:$PATH'",
      "PATH=/opt/bin:\\$PATH",
      "PATH='/opt/bin:${PATH}'",
      "PATH /opt/bin:\\$PATH",
    ])
      expect(refused(`ENV ${bad}\n`)).toMatch(/line 1: ENV PATH may only prepend/);
    expect(checkDockerfileFragment('ENV PATH="/opt/bin:$PATH"\n', REL).ok).toBe(true);
  });

  it("reads COPY --from only among the leading flags, as Docker does", () => {
    for (const bad of ["COPY ./x --from=img /dst", "COPY --chown=1:1 ./x --from=img /dst", "COPY --from= ./x /dst"])
      expect(refused(`${bad}\n`)).toMatch(/line 1: COPY is accepted only as COPY --from=<image>/);
    expect(checkDockerfileFragment("COPY --chown=1:1 --from=img /x /dst\n", REL).ok).toBe(true);
  });

  it("refuses a bare -- among COPY's flags, which may end them before --from", () => {
    for (const bad of ["COPY -- --from=img ./x /dst", "COPY --from=img -- ./x /dst"])
      expect(refused(`${bad}\n`)).toMatch(/line 1: COPY -- is not accepted/);
  });

  it("joins lines with buildkit's rule: an escaped backslash ends the instruction, comments and blank lines inside a continuation are skipped", () => {
    expect(checkDockerfileFragment("RUN echo a \\\\\nRUN echo b\n", REL)).toEqual({
      ok: true,
      instructions: ["RUN echo a \\\\", "RUN echo b"],
    });
    expect(refused("RUN echo a \\\\\nUSER root\n")).toMatch(/line 2: USER is not accepted/);
    expect(checkDockerfileFragment("RUN echo a \\\n# note\n\n   \n  && echo b\n", REL)).toEqual({
      ok: true,
      instructions: ["RUN echo a   && echo b"],
    });
    expect(checkDockerfileFragment("\\\nRUN echo a\n", REL)).toEqual({ ok: true, instructions: ["RUN echo a"] });
  });

  it("splits lines on \\n only, as Docker does: a lone \\r inside a line is refused", () => {
    expect(refused("RUN echo a\rUSER root\n")).toMatch(/line 1: the line holds a whitespace character/);
    expect(checkDockerfileFragment("RUN echo a\r\nRUN echo b\r\n", REL)).toEqual({
      ok: true,
      instructions: ["RUN echo a", "RUN echo b"],
    });
  });
});

describe("parseWorkerImage: the dockerfile key", () => {
  it("accepts a repo-relative path", () => {
    expect(parseWorkerImage({ dockerfile: REL })).toEqual({
      ok: true,
      setting: { apt: [], rust: null, node: [], dockerfile: REL },
    });
    expect(parseWorkerImage({ apt: ["jq"] })).toMatchObject({ ok: true, setting: { dockerfile: null } });
  });

  it.each([
    "",
    "/etc/x",
    "~/x",
    "../x",
    "a/../../x",
    " a",
    "C:\\x",
    ".env",
    "docker/.env.worker",
    ".git/config",
    3,
    ["a"],
  ])("refuses %j with a message naming the setting", (bad) => {
    const r = parseWorkerImage({ dockerfile: bad });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("worker_image.dockerfile");
  });
});

describe("reading the fragment from the main checkout", () => {
  let root: string;
  let home: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "wi286-root-"));
    home = fs.mkdtempSync(path.join(os.tmpdir(), "wi286-home-"));
  });
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });
  const gather = (workerImage: unknown) =>
    gatherImageSpec(root, { home, uid: 1000, gid: 1000, claudeVersion: "2.1.322", workerImage });
  const write = (text: string) => {
    fs.mkdirSync(path.join(root, "docker"), { recursive: true });
    fs.writeFileSync(path.join(root, REL), text);
  };

  it("a missing fragment file refuses, naming the path", () => {
    expect(() => gather({ dockerfile: REL })).toThrow(
      new RegExp(`worker_image\\.dockerfile names ${REL}, which does not exist`)
    );
    expect(() => readDockerfileFragment(root, REL)).toThrow(path.join(root, REL));
  });

  it("a folder at the path refuses as unreadable", () => {
    fs.mkdirSync(path.join(root, REL), { recursive: true });
    expect(() => gather({ dockerfile: REL })).toThrow(/cannot be read/);
  });

  it("a refused line stops the gather", () => {
    write("FROM alpine\n");
    expect(() => gather({ dockerfile: REL })).toThrow(/line 1: FROM is not accepted/);
  });

  it("the fragment's bytes are a tag input: an edit changes the tag, the same bytes keep it", () => {
    write(TERRAFORM);
    const a = gather({ dockerfile: REL }).spec;
    expect(a.dockerfileFragment).toEqual({ path: REL, text: TERRAFORM });
    expect(gather({ dockerfile: REL }).spec.dockerfileFragment?.text).toBe(TERRAFORM);
    expect(imageTag(gather({ dockerfile: REL }).spec)).toBe(imageTag(a));
    const none = gather(undefined).spec;
    expect(imageTag(none)).not.toBe(imageTag(a));
    expect("dockerfileFragment" in none).toBe(false);

    write(TERRAFORM.replace("1.9.8", "1.10.0"));
    const b = gather({ dockerfile: REL }).spec;
    expect(imageTag(b)).not.toBe(imageTag(a));
    expect(diffTagInputs(imageTagInputs(a), imageTagInputs(b)).join("\n")).toMatch(/^dockerfile: /m);
  });
});

describe("the page's read and save carry the dockerfile key (both IPC paths)", () => {
  it("the read shows the fragment path, or an empty string", () => {
    expect(workerImageView({ apt: ["jq"], dockerfile: REL })).toEqual({ apt: ["jq"], rust: "", dockerfile: REL });
    expect(workerImageView(undefined)).toEqual({ apt: [], rust: "", dockerfile: "" });
    expect(workerImageView({ dockerfile: "../x" })).toMatchObject({
      dockerfile: "",
      invalid: expect.stringContaining("worker_image.dockerfile"),
    });
  });

  it("saving apt or rust keeps dockerfile (and node) as the file holds them", () => {
    const stored = { apt: ["jq"], node: ["20"], dockerfile: REL };
    const r = workerImageSave({ apt: ["g++"], rust: "1.80.0" }, stored);
    expect(r).toEqual({
      ok: true,
      slice: { apt: ["g++"], rust: "1.80.0", node: ["20"], dockerfile: REL },
      view: { apt: ["g++"], rust: "1.80.0", dockerfile: REL },
    });
    // clearing apt and rust leaves the key, since the fragment is still set
    const cleared = workerImageSave({ apt: [], rust: "" }, { dockerfile: REL });
    expect(cleared).toMatchObject({ ok: true, slice: { dockerfile: REL } });
    // a broken apt entry in the file does not cost the fragment
    expect(workerImageSave({ apt: ["jq"] }, { apt: ["BAD NAME"], dockerfile: REL })).toMatchObject({
      ok: true,
      slice: { apt: ["jq"], dockerfile: REL },
    });
  });

  it("an invalid edit or an invalid stored dockerfile refuses with its message", () => {
    expect(workerImageSave({ apt: ["BAD NAME"] }, {})).toMatchObject({ ok: false });
    const r = workerImageSave({ apt: ["jq"] }, { dockerfile: "/etc/passwd" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      // names the key, the stored value (the file's path) and the config file it lives in
      expect(r.message).toContain("worker_image.dockerfile");
      expect(r.message).toContain('"/etc/passwd"');
      expect(r.message).toContain(".claude/maestro.json");
    }
  });

  it("an invalid stored node refuses the save, naming the key and the config file", () => {
    for (const node of [["22"], ["node20"]]) {
      const r = workerImageSave({ apt: ["jq"] }, { node });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.message).toContain("worker_image.node");
        expect(r.message).toContain(".claude/maestro.json");
      }
    }
  });

  it("the config writer keeps the key through a save", () => {
    const base = { ...blankConfig(), worker_image: { apt: ["jq"], dockerfile: REL } };
    const saved = workerImageSave({ apt: ["jq", "make"], rust: "" }, base.worker_image);
    if (!saved.ok) throw new Error(saved.message);
    const next = mergeSlice(base, { sliceType: "worker-image", slice: { worker_image: saved.slice } });
    expect(next.worker_image).toEqual({ apt: ["jq", "make"], dockerfile: REL });
    const only = mergeSlice(blankConfig(), { sliceType: "worker-image", slice: { worker_image: { dockerfile: REL } } });
    expect(only.worker_image).toEqual({ dockerfile: REL });
  });
});

// `286` round 4: probes of the joining model against buildkit parser.go (Parse loop, lineContinuationRegex,
// isComment after trimLeadingWhitespace, isEmptyContinuationLine, scanLines keeps \n, trimNewline drops \r\n).
describe("286 r4: buildkit joining model, accepted forms", () => {
  it.each<[string, string, string[]]>([
    [
      "comment with leading spaces inside a continuation is skipped",
      "RUN echo a \\\n   # c\n RUN echo b\n",
      ["RUN echo a  RUN echo b"],
    ],
    [
      "backslash-only line inside a continuation continues with empty text",
      "RUN echo a \\\n\\\n RUN echo b\n",
      ["RUN echo a  RUN echo b"],
    ],
    [
      "all-space line inside a continuation is skipped",
      "RUN echo a \\\n   \n RUN echo b\n",
      ["RUN echo a  RUN echo b"],
    ],
    [
      "a comment with a backslash inside a continuation does not continue",
      "RUN echo a \\\n# x \\\n RUN echo b\n",
      ["RUN echo a  RUN echo b"],
    ],
    ["backslash-only first line then a comment, then the instruction", "\\\n# c\nRUN echo x\n", ["RUN echo x"]],
    ["CRLF continuation joins", "RUN echo a \\\r\n RUN echo b\r\n", ["RUN echo a  RUN echo b"]],
    ["CRLF plain line drops the CR", "RUN echo a\r\n", ["RUN echo a"]],
    [
      "three backslashes at EOF is not a continuation (odd count, escaped last)",
      "RUN echo a \\\\\\\n",
      ["RUN echo a \\\\\\"],
    ],
    [
      "even escaped pair then a real continuation keeps the pair",
      "RUN echo a \\\\ \\\n RUN echo b\n",
      ["RUN echo a \\\\  RUN echo b"],
    ],
    [
      "tab after the continuation backslash still continues",
      "RUN echo a \\\t\n RUN echo b\n",
      ["RUN echo a  RUN echo b"],
    ],
  ])("accepts: %s", (_name, text, expected) => {
    const r = checkDockerfileFragment(text, REL);
    expect(r).toEqual({ ok: true, instructions: expected });
  });
});

describe("286 r4: buildkit joining model, open continuation at EOF is refused", () => {
  it.each([
    ["backslash at EOF", "RUN echo a \\\n"],
    ["backslash then all-space line at EOF", "RUN echo a \\\n   \n"],
    ["backslash then comment at EOF", "RUN echo a \\\n# c\n"],
    ["backslash-only line at EOF", "RUN echo a \\\n\\\n"],
  ])("refuses %s", (_name, text) => {
    expect(checkDockerfileFragment(text, REL).ok).toBe(false);
  });
});

describe("286 r4: heredoc forms buildkit detects (heredocsFromLine, reHeredoc) are refused", () => {
  // buildkit: each shlex word matched by ^(\d*)<<(-?)\s*([^<]*)$ is a heredoc, for RUN, COPY and ADD. The name is
  // anything after <<, so a digit, a dot, or a backslash-escaped letter is a heredoc too. Each line below is one.
  it.each([
    ["digit name", "RUN cat <<1\n"],
    ["fd digit prefix with digit name", "RUN cat 2<<1\n"],
    ["dot name", "RUN cat <<.\n"],
    ["backslash-escaped letter name", "RUN cat <<\\EOF\n"],
    ["backslash-escaped name with spaces", "RUN cat <<\\RUN\\ echo\\ a\n"],
    ["quoted name starting with a space", "RUN cat <<-' RUN x'\n RUN x\n"],
    ["COPY --from heredoc with digit name", "COPY --from=a <<1 /x\n"],
  ])("refuses a %s", (_name, text) => {
    expect(checkDockerfileFragment(text, REL).ok).toBe(false);
  });

  it("a bash here-string with a non-letter word is still accepted", () => {
    expect(checkDockerfileFragment('RUN grep x <<< "$Y"\n', REL).ok).toBe(true);
  });
});

describe("286 r5: any word holding two < outside a <<< here-string is refused", () => {
  const refused = (text: string) => {
    const r = checkDockerfileFragment(text, REL);
    expect(r.ok).toBe(false);
    return r.ok ? "" : r.message;
  };

  it.each([
    "RUN cat 3<<.",
    "RUN cat <<-1",
    "RUN cat <<{EOF}",
    'RUN cat <<"1"',
    "RUN cat <<$X",
    "RUN cat <$X<EOF",
    "RUN cat ${X:-<}${X:-<}EOF",
    "RUN cat <${X:+<<<}<EOF",
    "RUN cat <<<<EOF",
    "RUN grep x <<< <<EOF",
    "ENV A=<<EOF",
    'RUN echo "<<EOF"',
  ])("refuses %s", (line) => {
    expect(refused(`${line}\n`)).toMatch(/line 1: a heredoc \(<<WORD\) is not accepted/);
  });

  it.each(['RUN grep x <<<"$Y"', "RUN cat < in > out", "RUN tr a b <<< x < y"])("accepts %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
  });
});

describe("286 r5 probes: buildkit's reHeredoc on shlex words, adversarial space and escape forms", () => {
  const refused = (text: string) => {
    const r = checkDockerfileFragment(text, REL);
    expect(r.ok).toBe(false);
    return r.ok ? "" : r.message;
  };

  // buildkit detects each of these: a word that starts with << (after digits) and has no < after it
  it.each([
    "RUN cat <<\\EOF",
    "RUN cat <<E\\ F",
    'RUN cat <<"E F"',
    "RUN cat << EOF",
    "RUN cat <<  EOF",
    "RUN cat 2<<EOF",
    "RUN cat <<-EOF",
    "RUN cat\t<<EOF",
    "RUN cat ${X:- <<EOF}",
    "RUN cat ${X: <<EOF}",
    "RUN cat <<E\\\tF",
  ])("refuses buildkit heredoc form %s", (line) => {
    expect(refused(`${line}\n`)).toMatch(/line 1: a heredoc \(<<WORD\) is not accepted/);
  });

  // deliberate over-refusal: buildkit reads `${X:- <}<EOF` as `<}<EOF`, which is not a heredoc, but the piece
  // holds two < so it is refused; the conservative rule accepts that cost
  it("refuses ${X:- <}<EOF (over-refusal by design)", () => {
    expect(refused("RUN cat ${X:- <}<EOF\n")).toMatch(/line 1: a heredoc/);
  });

  it("refuses a heredoc whose << is made by a backslash-continued line", () => {
    expect(refused("RUN cat <\\\n<EOF\necho hi\nEOF\n")).toMatch(/line 1: a heredoc/);
  });

  // buildkit does not detect these (the << is not one contiguous word start), so they are accepted
  it.each(["RUN cat <\\ <EOF", 'RUN cat <" "<EOF', "RUN cat <<<EOF", "RUN cat 2<<<EOF"])("accepts %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
  });
});

describe("286 r6: COPY flags must be plain --name or --name=value", () => {
  it.each([
    "COPY --exclude='\\' --from=img '--x=\\' ctx dst",
    "COPY --chown='\\' --from=img '--x=\\' ctx dst",
    'COPY --from="img" /a /b',
    "COPY --from='img' /a /b",
    "COPY --from=img\\ x /a /b",
  ])("refuses %s, naming the setting, file and line", (line) => {
    const r = checkDockerfileFragment(`${line}\n`, REL);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.message).toMatch(
        /^worker_image\.dockerfile \(docker\/worker\.Dockerfile\) line 1: COPY flag .* is not a plain --name or --name=value/
      );
  });

  it("accepts plain flags, with the source and destination unrestricted", () => {
    expect(checkDockerfileFragment("COPY --from=img --chmod=755 /a /b/\n", REL)).toEqual({
      ok: true,
      instructions: ["COPY --from=img --chmod=755 /a /b/"],
    });
    expect(checkDockerfileFragment("COPY --from=img '/a b' \"/c\"\n", REL).ok).toBe(true);
  });

  it("allows exactly one lowercase --from with a value, naming setting, file and line otherwise", () => {
    const msg = (line: string) => {
      const r = checkDockerfileFragment(`RUN true\n${line}\n`, REL);
      return r.ok ? "" : r.message;
    };
    expect(msg("COPY --from=img --from=img2 /x /y")).toMatch(
      /^worker_image\.dockerfile \(docker\/worker\.Dockerfile\) line 2: COPY holds 2 --from flags/
    );
    for (const line of ["COPY --FROM=img /x /y", "COPY --from /x /y", "COPY --From=img /x /y"])
      expect(msg(line)).toMatch(/line 2: COPY is accepted only as COPY --from=<image>/);
  });
});

describe("286 r7: every --from in the leading COPY flags must name an image", () => {
  // buildkit's dispatch reads the COPY from the build context when From is "" (convert.go: `if c.From != ""`),
  // and parseCopy takes From from the flag's registered value. A checker that accepts the first non-empty
  // --from= and ignores a later empty one lets `--from=img --from=` through as a build-context COPY.
  it.each([
    "COPY --from=img --from= /x /y",
    "COPY --from=img\t--from= /x /y",
    "COPY --from=img --chmod=755 --from= /x /y",
    "COPY --from=img --from= --from=img2 /x /y",
    "COPY --from=img \\\n--from= /x /y",
  ])("refuses %j: a later empty --from= would turn the COPY into a build-context COPY", (line) => {
    const r = checkDockerfileFragment(`${line}\n`, REL);
    expect(r.ok).toBe(false);
  });

  // Probe: every accepted COPY must hand buildkit exactly one lowercase --from=<non-empty> among its leading
  // flags, so From can never be empty or the build context. Repeats across continuations, tabs, a flag name
  // split by a continuation, a source word after the flags that looks like a flag, and bare --from forms.
  it.each([
    "COPY --from=img --from=img /x /y",
    "COPY --from=img \\\n--from=img2 /x /y",
    "COPY --from=img \\\n\\\n--from= /x /y",
    "COPY --from=img\t--from=\t/x /y",
    "COPY --from=img --from\\\n=x /a /b",
    "COPY --from=img --From= /x /y",
    "COPY --from=img --FROM=x /a /b",
    "COPY --from img /x /y",
    "COPY --from =img /x /y",
    "COPY --from --from=img /x /y",
    "COPY --from= /x /y",
  ])("refuses %j", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
  });

  it.each([
    ["COPY --from=img /a --from= /b", "a --from= after the first source is a source word, From stays img"],
    ["COPY --from\\\n=img /x /y", "the continuation joins --from and =img, one lowercase --from=img"],
    ["COPY --from=img --chown=1:1 --link /x /y", "one --from among other plain flags"],
  ])("accepts %j (%s)", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
  });

  // Mixed case split by a continuation: buildkit joins the lines first, so the joined flag is what counts.
  it.each([
    "COPY --FR\\\nOM=img /x /y",
    "COPY --from=img --Fr\\\nom=x /a /b",
    "COPY --fr\\\nom=img --from=img2 /x /y",
    "COPY --from=img --FROM\\\n= /x /y",
  ])("refuses %j (mixed-case --from split across a continuation)", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
  });
});
