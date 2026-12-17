import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useProfile, type Profile } from "./profile";

// App-wide menu bar plus the Cmd+K search that jumps to any page,
// opportunity, meeting or task.

// `short` and `icon` are for the phone-width bottom bar (see .bottomnav).
type Section = { to: string; label: string; short: string; icon: string };

const SECTIONS: Section[] = [
  { to: "/product", label: "Product", short: "Product", icon: "M4 5h16v4H4zM4 11h10v4H4zM4 17h13v2H4z" },
  { to: "/feedback", label: "Feedback", short: "Feedback", icon: "M4 5h16v11H9l-5 4z" },
  { to: "/meetings", label: "Meetings", short: "Meetings", icon: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" },
  { to: "/tasks", label: "Tasks", short: "Tasks", icon: "M4 6.5l1.8 1.8L9 5M4 12.5l1.8 1.8L9 11M4 18.5l1.8 1.8L9 17M12 7h8M12 13h8M12 19h8" },
  { to: "/analytics", label: "Analytics", short: "Analytics", icon: "M4 20V10M10 20V4M16 20v-7M21 20H3" },
  { to: "/competitor-watch", label: "Competitor watch", short: "Rivals", icon: "M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" },
  { to: "/context", label: "Context", short: "Context", icon: "M6 3h9l4 4v14H6zM9 11h7M9 15h7" },
];

// Analytics and Competitor watch only appear once configured in lapis.yml.
function sectionsFor(profile: Profile | null): Section[] {
  return SECTIONS.filter((s) => {
    if (s.to === "/analytics") return Boolean(profile?.modules.analytics);
    if (s.to === "/competitor-watch") return Boolean(profile?.modules.competitorWatch);
    return true;
  });
}


type SearchItem = {
  key: string;
  group: "Pages" | "Opportunities" | "Meetings" | "Tasks";
  title: string;
  meta: string;
  to: string;
  haystack: string;
};

function pagesFor(sections: Section[]): SearchItem[] {
  return [{ to: "/", label: "Home" }, ...sections].map((s) => ({
    key: `page:${s.to}`,
    group: "Pages" as const,
    title: s.label,
    meta: "",
    to: s.to,
    haystack: s.label.toLowerCase(),
  }));
}

const PER_GROUP = 6;

async function loadSearchItems(pages: SearchItem[]): Promise<SearchItem[]> {
  const get = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [opps, meetings, tasks] = await Promise.all([
    get("/api/opportunities"),
    get("/api/meetings"),
    get("/api/tasks"),
  ]);
  const items: SearchItem[] = [...pages];
  for (const o of (opps ?? []) as { slug: string; title: string | null; product: string | null }[]) {
    const title = o.title ?? o.slug;
    items.push({
      key: `opp:${o.slug}`,
      group: "Opportunities",
      title,
      meta: o.product ?? "",
      to: `/product/${encodeURIComponent(o.slug)}`,
      haystack: `${title} ${o.slug} ${o.product ?? ""}`.toLowerCase(),
    });
  }
  for (const m of (meetings?.meetings ?? []) as {
    id: string;
    title: string;
    date?: string;
    search_text?: string;
  }[]) {
    items.push({
      key: `meeting:${m.id}`,
      group: "Meetings",
      title: m.title,
      meta: (m.date ?? "").slice(0, 10),
      to: `/meetings/${encodeURIComponent(m.id)}`,
      haystack: (m.search_text ?? m.title).toLowerCase(),
    });
  }
  const taskList = (tasks?.tasks ?? []) as { id: string; title: string; done: boolean }[];
  // Open tasks first: they are what you usually look for.
  for (const t of [...taskList].sort((a, b) => Number(a.done) - Number(b.done))) {
    items.push({
      key: `task:${t.id}`,
      group: "Tasks",
      title: t.title,
      meta: t.done ? "done" : "open",
      to: `/tasks/${encodeURIComponent(t.id)}`,
      haystack: t.title.toLowerCase(),
    });
  }
  return items;
}

function SearchPalette({ onClose, sections }: { onClose: () => void; sections: Section[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const pages = useMemo(() => pagesFor(sections), [sections]);
  const [items, setItems] = useState<SearchItem[]>(pages);
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    loadSearchItems(pages).then(setItems);
  }, [pages]);

  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = items.filter((it) => words.every((w) => it.haystack.includes(w)));
    // Without a query, show pages and a few recent opportunities only.
    const groups: SearchItem["group"][] = words.length
      ? ["Pages", "Opportunities", "Meetings", "Tasks"]
      : ["Pages", "Opportunities"];
    return groups.flatMap((g) => matches.filter((m) => m.group === g).slice(0, PER_GROUP));
  }, [items, query]);

  useEffect(() => setIndex(0), [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const open = useCallback(
    (it: SearchItem) => {
      onClose();
      navigate(it.to);
    },
    [navigate, onClose],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = results[index];
      if (it) open(it);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-label="Search Lapis"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          className="palette-input"
          placeholder="Search opportunities, meetings, tasks…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Search"
        />
        {results.length === 0 ? (
          <div className="palette-empty">Nothing matches "{query.trim()}".</div>
        ) : (
          <ul className="palette-list" ref={listRef} role="listbox">
            {results.map((it, i) => (
              <li key={it.key} role="presentation">
                {i === 0 || results[i - 1].group !== it.group ? (
                  <div className="palette-group">{it.group}</div>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === index}
                  data-index={i}
                  className={`palette-item${i === index ? " selected" : ""}`}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => open(it)}
                >
                  <span className="palette-item-title">{it.title}</span>
                  {it.meta ? <span className="palette-item-meta">{it.meta}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="palette-foot">↑↓ to move · Enter to open · Esc to close</div>
      </div>
    </div>
  );
}

export function TopBar() {
  const profile = useProfile();
  const sections = useMemo(() => sectionsFor(profile), [profile]);
  const [searchOpen, setSearchOpen] = useState(false);
  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <header className="topbar">
        <Link to="/" className="topbar-brand">
          <img src="/favicon.svg" alt="" width={22} height={22} />
          Lapis
        </Link>
        <nav className="topbar-nav" aria-label="Sections">
          {sections.map((s) => (
            <NavLink
              key={s.to}
              to={s.to}
              className={({ isActive }) => `topbar-link${isActive ? " active" : ""}`}
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
        <button type="button" className="topbar-search" onClick={() => setSearchOpen(true)}>
          <span>Search</span>
          <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      </header>
      <nav className="bottomnav" aria-label="Sections">
        {sections.map((s) => (
          <NavLink
            key={s.to}
            to={s.to}
            className={({ isActive }) => `bottomnav-link${isActive ? " active" : ""}`}
          >
            <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true">
              <path d={s.icon} />
            </svg>
            {s.short}
          </NavLink>
        ))}
      </nav>
      {searchOpen ? <SearchPalette sections={sections} onClose={() => setSearchOpen(false)} /> : null}
    </>
  );
}
