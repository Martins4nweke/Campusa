// Lecture notes kept as uploaded (2026-11-17). Before, an uploaded Word / PDF / PowerPoint file was only turned into
// plain text (for the AI quiz) and students downloaded that text as a .txt, losing headings, tables and pictures.
// Now the original file is kept too and students download exactly what the lecturer uploaded; the text is still
// kept on the lecture for the quiz.
import { pool } from "../db/pool.js";

let ready = null;
export function ensureNoteFilesSchema() {
  if (!ready) {
    ready = pool
      .query(`
        CREATE TABLE IF NOT EXISTS lecture_note_files (
          id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lecture_id   UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
          storage_key  TEXT NOT NULL,
          file_name    TEXT NOT NULL,
          mime_type    TEXT,
          size_bytes   INTEGER,
          uploaded_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
          created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS lecture_note_files_lecture_idx ON lecture_note_files (lecture_id, created_at);
      `)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

export const MIME_BY_EXT = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};
export const safeName = (n) => String(n || "notes").replace(/[\r\n"\\/]+/g, " ").trim().slice(0, 150) || "notes";

export async function listNoteFiles(lectureId) {
  await ensureNoteFilesSchema();
  const r = await pool.query(
    "SELECT id, file_name, mime_type, size_bytes, created_at FROM lecture_note_files WHERE lecture_id = $1 ORDER BY created_at",
    [lectureId]
  );
  return r.rows.map((x) => ({ id: x.id, name: x.file_name, type: x.mime_type, size: x.size_bytes, at: x.created_at }));
}

// Send a kept file: inline for PDFs (they open in the browser), as a download for the rest.
export async function sendNoteFile(res, bucket, row, { inline = false } = {}) {
  const buf = await bucket.downloadObject(row.storage_key);
  const ext = (row.file_name.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase();
  const type = row.mime_type || MIME_BY_EXT[ext] || "application/octet-stream";
  const isPdf = ext === ".pdf";
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `${inline && isPdf ? "inline" : "attachment"}; filename="${safeName(row.file_name)}"; filename*=UTF-8''${encodeURIComponent(row.file_name)}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(buf);
}
