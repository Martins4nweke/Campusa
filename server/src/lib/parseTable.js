// Shared tabular-file parser: turns an uploaded CSV or Excel (.xlsx)
// file into the same array of { header: value } row objects either
// way, so every upload point (question CSV import, course roster
// import) only has to handle one shape regardless of which format the
// person actually sent. See DECISIONS.md "CSV/Excel everywhere".

import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";

export class UnsupportedFileTypeError extends Error {
  constructor(filename) {
    super(`Unsupported file type for "${filename}" — upload a .csv or .xlsx file.`);
    this.status = 400;
  }
}

// `buffer` is the raw uploaded file (multer memoryStorage), `filename`
// is its original name (used only to sniff the extension — content
// sniffing would be more robust but this matches what every other
// upload UI does and keeps the error message honest about what was
// actually sent).
export function parseTableFile(buffer, filename) {
  const ext = (filename || "").toLowerCase().split(".").pop();
  if (ext === "csv") {
    return parse(buffer.toString("utf-8"), { columns: true, skip_empty_lines: true, trim: true });
  }
  if (ext === "xlsx" || ext === "xls") {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    // First sheet only, deliberately — a multi-sheet upload for a
    // single-table import is almost always a mistake (e.g. a leftover
    // "Instructions" sheet), not a request to merge sheets.
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
  }
  throw new UnsupportedFileTypeError(filename);
}
