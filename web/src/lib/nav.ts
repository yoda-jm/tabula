// The menu, grouped by moment of the show: the pages used while it runs are
// in the bar, one tap away; the others are in the More menu.

import type { Role } from "./api";
import { atLeast } from "./access";
import type { Page } from "./route";

export interface NavItem {
  page: Page;
  label: string;
  /** the least role that sees the page */
  role: Role;
  /** what the page is for, in the More menu */
  hint?: string;
  experimental?: boolean;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

const SHOW: NavItem[] = [
  { page: "mixer", label: "Mixer", role: "viewer" },
  { page: "channel", label: "Channel", role: "viewer" },
  { page: "meters", label: "Meters", role: "viewer" },
  { page: "monitor", label: "Monitor", role: "engineer" },
  { page: "mix", label: "In-ears", role: "engineer" },
  { page: "fx", label: "FX", role: "engineer" },
  { page: "scenes", label: "Scenes", role: "engineer" },
  { page: "record", label: "Record", role: "engineer" },
  { page: "cue", label: "CUE", role: "engineer" },
];

const MORE: NavGroup[] = [
  {
    title: "Before the show",
    items: [
      { page: "connect", label: "Connect", role: "engineer", hint: "The console and its link" },
      { page: "access", label: "Access", role: "engineer", hint: "Phones and tablets, QR codes" },
      { page: "routing", label: "Routing", role: "engineer", hint: "Patchbay, stage box, card" },
      { page: "patchlist", label: "Patch list", role: "engineer", hint: "The PDF for the stage" },
      { page: "guided", label: "Soundcheck", role: "engineer", hint: "Guided, step by step", experimental: true },
      { page: "check", label: "Check", role: "engineer", hint: "Is everything ready?" },
    ],
  },
  {
    title: "After the show, and tools",
    items: [
      { page: "usb", label: "USB", role: "engineer", hint: "The console's stick and player" },
      { page: "browser", label: "Browser", role: "viewer", hint: "Every console parameter" },
    ],
  },
];

/**
 * navFor is the menu of a role. A menu of one page is no menu: what a viewer
 * sees all goes in the bar.
 */
export function navFor(role: Role): { bar: NavItem[]; more: NavGroup[] } {
  const sees = (n: NavItem) => atLeast(role, n.role);
  const bar = SHOW.filter(sees);
  const more = MORE.map((g) => ({ ...g, items: g.items.filter(sees) })).filter((g) => g.items.length > 0);
  const rest = more.flatMap((g) => g.items);
  return rest.length > 1 ? { bar, more } : { bar: [...bar, ...rest], more: [] };
}

/** navPages lists the pages a role sees. */
export function navPages(role: Role): Page[] {
  const { bar, more } = navFor(role);
  return [...bar, ...more.flatMap((g) => g.items)].map((n) => n.page);
}
