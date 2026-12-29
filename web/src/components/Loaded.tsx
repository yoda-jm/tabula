import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import type { OnDemand } from "../lib/ondemand";
import { keepLoading } from "../lib/ondemand";
import { useStatus } from "../store/hooks";
import { store } from "../store/store";

/**
 * Loaded shows a page loaded on demand: at once when it is already there,
 * else as soon as it comes. While it does not, it says so and keeps trying.
 */
export function Loaded<P extends object>({ page, props }: { page: OnDemand<ComponentType<P>>; props: P }) {
  const [, setCame] = useState<unknown>(null);
  const [failures, setFailures] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (page.value) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    const stop = keepLoading(page, () => setCame(page), setFailures);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [page]);
  const Page = page.value;
  if (Page) return <Page {...props} />;
  if (failures < 2 && !slow) return <p className="banner">Loading the page…</p>;
  return <NotLoaded />;
}

/** NotLoaded says why a page does not come; reloading is offered, never done by itself. */
export function NotLoaded() {
  const s = useStatus();
  const updated = !!store.firstVersion && !!s.version && s.version !== store.firstVersion;
  return (
    <div className="banner not-loaded" role="status">
      <p>
        {updated
          ? "tabula was updated since this page was opened: reload to open this one. The other pages still work."
          : "This page is slow to load: tabula does not answer, or the network is busy. Still trying…"}
      </p>
      <button type="button" className="btn" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
