import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { canSaveOffline, download, loadList, remove, sizeText, status, storageRoom } from "../lib/offline.js";
import { passInfo, PASS_DAYS } from "../lib/offlinePass.js";

// Stage 84: "Use without internet": download the 3D lab and its models, and see how long offline use lasts.

const dateText = (d) => (d ? new Date(d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : "");

export function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

// Offline, a model that was not downloaded cannot be fetched and the 3D area stays empty. This watches the lab's own
// requests for models (they come from /medvr/) and, when one fails with no internet, tells the person why and what to do.
export function useMissingModelNotice() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const orig = window.fetch;
    let timer = null;
    window.fetch = async function (...args) {
      try {
        return await orig.apply(this, args);
      } catch (e) {
        try {
          const u = new URL(typeof args[0] === "string" ? args[0] : args[0]?.url || "", location.href);
          if (u.origin === location.origin && u.pathname.startsWith("/medvr/") && /\.(glb|json)$/.test(u.pathname) && navigator.onLine === false) {
            setMissing(true);
            clearTimeout(timer);
            timer = setTimeout(() => setMissing(false), 20000);
          }
        } catch {
          /* ignore */
        }
        throw e;
      }
    };
    return () => {
      window.fetch = orig;
      clearTimeout(timer);
    };
  }, []);
  return [missing, () => setMissing(false)];
}

// What to say about the offline pass (used by the panel and by the lab's bottom strip).
export function passWords(mode) {
  const p = passInfo(mode);
  if (p.state === "ok") return { tone: p.daysLeft <= 2 ? "warn" : "ok", text: `Offline use is on until ${dateText(p.until)}. Connect to the internet before then to keep it going.`, short: `Offline use: ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left` };
  if (p.state === "expired") return { tone: "bad", text: p.reason === "plan" ? "Your plan has ended, so offline use has stopped. Connect to the internet to renew your plan." : "Offline use has run out. Connect to the internet once and it starts again for another 7 days.", short: "Connect to the internet" };
  return { tone: "none", text: "Offline use starts the first time you open the 3D lab with internet on this device.", short: "" };
}

// Shown instead of the lab when there is no internet and the offline pass is missing or has run out.
export function ConnectNeededCard({ mode, back }) {
  const p = passInfo(mode);
  return (
    <div style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="card" role="alert" style={{ maxWidth: 460, padding: 22 }}>
        <h2 style={{ marginTop: 0 }}>Connect to the internet to continue.</h2>
        <p className="dash-sub" style={{ marginTop: 0 }}>
          {p.state === "none"
            ? "Ossevia can be used without internet, but this device must connect once first so your plan can be checked and this device saved to your account."
            : p.reason === "plan"
              ? "Your plan has ended. Connect to the internet to renew it."
              : `Ossevia can be used without internet for ${PASS_DAYS} days at a time. Yours has run out. Connect to the internet once so your plan can be checked, and offline use starts again.`}
        </p>
        <p className="dash-sub" style={{ fontSize: 13 }}>Your notes are safe on this device. They will be here when you connect.</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()} style={{ marginRight: 8 }}>
          Try again
        </button>
        {back}
      </div>
    </div>
  );
}

