import { useEffect, useState } from "react";

// Workspace profile from /api/profile: who the PM is, which products and
// segments exist, and which optional modules are configured.
export type Profile = {
  pm_name: string;
  company_name: string;
  products: string[];
  segments: string[];
  demo: boolean;
  modules: { analytics: boolean; competitorWatch: boolean };
  analytics?: { tool: string; dashboards: { slug: string; url?: string }[] };
  tracker?: { base_url: string };
  roadmap?: { kind: string; base_url?: string };
};

// One fetch per page load, shared by every component.
let profilePromise: Promise<Profile | null> | null = null;

export function loadProfile(): Promise<Profile | null> {
  if (!profilePromise) {
    profilePromise = fetch("/api/profile")
      .then((r) => (r.ok ? (r.json() as Promise<Profile>) : null))
      .catch(() => null);
  }
  return profilePromise;
}

// Returns null while loading (or if the profile cannot be fetched).
export function useProfile(): Profile | null {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadProfile().then((p) => {
      if (!cancelled) setProfile(p);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return profile;
}

// Display label for a tool name from lapis.yml (tracker/roadmap/docs `kind`,
// analytics `tool`). Older onboarding runs stored these lowercase ("mixpanel",
// "productboard"); known names get their brand casing, other all-lowercase
// names are title-cased, and anything already cased is kept as written.
const KNOWN_TOOLS: Record<string, string> = {
  jira: "Jira",
  linear: "Linear",
  github: "GitHub",
  asana: "Asana",
  trello: "Trello",
  clickup: "ClickUp",
  shortcut: "Shortcut",
  productboard: "Productboard",
  aha: "Aha!",
  airtable: "Airtable",
  confluence: "Confluence",
  notion: "Notion",
  coda: "Coda",
  posthog: "PostHog",
  mixpanel: "Mixpanel",
  amplitude: "Amplitude",
  heap: "Heap",
  pendo: "Pendo",
  looker: "Looker",
  metabase: "Metabase",
  "google analytics": "Google Analytics",
};

export function displayToolName(name: string): string {
  const trimmed = name.trim();
  const known = KNOWN_TOOLS[trimmed.toLowerCase()];
  if (known) return known;
  if (trimmed !== trimmed.toLowerCase()) return trimmed;
  return trimmed.replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}
