// Builds Lapis.app (the Mac app).
//
//   npm run app:build      build into .app/release/
//   npm run app:install    build, then put Lapis.app in /Applications
//
// Run it again after Lapis changes: the Mac app is a snapshot of the code at
// build time. Your work is NOT copied into the app; it stays in your workspace.
// The build tools are large, so they are fetched only when you first run this.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD_DIR = path.join(APP_DIR, "electron", "build");
const RELEASE_DIR = path.join(APP_DIR, "release");
const install = process.argv.includes("--install");
const ELECTRON = "45.5.0";

const has = (name) => fs.existsSync(path.join(APP_DIR, "node_modules", name));
if (!has("electron") || !has("@electron/packager")) {
  console.log("Fetching the Mac app build tools (about 100 MB, once)…");
  execFileSync("npm", ["install", "--no-save", `electron@${ELECTRON}`, "@electron/packager@20"], {
    cwd: APP_DIR,
    stdio: "inherit",
  });
}
const { packager } = await import("@electron/packager");
const { build } = await import("esbuild");

// The icon is drawn from electron/icon.svg with macOS tools.
if (!fs.existsSync(path.join(APP_DIR, "electron", "icon.icns"))) {
  execFileSync(process.execPath, [path.join(APP_DIR, "scripts", "make-icon.mjs")], { stdio: "inherit" });
}

// 1) The web page.
execFileSync("npx", ["vite", "build"], { cwd: APP_DIR, stdio: "inherit" });

// 2) The server, as plain JavaScript (its libraries stay in node_modules).
fs.rmSync(BUILD_DIR, { recursive: true, force: true });
await build({
  entryPoints: [path.join(APP_DIR, "server", "index.ts")],
  outfile: path.join(BUILD_DIR, "server.mjs"),
  bundle: true,
  packages: "external",
  platform: "node",
  format: "esm",
  target: "node20",
});

// 3) Where the app folder (and a non-default workspace) is.
fs.writeFileSync(path.join(BUILD_DIR, "config.json"), JSON.stringify({ root: path.resolve(APP_DIR, ".."), workspace: process.env.LAPIS_WORKSPACE ?? null }, null, 2));

// 4) Wrap it all into Lapis.app.
fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
const [outDir] = await packager({
  dir: APP_DIR,
  out: RELEASE_DIR,
  name: "Lapis",
  platform: "darwin",
  electronVersion: ELECTRON,
  arch: process.arch,
  icon: path.join(APP_DIR, "electron", "icon.icns"),
  appBundleId: "app.lapis.desktop",
  appCategoryType: "public.app-category.productivity",
  overwrite: true,
  prune: true,
  asar: false, // plain files: the server runs as its own process and reads dist/ from disk
  // Only package.json, electron/, dist/ and the runtime libraries go in.
  ignore: [/^\/(src|server|scripts|bin|public|release)($|\/)/, /^\/\.[^/]+/, /^\/(index\.html|tsconfig\.json|vite\.config\.ts)$/],
});
const appPath = path.join(outDir, "Lapis.app");

// 5) Local signature, so macOS agrees to run it on this Mac.
execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
console.log(`\nBuilt ${appPath}`);

if (install) {
  const target = "/Applications/Lapis.app";
  fs.rmSync(target, { recursive: true, force: true });
  execFileSync("ditto", [appPath, target]);
  console.log(`Installed ${target}`);
}
