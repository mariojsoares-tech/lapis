import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWorkspace } from "../server/paths.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const API = "59872";
const WEB = "59873";
const env = (extra: Record<string, string> = {}) => ({ ...process.env, PORT: API, LAPIS_WEB_PORT: WEB, ...extra });
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lapis-stop-")));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const LISTEN = `require("net").createServer().listen(+process.argv[1], "127.0.0.1", () => console.log(process.pid))`;
// A process titled like npm, running `code` as its child from `cwd`.
const parentOf = (title: string, cwd: string, code: string, arg: string) =>
  `process.title=${JSON.stringify(title)};require("child_process").spawn(process.execPath,["-e",${JSON.stringify(code)},${JSON.stringify(arg)}],{cwd:${JSON.stringify(cwd)},stdio:"inherit"});setInterval(()=>{},1000)`;
const firstLine = (c: ChildProcess) => new Promise<number>((r) => c.stdout!.once("data", (d) => r(Number(String(d).trim()))));
const stop = () => spawnSync("/bin/bash", [path.join(REPO, "bin", "lapis-stop")], { encoding: "utf8", env: env() }).stdout;

test("a leftover web server is stopped, up to its npm start and no further", async () => {
  const app = path.join(tmp(), ".app");
  fs.mkdirSync(app);
  const npmStart = parentOf("npm start", app, LISTEN, WEB);
  // An unrelated tool, also run through npm, that launched Lapis.
  const wrapper = spawn(process.execPath, ["-e", parentOf("npm exec sometool", app, npmStart, "x")], { cwd: tmp() });
  let listener = 0;
  try {
    listener = await firstLine(wrapper);
    assert.match(stop(), /Lapis stopped/);
    await wait(300);
    assert.equal(alive(listener), false);
    assert.equal(alive(wrapper.pid!), true);
  } finally {
    if (listener && alive(listener)) process.kill(listener, "SIGKILL");
    spawnSync("pkill", ["-P", String(wrapper.pid)]);
    wrapper.kill("SIGKILL");
  }
});

test("a server that is not Lapis is left alone", async () => {
  const other = spawn(process.execPath, ["-e", LISTEN, WEB], { cwd: tmp() });
  try {
    await firstLine(other);
    assert.match(stop(), /not running/);
    assert.equal(alive(other.pid!), true);
  } finally {
    other.kill("SIGKILL");
  }
});

function launch(home: string, app: string) {
  const stubs = tmp();
  fs.writeFileSync(path.join(stubs, "claude"), "#!/bin/bash\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubs, "npm"), "#!/bin/bash\nmkdir -p node_modules\n", { mode: 0o755 });
  fs.symlinkSync(process.execPath, path.join(stubs, "node"));
  return spawnSync("/bin/bash", [path.join(app, "bin", "lapis")], {
    encoding: "utf8",
    env: env({ HOME: home, PATH: `${stubs}:/usr/bin:/bin`, LAPIS_CHECK_ONLY: "1", LAPIS_WORKSPACE: "" }),
  }).stdout;
}

function copyApp(dir: string) {
  fs.mkdirSync(path.join(dir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".app"));
  fs.copyFileSync(path.join(REPO, "bin", "lapis"), path.join(dir, "bin", "lapis"));
  fs.writeFileSync(path.join(dir, ".app", "package-lock.json"), "{}");
  return dir;
}

test("the script and the server agree on the workspace, even after the app moves", () => {
  const check = (home: string, app: string, want: string) => {
    assert.equal(resolveWorkspace({}, app, home), want);
    assert.ok(launch(home, app).includes(`Your work is saved in: ${want}\n`), want);
  };
  const home = tmp();
  const elsewhere = copyApp(path.join(tmp(), "dl"));
  check(home, elsewhere, path.join(home, "Lapis"));
  // Another copy of the app sits in ~/Lapis: never use it as the workspace.
  copyApp(path.join(home, "Lapis"));
  check(home, elsewhere, path.join(home, "Lapis Workspace"));
  // Once work exists there, stay there even if ~/Lapis is gone.
  fs.mkdirSync(path.join(home, "Lapis Workspace"));
  fs.rmSync(path.join(home, "Lapis"), { recursive: true });
  check(home, elsewhere, path.join(home, "Lapis Workspace"));
});

test("a folder typed in another letter case is still seen as the same copy", () => {
  const script = fs.readFileSync(path.join(REPO, "bin", "lapis"), "utf8");
  assert.match(script, /ROOT_DIR=.*\/bin\/pwd -P/);
});
