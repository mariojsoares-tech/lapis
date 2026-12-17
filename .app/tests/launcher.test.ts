import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// A throwaway copy of the launcher in a folder with spaces, run against stub
// tools and a temp HOME, on a port nothing listens on.
function setup(opts: { node?: string | null; claude?: boolean; npmFails?: boolean } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-launch-"));
  const app = path.join(base, "lapis-main (1)");
  const stubs = path.join(base, "stubs");
  fs.mkdirSync(path.join(app, "bin"), { recursive: true });
  fs.mkdirSync(path.join(app, ".app"));
  fs.mkdirSync(stubs);
  for (const f of ["lapis", "lapis-stop"]) fs.copyFileSync(path.join(REPO, "bin", f), path.join(app, "bin", f));
  fs.writeFileSync(path.join(app, ".app", "package-lock.json"), "{}");
  const stub = (name: string, body: string) =>
    fs.writeFileSync(path.join(stubs, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  const version = opts.node === undefined ? "v20.19.0" : opts.node;
  if (version) stub("node", `[[ "$1" == "-v" ]] && echo ${version} || exec "${process.execPath}" "$@"`);
  if (opts.claude !== false) stub("claude", "exit 0");
  const npmLog = path.join(base, "npm.log");
  const setNpm = (fails: boolean) =>
    stub("npm", `echo "$@" >> "${npmLog}"\nmkdir -p node_modules\nexit ${fails ? 1 : 0}`);
  setNpm(!!opts.npmFails);
  const run = (script = "lapis", ...args: string[]) => {
    const r = spawnSync("/bin/bash", [path.join(app, "bin", script), ...args], {
      encoding: "utf8",
      env: { PATH: `${stubs}:/usr/bin:/bin`, HOME: base, LAPIS_CHECK_ONLY: "1", PORT: "59871", LAPIS_WEB_PORT: "59874" },
    });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const installs = () => (fs.existsSync(npmLog) ? fs.readFileSync(npmLog, "utf8").trim().split("\n").length : 0);
  return { app, run, installs, setNpm };
}

test("missing node says where to get it", () => {
  const r = setup({ node: null }).run();
  assert.equal(r.code, 1);
  assert.match(r.out, /https:\/\/nodejs\.org/);
});

test("old node is refused", () => {
  const r = setup({ node: "v18.0.0" }).run();
  assert.equal(r.code, 1);
  assert.match(r.out, /Node 20/);
});

test("a Node 20 too old for the build tools is refused", () => {
  const r = setup({ node: "v20.18.3" }).run();
  assert.equal(r.code, 1);
  assert.match(r.out, /20\.19 or newer/);
});

test("missing claude says to install and log in", () => {
  const r = setup({ claude: false }).run();
  assert.equal(r.code, 1);
  assert.match(r.out, /Claude Code/);
  assert.match(r.out, /\/login/);
});

test("everything missing is reported in one run", () => {
  const r = setup({ node: null, claude: false }).run();
  assert.match(r.out, /nodejs\.org/);
  assert.match(r.out, /Claude Code/);
});

test("dependencies install once, and again when the lock file changes", () => {
  const t = setup();
  assert.equal(t.run().code, 0);
  assert.equal(t.run().code, 0);
  assert.equal(t.installs(), 1);
  fs.writeFileSync(path.join(t.app, ".app", "package-lock.json"), '{"v":2}');
  t.run();
  assert.equal(t.installs(), 2);
});

test("a failed install is reported and retried next time", () => {
  const t = setup({ npmFails: true });
  const r = t.run();
  assert.equal(r.code, 1);
  assert.match(r.out, /internet connection/);
  t.setNpm(false);
  assert.equal(t.run().code, 0);
  assert.equal(t.installs(), 2);
});

test("update on a ZIP copy explains how to update", () => {
  const r = setup().run("lapis", "update");
  assert.equal(r.code, 0);
  assert.match(r.out, /Download ZIP/);
});

function gitCopy() {
  const t = setup();
  const git = (cwd: string, ...args: string[]) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  fs.writeFileSync(path.join(t.app, "skill.md"), "original\n");
  fs.writeFileSync(path.join(t.app, ".gitignore"), "node_modules/\n");
  git(t.app, "init", "-q", "-b", "main");
  git(t.app, "add", "-A");
  git(t.app, "commit", "-qm", "one");
  const remote = t.app + "-remote";
  git(t.app, "clone", "-q", t.app, remote);
  git(t.app, "remote", "add", "origin", remote);
  git(t.app, "fetch", "-q", "origin");
  git(t.app, "branch", "-q", "--set-upstream-to=origin/main");
  return { ...t, git, remote };
}

test("update pulls new commits", () => {
  const t = gitCopy();
  fs.writeFileSync(path.join(t.remote, "new.md"), "n\n");
  t.git(t.remote, "add", "-A");
  t.git(t.remote, "commit", "-qm", "two");
  const r = t.run("lapis", "update");
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(path.join(t.app, "new.md")));
});

test("update stops when tracked files were edited", () => {
  const t = gitCopy();
  fs.writeFileSync(path.join(t.app, "skill.md"), "mine\n");
  const r = t.run("lapis", "update");
  assert.equal(r.code, 1);
  assert.match(r.out, /skill\.md/);
  assert.equal(fs.readFileSync(path.join(t.app, "skill.md"), "utf8"), "mine\n");
});

test("update changes nothing when histories diverged or the remote is unreachable", () => {
  const t = gitCopy();
  for (const [dir, file] of [[t.app, "a.md"], [t.remote, "b.md"]]) {
    fs.writeFileSync(path.join(dir, file), "x\n");
    t.git(dir, "add", "-A");
    t.git(dir, "commit", "-qm", file);
  }
  const head = t.git(t.app, "rev-parse", "HEAD");
  assert.equal(t.run("lapis", "update").code, 1);
  fs.rmSync(t.remote, { recursive: true });
  const r = t.run("lapis", "update");
  assert.equal(r.code, 1);
  assert.match(r.out, /Nothing was changed/);
  assert.equal(t.git(t.app, "rev-parse", "HEAD"), head);
});

test("demo installs what it needs and refuses an unknown argument", () => {
  const t = setup();
  const r = t.run("lapis", "demo");
  assert.equal(r.code, 0, r.out);
  assert.equal(t.installs(), 1);
  const bad = t.run("lapis", "nonsense");
  assert.equal(bad.code, 1);
  assert.match(bad.out, /demo/);
});

test("customize copies a built-in skill into the workspace and never overwrites it", () => {
  const t = setup();
  const skill = path.join(t.app, "_skills", "measure");
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, "SKILL.md"), "built in\n");
  const mine = path.join(path.dirname(t.app), "Lapis", "_skills", "measure", "SKILL.md");
  const first = t.run("lapis", "customize", "measure");
  assert.equal(first.code, 0, first.out);
  assert.equal(fs.readFileSync(mine, "utf8"), "built in\n");
  fs.writeFileSync(mine, "my edit\n");
  const second = t.run("lapis", "customize", "measure");
  assert.equal(second.code, 0);
  assert.match(second.out, /already have/);
  assert.equal(fs.readFileSync(mine, "utf8"), "my edit\n");
});

