import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import InstitutionLogo from "../components/InstitutionLogo.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

function fileSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // same limit as the server

// True while files from the computer (not a row of this page) are being dragged.
const dragHasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");

// Files in a drop. Must be called while the drop event is still running.
function filesFromDrop(e) {
  const files = [];
  let skippedFolders = 0;
  const items = Array.from(e.dataTransfer?.items || []);
  if (items.length) {
    for (const it of items) {
      if (it.kind !== "file") continue;
      const entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
      if (entry && entry.isDirectory) {
        skippedFolders += 1;
        continue;
      }
      const f = it.getAsFile();
      if (f) files.push(f);
    }
  } else {
    files.push(...Array.from(e.dataTransfer?.files || []));
  }
  return { files, skippedFolders };
}

function dateOnly(iso) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function dateTime(iso) {
  return new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const ACTION_LABELS = {
  folder_open: "Opened folder",
  file_view: "Viewed file",
  file_download: "Downloaded file",
  file_share: "Copied share link",
  file_upload: "Uploaded file",
  file_move: "Moved file",
  file_delete: "Removed file",
  folder_create: "Created folder",
  folder_delete: "Deleted folder",
  folder_restrict: "Restricted folder",
  folder_unrestrict: "Removed restriction",
  access_change: "Changed folder access",
  exam_officer_change: "Changed exam officer",
};

function eventItem(e) {
  const d = e.detail || {};
  if (e.action === "access_change") {
    const parts = [];
    if (d.added?.length) parts.push(`added ${d.added.join(", ")}`);
    if (d.removed?.length) parts.push(`removed ${d.removed.join(", ")}`);
    return `${e.folderName || "Folder"}: ${parts.join("; ")}`;
  }
  if (e.action === "exam_officer_change") return `${d.before || "none"} → ${d.after || "none"}`;
  if (e.action === "file_move") return `${e.fileName}: ${d.from} → ${d.to}`;
  if (e.fileName) return e.folderName ? `${e.fileName} (in ${e.folderName})` : e.fileName;
  return e.folderName || "—";
}

// HOD or exam officer: choose who is accredited for one restricted folder.
function AccessPanel({ folder, onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    staffApi
      .getDepartmentFolderAccess(folder.id)
      .then(({ staff }) => {
        setRows(staff || []);
        setPicked(new Set((staff || []).filter((s) => s.accredited).map((s) => s.id)));
      })
      .catch((e) => setErr(e.message));
  }, [folder.id]);
  async function save() {
    setSaving(true);
    setErr(null);
    try {
      await staffApi.setDepartmentFolderAccess(folder.id, [...picked]);
      onSaved();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="card" style={{ margin: "12px 0", padding: 16, border: "1px solid #cbd5e1" }}>
      <strong>&#128274; Who can open &ldquo;{folder.name}&rdquo;</strong>
      <p className="dash-sub" style={{ margin: "6px 0 10px" }}>
        The HOD and the exam officer can always open it. Tick the other staff who are accredited.
        Everyone must have two-step sign-in turned on before the folder opens for them.
      </p>
      {err && <div className="error-box">{err}</div>}
      {!rows ? (
        <p className="dash-sub">Loading&hellip;</p>
      ) : (
        <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
          {rows.map((s) => (
            <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="checkbox"
                disabled={!!s.role}
                checked={!!s.role || picked.has(s.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(s.id);
                  else next.delete(s.id);
                  setPicked(next);
                }}
              />
              <span>{s.name}</span>
              {s.role && <span className="dash-sub">({s.role}, always)</span>}
              {!s.twoStep && <span className="dash-sub" style={{ color: "#b45309" }}>two-step not on yet</span>}
            </label>
          ))}
        </div>
      )}
      <button className="btn" disabled={saving || !rows} onClick={save}>{saving ? "Saving…" : "Save access"}</button>{" "}
      <button className="btn" disabled={saving} onClick={onClose}>Close</button>
    </div>
  );
}

// HOD only: who opened, viewed, downloaded, shared, uploaded, moved or removed what, and when.
function ActivityPanel({ onClose }) {
  const [filters, setFilters] = useState({ folder: "", staff: "", action: "" });
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    setErr(null);
    staffApi
      .getDepartmentDocumentActivity(filters)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [filters.folder, filters.staff, filters.action]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  return (
    <div className="card" style={{ margin: "12px 0", padding: 16, border: "1px solid #cbd5e1" }}>
      <strong>Document activity</strong>
      <p className="dash-sub" style={{ margin: "6px 0 10px" }}>
        Every folder opened and every file viewed, downloaded, shared, uploaded, moved or removed in your department (latest 500).
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <select value={filters.folder} onChange={set("folder")}>
          <option value="">All folders</option>
          {(data?.folders || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={filters.staff} onChange={set("staff")}>
          <option value="">Everyone</option>
          {(data?.staff || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filters.action} onChange={set("action")}>
          <option value="">All actions</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn tiny" onClick={onClose}>Close</button>
      </div>
      {err && <div className="error-box">{err}</div>}
      {!data ? (
        <p className="dash-sub">Loading&hellip;</p>
      ) : data.events.length === 0 ? (
        <p className="dash-sub">Nothing recorded yet for this choice.</p>
      ) : (
        <div style={{ overflowX: "auto", maxHeight: 420 }}>
          <table className="data-table">
            <thead>
              <tr><th>Date and time</th><th>Who</th><th>What</th><th>Folder or file</th></tr>
            </thead>
            <tbody>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{dateTime(e.at)}</td>
                  <td>{e.staffName || "—"}</td>
                  <td>{ACTION_LABELS[e.action] || e.action}</td>
                  <td>{eventItem(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Department shared documents, Drive-style: nested folders + files.
// A department's own general paperwork (minutes, memos, forms), not course
// teaching material (that's Classroom). Login-gated to that department's
// staff (see routes/departmentDocuments.js): any staff member whose
// staff.department_id matches can view, create folders and upload; only the
// department's HOD can delete files or folders.
export default function DepartmentDocuments() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [searchParams] = useSearchParams();

  const [department, setDepartment] = useState(undefined); // undefined = loading, null = not assigned
  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [path, setPath] = useState([]); // breadcrumb: [{ id, name }, ...] from top level down to the open folder
  const [folderId, setFolderId] = useState(null); // null = top level
  const [allFolders, setAllFolders] = useState([]); // every folder in the department (Move picker)
  const [movingId, setMovingId] = useState(null); // file whose Move picker is open
  const [dragDoc, setDragDoc] = useState(null); // file currently being dragged
  const [dropKey, setDropKey] = useState(null); // drop target currently hovered
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [deletingFolderId, setDeletingFolderId] = useState(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [error, setError] = useState(null);
  const [flashMsg, setFlashMsg] = useState(null);
  const [deptStaff, setDeptStaff] = useState([]); // HOD: exam officer picker
  const [currentRestricted, setCurrentRestricted] = useState(false);
  const [accessFolder, setAccessFolder] = useState(null); // folder whose access list is open
  const [showActivity, setShowActivity] = useState(false);
  const [restrictingId, setRestrictingId] = useState(null);

  function flash(msg) {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(null), 2500);
  }

  function load(targetId) {
    setLoading(true);
    setError(null);
    return staffApi
      .getDepartmentDocuments(targetId)
      .then(({ department, documents, folders, path, allFolders, staff: list, currentRestricted }) => {
        setDepartment(department);
        setDeptStaff(list || []);
        setCurrentRestricted(!!currentRestricted);
        setDocuments(documents || []);
        setFolders(folders || []);
        setPath(path || []);
        setAllFolders(allFolders || []);
        setFolderId(targetId || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  function refresh() {
    return load(folderId);
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    // A shared link: /staff/department-documents?folder=...&file=...
    const linkFolder = searchParams.get("folder");
    const linkFile = searchParams.get("file");
    load(linkFolder || null).then(() => {
      if (linkFile) openFile({ id: linkFile }, "view", true);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Files open through the server so every view and download is checked and recorded.
  async function openFile(doc, mode = "view", fromLink = false) {
    // Open the tab now (still inside the click) so pop-up blockers allow it.
    const win = !fromLink && mode === "view" ? window.open("", "_blank") : null;
    try {
      const { url } = await staffApi.openDepartmentDocument(doc.id, mode);
      if (mode === "download") {
        window.location.href = url;
      } else if (win) {
        win.location.href = url;
      } else {
        window.open(url, "_blank") || (window.location.href = url);
      }
    } catch (err) {
      if (win) win.close();
      setError(err.message);
    }
  }

  async function shareFile(doc) {
    try {
      const { path: linkPath } = await staffApi.shareDepartmentDocument(doc.id);
      const link = `${window.location.origin}${linkPath}`;
      try {
        await navigator.clipboard.writeText(link);
        flash("Link copied. It opens only for colleagues who are signed in and allowed to see this folder.");
      } catch {
        window.prompt("Copy this link:", link);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleRestricted(folder, restricted) {
    if (
      restricted &&
      !window.confirm(
        `Restrict “${folder.name}”?\n\nOnly the HOD, the exam officer and the staff you accredit will be able to open it, its subfolders and its files, whoever uploaded them. Next, choose who has access.`
      )
    ) return;
    setRestrictingId(folder.id);
    try {
      await staffApi.setDepartmentFolderRestricted(folder.id, restricted);
      await refresh();
      if (restricted) setAccessFolder(folder);
      flash(restricted ? `“${folder.name}” is now restricted.` : `“${folder.name}” is open to the whole department again.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRestrictingId(null);
    }
  }

  async function changeExamOfficer(staffId) {
    try {
      await staffApi.setDepartmentExamOfficer(staffId || null);
      await refresh();
      flash(staffId ? "Exam officer updated." : "Exam officer removed.");
    } catch (err) {
      setError(err.message);
    }
  }

  // Uploads one or more files (chosen with the button, or dragged in from the
  // computer) into targetId (null = top level), one after another.
  async function uploadFiles(fileList, targetId, skippedFolders = 0) {
    const files = Array.from(fileList || []);
    if (files.length === 0) {
      if (skippedFolders > 0) setError("Folders cannot be dropped. Create the folder here with + New folder, then drop the files into it.");
      return;
    }
    setUploading(true);
    setError(null);
    let done = 0;
    const problems = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setUploadMsg(files.length > 1 ? `Uploading ${i + 1} of ${files.length}\u2026` : "Uploading\u2026");
      if (file.size > MAX_UPLOAD_BYTES) {
        problems.push(`${file.name} is over 20 MB`);
        continue;
      }
      try {
        await staffApi.uploadDepartmentDocument(file, targetId);
        done += 1;
      } catch (err) {
        problems.push(`${file.name}: ${err.message}`);
      }
    }
    setUploading(false);
    setUploadMsg("");
    if (skippedFolders > 0) problems.push("Folders cannot be dropped, only files");
    if (problems.length) setError(problems.join(". "));
    if (done > 0) {
      const where = (targetId || null) === (folderId || null) ? "" : ` to ${folderLabel(targetId) || "All documents"}`;
      flash(done === 1 ? `Uploaded${where}.` : `Uploaded ${done} files${where}.`);
      await refresh();
    }
  }

  async function handleUpload(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await uploadFiles(files, folderId);
  }

  // A file dropped slightly off target would make the browser open it and leave
  // this page. Swallow those drops; the page's own drop zones handle the rest.
  useEffect(() => {
    const stop = (e) => {
      if (dragHasFiles(e)) e.preventDefault();
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  async function handleCreateFolder(e) {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setCreatingFolder(true);
    setError(null);
    try {
      await staffApi.createDepartmentFolder(name, folderId);
      setNewFolderName("");
      setShowNewFolder(false);
      flash("Folder created.");
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingFolder(false);
    }
  }

  async function handleDelete(doc) {
    setDeletingId(doc.id);
    setError(null);
    try {
      await staffApi.deleteDepartmentDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      flash("Removed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDeleteFolder(folder) {
    const ok = window.confirm(
      `Delete the folder "${folder.name}" and everything inside it (all subfolders and files)? This cannot be undone.`
    );
    if (!ok) return;
    setDeletingFolderId(folder.id);
    setError(null);
    try {
      await staffApi.deleteDepartmentFolder(folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      flash("Folder deleted.");
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingFolderId(null);
    }
  }

  function folderLabel(id) {
    const byId = new Map(allFolders.map((f) => [f.id, f]));
    const parts = [];
    let cur = byId.get(id);
    let guard = 0;
    while (cur && guard++ < 50) {
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return parts.join(" / ");
  }

  async function handleMove(doc, targetId) {
    if (!doc || (targetId || null) === (folderId || null)) return;
    setError(null);
    try {
      await staffApi.moveDepartmentDocument(doc.id, targetId || null);
      setMovingId(null);
      flash("Moved.");
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  // Drag-and-drop: a file row can be dropped on a folder row or on a
  // breadcrumb button.
  // Also accepts files dragged in from the computer (Windows Explorer, Finder):
  // they are uploaded into that folder.
  function dropProps(key, targetId) {
    return {
      onDragOver: (e) => {
        if (!dragDoc && !dragHasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = dragDoc ? "move" : "copy";
        setDropKey(key);
      },
      onDragLeave: (e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setDropKey((k) => (k === key ? null : k));
      },
      onDrop: (e) => {
        if (!dragDoc && !dragHasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDropKey(null);
        if (dragDoc) {
          const d = dragDoc;
          setDragDoc(null);
          handleMove(d, targetId);
        } else {
          const { files, skippedFolders } = filesFromDrop(e);
          uploadFiles(files, targetId, skippedFolders);
        }
      },
    };
  }
  const dropStyle = (key) => (dropKey === key ? { outline: "2px solid #2563eb", background: "#eaf1ff" } : undefined);

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  const isEmpty = folders.length === 0 && documents.length === 0;
  const parentId = path.length > 1 ? path[path.length - 2].id : null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        {/* Department on one side, University on the other: the department
            sits next to Brand; the University's own logo sits on the right,
            next to the signed-in staff member. */}
        <div className="dash-header-mid">
          {department && <span className="dash-institution">{department.name} ({department.shortCode})</span>}
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <InstitutionLogo />
          <span>{staff?.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {flashMsg && <p className="dash-notice">{flashMsg}</p>}

      {/* builder-body is a two-column grid made for the exam builder; this page has
          one column, so it must span the whole width (otherwise the card is squeezed
          into the narrow first column and the Move button runs off its edge). */}
      <div className="builder-body" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
        <main style={{ flex: 1, minWidth: 0 }}>
          {department === undefined && loading ? (
            <div className="card builder-card">
              <p className="dash-sub">Loading&hellip;</p>
            </div>
          ) : department === null ? (
            <div className="card builder-card">
              <span className="eyebrow">Department documents</span>
              <p className="dash-sub">
                You're not assigned to a department yet &mdash; an institution coordinator can set that
                (Institution admin &rarr; staff). Once you are, this becomes your department's shared
                document folder.
              </p>
            </div>
          ) : department ? (
            <div className="card builder-card" style={dropStyle("here")} {...dropProps("here", folderId)}>
              <span className="eyebrow">
                {department.name} ({department.shortCode}) &mdash; shared documents
              </span>
              <p className="dash-sub">
                General department paperwork &mdash; minutes, memos, forms &mdash; visible to every staff
                member in {department.name}. Any of you can create folders and upload here
                {department.isHod
                  ? "; as HOD, you can also remove files and folders."
                  : ", but only your HOD can remove them."}{" "}
                Folders marked &#128274; are restricted: only the HOD, the exam officer and accredited staff can open them.
              </p>

              {department.isHod && (
                <div className="question-row" style={{ alignItems: "center", gap: 8, margin: "8px 0", flexWrap: "wrap" }}>
                  <span className="dash-sub">Exam officer:</span>
                  <select value={department.examOfficer?.id || ""} onChange={(e) => changeExamOfficer(e.target.value)}>
                    <option value="">None</option>
                    {deptStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <button className="btn tiny" onClick={() => setShowActivity((v) => !v)}>
                    {showActivity ? "Hide activity" : "Activity (who opened what)"}
                  </button>
                </div>
              )}
              {!department.isHod && department.isExamOfficer && (
                <p className="dash-sub" style={{ margin: "8px 0" }}>You are the exam officer: you can restrict folders and choose who has access.</p>
              )}
              {department.canManage && !department.twoStep && (
                <p className="dash-sub" style={{ margin: "8px 0", color: "#b45309" }}>
                  Turn on two-step sign-in (staff menu &gt; Security) to open restricted folders yourself.
                </p>
              )}
              {showActivity && department.isHod && <ActivityPanel onClose={() => setShowActivity(false)} />}
              {accessFolder && department.canManage && (
                <AccessPanel
                  folder={accessFolder}
                  onClose={() => setAccessFolder(null)}
                  onSaved={() => {
                    setAccessFolder(null);
                    refresh();
                    flash("Access saved.");
                  }}
                />
              )}
              {currentRestricted && (
                <p className="dash-sub" style={{ margin: "8px 0" }}>&#128274; You are inside a restricted folder. Opening files here is recorded.</p>
              )}

              {/* Breadcrumb */}
              <div className="dash-sub" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, margin: "12px 0 4px" }}>
                <button
                  className="btn tiny"
                  disabled={loading}
                  style={dropStyle("root")}
                  onClick={() => folderId !== null && load(null)}
                  {...dropProps("root", null)}
                >
                  All documents
                </button>
                {path.map((p, i) => (
                  <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span>/</span>
                    {i === path.length - 1 ? (
                      <strong>{p.name}</strong>
                    ) : (
                      <button className="btn tiny" disabled={loading} style={dropStyle(`c-${p.id}`)} onClick={() => load(p.id)} {...dropProps(`c-${p.id}`, p.id)}>
                        {p.name}
                      </button>
                    )}
                  </span>
                ))}
                {folderId && (
                  <button className="btn tiny" style={{ marginLeft: 8 }} disabled={loading} onClick={() => load(parentId)}>
                    &larr; Back
                  </button>
                )}
              </div>

              <div className="question-row" style={{ alignItems: "center", gap: 12, margin: "12px 0", flexWrap: "wrap" }}>
                <input type="file" multiple disabled={uploading} onChange={handleUpload} />
                {uploading && <span className="dash-sub">{uploadMsg || "Uploading\u2026"}</span>}
                {!showNewFolder && (
                  <button className="btn" onClick={() => setShowNewFolder(true)}>
                    + New folder
                  </button>
                )}
              </div>

              <p className="dash-sub" style={{ margin: "0 0 12px" }}>
                Tip: drag files from your computer onto this card, a folder, or a name in the path above to upload them there.
                {documents.some((d) => d.canMove) && " To move a file already here, drag it onto a folder or use its Move button."}
              </p>

              {showNewFolder && (
                <form
                  onSubmit={handleCreateFolder}
                  style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 12px", flexWrap: "wrap" }}
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Folder name"
                    maxLength={120}
                    value={newFolderName}
                    disabled={creatingFolder}
                    onChange={(e) => setNewFolderName(e.target.value)}
                  />
                  <button className="btn" type="submit" disabled={creatingFolder || !newFolderName.trim()}>
                    {creatingFolder ? "Creating\u2026" : "Create"}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled={creatingFolder}
                    onClick={() => {
                      setShowNewFolder(false);
                      setNewFolderName("");
                    }}
                  >
                    Cancel
                  </button>
                </form>
              )}

              {loading ? (
                <p className="dash-sub">Loading&hellip;</p>
              ) : isEmpty ? (
                <p className="dash-sub">
                  {folderId
                    ? "This folder is empty \u2014 upload a file or create a subfolder."
                    : "No documents shared yet \u2014 be the first to upload one or create a folder."}
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Uploaded / created by</th>
                      <th>Date</th>
                      <th>Size</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {folders.map((f) => (
                      <tr key={`folder-${f.id}`} style={f.locked || f.needsTwoStep ? undefined : dropStyle(`f-${f.id}`)} {...(f.locked || f.needsTwoStep ? {} : dropProps(`f-${f.id}`, f.id))}>
                        <td>
                          {f.locked ? (
                            <span title="Restricted: ask your HOD or exam officer for access">&#128274; {f.name} <span className="dash-sub">(restricted)</span></span>
                          ) : (
                            <a
                              href="#"
                              onClick={(e) => {
                                e.preventDefault();
                                if (f.needsTwoStep) {
                                  setError("This folder is restricted. Turn on two-step sign-in (staff menu > Security) to open it.");
                                  return;
                                }
                                load(f.id);
                              }}
                            >
                              {f.restricted ? "\u{1F512}" : "\u{1F4C1}"} {f.name}
                            </a>
                          )}
                        </td>
                        <td>{f.createdByName ? <span title="Created this folder">{f.createdByName}</span> : "\u2014"}</td>
                        <td>{dateOnly(f.createdAt)}</td>
                        <td>
                          {f.locked ? (
                            "\u2014"
                          ) : (
                            <>
                              {f.fileCount} file{f.fileCount === 1 ? "" : "s"}
                              {f.subfolderCount > 0 ? `, ${f.subfolderCount} folder${f.subfolderCount === 1 ? "" : "s"}` : ""}
                            </>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {department.canManage && (
                            <label className="dash-sub" style={{ marginRight: 8, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <input
                                type="checkbox"
                                checked={!!f.restricted}
                                disabled={restrictingId === f.id}
                                onChange={(e) => toggleRestricted(f, e.target.checked)}
                              />
                              Restricted
                            </label>
                          )}
                          {department.canManage && f.restricted && (
                            <button className="btn tiny" style={{ marginRight: 6 }} onClick={() => setAccessFolder(f)}>
                              Access ({f.accessCount ?? 0})
                            </button>
                          )}
                          {department.isHod && (
                            <button
                              className="btn tiny"
                              disabled={deletingFolderId === f.id}
                              onClick={() => handleDeleteFolder(f)}
                            >
                              {deletingFolderId === f.id ? "Deleting\u2026" : "Delete"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {documents.map((doc) => (
                      <tr
                        key={doc.id}
                        draggable={!!doc.canMove}
                        style={doc.canMove ? { cursor: "grab" } : undefined}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", doc.id);
                          setDragDoc(doc);
                        }}
                        onDragEnd={() => {
                          setDragDoc(null);
                          setDropKey(null);
                        }}
                      >
                        <td>
                          <a
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              openFile(doc, "view");
                            }}
                          >
                            {doc.fileName}
                          </a>
                        </td>
                        <td>{doc.uploadedByName || "\u2014"}</td>
                        <td>{dateOnly(doc.uploadedAt)}</td>
                        <td>{fileSize(doc.fileSize)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <button className="btn tiny" onClick={() => openFile(doc, "download")}>Download</button>{" "}
                          <button className="btn tiny" onClick={() => shareFile(doc)}>Copy link</button>{" "}
                          {doc.canMove &&
                            (movingId === doc.id ? (
                              <select
                                autoFocus
                                defaultValue=""
                                onChange={(e) => handleMove(doc, e.target.value === "__top" ? null : e.target.value)}
                                onBlur={() => setMovingId(null)}
                              >
                                <option value="" disabled>Move to&hellip;</option>
                                {folderId !== null && <option value="__top">All documents (top level)</option>}
                                {allFolders
                                  .filter((f) => f.id !== folderId)
                                  .map((f) => (
                                    <option key={f.id} value={f.id}>{folderLabel(f.id)}</option>
                                  ))}
                              </select>
                            ) : (
                              <button className="btn tiny" onClick={() => setMovingId(doc.id)}>Move</button>
                            ))}{" "}
                          {department.isHod && (
                            <button
                              className="btn tiny"
                              disabled={deletingId === doc.id}
                              onClick={() => handleDelete(doc)}
                            >
                              {deletingId === doc.id ? "Removing\u2026" : "Remove"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
