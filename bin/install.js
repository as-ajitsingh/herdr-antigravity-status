#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execSync } = require("child_process");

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

  // Check if herdr binary is available in PATH
  try {
    const cmd = process.platform === "win32" ? "where herdr" : "which herdr || which hc";
    const res = execSync(cmd, { stdio: ["pipe", "pipe", "ignore"], encoding: "utf8" });
    if (res && res.trim()) {
      return path.join(home, ".config", "herdr-app");
    }
  } catch {}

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

  // Check if targetDir is a git repository
  if (fs.existsSync(path.join(targetDir, ".git"))) {
    console.log(`[herdr-antigravity-status] Target directory (${targetDir}) is a git repository; skipping overwrite.`);
    process.exit(0);
  }

  try {
    fs.mkdirSync(targetDir, { recursive: true });

    // Copy essential mod files
    const filesToCopy = ["main.js", "mod.json", "antigravity.svg", "package.json", "README.md"];
    for (const file of filesToCopy) {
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
      } catch {
        // Fallback to npm install in targetDir if cpSync fails
      }
    }

    // Ensure antigravity-usage is installed in targetDir
    const usagePkg = path.join(destModules, "antigravity-usage");
    if (!fs.existsSync(usagePkg)) {
      try {
        execSync("npm install --omit=dev --no-audit --no-fund", {
          cwd: targetDir,
          stdio: ["ignore", "ignore", "ignore"],
        });
      } catch {}
    }

    console.log("\n✓ [herdr-antigravity-status] Successfully installed mod to:");
    console.log(`  ${targetDir}\n`);
    console.log("👉 Add this block to your Herdr layout (e.g. ~/.config/herdr-app/layouts/main-custom.json):");
    console.log(JSON.stringify({
      id: "status",
      type: "block",
      size: { px: 28 },
      content: { mod: "herdr-antigravity-status" }
    }, null, 2));
    console.log("\nThen restart Herdr to see live Antigravity quota.\n");
  } catch (err) {
    console.warn(`[herdr-antigravity-status] Note: Could not auto-install to mods directory: ${err.message}`);
    // Always exit 0 during postinstall so npm install does not break
    process.exit(0);
  }
}

install();
