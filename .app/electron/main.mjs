// Lapis as a Mac app: one window, plus the Lapis server running quietly in the
// background for as long as the app is open.
//
// The server is the same code as `npm run server`, pre-built to
// electron/build/server.mjs by scripts/build-mac-app.mjs. It serves both the
// API and the built web page on one fixed local address, so the page's saved
// preferences (localStorage) stay put between launches.
import { app, BrowserWindow, dialog, shell } from "electron";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.join(HERE, "..");
const SERVER_ENTRY = path.join(HERE, "build", "server.mjs");
const BUILD_CONFIG = path.join(HERE, "build", "config.json");
const WEB_DIST = path.join(APP_DIR, "dist");
const PORT = 5184; // not 5173/5174, so the app and `npm start` can run side by side
const ORIGIN = `http://127.0.0.1:${PORT}`;

let server = null;
let quitting = false;

const userConfigPath = () => path.join(app.getPath("userData"), "config.json");
const serverLogPath = () => path.join(app.getPath("logs"), "server.log");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

// Start-up diary (~/Library/Logs/Lapis/app.log): where to look if the window never appears.
function note(message) {
  fs.mkdirSync(app.getPath("logs"), { recursive: true });
  fs.appendFileSync(path.join(app.getPath("logs"), "app.log"), `${new Date().toISOString()} ${message}\n`);
}

function isAppFolder(dir) {
  if (!dir) return false;
  try {
    fs.statSync(path.join(dir, "_skills"));
    return true;
  } catch (err) {
    note(`cannot use ${dir}: ${err.code}`);
    return false;
  }
}

// The Lapis app folder (skills, templates, scripts). Normally the one this app
// was built from; if that has moved, ask once and remember. Your work stays in
// the workspace, which the server finds the same way as `bin/lapis` does.
async function resolveRoot() {
  const candidates = [readJson(userConfigPath()).root, readJson(BUILD_CONFIG).root];
  const known = candidates.find(isAppFolder);
  if (known) return known;

  const picked = await dialog.showOpenDialog({
    title: "Where is the Lapis folder?",
    message: "Choose the Lapis app folder (it contains _skills)",
    properties: ["openDirectory"],
  });
  const root = picked.filePaths[0];
  if (!isAppFolder(root)) return null;
  fs.mkdirSync(path.dirname(userConfigPath()), { recursive: true });
  fs.writeFileSync(userConfigPath(), JSON.stringify({ root }, null, 2));
  return root;
}

// Apps opened from the Dock get a bare PATH, without the folders where
// `claude`, node and python3 live. Borrow the PATH of a normal terminal.
function terminalPath() {
  const fallback = [path.join(os.homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", process.env.PATH];
  try {
    const out = execFileSync(process.env.SHELL ?? "/bin/zsh", ["-ilc", 'printf "__PATH__%s__PATH__" "$PATH"'], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const found = out.match(/__PATH__(.*)__PATH__/s)?.[1];
    if (found) return found;
  } catch {
    // fall through to the common locations
  }
  return fallback.filter(Boolean).join(":");
}

function startServer(root) {
  fs.mkdirSync(path.dirname(serverLogPath()), { recursive: true });
  const log = fs.openSync(serverLogPath(), "w");
  server = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: root,
    env: {
      ...process.env,
      PATH: terminalPath(),
      ELECTRON_RUN_AS_NODE: "1",
      LAPIS_APP_ROOT: root,
      ...(readJson(BUILD_CONFIG).workspace ? { LAPIS_WORKSPACE: readJson(BUILD_CONFIG).workspace } : {}),
      LAPIS_WEB_DIST: WEB_DIST,
      PORT: String(PORT),
    },
    stdio: ["ignore", log, log],
  });
  server.on("exit", (code) => {
    server = null;
    if (quitting) return;
    dialog.showErrorBox(
      "Lapis stopped working",
      `The background part of Lapis stopped (code ${code}).\n\nDetails are in:\n${serverLogPath()}`,
    );
    app.quit();
  });
}

// Generous limit (5 minutes): on first launch macOS pauses the server until you
// answer "Lapis would like to access files in your Documents folder".
async function waitForServer() {
  for (let i = 0; i < 1200 && server; i++) {
    try {
      const res = await fetch(`${ORIGIN}/api/health`);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function openExternally(url) {
  if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 720,
    minHeight: 480,
    title: "Lapis",
    backgroundColor: "#d9e8f8",
  });
  // Links to your other tools open in the normal browser, not inside Lapis.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(ORIGIN)) return;
    event.preventDefault();
    openExternally(url);
  });
  win.loadURL(ORIGIN);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.on("before-quit", () => {
    quitting = true;
    server?.kill();
  });

  // Mac habit: closing the window keeps the app in the Dock; clicking it reopens.
  app.on("window-all-closed", () => {});
  app.on("activate", () => {
    if (server && BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  // Not `await app.whenReady()`: Electron only becomes ready once this file has
  // finished loading, so a top-level await on it would wait forever.
  app.whenReady().then(async () => {
    note("app ready");
    const root = await resolveRoot();
    if (!root) {
      dialog.showErrorBox("Lapis folder not found", "Lapis needs its app folder to start.");
      app.quit();
      return;
    }
    note(`starting server for ${root}`);
    startServer(root);
    if (await waitForServer()) {
      note("server up, opening window");
      createWindow();
    } else if (server) {
      dialog.showErrorBox("Lapis did not start", `Details are in:\n${serverLogPath()}`);
      app.quit();
    }
  });
}
