// `npm run demo`: seeds a fresh copy of the Tandem demo workspace into
// <repo>/.demo-run (git-ignored, wiped on every run) with its dates moved to
// today, then starts Lapis on it in demo mode.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedDemo } from "../server/demo-seed.js";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(APP_DIR, "..");
const SRC = path.join(REPO, "examples", "demo-workspace");
const DEST = path.join(REPO, ".demo-run");

const { offsetDays } = await seedDemo(SRC, DEST, new Date());
console.log(`Lapis demo: seeded ${path.relative(REPO, DEST)}/ from examples/demo-workspace (dates moved ${offsetDays} days).`);

const child = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["start"], {
  cwd: APP_DIR,
  stdio: "inherit",
  env: { ...process.env, LAPIS_WORKSPACE: DEST, LAPIS_DEMO: "1" },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  });
}

child.on("error", (err) => {
  console.error(`Lapis demo: could not start npm: ${err.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
