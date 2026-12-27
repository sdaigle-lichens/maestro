// The manager page shows a manager's text as markdown. No jsdom: rendered to static markup.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import ManagerMarkdown from "../../src/renderer/src/components/manager-markdown.js";

const render = (text: string) => renderToStaticMarkup(createElement(ManagerMarkdown, { text }));

describe("ManagerMarkdown", () => {
  it("renders bold, inline code and a numbered list right after a line of text", () => {
    const html = render("**What comes next**\n1. Run `! pnpm refresh:runtime`\n2. Its commit question");
    expect(html).toContain("<strong>What comes next</strong>");
    expect(html).toContain("<code>! pnpm refresh:runtime</code>");
    expect(html).toMatch(/<ol>[\s\S]*<li>Its commit question<\/li>[\s\S]*<\/ol>/);
    expect(html).not.toContain("**");
  });

  it("renders a GFM table", () => {
    expect(render("| Task | State |\n| --- | --- |\n| 412 | done |")).toContain("<td>412</td>");
  });

  it("links web targets only, opened outside the app window", () => {
    expect(render("[docs](https://example.com)")).toContain('href="https://example.com" target="_blank"');
    const local = render("[small-fixes](references/small-fixes.md)");
    expect(local).toContain("small-fixes");
    expect(local).not.toContain("<a");
  });

  it("shows raw HTML as text and never loads an image", () => {
    expect(render("<script>x</script>")).not.toContain("<script>");
    expect(render("![a chart](https://example.com/a.png)")).not.toContain("<img");
  });
});