export default function OfflinePanel({ mode = "study", labTo }) {
  const online = useOnline();
  const [list, setList] = useState(undefined); // undefined: loading, null: not available
  const [have, setHave] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const abort = useRef(null);
  const pass = passWords(mode);

  const refresh = useCallback(async (l) => {
    if (l) setHave(await status(l));
  }, []);
  useEffect(() => {
    let dead = false;
    loadList().then(async (l) => {
      if (dead) return;
      setList(l);
      if (l) {
        const s = await status(l);
        if (!dead) setHave(s);
      }
    });
    return () => {
      dead = true;
    };
  }, []);

  if (!canSaveOffline()) return <p className="dash-sub">This browser cannot save the 3D lab for offline use. Try Chrome, Edge or Safari.</p>;
  if (list === undefined) return <p className="dash-sub">Loading...</p>;
  if (!list) return <p className="dash-sub">The list of downloads is not available yet. Connect to the internet and open this page again.</p>;

  const ids = list.groups.map((g) => g.id);
  const bytesFor = (sel) => list.lab.bytes + list.groups.filter((g) => sel.includes(g.id)).reduce((a, g) => a + g.bytes, 0);
  const full = (id) => have?.groups[id] && have.groups[id].have === have.groups[id].total;
  const part = (id) => have?.groups[id] && have.groups[id].have > 0 && have.groups[id].have < have.groups[id].total;

  async function run(sel) {
    if (!sel.length || busy) return;
    setMsg("");
    const need = bytesFor(sel);
    const room = await storageRoom();
    if (room && room.free < need * 1.2) {
      setMsg(`There is not enough room on this device. This needs about ${sizeText(need)}; free some space and try again.`);
      return;
    }
    setBusy(true);
    setProg({ done: 0, total: 1, bytes: 0, name: "" });
    abort.current = new AbortController();
    const r = await download(list, sel, setProg, abort.current.signal);
    setBusy(false);
    setProg(null);
    await refresh(list);
    setMsg(r.aborted ? "Stopped. What was already saved is kept." : r.ok ? "Saved. These work without internet now." : `${r.failed.length} file${r.failed.length === 1 ? "" : "s"} did not download (${r.failed.slice(0, 4).map((u) => u.split("/").slice(-2).join("/")).join(", ")}${r.failed.length > 4 ? ", ..." : ""}). Check your connection and press the button again; the rest is kept.`);
  }
  async function take(sel) {
    await remove(list, sel);
    await refresh(list);
    setMsg("Taken off this device.");
  }
  const toggle = (id) =>
    setPicked((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const tone = { ok: "#1f6f4a", warn: "#8a5a00", bad: "#8e2b1b", none: "inherit" }[pass.tone];

  return (
    <div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <strong style={{ color: tone }}>{online ? "You are online." : "You are offline."}</strong>
        <p className="dash-sub" style={{ margin: "6px 0 0", color: tone }}>{pass.text}</p>
      </div>

      <div className="card" style={{ padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>Download for offline use</h3>
        <p className="dash-sub" style={{ marginTop: 0 }}>
          Choose what to keep on this device. The 3D lab itself ({sizeText(list.lab.bytes)}) is added with any choice. Use Wi-Fi if you can.
        </p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0" }}>
          {list.groups.map((g) => {
            const h = have?.groups[g.id];
            return (
              <li key={g.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
                <input type="checkbox" id={`off-${g.id}`} checked={picked.has(g.id)} onChange={() => toggle(g.id)} disabled={busy || full(g.id)} />
                <label htmlFor={`off-${g.id}`} style={{ flex: "1 1 220px" }}>
                  <strong>{g.label}</strong> <span style={{ opacity: 0.7, fontSize: 13 }}>{g.about} · {sizeText(g.bytes)}</span>
                </label>
                <span style={{ fontSize: 13, color: full(g.id) ? "#1f6f4a" : "inherit" }}>
                  {full(g.id) ? "Saved on this device" : part(g.id) ? `Partly saved (${h.have} of ${h.total} files)` : "Not saved"}
                </span>
                {(full(g.id) || part(g.id)) && !busy && (
                  <button type="button" className="btn" style={{ fontSize: 12, padding: "2px 8px" }} onClick={() => take([g.id])}>Remove</button>
                )}
              </li>
            );
          })}
        </ul>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn primary" disabled={busy || !online} onClick={() => run(ids)}>
            Download everything ({sizeText(bytesFor(ids))})
          </button>
          <button type="button" className="btn" disabled={busy || !online || picked.size === 0} onClick={() => run([...picked])}>
            Download what I ticked{picked.size ? ` (${sizeText(bytesFor([...picked]))})` : ""}
          </button>
          {busy && <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>}
        </div>
        {!online && <p className="dash-sub" style={{ marginTop: 8 }}>Connect to the internet to download.</p>}
        {prog && (
          <div style={{ marginTop: 12 }} role="status">
            <div style={{ height: 8, background: "var(--border)", borderRadius: 4, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${Math.round((prog.done / Math.max(1, prog.total)) * 100)}%`, background: "var(--signal, #1f6f4a)", transition: "width .2s" }} />
            </div>
            <p className="dash-sub" style={{ margin: "6px 0 0", fontSize: 13 }}>Saving {prog.name}: {prog.done} of {prog.total} files, {sizeText(prog.bytes)}</p>
          </div>
        )}
        {msg && <p className="dash-sub" style={{ marginTop: 10 }} role="status">{msg}</p>}
      </div>

      <div className="card" style={{ padding: 16, marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>How offline use works</h3>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
          <li>Offline use lasts {PASS_DAYS} days after the last time this device was connected. Then Ossevia asks you to connect once, so your plan can be checked, and it starts again.</li>
          <li>It works on the devices registered on your account (at most 2) and only while your plan is active.</li>
          <li>The saved files stay inside this browser. They are not files you can copy or send to anyone, so they only work for the account signed in here.</li>
          <li>Your notes are saved on this device as before. Things that need the internet, such as live lectures, wait until you connect.</li>
        </ul>
        <p style={{ margin: "12px 0 0" }}>
          <Link to={labTo || (mode === "student" ? "/student/lab" : mode === "staff" ? "/staff/prepare" : "/study/lab")} className="btn" style={{ textDecoration: "none" }}>Open the 3D lab</Link>
        </p>
      </div>
    </div>
  );
}
