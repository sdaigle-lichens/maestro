import { useState } from "react";
import Button from "@repo/ui/button";
import { toast } from "@repo/ui/toast";
import { SparkleIcon, TagIcon } from "@phosphor-icons/react";
import { callMain } from "../../utils/call-main";
import type { MaestroSectionProps } from "../../utils/maestro-sections";
import { useSettingsSlice } from "../../utils/settings-slice";
import SettingsCard from "../settings-card";
import type { ProjectTagsData } from "../../../../shared/ipc";

/**
 * The post-install Project Tags section — only shown once `status.installed` is true (the
 * grilling answer this page follows: tags are shown/editable here only after install, never
 * before). Mirrors `InstallReportCard`/`RemovalCard`'s styling.
 */
function ProjectTagsCard({ viewedRoot }: { viewedRoot: string }) {
  // Every toggle saves at once: the draft is only the list being sent.
  const slice = useSettingsSlice<ProjectTagsData, string[]>({
    viewedRoot,
    load: () => window.maestro.data.projectTags(),
    save: async (selected, saved) => ({ ...saved, selected: await window.maestro.project.tags.set(selected) }),
    toDraft: (value) => value.selected,
    isDirty: (selected, saved) => selected.join("\n") !== saved.selected.join("\n"),
    what: "project tags",
  });

  if (!slice) return null;

  const { saved: data, busy } = slice;
  const toggle = (tag: string) =>
    slice.save(data.selected.includes(tag) ? data.selected.filter((t) => t !== tag) : [...data.selected, tag]);

  return (
    <SettingsCard icon={<TagIcon size={12} />} title="Project tags">
      <p className="text-[12px] text-maestro-muted m-0">
        Adding a tag may add a matching agent; removing one never removes an agent.
      </p>
      {data.catalog.length === 0 ? (
        <p className="text-[12px] text-maestro-muted m-0">
          The catalog is empty — add tags from <span className="font-mono">/templates</span> first.
        </p>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          {data.catalog.map((tag) => {
            const checked = data.selected.includes(tag);
            return (
              <label
                key={tag}
                className={`inline-flex items-center gap-1.5 h-7 pl-2 pr-2.5 rounded-full border font-mono text-[12px] cursor-pointer ${
                  checked
                    ? "border-maestro-primary-strong text-maestro bg-maestro-primary-subtle"
                    : "border-maestro text-maestro-muted"
                } ${busy ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  onChange={() => void toggle(tag)}
                  className="cursor-pointer"
                />
                {tag}
              </label>
            );
          })}
        </div>
      )}
    </SettingsCard>
  );
}

/**
 * `058`'s consent step: `configSeeded.uncatalogedProjectTags` names categories detection found
 * that the global Project Tags catalog has never held, so the seed dropped them from
 * `project_tags` rather than deciding on the user's behalf. This is the caller WITH a user in
 * front of it — accepting a category calls `acceptUncatalogedProjectTag`, which does both writes
 * (the global catalog, then this project's own `project_tags`) in one round trip.
 *
 * Only shown right after a first install that actually seeded something — never re-derived from
 * the catalog, and never re-offered on a later visit: closing the window or declining leaves
 * `project_tags` exactly as installRuntime seeded it, and that is the whole design (`058`).
 * Pre-checks every category (this is a real UI, unlike the terminal `AskUserQuestion` path, which
 * can't pre-tick) — but what ends up recorded is always read back off the checkboxes at Accept
 * time, never assumed.
 */
function UncatalogedTagsCard({ tags, onDone }: { tags: string[]; onDone: (accepted: string[]) => void }) {
  const [checked, setChecked] = useState<Set<string>>(new Set(tags));
  const [busy, setBusy] = useState(false);

  const toggle = (tag: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const accept = async () => {
    const selected = tags.filter((t) => checked.has(t));
    if (selected.length === 0) {
      onDone([]);
      return;
    }
    setBusy(true);
    try {
      // Sequential, not Promise.all: each call reads the project's current `project_tags`, unions
      // the one tag, and writes — concurrent calls racing that read/write would lose an update.
      for (const tag of selected) {
        const res = await callMain(() => window.maestro.install.acceptUncatalogedProjectTag(tag));
        if (!res.ok) {
          toast(
            <>
              Could not add &ldquo;{tag}&rdquo; to the catalog: {res.error}
            </>,
            { variant: "error" }
          );
          setBusy(false);
          return;
        }
      }
      toast(
        <>
          Added {selected.length === 1 ? `"${selected[0]}"` : `${selected.length} categories`} to the catalog and tagged
          this project.
        </>
      );
      onDone(selected);
    } finally {
      setBusy(false);
    }
  };

  // Frame only: a one-time consent over install results, not a stored slice to load and save.
  return (
    <SettingsCard icon={<SparkleIcon size={12} />} title="New categories detected">
      <p className="text-[12px] text-maestro-muted m-0">
        Detection found {tags.length === 1 ? "a category" : "categories"} this project&rsquo;s Project Tags catalog has
        never held, so {tags.length === 1 ? "it wasn’t" : "they weren’t"} recorded. A project can carry more than one —
        check which to add to the catalog and tag this project with. Leaving {tags.length === 1 ? "it" : "them"}{" "}
        unchecked, or closing this without answering, leaves <span className="font-mono">project_tags</span> exactly as
        the install left it.
      </p>
      <div className="flex flex-col gap-2">
        {tags.map((tag) => (
          <label
            key={tag}
            className={`flex items-start gap-2 text-[12px] text-maestro-muted ${
              busy ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            <input
              type="checkbox"
              checked={checked.has(tag)}
              disabled={busy}
              onChange={() => toggle(tag)}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Add <span className="font-mono text-maestro">&ldquo;{tag}&rdquo;</span> to the catalog and tag this
              project with it
            </span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="primary" loading={busy} disabled={busy || checked.size === 0} onClick={() => void accept()}>
          {checked.size === 0 ? "Add" : `Add ${checked.size === 1 ? "1 category" : `${checked.size} categories`}`}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => onDone([])}>
          Dismiss
        </Button>
      </div>
    </SettingsCard>
  );
}

/** The project's tags, under the new-categories offer while a first install's answer is pending. */
export default function ProjectTagsSection({
  status,
  viewedRoot,
  offer,
  onOfferDone,
}: MaestroSectionProps & {
  /** `058`: the categories a first install found but the catalog has never held; null once answered. */
  offer: string[] | null;
  onOfferDone: () => void;
}) {
  // Bumped after the offer writes, so the tags card remounts and loads the new list.
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <>
      {offer && offer.length > 0 && (
        <UncatalogedTagsCard
          tags={offer}
          onDone={(accepted) => {
            onOfferDone();
            if (accepted.length > 0) setRefreshKey((k) => k + 1);
          }}
        />
      )}
      {status?.installed && viewedRoot && (
        <ProjectTagsCard key={`${viewedRoot}-${refreshKey}`} viewedRoot={viewedRoot} />
      )}
    </>
  );
}
