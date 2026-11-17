// Red pointer on shared documents (2026-11-17): where the presenter points is described by the PAGE under the mouse,
// not by the screen, so it lands on the same word on a laptop, a phone or a zoomed-in view.
//   PDF page / picture page: { p: page number, x, y }  (x, y = 0..1 across that page)
//   Word / text note:        { b: paragraph index, x, y } (x across the note's width, y within that paragraph)
const r3 = (n) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
const inside = (b, x, y) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;

export function locate(root, cx, cy) {
  if (!root) return null;
  for (const el of root.querySelectorAll("[data-ptr-page]")) {
    const b = el.getBoundingClientRect();
    if (b.width && inside(b, cx, cy)) return { p: Number(el.dataset.ptrPage), x: r3((cx - b.left) / b.width), y: r3((cy - b.top) / b.height) };
  }
  const doc = root.querySelector(".medvr-doc");
  if (doc) {
    const d = doc.getBoundingClientRect();
    if (cx < d.left - 20 || cx > d.right + 20) return null;
    const kids = Array.from(doc.children);
    for (let i = 0; i < kids.length; i++) {
      const b = kids[i].getBoundingClientRect();
      if (b.height && cy >= b.top && cy <= b.bottom) return { b: i, x: r3((cx - d.left) / d.width), y: r3((cy - b.top) / b.height) };
    }
  }
  return null;
}

// Where to draw a spot inside root (pixels from root's top-left), or null when that place is not on screen.
export function place(root, s) {
  if (!root || !s) return null;
  const R = root.getBoundingClientRect();
  let x;
  let y;
  if (s.p) {
    const el = root.querySelector(`[data-ptr-page="${Number(s.p)}"]`);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    x = b.left + s.x * b.width;
    y = b.top + s.y * b.height;
  } else if (s.b != null) {
    const doc = root.querySelector(".medvr-doc");
    const kid = doc?.children[Number(s.b)];
    if (!kid) return null;
    const d = doc.getBoundingClientRect();
    const b = kid.getBoundingClientRect();
    x = d.left + s.x * d.width;
    y = b.top + s.y * b.height;
  } else return null;
  if (!inside(R, x, y)) return null;
  return { left: x - R.left, top: y - R.top };
}

// A spot from a data message, checked.
export function cleanSpot(m) {
  if (!m || typeof m !== "object") return null;
  const x = Number(m.x);
  const y = Number(m.y);
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  if (Number.isInteger(m.p) && m.p > 0 && m.p < 5000) return { p: m.p, x, y };
  if (Number.isInteger(m.b) && m.b >= 0 && m.b < 100000) return { b: m.b, x, y };
  return null;
}

// The element that scrolls the document (PDF pages or a note), for the arrow keys.
export function scroller(root) {
  if (!root) return null;
  for (const el of root.querySelectorAll("div")) {
    const st = getComputedStyle(el);
    if ((st.overflowY === "auto" || st.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 4) return el;
  }
  return null;
}
