#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

function isSymlink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function detectHerdrDir() {
  const home = os.homedir();
  const candidates = [
    path.join(home, ".config", "herdr-app"),
    process.env.XDG_CONFIG_HOME ? path.join(process.env.XDG_CONFIG_HOME, "herdr-app") : null,
    process.platform === "darwin" ? path.join(home, "Library", "Application Support", "herdr-app") : null,
    process.platform === "win32" && process.env.APPDATA ? path.join(process.env.APPDATA, "herdr-app") : null,
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) {
        return dir;
      }
    } catch {}
  }

  // Check if herdr or hc binary is available in PATH without invoking a shell
  const locator = process.platform === "win32" ? "where" : "which";
  for (const bin of ["herdr", "hc"]) {
    try {
      const res = execFileSync(locator, [bin], { stdio: ["pipe", "pipe", "ignore"], encoding: "utf8" });
      if (res && res.trim()) {
        return path.join(home, ".config", "herdr-app");
      }
    } catch {}
  }

  return null;
}

function install() {
  const pkgRoot = path.resolve(__dirname, "..");
  const herdrDir = detectHerdrDir();

  if (!herdrDir) {
    // Graceful exit when Herdr is not detected
    console.log("\n[herdr-antigravity-status] Herdr configuration directory not found.");
    console.log("  If you use Herdr, ensure it is installed or run this command again after launching Herdr.\n");
    process.exit(0);
  }

  const modsDir = path.join(herdrDir, "mods");
  const targetDir = path.join(modsDir, "herdr-antigravity-status");
  const legacyDir = path.join(modsDir, "antigravity-status");

  // Check if running from within the target directory itself (e.g. dev work)
  if (path.resolve(pkgRoot) === path.resolve(targetDir) || path.resolve(pkgRoot) === path.resolve(legacyDir)) {
    console.log("[herdr-antigravity-status] Running in local mod development directory; skipping auto-install.");
    process.exit(0);
  }

  // Refuse to write through symlinks for herdrDir or targetDir
  if (isSymlink(herdrDir) || isSymlink(modsDir) || isSymlink(targetDir)) {
    console.warn(`[herdr-antigravity-status] Refusing to install through symlink at ${targetDir}; skipping.`);
    process.exit(0);
  }

  // Check if targetDir is a git repository
  if (fs.existsSync(path.join(targetDir, ".git"))) {
    console.log(`[herdr-antigravity-status] Target directory (${targetDir}) is a git repository; skipping overwrite.`);
    process.exit(0);
  }

  try {
    fs.mkdirSync(targetDir, { recursive: true });

    // Copy essential mod files
    const modSrcDir = path.join(pkgRoot, "mods", "herdr-antigravity-status");
    const modFiles = ["main.js", "mod.json", "antigravity.svg"];
    for (const file of modFiles) {
      const src = path.join(modSrcDir, file);
      const dest = path.join(targetDir, file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
      }
    }

    const rootFiles = ["package.json", "README.md", "LICENSE"];
    for (const file of rootFiles) {
      const src = path.join(pkgRoot, file);
      const dest = path.join(targetDir, file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
      }
    }

    // Copy dependencies if present in pkgRoot
    const srcModules = path.join(pkgRoot, "node_modules");
    const destModules = path.join(targetDir, "node_modules");
    if (fs.existsSync(srcModules) && !fs.existsSync(destModules)) {
      try {
        fs.cpSync(srcModules, destModules, { recursive: true });
      } catch (err) {
        console.warn(`[herdr-antigravity-status] Could not copy node_modules (${err.message}); falling back to npm install.`);
      }
    }

    // Ensure antigravity-usage is installed in targetDir
    const usagePkg = path.join(destModules, "antigravity-usage");
    if (!fs.existsSync(usagePkg)) {
      try {
        execFileSync("npm", ["install", "--omit=dev", "--no-audit", "--no-fund"], {
          cwd: targetDir,
          stdio: ["ignore", "ignore", "pipe"],
          encoding: "utf8",
        });
      } catch (err) {
        console.warn(`[herdr-antigravity-status] Could not install dependencies in ${targetDir}: ${err.message}`);
      }
    }

    console.log("\n✓ [herdr-antigravity-status] Successfully installed mod to:");
    console.log(`  ${targetDir}\n`);
    console.log("👉 1. Clone Herdr's default layout (skip if you already have a custom layout):");
    console.log("   herdr-app do layout.clone '{\"name\":\"main\",\"as\":\"main-custom\"}'\n");
    console.log("👉 2. In ~/.config/herdr-app/layouts/main-custom.json, update the \"status\" block to a \"row\"");
    console.log("   so it composes cleanly alongside workspace-status and any other status-bar mods:");
    console.log(JSON.stringify({
      id: "status",
      type: "row",
      size: { px: 28 },
      children: [
        { id: "workspace-status", type: "block", content: { mod: "workspace-status" } },
        {
          id: "antigravity-status",
          type: "block",
          size: { px: 210 },
          content: { mod: "herdr-antigravity-status" }
        }
      ]
    }, null, 2));
    console.log("\nSave the file (or restart Herdr) to see live Antigravity quota.\n");
  } catch (err) {
    console.warn(`[herdr-antigravity-status] Note: Could not auto-install to mods directory: ${err.message}`);
    // Always exit 0 during postinstall so npm install does not break
    process.exit(0);
  }
}

install();
