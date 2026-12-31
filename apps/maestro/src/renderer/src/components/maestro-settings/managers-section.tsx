import { Fragment } from "react";
import Button from "@repo/ui/button";
import { PowerIcon, XIcon } from "@phosphor-icons/react";
import type { MaestroSectionProps } from "../../utils/maestro-sections";
import { parseMaxParallelWorkers } from "../../utils/manager-spawn";
import { useSettingsSlice } from "../../utils/settings-slice";
import SettingsCard from "../settings-card";
import type {
  ManagerChannelsData,
  ManagerPlainQuestionsData,
  ManagerSpawnData,
  OpenClosedManagersData,
} from "../../../../shared/ipc";

/**
 * Closed managers (`245`): `open_closed_managers` (ask, auto or never) and
 * `open_closed_managers_always` (epic slugs) in `maestro.json`. Saving writes only these two keys
 * through the `open-closed-managers` slice; removing an epic from the list is a save without it.
 */
const CLOSED_MANAGER_MODES: { value: OpenClosedManagersData["mode"]; label: string }[] = [
  { value: "ask", label: "Ask me (default)" },
  { value: "auto", label: "Open without asking" },
  { value: "never", label: "Never open" },
];

function OpenClosedManagersCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<OpenClosedManagersData, OpenClosedManagersData>({
    viewedRoot,
    load: () => window.maestro.data.openClosedManagers(),
    save: (draft) => window.maestro.project.openClosedManagers.set(draft),
    toDraft: (value) => value,
    isDirty: (draft, saved) => draft.mode !== saved.mode || draft.always.join("\n") !== saved.always.join("\n"),
    what: "closed managers",
  });

  if (!slice) return null;

  const { draft, setDraft, dirty, busy } = slice;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<PowerIcon size={12} />} title="Closed managers">
      <p className="text-[12px] text-maestro-muted m-0">
        When a manager sends another epic a note that needs a reply and that epic&apos;s manager is not open, this
        decides whether to open it. A plain note never opens a manager. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>. Your answer only chooses whether to open a session; it
        is not an approval of any commit, merge or push.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Open closed managers"
          value={draft.mode}
          disabled={busy}
          onChange={(e) => {
            const mode = CLOSED_MANAGER_MODES.find((m) => m.value === e.target.value)?.value ?? "ask";
            setDraft({ ...draft, mode });
          }}
          className="px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
        >
          {CLOSED_MANAGER_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <div className="text-[12px] font-semibold">Always open</div>
        {draft.always.length === 0 ? (
          <div className="text-[12px] text-maestro-muted">
            No epics. Answering &quot;Yes, always&quot; to the question adds one here.
          </div>
        ) : (
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {draft.always.map((slug) => (
              <li key={slug} className="flex items-center gap-2 text-[12px]">
                <span className="font-mono">{slug}</span>
                <button
                  type="button"
                  aria-label={`Remove ${slug} from always open`}
                  disabled={busy}
                  onClick={() => setDraft({ ...draft, always: draft.always.filter((s) => s !== slug) })}
                  className="p-0.5 rounded text-maestro-muted hover:text-maestro-danger cursor-pointer"
                >
                  <XIcon size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="text-[12px] text-maestro-muted">
          In auto mode and for these epics the manager opens without asking; with never, nothing opens. Removing an epic
          takes effect when you save.
        </div>
      </div>
    </SettingsCard>
  );
}

/**
 * Worker spawning (`251`): `auto_spawn_workers` and `max_parallel_workers` in `maestro.json`. Saved together
 * through the `manager-spawn` slice; main re-validates, so the card re-renders from the returned value.
 */
function ManagerSpawnCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<ManagerSpawnData, { auto: boolean; maxText: string }>({
    viewedRoot,
    load: () => window.maestro.data.managerSpawn(),
    save: ({ auto, maxText }) => {
      // Only reached with a valid number (see isDirty), where this equals parseMaxParallelWorkers' value.
      const value: ManagerSpawnData = { autoSpawnWorkers: auto, maxParallelWorkers: Number(maxText.trim()) };
      return window.maestro.project.managerSpawn.set(value);
    },
    toDraft: (value) => ({ auto: value.autoSpawnWorkers, maxText: String(value.maxParallelWorkers) }),
    // An invalid number is never dirty, so neither Save nor the hook sends it.
    isDirty: ({ auto, maxText }, saved) => {
      const parsed = parseMaxParallelWorkers(maxText);
      return parsed.ok && (auto !== saved.autoSpawnWorkers || parsed.value !== saved.maxParallelWorkers);
    },
    what: "worker spawning",
  });

  if (!slice) return null;

  const { draft, setDraft, dirty, busy } = slice;
  const { auto, maxText } = draft;
  const parsed = parseMaxParallelWorkers(maxText);
  const save = () => slice.save();

  return (
    <SettingsCard icon={<PowerIcon size={12} />} title="Worker spawning">
      <p className="text-[12px] text-maestro-muted m-0">
        When on, the manager starts ready tasks on its own, up to the number of parallel workers below, without asking
        each time. Saved to <span className="font-mono">.claude/maestro.json</span>.
      </p>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Start ready tasks automatically"
          checked={auto}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, auto: e.target.checked })}
        />
        Start ready tasks automatically
      </label>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Parallel workers
          <input
            type="number"
            min={1}
            step={1}
            aria-label="Maximum parallel workers"
            aria-invalid={!parsed.ok}
            value={maxText}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, maxText: e.target.value })}
            className="w-16 px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty || !parsed.ok} onClick={() => void save()}>
          Save
        </Button>
      </div>
      {!parsed.ok && <div className="text-[12px] text-maestro-danger">{parsed.error}</div>}
      <div className="text-[12px] text-maestro-muted">Default is off and 5 workers.</div>
    </SettingsCard>
  );
}

