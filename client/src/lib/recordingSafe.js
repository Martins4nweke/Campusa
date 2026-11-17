// Safety copy of live lecture recordings (2026-11-17). Every 5-second piece the browser records is also written to
// this browser's own storage (IndexedDB) on the lecturer's computer. If the tab closes or the browser crashes before
// the recording is uploaded, Classroom finds it next time and offers to upload it. A copy is removed once its upload
// has finished, when the lecturer discards it, or after 14 days. Nothing here can stop a lecture: any failure is ignored.
const DB = "varsitor-recordings";
const KEEP_DAYS = 14;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") return reject(new Error("no storage"));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("segments")) d.createObjectStore("segments", { keyPath: "id" });
        if (!d.objectStoreNames.contains("chunks")) d.createObjectStore("chunks", { keyPath: ["segId", "seq"] });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbp.catch(() => {
      dbp = null;
    });
  }
  return dbp;
}
function tx(stores, mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(stores, mode);
        let out;
        Promise.resolve(fn(t)).then((v) => {
          out = v;
        });
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}
const req2p = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

export async function beginSegment(lectureId, title) {
  const id = `${lectureId}:${Date.now()}`;
  try {
    await tx(["segments"], "readwrite", (t) => t.objectStore("segments").put({ id, lectureId, title: title || "", startedAt: Date.now(), updatedAt: Date.now(), bytes: 0, pieces: 0 }));
  } catch {
    /* no safety copy on this browser */
  }
  return id;
}

export async function addChunk(segId, seq, blob) {
  try {
    await tx(["segments", "chunks"], "readwrite", async (t) => {
      t.objectStore("chunks").put({ segId, seq, blob });
      const seg = await req2p(t.objectStore("segments").get(segId));
      if (seg) t.objectStore("segments").put({ ...seg, updatedAt: Date.now(), bytes: seg.bytes + blob.size, pieces: seq + 1 });
    });
  } catch {
    /* storage full or blocked: the in-memory copy still exists */
  }
}

export async function listSegments() {
  try {
    const all = await tx(["segments"], "readonly", (t) => req2p(t.objectStore("segments").getAll()));
    const old = Date.now() - KEEP_DAYS * 86400000;
    for (const s of all || []) if (s.updatedAt < old) deleteSegment(s.id);
    return (all || []).filter((s) => s.updatedAt >= old && s.bytes > 0);
  } catch {
    return [];
  }
}

export async function segmentBlob(segId) {
  const rows = await tx(["chunks"], "readonly", (t) =>
    req2p(t.objectStore("chunks").getAll(IDBKeyRange.bound([segId, 0], [segId, Number.MAX_SAFE_INTEGER])))
  );
  rows.sort((a, b) => a.seq - b.seq);
  return rows.length ? new Blob(rows.map((r) => r.blob), { type: "video/webm" }) : null;
}

export async function deleteSegment(segId) {
  if (!segId) return;
  try {
    await tx(["segments", "chunks"], "readwrite", (t) => {
      t.objectStore("segments").delete(segId);
      t.objectStore("chunks").delete(IDBKeyRange.bound([segId, 0], [segId, Number.MAX_SAFE_INTEGER]));
    });
  } catch {
    /* ignore */
  }
}
