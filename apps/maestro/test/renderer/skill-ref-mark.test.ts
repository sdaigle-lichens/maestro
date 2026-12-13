// `091`: the mark/notice components render nothing when there is nothing dangling (no provider =
// the default empty report), and the reason wording covers every reason the core can return.
// `253`: the notice also carries the report's cannot-confirm note, with or without suggestions.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import SkillRefMark, {
  SkillRefNotice,
  SKILL_REF_REASON_LABEL,
} from "../../src/renderer/src/components/skill-ref-mark.js";
import { SkillRefContext } from "../../src/renderer/src/utils/skill-ref-context.js";
import type { SkillRefReport } from "../../src/core/contracts.js";

describe("skill-ref-mark", () => {
  it("labels every reason", () => {
    expect(SKILL_REF_REASON_LABEL).toEqual({
      "plugin-not-installed": "plugin not installed",
      "plugin-not-enabled": "plugin not enabled",
      "skill-not-in-plugin": "skill not in plugin",
      "skill-disabled": "switched off in settings",
      "bundled-skills-disabled": "built-in skills disabled",
      "not-found": "not found",
    });
  });

  it("renders nothing for a skill that resolves (empty report)", () => {
    expect(renderToStaticMarkup(createElement(SkillRefMark, { id: "local" }))).toBe("");
  });

  it("renders no notice when there are no suggestions", () => {
    expect(renderToStaticMarkup(createElement(SkillRefNotice))).toBe("");
  });
});

describe("SkillRefNotice cannot-confirm note", () => {
  const NOTE = "Cannot confirm, settings unreadable: settings.json (EACCES). Not reported as dangling: demo:thing.";
  const SUGGESTION = "The skill gone is not found.";
  const unconfirmed = [{ id: "demo:thing", where: ["skills_available"] }];

  const notice = (report: Partial<SkillRefReport>) =>
    renderToStaticMarkup(
      createElement(
        SkillRefContext.Provider,
        {
          value: {
            report: { dangling: [], suggestions: [], ...report },
            find: () => undefined,
            refresh: async () => {},
            checking: false,
            recheck: () => {},
          },
        },
        createElement(SkillRefNotice)
      )
    );

  it("shows the report's note, muted and without the warning notice, when there are no suggestions", () => {
    const html = notice({ unconfirmed, unconfirmedNote: NOTE });
    expect(html).toContain('data-testid="skill-ref-unconfirmed"');
    expect(html).toContain(NOTE);
    expect(html).toContain("text-maestro-muted");
    expect(html).not.toContain("amber");
    expect(html).not.toContain('data-testid="skill-ref-notice"');
  });

  it("shows the note as its own line after the suggestions when there are both", () => {
    const html = notice({ suggestions: [SUGGESTION], unconfirmed, unconfirmedNote: NOTE });
    const noteAt = html.indexOf('data-testid="skill-ref-unconfirmed"');
    expect(html).toContain('data-testid="skill-ref-notice"');
    expect(html).toContain(SUGGESTION);
    expect(noteAt).toBeGreaterThan(html.indexOf(SUGGESTION));
    expect(html.indexOf(NOTE)).toBeGreaterThan(noteAt);
    expect(html.slice(noteAt)).not.toContain("amber");
  });

  it("shows only the suggestions when the report carries no note", () => {
    const html = notice({ suggestions: [SUGGESTION] });
    expect(html).toContain(SUGGESTION);
    expect(html).not.toContain('data-testid="skill-ref-unconfirmed"');
  });

  it("renders nothing for an empty report: no suggestions and no note", () => {
    expect(notice({})).toBe("");
  });

  it("note alone, without unconfirmed ids, still shows the note", () => {
    const html = notice({ unconfirmedNote: NOTE });
    expect(html).toContain(NOTE);
    expect(html).not.toContain('data-testid="skill-ref-notice"');
  });
});

// Clicks need a DOM, which these tests do not have (no jsdom), so the dismiss wiring is pinned at
// source level, the way the other renderer tests pin wiring: the note keeps its own dismissed state,
// so closing the suggestions notice cannot hide it, and the reverse.
describe("SkillRefNotice: dismiss is independent per line (source)", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../../src/renderer/src/components/skill-ref-mark.tsx", import.meta.url)),
    "utf8"
  );
  const block = (fn: string) => {
    const start = source.indexOf(`function ${fn}(`);
    expect(start, fn).toBeGreaterThan(-1);
    const next = source.indexOf("\nfunction ", start + 1);
    return source.slice(start, next === -1 ? undefined : next);
  };

  it("the note and the suggestions each declare their own dismissed state", () => {
    for (const fn of ["SkillRefUnconfirmedNote", "SkillRefSuggestions"]) {
      expect(block(fn)).toMatch(/const \[dismissed, setDismissed\] = useState\(false\);/);
    }
  });

  it("the note's Dismiss closes only the note, and returns nothing once dismissed", () => {
    const note = block("SkillRefUnconfirmedNote");
    expect(note).toContain("if (!report.unconfirmedNote || dismissed) return null;");
    expect(note).toContain('aria-label="Dismiss"');
    expect(note).toContain("onClick={() => setDismissed(true)}");
  });
});
