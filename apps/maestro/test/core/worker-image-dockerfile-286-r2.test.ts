// `286` round 2: adversarial sweep of checkDockerfileFragment after the three reviewer bypasses
// (continuation whitespace, quoted PATH, COPY flag position). Each fixed class is probed with sibling variants.

import { describe, expect, it } from "vitest";
import {
  EMPTY_TOOLCHAIN,
  checkDockerfileFragment,
  dockerfileFor,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";

const ROOT = "/home/u/proj";
const REL = "docker/worker.Dockerfile";

function full(text: string) {
  const spec: ImageSpec = {
    projectRoot: ROOT,
    uid: 1000,
    gid: 1000,
    claudeVersion: "2.1.322",
    plugins: [],
    npmPackages: { tsx: "4.19.0" },
    toolchain: { ...EMPTY_TOOLCHAIN, packageManager: "pnpm@10.0.0", just: true, extraApt: ["jq"] },
    dockerfileFragment: { path: REL, text },
  };
  return dockerfileFor(spec);
}

/** Docker trims leading and trailing whitespace with Go's unicode.IsSpace, which also takes U+0085 (NEL). */
const dockerTrim = (s: string) => s.replace(/^[\s\u0085]+|[\s\u0085]+$/g, "");

describe("286 r2: a backslash continuation never reaches maestro's lines", () => {
  // Every whitespace character Docker may trim as a line edge, after a backslash, must be refused or never
  // leave the emitted line ending in a continuation.
  const ws: Array<[string, string]> = [
    ["NBSP", "\u00a0"],
    ["VT", "\u000b"],
    ["FF", "\u000c"],
    ["NEL", "\u0085"],
    ["em space", "\u2003"],
    ["ideographic space", "\u3000"],
    ["BOM", "\ufeff"],
    ["line separator", "\u2028"],
  ];
  it.each(ws)("trailing backslash then %s is refused (not emitted as a continuation)", (_name, ch) => {
    const r = checkDockerfileFragment(`RUN echo hi \\${ch}\n`, REL);
    expect(r.ok).toBe(false);
  });

  it.each(ws)("trailing backslash then %s with a following instruction never joins it", (_name, ch) => {
    const text = `RUN echo hi \\${ch}\nRUN echo two\n`;
    const r = checkDockerfileFragment(text, REL);
    if (r.ok) {
      for (const inst of r.instructions) expect(dockerTrim(inst).endsWith("\\")).toBe(false);
    }
  });

  it("the generated Dockerfile keeps the fragment lines apart from maestro's user creation line", () => {
    // a plain accepted fragment: its last line must not continue into the userdel line
    const lines = full("RUN echo a \\\n  b\n").split("\n");
    const marker = lines.indexOf(`# worker_image.dockerfile: ${REL}`);
    const userdel = lines.findIndex((l) => l.startsWith("RUN (userdel -r node"));
    expect(marker).toBeGreaterThan(0);
    expect(userdel).toBeGreaterThan(marker);
    for (const l of lines.slice(marker + 1, userdel)) expect(dockerTrim(l).endsWith("\\")).toBe(false);
  });

  it("the NEL-after-backslash fragment cannot reach maestro's user creation line in the image", () => {
    let emitted: string[] | null = null;
    try {
      emitted = full("RUN echo hi \\\u0085\n").split("\n");
    } catch {
      emitted = null; // refused: the invariant holds
    }
    if (emitted) {
      const marker = emitted.indexOf(`# worker_image.dockerfile: ${REL}`);
      const userdel = emitted.findIndex((l) => l.startsWith("RUN (userdel -r node"));
      for (const l of emitted.slice(marker + 1, userdel)) expect(dockerTrim(l).endsWith("\\")).toBe(false);
    }
  });
});

describe("286 r2: PATH may only prepend", () => {
  // Docker does not expand $PATH in single quotes or after a backslash: these would replace PATH.
  it.each([
    "ENV PATH='/opt/bin:$PATH'",
    "ENV PATH=/opt/bin:\\$PATH",
    "ENV PATH '/opt/bin:$PATH'",
    "ENV PATH /opt/bin:\\$PATH",
    "ENV PATH=\"/opt/bin:'$PATH'\"",
    "ENV PATH=/opt/bin:$PATH''",
  ])("refuses %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
  });

  // Docker expands these, so they still prepend.
  it.each([
    "ENV PATH=/opt/bin:$PATH",
    "ENV PATH=/opt/bin:${PATH}",
    'ENV PATH="/opt/bin:$PATH"',
    'ENV PATH="/opt/bin:${PATH}"',
    "ENV PATH /opt/bin:$PATH",
    "ENV PATH\t/opt/bin:$PATH",
    'ENV "PATH"=/opt/bin:$PATH',
  ])("accepts %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
  });
});

describe("286 r2: COPY needs a non-empty --from before the first source", () => {
  it.each([
    "COPY ./x --from=img /dst",
    "COPY --link ./x --from=img /dst",
    "COPY --from= ./x /dst",
    'COPY "--from=img" ./x /dst',
    "COPY \\--from=img ./x /dst",
    "COPY ./x /dst",
  ])("refuses %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
  });

  // An empty value written through quotes is still an empty --from.
  it.each(['COPY --from="" ./x /dst', "COPY --from='' ./x /dst"])("refuses the quoted empty value %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
  });

  it.each([
    "COPY --from=img ./x /dst",
    "COPY --chown=0 --from=img ./x /dst",
    "COPY --from=hashicorp/terraform:1.9.8 /bin/terraform /usr/local/bin/terraform",
  ])("accepts %s", (line) => {
    expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
  });
});
