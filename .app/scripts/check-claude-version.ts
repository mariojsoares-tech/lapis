// CI: fails when the installed Claude Code is outside the range Lapis supports.
import { checkClaudeStatus, spawnRunner } from "../server/claude-status.js";

const status = await checkClaudeStatus(spawnRunner(process.env.CLAUDE_BIN ?? "claude"), { auth: false });
const problem = status.installed ? status.warning : status.error;
if (problem || !status.version) {
  console.error(problem ?? "Claude Code did not report a version");
  process.exit(1);
}
console.log(`ok   Claude Code ${status.version}`);
