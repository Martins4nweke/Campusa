// Document share in meetings (2026-11-17): upload and fetch shared documents with the meeting's room key, and turn a
// PowerPoint into slide pictures in the browser of the person sharing it (no converter on the server).
const BASE = import.meta.env.VITE_API_URL || "/api";
let roomKey = "";
export function setMeetingDocKey(k) {
  roomKey = k || "";
}
export const meetingDocKey = () => roomKey;

async function call(path, { method = "GET", form } = {}) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "x-room-token": roomKey }, body: form });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

export const meetingDocsApi = {
  get: (code, id) => call(`/meetings/${encodeURIComponent(code)}/documents/${id}`),
  remove: (code, id) => call(`/meetings/${encodeURIComponent(code)}/documents/${id}`, { method: "DELETE" }),
  // Screen share, picture mode (2026-11-17): one picture of the screen in two sizes.
  shot(code, small, large) {
    const form = new FormData();
    form.append("s", small, "s.jpg");
    form.append("l", large, "l.jpg");
    return call(`/meetings/${encodeURIComponent(code)}/screen-shots`, { method: "POST", form });
  },
  clearShots: (code) => call(`/meetings/${encodeURIComponent(code)}/screen-shots`, { method: "DELETE" }),
  upload(code, files, { slides = false, name = "" } = {}) {
    const form = new FormData();
    if (slides) form.append("slides", "1");
    if (name) form.append("name", name);
    files.forEach((f, i) => form.append("files", f, f.name || `slide-${String(i + 1).padStart(3, "0")}.jpg`));
    return call(`/meetings/${encodeURIComponent(code)}/documents`, { method: "POST", form });
  },
};

export const isPowerPoint = (f) => /\.pptx$/i.test(f?.name || "");

// A PowerPoint (.pptx) -> one sharp JPEG per slide, drawn in this browser. Simple slides (text, pictures, shapes,
// tables) come out well; animations and some special fonts or effects are not reproduced exactly.
export async function powerPointToSlides(file, onProgress) {
  const [{ init }, { toJpeg }] = await Promise.all([import("pptx-preview"), import("html-to-image")]);
  const W = 1600;
  const H = 900;
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-30000px;top:0;width:${W}px;pointer-events:none;font-family:Calibri,Carlito,"Segoe UI",Arial,Helvetica,sans-serif`;
  document.body.appendChild(host);
  try {
    const previewer = init(host, { width: W, height: H, mode: "list" });
    await previewer.preview(await file.arrayBuffer());
    await new Promise((r) => setTimeout(r, 400)); // pictures inside the slides finish loading
    const slides = Array.from(host.querySelectorAll(".pptx-preview-slide-wrapper"));
    if (!slides.length) throw new Error("This PowerPoint has no slides Varsitor can show. Save it as PDF in PowerPoint and share the PDF.");
    const out = [];
    for (let i = 0; i < slides.length; i++) {
      onProgress?.(i + 1, slides.length);
      const url = await toJpeg(slides[i], { quality: 0.9, pixelRatio: 1, backgroundColor: "#ffffff", cacheBust: true });
      const blob = await (await fetch(url)).blob();
      out.push(new File([blob], `slide-${String(i + 1).padStart(3, "0")}.jpg`, { type: "image/jpeg" }));
    }
    return out;
  } finally {
    host.remove();
  }
}
