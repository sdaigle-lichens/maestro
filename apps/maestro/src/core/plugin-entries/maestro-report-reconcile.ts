// Bundle entry for plugins/maestro/scripts/lib/maestro-report-reconcile.cjs (`340`).
//
// The state half of `/maestro-update`'s report reconcile offer, driven by
// plugins/maestro/scripts/maestro-report-reconcile.cjs. `report-defaults.ts` uses `node:sqlite`, which stays
// external; the wrapper wraps the require() in try/catch for an older `node`.

export {
  listReportReconciles,
  applyReportReconcile,
  applyReportReconciles,
  summarizeReportReconcile,
  reportReconcileDetail,
  readProjectTextFile,
  readReconcileManifest,
} from "../report-reconcile.js";
export { DEFAULT_REPORT_DEFAULTS_DB_PATH } from "../report-defaults.js";
