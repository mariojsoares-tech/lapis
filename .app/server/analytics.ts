import fs from "node:fs/promises";

// Which Claude Code connector tools may the analytics refresh call?
// Matching rule: a connector matches the configured tool when its name,
// lowercased and reduced to [a-z0-9], contains the tool name normalised the
// same way. The client mirrors this in src/connectors.ts (connectorMatchesTool);
// keep the two normalisations identical.
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function deriveMcpTools(connectorNames: string[], toolName: string, explicit?: string[]): string[] {
  if (explicit && explicit.length > 0) return explicit;
  const t = norm(toolName);
  if (!t) return [];
  return connectorNames.filter((n) => norm(n).includes(t)).map((n) => `mcp__${n}`);
}

// Which mode the refresh script runs in. "refresh" re-queries an existing
// snapshot's tiles, so it needs a file that parses; a missing or corrupt file
// gets "create" (the script moves a corrupt file aside before writing).
export async function analyticsRefreshMode(snapshotPath: string): Promise<"refresh" | "create"> {
  try {
    const v = JSON.parse(await fs.readFile(snapshotPath, "utf8")) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? "refresh" : "create";
  } catch {
    return "create";
  }
}
