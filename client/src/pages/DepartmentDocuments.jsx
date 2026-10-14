import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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

// Department shared documents, Drive-style: nested folders + files.
// A department's own general paperwork (minutes, memos, forms), not course
// teaching material (that's Classroom). Login-gated to that department's
// staff (see routes/departmentDocuments.js): any staff member whose
// staff.department_id matches can view, create folders and upload; only the
// department's HOD can delete files or folders.
export default function DepartmentDocuments() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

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

  function flash(msg) {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(null), 2500);
  }

  function load(targetId) {
    setLoading(true);
    setError(null);
    return staffApi
      .getDepartmentDocuments(targetId)
      .then(({ department, documents, folders, path, allFolders }) => {
        setDepartment(department);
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
    load(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
                  : ", but only your HOD can remove them."}
              </p>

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
                      <th>Uploaded by</th>
                      <th>Date</th>
                      <th>Size</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {folders.map((f) => (
                      <tr key={`folder-${f.id}`} style={dropStyle(`f-${f.id}`)} {...dropProps(`f-${f.id}`, f.id)}>
                        <td>
                          <a
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              load(f.id);
                            }}
                          >
                            &#128193; {f.name}
                          </a>
                        </td>
                        <td>&mdash;</td>
                        <td>{dateOnly(f.createdAt)}</td>
                        <td>
                          {f.fileCount} file{f.fileCount === 1 ? "" : "s"}
                          {f.subfolderCount > 0 ? `, ${f.subfolderCount} folder${f.subfolderCount === 1 ? "" : "s"}` : ""}
                        </td>
                        <td>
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
                          {doc.url ? (
                            <a href={doc.url} target="_blank" rel="noreferrer">{doc.fileName}</a>
                          ) : (
                            doc.fileName
                          )}
                        </td>
                        <td>{doc.uploadedByName || "\u2014"}</td>
                        <td>{dateOnly(doc.uploadedAt)}</td>
                        <td>{fileSize(doc.fileSize)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>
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
