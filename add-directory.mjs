// Adds the college directory to Campusa (run once from the repo root):  node add-directory.mjs
// - client/src/pages/Directory.jsx + Directory.css   (the search page shown at campusa.co.za)
// - server/src/db/addDirectory.js                    (adds city, province, is_listed to institutions)
// - server/src/routes/logo.js                        (appends GET /directory)
// - client/src/App.jsx                               (root of the platform address shows the directory; /colleges too; /signin keeps the old front door)
// Safe to run twice: each step checks whether it has already been applied. Review with `git diff` afterwards.
import fs from "node:fs";
import path from "node:path";

const FILES = {
  "client/src/pages/Directory.jsx": "// College directory (2026-12-18): the public page at campusa.co.za where a visitor searches for a college and\n// goes to its own address (gateway.campusa.co.za). Only colleges marked is_listed appear. Nothing here is specific to one college.\nimport { useEffect, useState } from \"react\";\nimport { logoSrc } from \"../lib/useInstitutionLogo.js\";\nimport \"./Directory.css\";\n\nconst BASE = import.meta.env.VITE_API_URL || \"/api\";\nconst PROVINCES = [\"Eastern Cape\", \"Free State\", \"Gauteng\", \"KwaZulu-Natal\", \"Limpopo\", \"Mpumalanga\", \"Northern Cape\", \"North West\", \"Western Cape\"];\nconst safeHex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(v || \"\") ? v : d);\n\nexport default function Directory() {\n  const [q, setQ] = useState(\"\");\n  const [province, setProvince] = useState(\"\");\n  const [list, setList] = useState(null); // null = loading\n  const [failed, setFailed] = useState(false);\n\n  useEffect(() => { document.title = \"Campusa – find your college\"; }, []);\n\n  useEffect(() => {\n    let cancelled = false;\n    const t = setTimeout(() => {\n      const qs = new URLSearchParams();\n      if (q.trim()) qs.set(\"q\", q.trim());\n      if (province) qs.set(\"province\", province);\n      fetch(BASE + \"/directory?\" + qs.toString())\n        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(\"bad\"))))\n        .then((d) => { if (!cancelled) { setList(Array.isArray(d.colleges) ? d.colleges : []); setFailed(false); } })\n        .catch(() => { if (!cancelled) { setFailed(true); setList([]); } });\n    }, 250);\n    return () => { cancelled = true; clearTimeout(t); };\n  }, [q, province]);\n\n  return (\n    <div className=\"dir\">\n      <header className=\"dir-header\">\n        <div className=\"dir-wrap dir-header-row\">\n          <a className=\"dir-brand\" href=\"/\">Campusa</a>\n          <nav aria-label=\"Account\">\n            <a href=\"/signin\">Sign in</a>\n          </nav>\n        </div>\n      </header>\n\n      <section className=\"dir-hero\">\n        <div className=\"dir-wrap\">\n          <h1>Find your college</h1>\n          <p>Search by college name, city or programme, then apply online and track your application.</p>\n          <form className=\"dir-search\" role=\"search\" onSubmit={(e) => e.preventDefault()}>\n            <input\n              type=\"search\"\n              value={q}\n              onChange={(e) => setQ(e.target.value)}\n              placeholder=\"College, city or programme (e.g. engineering)\"\n              aria-label=\"Search colleges\"\n            />\n            <select value={province} onChange={(e) => setProvince(e.target.value)} aria-label=\"Province\">\n              <option value=\"\">All provinces</option>\n              {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}\n            </select>\n          </form>\n        </div>\n      </section>\n\n      <main className=\"dir-wrap dir-results\" aria-live=\"polite\">\n        {list === null && <p className=\"dir-note\">Loading colleges…</p>}\n        {failed && <p className=\"dir-note\">We couldn’t load the college list. Please check your connection and try again.</p>}\n        {list && !failed && list.length === 0 && <p className=\"dir-note\">No colleges match your search yet.</p>}\n        <div className=\"dir-grid\">\n          {(list || []).map((c) => (\n            <a className=\"dir-card\" key={c.shortName} href={c.url} style={{ \"--dir-primary\": safeHex(c.primary, \"#1f2b45\"), \"--dir-accent\": safeHex(c.accent, \"#f0b627\") }}>\n              <div className=\"dir-card-top\">\n                {c.logoPath ? <img src={logoSrc(c.logoPath)} alt=\"\" /> : <span className=\"dir-initial\" aria-hidden=\"true\">{(c.name || \"?\").charAt(0)}</span>}\n                <div>\n                  <h2>{c.name}</h2>\n                  {(c.city || c.province) && <p className=\"dir-loc\">{[c.city, c.province].filter(Boolean).join(\", \")}</p>}\n                </div>\n              </div>\n              {c.tagline && <p className=\"dir-tagline\">{c.tagline}</p>}\n              {c.programmes && c.programmes.length > 0 && (\n                <ul className=\"dir-tags\">{c.programmes.map((p) => <li key={p}>{p}</li>)}</ul>\n              )}\n              <span className=\"dir-visit\">Visit college site →</span>\n            </a>\n          ))}\n        </div>\n      </main>\n\n      <footer className=\"dir-footer\">\n        <div className=\"dir-wrap\"><span>© {new Date().getFullYear()} Campusa</span> · <a href=\"/terms\">Terms</a></div>\n      </footer>\n    </div>\n  );\n}\n",
  "client/src/pages/Directory.css": ".dir { --dir-ink: #1b2233; --dir-soft: #5b6475; --dir-bg: #f6f7fb; --dir-card: #ffffff; --dir-line: #e3e6ee; --dir-hero: #1f2b45; min-height: 100vh; background: var(--dir-bg); color: var(--dir-ink); font-family: system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif; }\n@media (prefers-color-scheme: dark) {\n  .dir { --dir-ink: #e8ebf3; --dir-soft: #a3acbf; --dir-bg: #12151d; --dir-card: #1b202b; --dir-line: #2b3242; --dir-hero: #0f1a30; }\n}\n.dir-wrap { max-width: 1100px; margin: 0 auto; padding: 0 20px; }\n.dir-header { background: var(--dir-hero); color: #fff; }\n.dir-header-row { display: flex; align-items: center; justify-content: space-between; height: 60px; }\n.dir-brand { color: #fff; font-weight: 700; font-size: 20px; text-decoration: none; }\n.dir-header nav a { color: #fff; text-decoration: none; border: 1px solid rgba(255,255,255,.5); padding: 7px 14px; border-radius: 8px; font-size: 14px; }\n.dir-hero { background: var(--dir-hero); color: #fff; padding: 36px 0 44px; }\n.dir-hero h1 { margin: 0 0 8px; font-size: clamp(28px, 5vw, 40px); }\n.dir-hero p { margin: 0 0 22px; color: rgba(255,255,255,.82); max-width: 640px; }\n.dir-search { display: flex; gap: 10px; flex-wrap: wrap; }\n.dir-search input, .dir-search select { font: inherit; padding: 12px 14px; border-radius: 10px; border: 0; background: #fff; color: #1b2233; }\n.dir-search input { flex: 1 1 320px; min-width: 0; }\n.dir-search select { flex: 0 1 200px; }\n.dir-results { padding-top: 28px; padding-bottom: 48px; }\n.dir-note { color: var(--dir-soft); }\n.dir-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 16px; }\n.dir-card { display: flex; flex-direction: column; gap: 10px; background: var(--dir-card); border: 1px solid var(--dir-line); border-top: 4px solid var(--dir-primary); border-radius: 12px; padding: 16px; color: inherit; text-decoration: none; transition: transform .12s, box-shadow .12s; }\n.dir-card:hover, .dir-card:focus-visible { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,.12); }\n.dir-card-top { display: flex; gap: 12px; align-items: center; }\n.dir-card-top img { width: 48px; height: 48px; object-fit: contain; border-radius: 8px; }\n.dir-initial { width: 48px; height: 48px; border-radius: 8px; background: var(--dir-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 22px; flex: none; }\n.dir-card h2 { margin: 0; font-size: 17px; line-height: 1.25; }\n.dir-loc { margin: 2px 0 0; font-size: 13px; color: var(--dir-soft); }\n.dir-tagline { margin: 0; color: var(--dir-soft); font-size: 14px; }\n.dir-tags { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }\n.dir-tags li { font-size: 12px; padding: 3px 9px; border-radius: 999px; background: var(--dir-bg); border: 1px solid var(--dir-line); }\n.dir-visit { margin-top: auto; font-weight: 600; font-size: 14px; color: var(--dir-primary); }\n@media (prefers-color-scheme: dark) { .dir-visit { color: var(--dir-accent); } }\n.dir-footer { border-top: 1px solid var(--dir-line); padding: 18px 0; color: var(--dir-soft); font-size: 13px; }\n.dir-footer a { color: inherit; }\n",
  "server/src/db/addDirectory.js": "// Adds the directory columns to institutions, and optionally lists a college.\n//   node src/db/addDirectory.js                        (just adds the columns)\n//   $env:SHORT=\"GATEWAY\"; $env:CITY=\"Durban\"; $env:PROVINCE=\"KwaZulu-Natal\"; $env:LISTED=\"1\"; node src/db/addDirectory.js\n// LISTED=1 shows the college in the campusa.co.za directory; LISTED=0 hides it. Colleges are hidden until you list them.\nimport pg from \"pg\";\n\nconst e = (k) => (process.env[k] || \"\").trim();\nconst pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });\nawait pool.query(\"ALTER TABLE institutions ADD COLUMN IF NOT EXISTS city TEXT\");\nawait pool.query(\"ALTER TABLE institutions ADD COLUMN IF NOT EXISTS province TEXT\");\nawait pool.query(\"ALTER TABLE institutions ADD COLUMN IF NOT EXISTS is_listed BOOLEAN NOT NULL DEFAULT false\");\nconsole.log(\"Directory columns are in place.\");\nif (e(\"SHORT\")) {\n  const f = await pool.query(\"SELECT id FROM institutions WHERE lower(short_name) = lower($1)\", [e(\"SHORT\")]);\n  if (!f.rows[0]) { console.log(\"No college with SHORT=\" + e(\"SHORT\")); await pool.end(); process.exit(1); }\n  const id = f.rows[0].id;\n  if (e(\"CITY\")) await pool.query(\"UPDATE institutions SET city = $1 WHERE id = $2\", [e(\"CITY\"), id]);\n  if (e(\"PROVINCE\")) await pool.query(\"UPDATE institutions SET province = $1 WHERE id = $2\", [e(\"PROVINCE\"), id]);\n  if (e(\"LISTED\")) await pool.query(\"UPDATE institutions SET is_listed = $1 WHERE id = $2\", [e(\"LISTED\") === \"1\", id]);\n  const out = await pool.query(\"SELECT name, short_name, city, province, is_listed FROM institutions WHERE id = $1\", [id]);\n  console.table(out.rows);\n}\nawait pool.end();\n",
};
const ROUTE = "\n// College directory (2026-12-18): the colleges listed on campusa.co.za, searchable by name, city, province or\n// programme. Only colleges with is_listed = true appear, and only public front-page information is returned.\nlogoRouter.get(\"/directory\", async (req, res) => {\n  res.set(\"Cache-Control\", \"public, max-age=60\");\n  try {\n    const q = String(req.query.q || \"\").trim().toLowerCase().slice(0, 60);\n    const province = String(req.query.province || \"\").trim().toLowerCase().slice(0, 40);\n    const r = await pool.query(\n      \"SELECT \" + BRAND_COLS + \", city, province FROM institutions WHERE is_listed = true AND short_name IS NOT NULL ORDER BY name LIMIT 500\"\n    );\n    const root = tenantRoots()[0] || \"campusa.co.za\";\n    let list = r.rows.map((inst) => {\n      const b = brandJson(inst);\n      return {\n        name: b.name,\n        shortName: b.shortName,\n        logoPath: b.logoPath,\n        tagline: b.tagline,\n        primary: b.primary,\n        accent: b.accent,\n        city: cleanText(inst.city, 60),\n        province: cleanText(inst.province, 40),\n        programmes: (b.content.programmes || []).map((p) => p.name).slice(0, 4),\n        allProgrammes: (b.content.programmes || []).map((p) => p.name),\n        url: \"https://\" + String(b.shortName).toLowerCase() + \".\" + root,\n      };\n    });\n    if (province) list = list.filter((c) => c.province.toLowerCase() === province);\n    if (q) {\n      list = list.filter((c) =>\n        [c.name, c.shortName, c.city, c.province, c.tagline, ...c.allProgrammes].some((v) => String(v || \"\").toLowerCase().includes(q))\n      );\n    }\n    res.json({ colleges: list.slice(0, 60).map(({ allProgrammes, ...rest }) => rest) });\n  } catch (err) {\n    console.error(\"Directory: could not load:\", err.message);\n    res.json({ colleges: [] });\n  }\n});\n";

