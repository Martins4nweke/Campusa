// Msiri (2026-11-23): the sealed-envelope kit for sites without internet (sequentially numbered, opaque, sealed
// envelopes, "SNOSE"): labels for the outside, allocation cards for the inside, and the envelope log.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { safe } from "../thesis/pdf.js";

const A4 = [595.28, 841.89];
const M = 36;
const INK = rgb(0.1, 0.1, 0.1);
const GREY = rgb(0.4, 0.4, 0.4);

function wrap(text, font, size, width) {
  const out = [];
  let line = "";
  for (const w of safe(text).split(/\s+/)) {
    const t = line ? line + " " + w : w;
    if (font.widthOfTextAtSize(t, size) > width && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

// part: labels | cards | log.  items: [{ envelope, stratumLabel, armName, kit }]
export async function envelopesPdf({ trial, items, part }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const title = safe(trial.short_name || trial.title);
  doc.setTitle(`${title} - ${part === "cards" ? "allocation cards" : part === "log" ? "envelope log" : "envelope labels"}`);
  const text = (pg, t, x, y, size = 9, f = font, color = INK) => pg.drawText(safe(t), { x, y, size, font: f, color });

  if (part === "log") {
    const cols = [["Envelope", 70], ["Stratum", 120], ["Participant ID", 90], ["Date and time opened", 105], ["Opened by", 75], ["Signature", 63]];
    let pg, y;
    const head = () => {
      pg = doc.addPage(A4);
      y = A4[1] - M;
      text(pg, `${title} - Envelope log`, M, y - 12, 13, bold);
      const sub = wrap("Open envelopes in number order, only after eligibility and consent are confirmed. Write the participant ID, date, time and your signature on the envelope before opening it.", font, 7.5, A4[0] - 2 * M);
      sub.forEach((l, j) => text(pg, l, M, y - 28 - j * 9, 7.5, font, GREY));
      y -= 40 + sub.length * 9;
      let x = M;
      for (const [c, w] of cols) {
        text(pg, c, x + 3, y - 11, 8, bold);
        x += w;
      }
      pg.drawLine({ start: { x: M, y: y - 16 }, end: { x: A4[0] - M, y: y - 16 }, thickness: 0.8, color: INK });
      y -= 16;
    };
    head();
    for (const it of items) {
      if (y < M + 26) head();
      let x = M;
      [it.envelope, it.stratumLabel].forEach((v, k) => text(pg, v, x + 3 + (k ? cols[0][1] : 0), y - 13, 8));
      x = M;
      for (const [, w] of cols) {
        pg.drawRectangle({ x, y: y - 20, width: w, height: 20, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.4 });
        x += w;
      }
      y -= 20;
    }
  } else {
    // 2 x 4 boxes per page.
    const cw = (A4[0] - 2 * M - 12) / 2, ch = (A4[1] - 2 * M - 36) / 4;
    items.forEach((it, i) => {
      if (i % 8 === 0) doc.addPage(A4);
      const pg = doc.getPages()[doc.getPageCount() - 1];
      const k = i % 8, x = M + (k % 2) * (cw + 12), y = A4[1] - M - Math.floor(k / 2) * (ch + 12);
      pg.drawRectangle({ x, y: y - ch, width: cw, height: ch, borderColor: rgb(0.55, 0.55, 0.55), borderWidth: 0.8, borderDashArray: part === "labels" ? undefined : [4, 3] });
      text(pg, title, x + 12, y - 22, 10, bold);
      if (trial.registry_id) text(pg, trial.registry_id, x + 12, y - 35, 8, font, GREY);
      text(pg, "Envelope", x + 12, y - 62, 9, font, GREY);
      text(pg, it.envelope, x + 12, y - 88, 24, bold);
      if (it.stratumLabel && it.stratumLabel !== "All participants") text(pg, `Stratum: ${it.stratumLabel}`, x + 12, y - 106, 9);
      if (part === "labels") {
        const lines = wrap("Open only after eligibility and written consent are confirmed, and only in number order. Before opening, write on this envelope:", font, 7.5, cw - 24);
        lines.forEach((l, j) => text(pg, l, x + 12, y - 122 - j * 9, 7.5, font, GREY));
        const yy = y - 128 - lines.length * 9;
        ["Participant ID", "Date and time", "Name and signature"].forEach((f, j) => {
          text(pg, f, x + 12, yy - j * 15, 8);
          pg.drawLine({ start: { x: x + 100, y: yy - j * 15 - 2 }, end: { x: x + cw - 12, y: yy - j * 15 - 2 }, thickness: 0.5, color: GREY });
        });
      } else {
        text(pg, "Allocation", x + 12, y - 128, 9, font, GREY);
        const a = it.kit ? `Kit ${it.kit}` : it.armName;
        wrap(a, bold, 18, cw - 24).forEach((l, j) => text(pg, l, x + 12, y - 152 - j * 22, 18, bold));
        wrap("Place this card in the envelope with the same number, wrapped in foil or carbon paper so it can't be read against the light.", font, 6.5, cw - 24).forEach((l, j, a) => text(pg, l, x + 12, y - ch + 10 + (a.length - 1 - j) * 8, 6.5, font, GREY));
      }
    });
  }
  doc.getPages().forEach((p, k) => p.drawText(safe(`${title} · Msiri version 1.0 (Varsitor) · ${part === "cards" ? "CONFIDENTIAL - for the person who fills the envelopes" : part === "log" ? "Envelope log" : "Envelope labels"} · Page ${k + 1} of ${doc.getPageCount()}`), { x: M, y: 16, size: 7, font, color: GREY }));
  return Buffer.from(await doc.save());
}
