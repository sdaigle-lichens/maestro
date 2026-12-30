// `449`: the chat rows show when they were said, and the terminal screen starts collapsed only with Approve / Reject.
// The pure helpers (rowTime, screenStartsCollapsed, terminalScreenToggleText) are checked directly; the rows are
// rendered with renderToStaticMarkup, like the other renderer component tests (no jsdom here, so the route's
// toggle click and its hidden state are not reached: see the report).

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

import type { ManagerMenu, ManagerPage } from "../../src/shared/ipc";
import type { WorkerConversationEntry } from "../../src/core/contracts";
import {
  AgentTextRow,
  InputRow,
  LaunchPromptRow,
  ManagerMessageRow,
  RowTimeStamp,
  ToolsRow,
  UnattributedRow,
  UserRow,
} from "../../src/renderer/src/components/manager-chat";
import { WorkerRow } from "../../src/renderer/src/components/worker-chat";
import {
  rowTime,
  screenStartsCollapsed,
  terminalScreenToggleText,
} from "../../src/renderer/src/utils/manager-page-view";

const SCREEN = "│ ❯ 1. Approve │\n│   2. Reject │";
const APPROVAL: ManagerMenu = {
  kind: "approval",
  task: "449-every-chat-row.md",
  stop: "merge",
  question: "[approval-escalation:449-task.md:merge] Approve the merge?",
  reviewFile: null,
  buttons: ["approve", "reject"],
};
const PERMISSION: ManagerMenu = { kind: "permission", tool: "Bash", buttons: ["allow", "deny"] };

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: "/r#billing",
    slug: "billing",
    projectName: "alpha",
    projectRoot: "/r",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "waiting",
    canReply: false,
    needsPerson: true,
    replyBlockedReason: "The manager is waiting on an approval menu.",
    entries: [],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: SCREEN,
    plainQuestionsOff: false,
    menu: APPROVAL,
    ...over,
  } as ManagerPage;
}

// A local-time instant, so the day and the clock read the same in any time zone.
const local = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi);
const NOW = local(2026, 11, 30, 15, 0);

describe("449: rowTime, the time a row shows", () => {
  it("shows the time only for a row said on today's local day", () => {
    const t = rowTime(local(2026, 11, 30, 9, 5).toISOString(), NOW, "en-US");
    expect(t?.label).toBe("9:05 AM");
  });

  it("shows the date and time for a row said on another day", () => {
    const t = rowTime(local(2026, 11, 29, 9, 5).toISOString(), NOW, "en-US");
    expect(t?.label).toContain("Dec 29, 2026");
    expect(t?.label).toContain("9:05 AM");
  });

  it("the local day, not the UTC day, decides: 23:59 yesterday is the other day, 00:00 today is today", () => {
    expect(rowTime(local(2026, 11, 29, 23, 59).toISOString(), local(2026, 11, 30, 0, 1), "en-US")?.label).toContain(
      "Dec 29, 2026"
    );
    expect(rowTime(local(2026, 11, 30, 0, 0).toISOString(), local(2026, 11, 30, 23, 59), "en-US")?.label).toBe(
      "12:00 AM"
    );
  });

  it("a row said in another year shows its year", () => {
    expect(rowTime(local(2025, 11, 30, 9, 5).toISOString(), NOW, "en-US")?.label).toContain("2025");
  });

  it("the full date and time is for hover, and iso is the element's dateTime", () => {
    const at = local(2026, 11, 29, 9, 5).toISOString();
    const t = rowTime(at, NOW, "en-US");
    expect(t?.full).toContain("December 29, 2026");
    expect(t?.full).toContain("9:05:00 AM");
    expect(t?.iso).toBe(at);
  });

  it("the locale argument is respected", () => {
    const at = local(2026, 11, 30, 9, 5).toISOString();
    expect(rowTime(at, NOW, "en-US")?.label).not.toBe(rowTime(at, NOW, "de-DE")?.label);
  });

  it("null for a row with no time, or one that does not parse", () => {
    expect(rowTime(undefined, NOW, "en-US")).toBeNull();
    expect(rowTime("", NOW, "en-US")).toBeNull();
    expect(rowTime("not a date", NOW, "en-US")).toBeNull();
  });
});

describe("449: screenStartsCollapsed, only with Approve / Reject", () => {
  it("starts collapsed while the approval buttons are shown", () => {
    expect(screenStartsCollapsed(page())).toBe(true);
  });

  it("starts collapsed for a blocked page with an approval menu", () => {
    expect(screenStartsCollapsed(page({ state: "blocked", needsPerson: false }))).toBe(true);
  });

  it("stays open for a permission prompt, whose command shows only on the screen", () => {
    expect(screenStartsCollapsed(page({ state: "blocked", menu: PERMISSION }))).toBe(false);
  });

  it("stays open with no buttons (no menu)", () => {
    expect(screenStartsCollapsed(page({ menu: null, needsPerson: false, state: "working" }))).toBe(false);
  });

  it("stays open when the approval has no screen to show a card for", () => {
    expect(screenStartsCollapsed(page({ screen: null }))).toBe(false);
  });

  it("stays open for an approval menu the page does not show buttons for (not waiting, not blocked)", () => {
    expect(screenStartsCollapsed(page({ state: "working", needsPerson: false }))).toBe(false);
  });

  it("the control's text follows whether the screen is open", () => {
    expect(terminalScreenToggleText(false)).toBe("Show terminal screen");
    expect(terminalScreenToggleText(true)).toBe("Hide terminal screen");
  });
});

