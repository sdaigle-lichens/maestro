// `422`: scripts/skill-choice-check.mjs shows one cell per run. outcome() decides it from the run's stream-json:
// the Skill calls first, then the final result message. A run with no Skill call and a normal result is "none";
// a failed run (not logged in, refused, out of turns, no result at all) is "error: ...", never a skill choice.
// These inline lines have the shape of the saved stream-json runs (pick, no-skill, no-login, max-turns).

import { describe, it, expect } from "vitest";
// @ts-expect-error -- a plain .mjs script outside the TypeScript project; the test only needs its outcome()
import { outcome } from "../../../../scripts/skill-choice-check.mjs";

const line = (value: unknown) => JSON.stringify(value);

const skillCall = (skill: string) =>
  line({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "tool_use", name: "Skill", input: { skill } }] },
  });

/** A final result message in the shape a run prints; fields not named here take the values every run carries. */
const result = (fields: Record<string, unknown>) =>
  line({
    type: "result",
    subtype: "success",
    is_error: false,
    api_error_status: null,
    api_error: null,
    terminal_reason: "completed",
    num_turns: 1,
    result: "",
    ...fields,
  });

const init = line({ type: "system", subtype: "init", cwd: "/tmp/x", session_id: "s" });
const hook = line({ type: "system", subtype: "hook_response", outcome: "success", exit_code: 0 });

describe("outcome(): which skill a run started (422)", () => {
  it("names the skill the Skill call asked for, with the plugin prefix removed", () => {
    const out = [init, skillCall("maestro:maestro-manager"), result({ result: "ok" })].join("\n");
    expect(outcome(out, "", 0)).toBe("maestro-manager");
  });

  it("names a skill given without a plugin prefix as it is, and lists every Skill call in order", () => {
    const out = [skillCall("land-the-task"), skillCall("maestro:land-the-task-with-pr")].join("\n");
    expect(outcome(out, "", 0)).toBe("land-the-task, land-the-task-with-pr");
  });

  it("shows ? for a Skill call with no skill name", () => {
    expect(
      outcome(
        [line({ type: "assistant", message: { content: [{ type: "tool_use", name: "Skill", input: {} }] } })].join(
          "\n"
        ),
        "",
        0
      )
    ).toBe("?");
  });

  it("a Skill call wins over a failed result (the saved pick run: error_max_turns, is_error true)", () => {
    const out = [
      init,
      skillCall("maestro:update-workflow"),
      result({ is_error: true, subtype: "error_max_turns", errors: ["Reached maximum number of turns (1)"] }),
    ].join("\n");
    expect(outcome(out, "", 1)).toBe("update-workflow");
  });

  it("a run with no Skill call and a normal result is 'none' (the saved no-skill run)", () => {
    const out = [init, hook, result({ result: "I can only start skills here; no skill fits fixing pageCount." })].join(
      "\n"
    );
    expect(outcome(out, "", 0)).toBe("none");
  });

  it("a result with no failure field set is 'none' even when no text came back", () => {
    expect(outcome(result({ result: "" }), "", 0)).toBe("none");
  });

  it("a not-logged-in run is an error with its reason and codes (the saved no-login run)", () => {
    const out = [
      init,
      result({
        is_error: true,
        api_error: "no_credential",
        terminal_reason: "api_error",
        result: "Not logged in · Please run /login",
      }),
    ].join("\n");
    expect(outcome(out, "", 0)).toBe("error: Not logged in · Please run /login (no_credential, api_error)");
  });

  it("an API refusal with no error text still counts as an error, never 'none'", () => {
    const out = result({ is_error: false, api_error: "rate_limited", api_error_status: 429, result: "" });
    expect(outcome(out, "", 0)).toMatch(/^error: no message \(rate_limited, 429/);
  });

  it("a status code alone (api_error_status set, api_error null) is an error", () => {
    const out = result({ is_error: false, api_error_status: 500, result: "server fault" });
    expect(outcome(out, "", 0)).toBe("error: server fault (500)");
  });

  it("a run that ran out of turns with no text reports the errors list (the saved max-turns run)", () => {
    const out = result({
      is_error: true,
      subtype: "error_max_turns",
      errors: ["Reached maximum number of turns (1)"],
    });
    expect(outcome(out, "", 1)).toMatch(/^error: Reached maximum number of turns \(1\) \(error_max_turns/);
  });

  it("a run that ended with no result message is an error with the exit code and the last stderr line", () => {
    expect(outcome([init, hook].join("\n"), "first\nlast line\n", 1)).toBe(
      "error: no result message (exit 1): last line"
    );
  });

  it("a run with no result message and no stderr says so, with the exit code", () => {
    expect(outcome("", "", 0)).toBe("error: no result message (exit 0): no output");
  });

  it("ignores stdout lines that are not JSON, and still reads the result after them", () => {
    const out = ["plain text from a crash", skillCall("create-skill"), "another line"].join("\n");
    expect(outcome(out, "", 0)).toBe("create-skill");
  });
});
