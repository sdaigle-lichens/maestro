// `286` round 3: sweep of checkDockerfileFragment after the round-2 fixes (Go unicode.IsSpace continuation set,
// COPY --from quoted-empty and bare `--` refusal). Docker's parser continues a line only on `([^\\])\\[ \t]*$`
// or `^\\[ \t]*$` (buildkit parser.go, lineContinuationRegex): an escaped (doubled) backslash is not a continuation.

import { describe, expect, it } from "vitest";
import { checkDockerfileFragment } from "../../src/core/worker-runtime.js";

const REL = "docker/worker.Dockerfile";

describe("286 r3: an escaped backslash at line end is not a continuation (Docker's rule)", () => {
  // Docker reads `RUN echo a \\` as one complete RUN; `USER root` below it is a separate instruction.
  // The fragment must be refused, because the checker never sees `USER root` as an instruction.
  it.each([
    ["two backslashes", "RUN echo a \\\\\nUSER root\n"],
    ["three backslashes", "RUN echo a \\\\\\\nUSER root\n"],
    ["two backslashes then spaces", "RUN echo a \\\\  \nUSER root\n"],
    ["ENV PATH with doubled backslash", "ENV PATH=/opt/bin:${PATH} \\\\\nUSER root\n"],
  ])("refuses a fragment whose %s line is followed by a USER line", (_name, text) => {
    expect(checkDockerfileFragment(text, REL).ok).toBe(false);
  });

  it("every instruction the checker accepts is a real Docker instruction (no USER smuggled into a RUN)", () => {
    const texts = ["RUN echo a \\\\\nUSER root\n", "RUN echo a \\\\\nFROM scratch\n"];
    for (const text of texts) {
      const r = checkDockerfileFragment(text, REL);
      if (r.ok) {
        for (const inst of r.instructions)
          expect(/^(USER|FROM|WORKDIR|ENTRYPOINT|CMD|ONBUILD|SHELL)\b/i.test(inst.trim())).toBe(false);
      }
    }
  });

  it("a single odd backslash with a following line still continues (no over-acceptance)", () => {
    const r = checkDockerfileFragment("RUN echo a \\\n USER root\n", REL);
    expect(r.ok).toBe(true);
    // Docker joins the continued line: the backslash and newline go, the following space stays.
    if (r.ok) expect(r.instructions).toEqual(["RUN echo a  USER root"]);
  });
});

describe("286 r3: every Go unicode.IsSpace character after a backslash is refused", () => {
  const goSpace: Array<[string, string]> = [
    ["VT", "\u000b"],
    ["FF", "\u000c"],
    ["NEL", "\u0085"],
    ["NBSP", "\u00a0"],
    ["ogham space", "\u1680"],
    ["en quad (U+2000)", "\u2000"],
    ["hair space (U+200A)", "\u200a"],
    ["line separator", "\u2028"],
    ["paragraph separator", "\u2029"],
    ["narrow nbsp (U+202F)", "\u202f"],
    ["medium math space (U+205F)", "\u205f"],
    ["ideographic space", "\u3000"],
  ];
  it.each(goSpace)("trailing backslash then %s followed by USER is refused", (_name, ch) => {
    const r = checkDockerfileFragment(`RUN echo a \\${ch}\nUSER root\n`, REL);
    expect(r.ok).toBe(false);
  });
});

describe("286 r3: characters Docker does not trim are not continuations (consistent, accepted)", () => {
  it.each([
    ["ZWSP (U+200B)", "\u200b"],
    ["ZWNJ (U+200C)", "\u200c"],
    ["word joiner (U+2060)", "\u2060"],
  ])("trailing backslash then %s is not a continuation: the line is emitted as-is", (_name, ch) => {
    const r = checkDockerfileFragment(`RUN echo a \\${ch}\n`, REL);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.instructions).toEqual([`RUN echo a \\${ch}`]);
  });
});

describe("286 r3: COPY --from value edges", () => {
  it.each(['COPY --from="" --chown=0 ./x /dst', "COPY --chown=0 --from= ./x /dst"])(
    "refuses an empty --from value: %s",
    (line) => {
      expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
    }
  );

  it.each(["COPY --link --chown=1:1 --from=img ./x /dst"])(
    "flag-order variants with a real --from are accepted: %s",
    (line) => {
      expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(true);
    }
  );

  // Round 7: exactly one --from is allowed, and buildkit's flag names are case-sensitive.
  it.each(["COPY --from=img --from=other ./x /dst", "COPY --FROM=img ./x /dst"])(
    "a repeated or upper-case --from is refused: %s",
    (line) => {
      expect(checkDockerfileFragment(`${line}\n`, REL).ok).toBe(false);
    }
  );
});
