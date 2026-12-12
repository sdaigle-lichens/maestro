// `207`: the epic badge beside the status badge in the Maestro tasks list. No jsdom, so it is
// rendered to static markup and its two placements are pinned at source level.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import EpicBadge from "../../src/renderer/src/components/epic-badge.js";

const render = (epic?: string) => renderToStaticMarkup(createElement(EpicBadge, { epic }));

describe("EpicBadge", () => {
  it("shows the epic slug for a task with an epic", () => {
    const html = render("worktree-handoff-fixes");
    expect(html).toContain('data-testid="epic-badge"');
    expect(html).toContain("worktree-handoff-fixes");
  });

  it("renders nothing, no placeholder, for a task without one", () => {
    expect(render(undefined)).toBe("");
    expect(render("")).toBe("");
  });

  it("keeps a very long slug whole in the markup and truncates it visually, not by dropping it", () => {
    const slug = "a-very-long-epic-slug-".repeat(12);
    const html = render(slug);
    expect(html).toContain(slug);
    expect(html).toContain(`title="Epic: ${slug}"`);
    expect(html).toContain("truncate");
    expect(html).toContain("max-w-[140px]");
  });

  it("escapes markup in the slug instead of injecting it", () => {
    const html = render('<img src=x onerror="alert(1)">');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("is used in both the list row and the detail header, from the task's own epic", () => {
    for (const file of ["task-row.tsx", "task-detail.tsx"]) {
      const source = readFileSync(
        fileURLToPath(new URL(`../../src/renderer/src/components/maestro-tasks/${file}`, import.meta.url)),
        "utf8"
      );
      expect(source, file).toContain("<EpicBadge epic={task.epic} />");
    }
  });
});
