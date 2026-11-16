// Adds the welcome-videos lines to three existing Varsitor files, safely:
//  - each file is backed up first (backups/welcome-videos-<time>/), and backups/ is not uploaded (.gitignore);
//  - a file is changed only if every anchor line it needs is found, otherwise it is left exactly as it was;
//  - running it twice changes nothing the second time.
// Run from the Varsitor project folder:  node apply-welcome-videos.mjs
import fs from "fs";
import path from "path";

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
const backupDir = path.join("backups", `welcome-videos-${stamp}`);
let problems = 0;

function patch(file, marker, edits) {
  if (!fs.existsSync(file)) {
    console.log(`MISSING  ${file} (not found; skipped)`);
    problems++;
    return;
  }
  let text = fs.readFileSync(file, "utf8");
  if (text.includes(marker)) {
    console.log(`ALREADY  ${file}`);
    return;
  }
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  for (const e of edits) {
    const i = text.indexOf(e.anchor);
    if (i < 0) {
      console.log(`NOT CHANGED  ${file}: could not find the line containing\n    ${e.anchor}\n  Send this message to Claude.`);
      problems++;
      return;
    }
    const lineStart = text.lastIndexOf("\n", i) + 1;
    let lineEnd = text.indexOf("\n", i);
    if (lineEnd < 0) lineEnd = text.length;
    const indent = text.slice(lineStart).match(/^[ \t]*/)[0];
    const add = e.lines.map((l) => (e.keepIndent ? indent : "") + l).join(eol);
    text = e.before ? text.slice(0, lineStart) + add + eol + text.slice(lineStart) : text.slice(0, lineEnd + 1) + add + eol + text.slice(lineEnd + 1);
  }
  fs.mkdirSync(path.join(backupDir, path.dirname(file)), { recursive: true });
  fs.copyFileSync(file, path.join(backupDir, file));
  fs.writeFileSync(file, text);
  console.log(`CHANGED  ${file}`);
}

patch("server/src/index.js", "welcomeVideosRouter", [
  { anchor: 'import { platformAdminRouter } from "./routes/platformAdmin.js";', lines: ['import { welcomeVideosRouter, videoscriptWebhook } from "./routes/welcomeVideos.js";'] },
  {
    anchor: "app.use(express.json(",
    before: true,
    lines: [
      '// VideoScript\'s signed "video ready" message: read as raw bytes (before express.json) so its signature can be checked.',
      'app.post("/api/videoscript/webhook", express.raw({ type: "*/*", limit: "1mb" }), videoscriptWebhook);',
    ],
  },
  { anchor: 'app.use("/api", platformAdminRouter);', lines: ['app.use("/api", welcomeVideosRouter); // requireStaff + requirePlatformAdmin, path-scoped to "/platform-admin/welcome-videos"'] },
]);

patch("server/src/routes/platformAdmin.js", "orderWelcomeVideos", [
  { anchor: 'import { Router } from "express";', lines: ['import { orderWelcomeVideos } from "../lib/videoscript.js";'] },
  {
    anchor: "res.status(201).json({ institution: result.rows[0] });",
    keepIndent: true,
    lines: [
      '// Optional: VideoScript makes the welcome videos for the new institution (VIDEOSCRIPT_AUTO=on). Never blocks the answer above.',
      'if (process.env.VIDEOSCRIPT_AUTO === "on") {',
      '  orderWelcomeVideos(result.rows[0].id, { languages: ["en"] }).catch((e) => console.error("Welcome videos not ordered:", e.message));',
      "}",
    ],
  },
]);

patch("client/src/pages/PlatformAdmin.jsx", "PlatformWelcomeVideos", [
  { anchor: 'import PlatformTutorials from "../components/PlatformTutorials.jsx";', lines: ['import PlatformWelcomeVideos from "../components/PlatformWelcomeVideos.jsx";'] },
  { anchor: "<PlatformTutorials />", keepIndent: true, lines: ["<PlatformWelcomeVideos institutions={institutions} />"] },
]);

console.log(problems ? `\n${problems} problem(s): see above. A file is only changed when all of its lines could be added.` : `\nDone. Backups are in ${backupDir}`);
process.exitCode = problems ? 1 : 0;
