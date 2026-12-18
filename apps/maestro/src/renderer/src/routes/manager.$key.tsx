// /manager/$key — one epic manager's page. `267` only lands here from a managers-rail avatar (which marks
// the manager seen first); the next task fills the page in. `key` is `<main checkout root>#<slug>`.

import { createFileRoute } from "@tanstack/react-router";
import TopNav from "../components/top-nav";
import { useManagers } from "../utils/managers-context";

export const Route = createFileRoute("/manager/$key")({
  component: ManagerPage,
});

function ManagerPage() {
  const { key } = Route.useParams();
  const { snapshot } = useManagers();
  const avatar = snapshot?.avatars.find((a) => a.key === key);
  const hash = key.lastIndexOf("#");
  const slug = avatar?.slug ?? (hash >= 0 ? key.slice(hash + 1) : key);
  const project = avatar?.projectName ?? (hash >= 0 ? key.slice(0, hash).split(/[\\/]/).filter(Boolean).pop() : "");

  return (
    <div className="w-full h-screen bg-maestro font-sans text-maestro overflow-hidden flex flex-col">
      <TopNav />
      <div data-testid="manager-page" data-key={key} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 pb-16 pt-10">
          <span className="section-label mb-3 inline-block">Epic manager</span>
          <h1 className="text-2xl font-semibold text-maestro m-0 mb-1">{slug}</h1>
          {project ? <p className="text-[13px] text-maestro-muted m-0 mb-6">{project}</p> : null}
          <p className="text-[13px] text-maestro-muted m-0">
            {avatar ? "This manager is live in herdr." : "This manager is not live in herdr right now."} Its
            conversation will show here in a later version.
          </p>
        </div>
      </div>
    </div>
  );
}
