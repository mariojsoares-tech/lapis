// Same matching rule as deriveMcpTools in server/analytics.ts (keep the two
// normalisations identical): a connector matches a tool when its name,
// lowercased and stripped to letters and digits, contains the tool name
// normalised the same way.
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function connectorMatchesTool(connectorNames: string[], tool: string): boolean {
  const t = norm(tool);
  if (!t) return false;
  return connectorNames.some((n) => norm(n).includes(t));
}