const read = (p) => fs.readFileSync(p, "utf8");
const write = (p, s) => fs.writeFileSync(p, s, "utf8");
let problems = 0;

for (const [p, body] of Object.entries(FILES)) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (fs.existsSync(p) && read(p) === body) { console.log("Already up to date:", p); continue; }
  write(p, body);
  console.log("Wrote", p);
}

// server route
const logo = "server/src/routes/logo.js";
if (!fs.existsSync(logo)) { console.log("MISSING", logo); problems++; }
else if (read(logo).includes('logoRouter.get("/directory"')) console.log("Already patched:", logo);
else {
  const nl = read(logo).includes("\r\n") ? "\r\n" : "\n";
  write(logo, read(logo).replace(/\s*$/, "") + nl + ROUTE.replace(/\r?\n/g, nl));
  console.log("Patched", logo);
}

// client routing
const app = "client/src/App.jsx";
if (!fs.existsSync(app)) { console.log("MISSING", app); problems++; }
else {
  let s = read(app);
  if (s.includes("onDirectoryHost")) console.log("Already patched:", app);
  else {
    const nl = s.includes("\r\n") ? "\r\n" : "\n";
    const steps = [
      ['const CollegeHome = lazy(() => import("./pages/CollegeHome.jsx"));',
        'const CollegeHome = lazy(() => import("./pages/CollegeHome.jsx"));' + nl +
        'const Directory = lazy(() => import("./pages/Directory.jsx")); // college search, shown at the platform address (2026-12-18)' + nl +
        '// True on campusa.co.za itself (or www), not on a college address. VITE_TENANT_ROOTS lists the platform addresses.' + nl +
        'function onDirectoryHost() {' + nl +
        '  try {' + nl +
        '    const roots = String(import.meta.env.VITE_TENANT_ROOTS || "campusa.co.za").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);' + nl +
        '    const h = window.location.hostname.toLowerCase();' + nl +
        '    return roots.some((r) => h === r || h === "www." + r);' + nl +
        '  } catch { return false; }' + nl +
        '}'],
      ['return <FrontDoor />;', 'if (onDirectoryHost()) return <Directory />;' + nl + '  return <FrontDoor />;'],
      ['<Route path="/" element={<RootPage />} />',
        '<Route path="/" element={<RootPage />} />' + nl +
        '      <Route path="/colleges" element={<Directory />} />' + nl +
        '      <Route path="/signin" element={<FrontDoor />} />'],
    ];
    for (const [from] of steps) {
      const n = s.split(from).length - 1;
      if (n !== 1) { console.log("Could not patch App.jsx: expected exactly one match for  " + from + "  but found " + n); problems++; }
    }
    if (!problems) {
      for (const [from, to] of steps) s = s.replace(from, () => to);
      write(app, s);
      console.log("Patched", app);
    }
  }
}
console.log(problems ? "Finished with problems - nothing in App.jsx was changed." : "Done. Next: node server/src/db/addDirectory.js (see the notes).");
process.exit(problems ? 1 : 0);
