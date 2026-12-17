// Turns electron/icon.svg into electron/icon.icns (the Mac app icon), using
// the image tools that ship with macOS. Only needed again if the logo changes:
//   node scripts/make-icon.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ELECTRON_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "electron");
const svg = path.join(ELECTRON_DIR, "icon.svg");
const iconset = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lapis-icon-")), "icon.iconset");
fs.mkdirSync(iconset);

for (const size of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const px = String(size * scale);
    const name = `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`;
    execFileSync("sips", ["-s", "format", "png", "-z", px, px, svg, "--out", path.join(iconset, name)], {
      stdio: "ignore",
    });
  }
}
execFileSync("iconutil", ["-c", "icns", iconset, "-o", path.join(ELECTRON_DIR, "icon.icns")]);
console.log("Wrote electron/icon.icns");
