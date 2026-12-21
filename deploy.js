#!/usr/bin/env node
/**
 * deploy.js — one command to clean-install, build, and deploy Giftly
 * (functions + hosting) in the right order.
 *
 * Usage (from the project root, gift-registry/):
 *   node deploy.js            — clean install + build + deploy
 *   node deploy.js --check    — just confirm firebase.json/.firebaserc exist, don't deploy
 *
 * NOTE ON SHARED CODE: importers.js, wishlist.js, scrape.js, and currency.js
 * used to be duplicated between server/ and functions/, which caused real
 * bugs (a fix applied to one copy silently missing from the other). That's
 * fixed now — they live ONLY in functions/shared/, and server/index.js
 * imports them from there via a relative path. There is no second copy
 * left to keep in sync, so this script doesn't need a sync-check step
 * the way an earlier, different project's deploy.js did.
 *
 * This script never touches Firestore data — it only installs
 * dependencies, builds the client, and runs `firebase deploy`.
 */

import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const CHECK_ONLY = args.includes("--check");

function log(msg) { console.log(`\n\x1b[36m▶ ${msg}\x1b[0m`); }
function ok(msg) { console.log(`  \x1b[32m✓ ${msg}\x1b[0m`); }
function fail(msg) { console.log(`  \x1b[31m✗ ${msg}\x1b[0m`); }

function run(cmd, cwd) {
  console.log(`  $ ${cmd}`);
  execSync(cmd, { cwd: join(ROOT, cwd || "."), stdio: "inherit" });
}

// ---------- 1. Sanity checks ----------
function checkReady() {
  log("Checking Firebase config is in place");
  let allGood = true;

  for (const f of ["firebase.json", ".firebaserc", "firestore.rules", "firestore.indexes.json"]) {
    if (existsSync(join(ROOT, f))) {
      ok(f);
    } else {
      fail(`${f} is missing from the project root`);
      allGood = false;
    }
  }

  for (const f of ["functions/shared/importers.js", "functions/shared/wishlist.js", "functions/shared/scrape.js", "functions/shared/currency.js"]) {
    if (existsSync(join(ROOT, f))) {
      ok(f);
    } else {
      fail(`${f} is missing — the functions/ backend will fail to build without it`);
      allGood = false;
    }
  }

  return allGood;
}

// ---------- 2. Clean install (fixes stale lock-file mismatches) ----------
function cleanInstall(dir, label) {
  log(`Clean install: ${label}`);
  const nodeModules = join(ROOT, dir, "node_modules");
  const lockFile = join(ROOT, dir, "package-lock.json");
  if (existsSync(nodeModules)) { rmSync(nodeModules, { recursive: true, force: true }); ok("Removed node_modules"); }
  if (existsSync(lockFile)) { rmSync(lockFile, { force: true }); ok("Removed package-lock.json"); }
  run("npm install", dir);
  ok(`${label} dependencies installed fresh`);
}

// ---------- 3. Build client ----------
function buildClient() {
  log("Building client (Vite production build)");
  run("npm run build", "client");
  ok("Client built to client/dist");
}

// ---------- 4. Deploy ----------
function deploy() {
  log("Deploying to Firebase (functions + hosting)");
  run("firebase deploy --only functions,hosting");
  ok("Deploy complete");
}

// ---------- main ----------
(function main() {
  console.log("\n=== Giftly — deploy readiness ===");

  const ready = checkReady();
  if (!ready) {
    console.log("\n\x1b[31mSomething required is missing — see above. Fix it, then re-run.\x1b[0m\n");
    process.exit(1);
  }

  if (CHECK_ONLY) {
    console.log("\n\x1b[32mAll checks passed. Ready to deploy (run without --check).\x1b[0m\n");
    return;
  }

  cleanInstall("functions", "Functions (production backend)");
  cleanInstall("client", "Client (frontend)");
  buildClient();
  deploy();

  console.log("\n\x1b[32m=== All done! Your live site and functions are up to date. ===\x1b[0m\n");
})();