/**
 * Manager channels (`249`): the `manager_channels` setting in `maestro.json`. Every displayed value (command,
 * warnings, notices) is derived in main and only shown here; saving re-renders from the returned view.
 */
function ManagerChannelsCard({ viewedRoot }: { viewedRoot: string }) {
  // The toggle saves at once; the card renders main's returned view, never the draft.
  const slice = useSettingsSlice<ManagerChannelsData, { enabled: boolean }>({
    viewedRoot,
    load: () => window.maestro.data.managerChannels(),
    save: ({ enabled }) => window.maestro.project.managerChannels.set({ enabled }),
    toDraft: (value) => ({ enabled: value.enabled }),
    isDirty: (draft, saved) => draft.enabled !== saved.enabled,
    what: "manager channels",
  });

  if (!slice) return null;

  const { saved: view, busy } = slice;
  const toggle = (enabled: boolean) => slice.save({ enabled });

  const manualCommand = view.manualCommand;

  return (
    <SettingsCard icon={<PowerIcon size={12} />} title="Manager channels">
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Improve manager-worker communication with channels"
          checked={view.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        Improve manager-worker communication with channels
      </label>
      <p className="text-[12px] text-maestro-muted m-0">
        Saved to <span className="font-mono">.claude/maestro.json</span>; default is off.
      </p>
      <div className="text-[12px] text-maestro-muted">{view.dialogNotice}</div>
      <div className="text-[12px] text-maestro-muted">{view.policyNotice}</div>
      {view.marketplaceWarning && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          {view.marketplaceWarning}
        </div>
      )}
      {view.blockedWarning && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          {view.blockedWarning}
        </div>
      )}
      {manualCommand && (
        <div className="flex flex-col gap-1">
          <div className="text-[12px] text-maestro-muted">To start a manager by hand with the doorbell:</div>
          <code className="font-mono text-[12px] select-all break-all">{manualCommand}</code>
        </div>
      )}
    </SettingsCard>
  );
}

/**
 * Manager plain questions (`266`): the `manager_plain_questions` setting in `maestro.json`. When on, the epic
 * manager asks its questions as plain marked text and a hook refuses its question menu. Saving writes only
 * that key through its own slice and re-renders from the returned view.
 */
function ManagerPlainQuestionsCard({ viewedRoot }: { viewedRoot: string }) {
  // The toggle saves at once; the card renders main's returned view, never the draft.
  const slice = useSettingsSlice<ManagerPlainQuestionsData, { enabled: boolean }>({
    viewedRoot,
    load: () => window.maestro.data.managerPlainQuestions(),
    save: ({ enabled }) => window.maestro.project.managerPlainQuestions.set({ enabled }),
    toDraft: (value) => ({ enabled: value.enabled }),
    isDirty: (draft, saved) => draft.enabled !== saved.enabled,
    what: "manager plain questions",
  });

  if (!slice) return null;

  const { saved: view, busy } = slice;
  const toggle = (enabled: boolean) => slice.save({ enabled });

  return (
    <SettingsCard icon={<PowerIcon size={12} />} title="Manager plain questions">
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          aria-label="Epic managers ask questions as plain text"
          checked={view.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        Epic managers ask questions as plain text
      </label>
      <p className="text-[12px] text-maestro-muted m-0">
        When on, the epic manager asks as a marked line with numbered options and a hook refuses its question menu;
        approval questions stay menus. Saved to <span className="font-mono">.claude/maestro.json</span>; default is off.
      </p>
    </SettingsCard>
  );
}

/** How the epic managers open, start workers and ask their questions. */
export default function ManagersSection({ status, viewedRoot }: MaestroSectionProps) {
  if (!status?.installed || !viewedRoot) return null;
  // One key for the whole section: with a key shared by siblings, React leaves old cards on screen.
  return (
    <Fragment key={viewedRoot}>
      <OpenClosedManagersCard viewedRoot={viewedRoot} />
      <ManagerSpawnCard viewedRoot={viewedRoot} />
      <ManagerChannelsCard viewedRoot={viewedRoot} />
      <ManagerPlainQuestionsCard viewedRoot={viewedRoot} />
    </Fragment>
  );
}
