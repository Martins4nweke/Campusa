// Stage 84: download the 3D lab and its models for use without internet.
// The files go into the two caches the service worker already reads (medvr-lab: the lab's scripts; medvr-models: the
// models), so once they are saved the lab opens and loads them with no network. The list of what there is comes from
// medvr-offline.json, written at build time (vite.config.js). Nothing is saved as a file the person can send on:
// it sits in this browser's own storage, and the lab still asks for the 7-day offline pass (lib/offlinePass.js).
const LIST_URL = "/medvr-offline.json";
const LIST_COPY = "ossevia_offline_list_v1";
const LAB_CACHE = "medvr-lab";
const MODEL_CACHE = "medvr-models";

export const canSaveOffline = () => typeof caches !== "undefined" && typeof fetch !== "undefined";

export const sizeText = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

// The list of regions and files. The network first; the copy kept last time when there is none.
export async function loadList() {
  try {
    const res = await fetch(LIST_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    const list = await res.json();
    try {
      localStorage.setItem(LIST_COPY, JSON.stringify(list));
    } catch {
      /* ignore */
    }
    return list;
  } catch {
    try {
      const raw = localStorage.getItem(LIST_COPY);
      if (raw) return JSON.parse(raw);
    } catch {
      /* ignore */
    }
    return null;
  }
}

async function haveSet(cacheName) {
  try {
    const c = await caches.open(cacheName);
    return new Set((await c.keys()).map((r) => new URL(r.url).pathname));
  } catch {
    return new Set();
  }
}

// -> { lab: { have, total }, groups: { [id]: { have, total, bytes, bytesHave } } } (what is saved on this device now)
export async function status(list) {
  const [labHave, modHave] = await Promise.all([haveSet(LAB_CACHE), haveSet(MODEL_CACHE)]);
  const count = (urls, set) => {
    let have = 0;
    let bytesHave = 0;
    for (const [u, b] of urls) if (set.has(u)) { have++; bytesHave += b; }
    return { have, total: urls.length, bytesHave };
  };
  const out = { lab: { ...count(list.lab.urls, labHave), bytes: list.lab.bytes }, groups: {} };
  for (const g of list.groups) out.groups[g.id] = { ...count(g.urls, modHave), bytes: g.bytes };
  return out;
}

export async function storageRoom() {
  try {
    const e = await navigator.storage.estimate();
    return { free: (e.quota ?? 0) - (e.usage ?? 0), quota: e.quota ?? 0 };
  } catch {
    return null;
  }
}

// ids: region ids (the lab's own scripts are always included). onProgress({ done, total, bytes, name }).
// Resolves { ok, failed } ; stops early when signal is aborted.
export async function download(list, ids, onProgress, signal) {
  const wanted = list.groups.filter((g) => ids.includes(g.id));
  const jobs = [
    ...list.lab.urls.map(([u, b]) => ({ u, b, cache: LAB_CACHE, name: "the 3D lab" })),
    ...wanted.flatMap((g) => g.urls.map(([u, b]) => ({ u, b, cache: MODEL_CACHE, name: g.label }))),
  ];
  try {
    await navigator.storage?.persist?.(); // ask the browser not to clear these when it is short of room
  } catch {
    /* ignore */
  }
  const caches_ = { [LAB_CACHE]: await caches.open(LAB_CACHE), [MODEL_CACHE]: await caches.open(MODEL_CACHE) };
  let done = 0;
  let bytes = 0;
  const failed = [];
  const total = jobs.length;
  let next = 0;
  async function worker() {
    while (next < jobs.length && !signal?.aborted) {
      const j = jobs[next++];
      try {
        const c = caches_[j.cache];
        if (!(await c.match(j.u))) {
          // stage 84c: up to 3 tries (a weak connection drops single files), and a page of HTML in place of a script or
          // model (the site answering "not found" with its home page) is not saved as if it were the file
          let lastErr;
          for (let t = 0; t < 3; t++) {
            try {
              const res = await fetch(j.u, { cache: "reload", signal });
              if (!res.ok) throw new Error(`${res.status}`);
              if (/text\/html/i.test(res.headers.get("content-type") || "")) throw new Error("not the file");
              await c.put(j.u, res.clone());
              lastErr = null;
              break;
            } catch (e) {
              if (signal?.aborted) return;
              lastErr = e;
              await new Promise((r) => setTimeout(r, 700 * (t + 1)));
            }
          }
          if (lastErr) throw lastErr;
        }
        bytes += j.b;
      } catch (e) {
        if (signal?.aborted) return;
        failed.push(j.u);
      }
      done++;
      onProgress?.({ done, total, bytes, name: j.name });
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { ok: !signal?.aborted && failed.length === 0, failed, aborted: !!signal?.aborted };
}

// Take the saved files of some regions off this device (the lab's scripts stay while any region is saved).
export async function remove(list, ids) {
  const c = await caches.open(MODEL_CACHE);
  for (const g of list.groups) if (ids.includes(g.id)) for (const [u] of g.urls) await c.delete(u);
  if (ids.length === list.groups.length) {
    const l = await caches.open(LAB_CACHE);
    for (const [u] of list.lab.urls) await l.delete(u);
  }
}
