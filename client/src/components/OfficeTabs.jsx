import { useCallback, useState } from "react";

// Office pages arranged in tabs (2026-10-21), so an office shows one group of sections at a time instead of
// one long page of buttons. Used by the HOD, Dean, Registrar/VC, Accounts and Institution admin pages.
//
//   const [tab, setTab] = useOfficeTab("hod", ["todo", "staff", ...], "todo");
//   <TodoBox items={[{ label: "results to approve", count: 3, tab: "todo" }]} onGo={setTab} />
//   <OfficeTabs tabs={[{ key: "todo", label: "To do", count: 3 }, ...]} value={tab} onChange={setTab} />
//   {tab === "todo" && (...sections...)}
//
// The open tab is kept in the address (?tab=…, so a link or the back button lands on it) and remembered on this
// device for next time.

function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useOfficeTab(page, keys, fallback) {
  const storageKey = `varsitor:tab:${page}`;
  const [tab, setTabState] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("tab");
    if (keys.includes(fromUrl)) return fromUrl;
    const saved = readStored(storageKey);
    return keys.includes(saved) ? saved : fallback;
  });
  const setTab = useCallback(
    (next) => {
      setTabState(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* remembering is optional */
      }
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.replaceState(window.history.state, "", url);
      } catch {
        /* ignore */
      }
    },
    [storageKey]
  );
  // A tab that no longer applies (e.g. the page changed role) falls back to the first one.
  return [keys.includes(tab) ? tab : fallback, setTab];
}

export default function OfficeTabs({ tabs, value, onChange }) {
  return (
    <nav
      role="tablist"
      aria-label="Sections of this office"
      style={{
        display: "flex",
        gap: 4,
        overflowX: "auto",
        borderBottom: "1px solid var(--border, #e5e7eb)",
        margin: "4px 0 14px",
        position: "sticky",
        top: 0,
        zIndex: 5,
        background: "var(--bg, #f6f5f1)",
      }}
    >
      {tabs.map((t) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            style={{
              flex: "0 0 auto",
              padding: "10px 14px",
              border: "none",
              borderBottom: `3px solid ${active ? "var(--ink, #111)" : "transparent"}`,
              background: "transparent",
              fontWeight: active ? 700 : 500,
              color: active ? "var(--ink, #111)" : "var(--muted, #555)",
              cursor: "pointer",
              fontSize: 14,
              whiteSpace: "nowrap",
            }}
          >
            {t.label}
            {t.count > 0 && (
              <span
                style={{
                  marginLeft: 6,
                  background: "#b0413e",
                  color: "#fff",
                  borderRadius: 999,
                  padding: "1px 7px",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

// "Waiting for you": only what needs this office's action, each a button to the tab where it is handled.
export function TodoBox({ items, onGo }) {
  const waiting = items.filter((i) => i.count > 0);
  return (
    <div
      className="card"
      style={{ padding: "12px 16px", marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
    >
      <strong style={{ marginRight: 4 }}>Waiting for you:</strong>
      {waiting.length === 0 ? (
        <span className="dash-sub" style={{ margin: 0 }}>Nothing right now ✓</span>
      ) : (
        waiting.map((i) => (
          <button key={i.label} type="button" className="btn tiny" onClick={() => onGo(i.tab)} title="Open it">
            <strong style={{ color: "#b0413e" }}>{i.count}</strong>&nbsp;{i.label}
          </button>
        ))
      )}
    </div>
  );
}

// Shown on a "To do" tab when every queue on it is empty.
export function NothingWaiting() {
  return (
    <div className="card" style={{ padding: "18px 16px" }}>
      <strong>Nothing waiting for you ✓</strong>
      <p className="dash-sub" style={{ margin: "4px 0 0" }}>New items appear here as soon as they arrive. The other tabs hold everything else.</p>
    </div>
  );
}
