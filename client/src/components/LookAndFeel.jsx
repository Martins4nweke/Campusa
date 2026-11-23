// Look and feel choosers (2026-11-23).
// <PlatformLookPanel/>: platform admin sets the default look for every institution, and can preview any look in
// this browser only. <InstitutionLookCard/>: an institution admin follows the Varsitor default or picks its own.
import { useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";
import { THEMES, applyTheme, previewTheme, refreshTheme, setPreview } from "../lib/theme.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// small picture of each look
const MINI = {
  a: { page: "#f5f7f4", side: "#173d32", head: "#173d32", wide: "#e7f2eb" },
  b: { page: "#f6f8fb", side: "#ffffff", head: "#3164a0", wide: "#e8eef7" },
  c: { page: "#f4f3f8", side: "#272442", head: "#ef9d64", wide: "#272442" },
};
function Mini({ k }) {
  const m = MINI[k];
  return (
    <span className="vt-mini" style={{ background: m.page }} aria-hidden="true">
      <i className="s" style={{ background: m.side, borderRight: k === "b" ? "1px solid #dce2ea" : 0 }} />
      <span className="m">
        <i className="h" style={{ background: m.head }} />
        <span className="r">
          <i className="c" />
          <i className="c" />
        </span>
        <i className="w" style={{ background: m.wide }} />
      </span>
    </span>
  );
}

export function PlatformLookPanel() {
  const [data, setData] = useState(null);
  const [preview, setPrev] = useState(previewTheme());
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = () => call("/platform-admin/ui-theme").then(setData).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []);
  const overrides = data ? Object.values(data.overrides || {}).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="card builder-card">
      <span className="eyebrow">Look and feel</span>
      <p className="dash-sub">
        The default look for every institution. Institutions that chose their own keep it
        {overrides ? ` (${overrides} ${overrides === 1 ? "institution has" : "institutions have"} their own look)` : ""}.
      </p>
      {err && <p className="dash-error">{err}</p>}
      {msg && <p className="dash-notice">{msg}</p>}
      <div className="vt-looks">
        {THEMES.map((t) => (
          <div key={t.key} className={"vt-look" + (data?.theme === t.key ? " on" : "")}>
            <Mini k={t.key} />
            <b>{t.name}</b>
            <span>{t.blurb}</span>
            {data?.theme === t.key ? (
              <span className="vt-tag">✓ Default for everyone</span>
            ) : (
              <button
                type="button"
                className="btn tiny"
                onClick={async () => {
                  setErr("");
                  try {
                    await call("/platform-admin/ui-theme", "PUT", { theme: t.key });
                    setMsg(`${t.name} is now the default look.`);
                    await load();
                    refreshTheme();
                  } catch (e) {
                    setErr(e.message);
                  }
                }}
              >
                Make default
              </button>
            )}
            <button
              type="button"
              className="btn tiny"
              onClick={() => {
                const next = preview === t.key ? null : t.key;
                setPreview(next);
                setPrev(next);
              }}
            >
              {preview === t.key ? "Stop preview" : "Preview in this browser"}
            </button>
          </div>
        ))}
      </div>
      <p className="dash-sub" style={{ marginBottom: 0 }}>
        Preview changes only this browser, so you can walk around Varsitor in another look before switching everyone.
        {preview ? " You're previewing now." : ""}
      </p>
    </div>
  );
}

export function InstitutionLookCard() {
  const [data, setData] = useState(null);
  const [choice, setChoice] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    call("/institution-admin/ui-theme")
      .then((d) => (setData(d), setChoice(d.theme || "")))
      .catch((e) => setErr(e.message));
  }, []);
  const def = THEMES.find((t) => t.key === data?.platformDefault);
  return (
    <div className="card builder-card">
      <span className="eyebrow">Look and feel</span>
      <p className="dash-sub">How Varsitor looks for all staff and students of your institution. Your logo stays in the top bar.</p>
      {err && <p className="dash-error">{err}</p>}
      {msg && <p className="dash-notice">{msg}</p>}
      <label className="vt-radio">
        <input type="radio" name="vt-look" checked={choice === ""} onChange={() => setChoice("")} />
        <span>
          Varsitor default <span className="dash-sub">(now {def ? def.name : "A · Academic editorial"})</span>
        </span>
      </label>
      {THEMES.map((t) => (
        <label key={t.key} className="vt-radio">
          <input type="radio" name="vt-look" checked={choice === t.key} onChange={() => setChoice(t.key)} />
          <span>
            {t.name} <span className="dash-sub">· {t.blurb}</span>
          </span>
        </label>
      ))}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
        <button
          className="btn primary"
          disabled={!data || choice === (data.theme || "")}
          onClick={async () => {
            setErr("");
            try {
              const r = await call("/institution-admin/ui-theme", "PUT", { theme: choice || null });
              setData((d) => ({ ...d, theme: r.theme }));
              setMsg("Saved. Everyone in your institution sees this look from their next page.");
              if (!previewTheme()) applyTheme(choice || data.platformDefault);
              refreshTheme();
            } catch (e) {
              setErr(e.message);
            }
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}