describe("449: the chat rows show the recorded time, and none without one", () => {
  const AT = local(2026, 11, 30, 9, 5).toISOString();
  const TIME = 'data-testid="chat-row-time"';

  it("the time element carries the iso dateTime and the full date on hover", () => {
    const html = renderToStaticMarkup(createElement(RowTimeStamp, { at: AT }));
    expect(html).toContain(TIME);
    expect(html).toContain(`dateTime="${AT}"`);
    expect(html).toContain("title=");
  });

  it("renders nothing for a missing or unparseable time", () => {
    expect(renderToStaticMarkup(createElement(RowTimeStamp, {}))).toBe("");
    expect(renderToStaticMarkup(createElement(RowTimeStamp, { at: "nope" }))).toBe("");
  });

  it("a manager text row shows its time, and a row without one shows none", () => {
    const with_ = renderToStaticMarkup(
      createElement(AgentTextRow, { testId: "manager-entry", kind: "manager", text: "Hi.", at: AT })
    );
    const without = renderToStaticMarkup(
      createElement(AgentTextRow, { testId: "manager-entry", kind: "manager", text: "Hi." })
    );
    expect(with_).toContain(TIME);
    expect(without).not.toContain(TIME);
  });

  it("the person's, input, and labelled rows show their time", () => {
    const user = renderToStaticMarkup(createElement(UserRow, { testId: "t", text: "Yes", at: AT }));
    const input = renderToStaticMarkup(createElement(InputRow, { testId: "t", text: "[x]", at: AT }));
    const msg = renderToStaticMarkup(createElement(ManagerMessageRow, { testId: "t", text: "Stop", at: AT }));
    const unattr = renderToStaticMarkup(createElement(UnattributedRow, { testId: "t", text: "?", at: AT }));
    const launch = renderToStaticMarkup(createElement(LaunchPromptRow, { testId: "t", text: "/maestro x", at: AT }));
    for (const html of [user, input, msg, unattr, launch]) expect(html).toContain(TIME);
    for (const html of [
      renderToStaticMarkup(createElement(UserRow, { testId: "t", text: "Yes" })),
      renderToStaticMarkup(createElement(InputRow, { testId: "t", text: "[x]" })),
      renderToStaticMarkup(createElement(ManagerMessageRow, { testId: "t", text: "Stop" })),
      renderToStaticMarkup(createElement(UnattributedRow, { testId: "t", text: "?" })),
      renderToStaticMarkup(createElement(LaunchPromptRow, { testId: "t", text: "/maestro x" })),
    ])
      expect(html).not.toContain(TIME);
  });

  it("a tools row shows its time in the collapsed summary", () => {
    const html = renderToStaticMarkup(
      createElement(ToolsRow, { testId: "t", calls: [{ name: "Bash", detail: "pnpm build" }], at: AT })
    );
    const summary = html.slice(html.indexOf("<summary"), html.indexOf("</summary>"));
    expect(summary).toContain(TIME);
    expect(renderToStaticMarkup(createElement(ToolsRow, { testId: "t", calls: [{ name: "Bash" }] }))).not.toContain(
      TIME
    );
  });

  it("the worker tab and the other-session page (WorkerRow) show each kind's time; none without one", () => {
    const kinds: WorkerConversationEntry[] = [
      { kind: "worker", id: "1", text: "Done.", at: AT },
      { kind: "user", id: "2", text: "Typed.", at: AT },
      { kind: "manager-message", id: "3", text: "Stop.", at: AT },
      { kind: "unattributed", id: "4", text: "?", at: AT },
      { kind: "launch-prompt", id: "5", text: "/maestro x", at: AT },
      { kind: "input", id: "6", text: "[x]", at: AT },
      { kind: "tools", id: "7", calls: [{ name: "Read" }], at: AT },
    ];
    for (const entry of kinds) {
      expect(renderToStaticMarkup(createElement(WorkerRow, { entry, testId: "other-session-entry" }))).toContain(TIME);
      const { at: _at, ...bare } = entry as WorkerConversationEntry & { at?: string };
      expect(renderToStaticMarkup(createElement(WorkerRow, { entry: bare as WorkerConversationEntry }))).not.toContain(
        TIME
      );
    }
  });
});
