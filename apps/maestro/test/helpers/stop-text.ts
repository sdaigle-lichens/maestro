// 373: the stop bodies that moved out of the orchestrator template's Step 3. A wording pin that followed
// its rule reads the rule from here, rendered with every variant printed (settings not recorded).
import { STOP_NAMES, renderStop, type StopContext, type StopName } from "../../src/core/stop-instructions.js";

export const EVERY_VARIANT: StopContext = {
  task: "000-example.md",
  epic: "example-epic",
  container: true,
  managerApproval: null,
  approvalsInManager: null,
};

export const stopText = (name: StopName): string => renderStop(name, EVERY_VARIANT, null);

export const ALL_STOPS_TEXT: string = STOP_NAMES.map(stopText).join("\n");

/** The template followed by every stop body: where a moved rule's words now live, together. */
export const withStops = (template: string): string => `${template}\n${ALL_STOPS_TEXT}`;
