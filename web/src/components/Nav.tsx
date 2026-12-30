// The menu: the pages of the show in the bar, the others under More.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Role } from "../lib/api";
import type { NavItem } from "../lib/nav";
import { navFor } from "../lib/nav";
import type { Page } from "../lib/route";
import type { Strip } from "../lib/strips";
import { prettyText } from "../lib/values";
import { useValue } from "../store/hooks";

export function Nav({ role, page, strip }: { role: Role; page: Page; strip: Strip }) {
  const { bar, more } = useMemo(() => navFor(role), [role]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const here = more.flatMap((g) => g.items).find((n) => n.page === page);

  useEffect(() => setOpen(false), [page]); // the back button too
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <nav className={"nav" + (more.length ? " grouped" : "")} aria-label="Pages">
      {bar.map((n) => (
        <a
          key={n.page}
          href={n.page === "channel" ? `#/channel${strip.path}` : `#/${n.page}`}
          className={"nav-item" + (page === n.page ? " active" : "")}
          aria-current={page === n.page ? "page" : undefined}
        >
          {n.label}
          {n.page === "channel" && <SelectedName path={strip.path} label={strip.label} />}
        </a>
      ))}
      {more.length > 0 && (
        <div className="nav-more" ref={box}>
          <button
            ref={button}
            type="button"
            className={"nav-item nav-more-btn" + (here ? " active" : "")}
            aria-expanded={open}
            aria-controls="nav-menu"
            aria-label={here ? `More pages, now ${here.label}` : "More pages"}
            onClick={() => setOpen(!open)}
          >
            <span className="nav-more-text">{here?.label ?? "More"}</span>
            <span aria-hidden>▾</span>
          </button>
          <div className="nav-menu" id="nav-menu" hidden={!open}>
            <section className="nav-show" aria-label="During the show">
              <h2>During the show</h2>
              {bar.map((n) => (
                <MenuLink key={n.page} item={n} active={page === n.page} onOpen={() => setOpen(false)} />
              ))}
            </section>
            {more.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <h2>{g.title}</h2>
                {g.items.map((n) => (
                  <MenuLink key={n.page} item={n} active={page === n.page} onOpen={() => setOpen(false)} />
                ))}
              </section>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}

function MenuLink({ item, active, onOpen }: { item: NavItem; active: boolean; onOpen(): void }) {
  return (
    <a href={`#/${item.page}`} className={"nav-link" + (active ? " active" : "")} aria-current={active ? "page" : undefined} onClick={onOpen}>
      <span className="nav-link-name">
        {item.label}
        {item.experimental && (
          <span className="nav-exp" title="Experimental">
            exp
          </span>
        )}
      </span>
      {item.hint && <span className="nav-hint">{item.hint}</span>}
    </a>
  );
}

function SelectedName({ path, label }: { path: string; label: string }) {
  const name = useValue(`${path}/config/name`);
  const n = prettyText(name?.text);
  return <span className="nav-sub">{n || label}</span>;
}
