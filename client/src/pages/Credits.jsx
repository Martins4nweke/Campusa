import SOURCES from "../medvr/dissection/SOURCES.csv?raw";

// Credits and licences (Ossevia Dissection, stage D0): built from the source log, so every model, text and image the
// dissection uses is listed with its licence. Linked from the Study menu and the Varsitor lab.

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export default function Credits() {
  const [head, ...rows] = parseCsv(SOURCES);
  const col = (r, name) => r[head.indexOf(name)] || "";
  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "32px 18px", lineHeight: 1.55 }}>
      <h1 style={{ marginTop: 0 }}>Credits and licences</h1>
      <p>
        3D anatomy models adapted from <a href="https://github.com/Z-Anatomy/Models-of-human-anatomy" target="_blank" rel="noreferrer">Z-Anatomy</a>{" "}
        (CC BY-SA 4.0), based on BodyParts3D (CC BY-SA 2.1 Japan). Changed models are licensed CC BY-SA 4.0, credited "Adapted by DivineTech".
        If you reuse them, please tell us at <a href="mailto:info@divinetech.africa">info@divinetech.africa</a> (a request, not a condition).
      </p>
      <p>The Ossevia app, the dissection steps, clinical notes and questions are original Ossevia content by DivineTech, all rights reserved.</p>
      <p>Each other item is listed below with its creator and licence.</p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13.5 }}>
          <thead>
            <tr>
              {["Item", "Kind", "Source", "Licence", "Creator", "Changed by us", "Used in"].map((h) => (
                <th key={h} style={{ textAlign: "left", borderBottom: "2px solid var(--border, #ccc)", padding: "6px 8px" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={td}>{col(r, "item")}</td>
                <td style={td}>{col(r, "kind")}</td>
                <td style={td}>{col(r, "url") ? <a href={col(r, "url")} target="_blank" rel="noreferrer">{col(r, "source")}</a> : col(r, "source")}</td>
                <td style={td}>{col(r, "licence")}</td>
                <td style={td}>{col(r, "author_or_creator")}</td>
                <td style={td}>{col(r, "changed_by_us")}</td>
                <td style={td}>{col(r, "used_in")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const td = { borderBottom: "1px solid var(--border, #e3e3e3)", padding: "6px 8px", verticalAlign: "top" };
