// The online demo's "reset address" for VideoScript (2026-10-21). DEMO COPY ONLY.
//
// VideoScript (also when it runs online, on Render) calls this before planning and filming a tutorial, so every
// video starts from the same demo data, and a copy made "with other names" shows the new school or programme on
// screen. It runs, one after the other, exactly what the demo copy on a computer runs:
//
//   node src/db/migrate.js                        (tables, safe to repeat; makes a brand-new demo database work)
//   node src/db/dressDemoInstitution.js --undo    (original names back, so the seeds find DUFUHS again)
//   node src/db/seed.js                           (= npm run seed)
//   node src/db/seedAdmissionsDemo.js             (if that file exists)
//   node src/db/dressDemoInstitution.js           (the copy's names; does nothing for an ordinary video)
//
// with the copy's names in VIDEOSCRIPT_NAMES, as VideoScript sends them: { "names": [{ "from": "DUFUHS", "to": "UNILAG" }] }
//
// SAFETY - this deletes and recreates demo data, so it exists only on a server set up as the demo:
//   - the route is mounted only when VARSITOR_DEMO_MODE=yes AND VARSITOR_DEMO_DB=yes AND VIDEOSCRIPT_RESET_KEY is a
//     long secret. The live server has none of these, so there this address does not exist (404);
//   - every call must carry that secret in the X-VideoScript-Key header (compared in constant time);
//   - each script also refuses on its own unless DATABASE_URL is on this computer or VARSITOR_DEMO_DB=yes;
//   - one reset at a time; a reset that runs over 5 minutes is stopped.
import { Router } from "express";
import { spawn } from "child_process";
import { existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TIMEOUT_MS = 5 * 60_000;

export function demoResetEnabled() {
  return (
    process.env.VARSITOR_DEMO_MODE === "yes" &&
    process.env.VARSITOR_DEMO_DB === "yes" &&
    String(process.env.VIDEOSCRIPT_RESET_KEY || "").length >= 24
  );
}

function keyMatches(given) {
  const want = Buffer.from(String(process.env.VIDEOSCRIPT_RESET_KEY || ""));
  const got = Buffer.from(String(given || ""));
  return want.length >= 24 && got.length === want.length && crypto.timingSafeEqual(got, want);
}

function cleanNames(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .map((n) => ({ from: String(n?.from ?? "").trim().slice(0, 200), to: String(n?.to ?? "").trim().slice(0, 200) }))
    .filter((n) => n.from && n.to && n.from !== n.to);
}

function steps() {
  const list = [
    ["src/db/migrate.js"],
    ["src/db/dressDemoInstitution.js", "--undo"],
    ["src/db/seed.js"],
    ["src/db/seedAdmissionsDemo.js"],
    ["src/db/dressDemoInstitution.js"],
  ];
  return list.filter(([file]) => existsSync(join(SERVER_DIR, file)));
}

function runStep(args, env, output, deadline) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: SERVER_DIR, env, windowsHide: true });
    const timer = setTimeout(() => {
      output.push(`Stopped: took longer than ${TIMEOUT_MS / 60000} minutes.`);
      child.kill("SIGKILL");
    }, Math.max(1000, deadline - Date.now()));
    const take = (buf) => {
      for (const line of buf.toString("utf8").split(/\r?\n/)) {
        const l = line.trimEnd();
        if (!l) continue;
        output.push(l.slice(0, 300));
        if (output.length > 200) output.shift();
      }
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (e) => {
      clearTimeout(timer);
      output.push(`Could not start: ${e.message}`);
      done(1);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done(code ?? 1);
    });
  });
}

let busy = false;

export const demoResetRouter = Router();

// VideoScript's "Run it now" and "is it there?" check: answers only with the right key, says nothing else.
demoResetRouter.get("/demo/videoscript-reset", (req, res) => {
  if (!keyMatches(req.get("x-videoscript-key"))) return res.status(401).json({ ok: false, error: "The reset key does not match." });
  res.json({ ok: true, steps: steps().map((s) => s.join(" ")), busy });
});

demoResetRouter.post("/demo/videoscript-reset", async (req, res) => {
  if (!keyMatches(req.get("x-videoscript-key"))) return res.status(401).json({ ok: false, error: "The reset key does not match." });
  if (busy) return res.status(409).json({ ok: false, error: "A reset is already running. Try again in a minute." });
  busy = true;
  const names = cleanNames(req.body?.names);
  const output = [];
  const t0 = Date.now();
  const deadline = t0 + TIMEOUT_MS;
  try {
    const env = { ...process.env, VIDEOSCRIPT_NAMES: JSON.stringify(names) };
    if (names.length) output.push(`Names for this copy: ${names.map((n) => `${n.from} -> ${n.to}`).join("; ")}`);
    for (const args of steps()) {
      output.push(`> node ${args.join(" ")}`);
      const code = await runStep(args, env, output, deadline);
      if (code !== 0) {
        console.error(`[demo reset] failed at ${args.join(" ")} (exit ${code})`);
        return res.status(500).json({ ok: false, error: `The demo reset stopped at "${args.join(" ")}" (exit code ${code}).`, output: output.slice(-60) });
      }
      if (Date.now() > deadline) return res.status(500).json({ ok: false, error: "The demo reset took too long.", output: output.slice(-60) });
    }
    const seconds = Math.round((Date.now() - t0) / 1000);
    console.log(`[demo reset] done in ${seconds}s${names.length ? ` with ${names.length} name(s)` : ""}`);
    res.json({ ok: true, seconds, output: output.slice(-60) });
  } finally {
    busy = false;
  }
});