test("customize rejects unknown skills and path tricks", () => {
  const t = setup();
  fs.mkdirSync(path.join(t.app, "_skills", "measure"), { recursive: true });
  fs.writeFileSync(path.join(t.app, "_skills", "measure", "SKILL.md"), "x\n");
  for (const name of ["nope", "../measure", "", "a/b"]) {
    const r = t.run("lapis", "customize", name);
    assert.equal(r.code, 1, name);
    assert.match(r.out, /Usage: bin\/lapis customize/);
  }
});

function envFor(t: { app: string }) {
  const base = path.dirname(t.app);
  return { PATH: `${path.join(base, "stubs")}:/usr/bin:/bin`, HOME: base, LAPIS_CHECK_ONLY: "1", PORT: "59871", LAPIS_WEB_PORT: "59874" };
}
const runAt = (file: string, args: string[], env: NodeJS.ProcessEnv, cwd = os.tmpdir()) => {
  const r = spawnSync("/bin/bash", [file, ...args], { encoding: "utf8", env, cwd });
  return { code: r.status, out: r.stdout + r.stderr };
};

test("install-command links `lapis` into ~/.local/bin and the link starts the right copy from anywhere", () => {
  const t = setup();
  const env = envFor(t);
  const r = t.run("lapis", "install-command");
  assert.equal(r.code, 0, r.out);
  const link = path.join(path.dirname(t.app), ".local", "bin", "lapis");
  assert.equal(fs.readlinkSync(link), path.join(fs.realpathSync(t.app), "bin", "lapis"));
  assert.match(r.out, /lapis stop/);
  assert.match(r.out, /\.zshrc/); // ~/.local/bin is not on this test PATH
  // Through the link, from an unrelated folder, and through a second link to the link.
  const second = path.join(path.dirname(t.app), "second-link");
  fs.symlinkSync(link, second);
  for (const file of [link, second]) {
    const go = runAt(file, ["demo"], env);
    assert.equal(go.code, 0, go.out);
  }
  assert.equal(t.installs(), 1);
});

test("install-command can be repeated, and never replaces something that is not this copy", () => {
  const t = setup();
  assert.equal(t.run("lapis", "install-command").code, 0);
  assert.equal(t.run("lapis", "install-command").code, 0);
  const link = path.join(path.dirname(t.app), ".local", "bin", "lapis");
  fs.rmSync(link);
  fs.writeFileSync(link, "someone else's file\n");
  const r = t.run("lapis", "install-command");
  assert.equal(r.code, 1);
  assert.match(r.out, /nothing was changed/);
  assert.equal(fs.readFileSync(link, "utf8"), "someone else's file\n");
});

test("stop works without node or claude and says so when nothing runs", () => {
  const t = setup({ node: null, claude: false });
  const r = t.run("lapis", "stop");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /not running/);
});
