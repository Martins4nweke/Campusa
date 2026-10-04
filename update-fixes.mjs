// Fixes to apply AFTER varsitor-update's install.ps1 (run from the project root):
//   node update-fixes.mjs
// 1. Adds the "Student messages" link to the staff sidebar (the installer's
//    own edit expects the old pill-style nav and prints NOT FOUND).
// 2. Link previews: only send WhatsApp / Facebook / LinkedIn / Telegram etc.
//    through the preview function. Real people keep getting the normal app
//    directly, so a problem with the function can never block an applicant.
// 3. Link previews: reads the university short name more reliably.
import fs from "fs";
import path from "path";

const root = process.cwd();
let failed = false;

function patchText(rel, pairs, bak) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    console.log("MISSING  " + rel);
    failed = true;
    return;
  }
  const raw = fs.readFileSync(file, "utf8");
  const crlf = raw.includes("\r\n");
  let s = raw.replace(/\r\n/g, "\n");
  if (pairs.every(([, , n]) => s.includes(n))) {
    console.log("SKIPPED  " + rel + " (already done)");
    return;
  }
  for (const [label, oldStr, newStr] of pairs) {
    const n = s.split(oldStr).length - 1;
    if (n !== 1) {
      console.log("FAILED   " + rel + ': "' + label + '" matched ' + n + " places (expected 1). Nothing was changed in this file.");
      failed = true;
      return;
    }
    s = s.replace(oldStr, () => newStr);
  }
  fs.copyFileSync(file, file + bak);
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
  console.log("PATCHED  " + rel + " (backup: " + path.basename(file) + bak + ")");
}

// 1. staff sidebar link
patchText("client/src/components/StaffNav.jsx", [
  ["after Documents link", `        <NavLink to="/staff/department-documents" className={linkClass} onClick={closeOnNarrow}>
          Documents
        </NavLink>`, `        <NavLink to="/staff/department-documents" className={linkClass} onClick={closeOnNarrow}>
          Documents
        </NavLink>
        <NavLink to="/staff/student-messages" className={linkClass} onClick={closeOnNarrow}>
          Student messages
        </NavLink>`],
], ".fixbak");

// 2. only crawlers go through the preview function
const crawlers = "(WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot|Applebot|Pinterest|SkypeUriPreview|Viber)";
const vj = path.join(root, "client/vercel.json");
if (!fs.existsSync(vj)) {
  console.log("MISSING  client/vercel.json (run install.ps1 first)");
  failed = true;
} else {
  const raw = fs.readFileSync(vj, "utf8").replace(/^\uFEFF/, "");
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    obj = null;
  }
  const rule = obj && Array.isArray(obj.rewrites) ? obj.rewrites.find((r) => String(r.destination || "").includes("share-apply")) : null;
  if (!rule) {
    console.log("FAILED   client/vercel.json: no share-apply rule found (was install.ps1 run?)");
    failed = true;
  } else if (rule.has) {
    console.log("SKIPPED  client/vercel.json (already limited to preview crawlers)");
  } else {
    fs.copyFileSync(vj, vj + ".fixbak");
    rule.has = [{ type: "header", key: "user-agent", value: ".*" + crawlers + ".*" }];
    fs.writeFileSync(vj, JSON.stringify(obj, null, 2) + "\n", "utf8");
    console.log("PATCHED  client/vercel.json (backup: vercel.json.fixbak)");
  }
}

// 3. sturdier short-name lookup in the preview function
patchText("client/api/share-apply.js", [
  ["short name", `  const short = String(new URL(req.url, "http://x").searchParams.get("short") || "").trim().slice(0, 40);`, `  const reqUrl = new URL(req.url, "http://x");
  let short = reqUrl.searchParams.get("short") || (req.query && req.query.short) || "";
  if (!short) {
    const m = reqUrl.pathname.match(/\\/apply\\/([^/]+)/);
    if (m) short = decodeURIComponent(m[1]);
  }
  short = String(short).trim().slice(0, 40);`],
], ".fixbak");

console.log(failed ? "\nSome fixes could not be applied - send me this output." : "\nAll done.");
