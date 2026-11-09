// Licence check (Ossevia Dissection plan, stage D0): run before and after every install.
//   node tools/licence-check.mjs            checks client and server
//   node tools/licence-check.mjs client     one folder
// Reads every installed package (node_modules, nested too) and its licence. Allowed: permissive licences (MIT, BSD, ISC,
// Apache-2.0, 0BSD, Unlicense, CC0, Python-2.0, BlueOak, Zlib, OFL for fonts, CC-BY for data). Flagged: GPL, AGPL, LGPL,
// SSPL, non-commercial (NC), and packages with no licence. Exit code 1 when a package in the shipped app is flagged.
// Development-only packages (build and test tools) are listed but do not fail the check, since they are not shipped.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const OK = /^(MIT|MIT-0|ISC|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|Unlicense|CC0-1\.0|Python-2\.0|BlueOak-1\.0\.0|Zlib|BSD|OFL-1\.1|CC-BY-3\.0|CC-BY-4\.0|WTFPL)$/i;
const BAD = /(^|[^A-Z])(A?GPL|LGPL|SSPL|NC)([^A-Z]|$)|non-?commercial/i;

function licenceOf(pkg) {
  const l = pkg.license ?? pkg.licenses;
  if (!l) return "";
  if (typeof l === "string") return l;
  if (Array.isArray(l)) return l.map((x) => (typeof x === "string" ? x : x.type)).join(" OR ");
  return l.type || "";
}
// "(MIT OR GPL-3.0)" is fine when one choice is allowed; "MIT AND X" needs every part allowed.
function allowed(expr) {
  const e = expr.replace(/[()]/g, " ").trim();
  if (!e) return false;
  return e.split(/\s+OR\s+/i).some((alt) => alt.split(/\s+AND\s+/i).every((p) => OK.test(p.trim().replace(/\+$/, ""))));
}

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const p = path.join(dir, name);
    if (name.startsWith("@")) { walk(p, out); continue; }
    const pj = path.join(p, "package.json");
    if (fs.existsSync(pj)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pj, "utf8"));
        if (pkg.name) out.push({ name: pkg.name, version: pkg.version, licence: licenceOf(pkg), dir: p });
      } catch { /* not a package */ }
      walk(path.join(p, "node_modules"), out);
    }
  }
}

function devOnly(folder) {
  // packages reachable only from devDependencies, read from package-lock (dev: true)
  const lock = path.join(ROOT, folder, "package-lock.json");
  const dev = new Set();
  if (fs.existsSync(lock)) {
    const j = JSON.parse(fs.readFileSync(lock, "utf8"));
    for (const [k, v] of Object.entries(j.packages || {})) if (v.dev && k) dev.add(k.replace(/^.*node_modules\//, ""));
  }
  return dev;
}

let failed = 0;
for (const folder of process.argv[2] ? [process.argv[2]] : ["client", "server"]) {
  const nm = path.join(ROOT, folder, "node_modules");
  if (!fs.existsSync(nm)) { console.log(`${folder}: node_modules not installed, skipped (run npm ci first)`); continue; }
  const pkgs = [];
  walk(nm, pkgs);
  const dev = devOnly(folder);
  const seen = new Set();
  const flagged = [];
  for (const p of pkgs) {
    const key = `${p.name}@${p.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (allowed(p.licence)) continue;
    flagged.push({ ...p, dev: dev.has(p.name), bad: BAD.test(p.licence) || !p.licence });
  }
  const shipped = flagged.filter((f) => !f.dev);
  console.log(`${folder}: ${seen.size} packages; ${flagged.length} need a look (${shipped.length} shipped)`);
  for (const f of flagged) console.log(`  ${f.dev ? "dev    " : "SHIPPED"} ${f.bad ? "FLAG " : "check"} ${f.name}@${f.version}: ${f.licence || "no licence given"}`);
  failed += shipped.filter((f) => f.bad).length;
}
if (failed) {
  console.log(`\n${failed} shipped package(s) with a GPL, AGPL, LGPL, SSPL, non-commercial or missing licence. Do not ship until each is replaced or cleared.`);
  process.exit(1);
}
console.log("\nLicence check passed: no GPL, AGPL, LGPL, SSPL or non-commercial package is shipped.");
