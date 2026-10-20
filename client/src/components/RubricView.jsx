// Shows an essay rubric one marking point per line when it is written as
// "Award credit for: (1) ... [3]; (2) ... [2]; Total: 10 marks." Any other
// rubric text is shown exactly as before, as a single paragraph.
export default function RubricView({ text }) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const parts = raw.split(/\s+(?=\(\d+\)\s)/);
  if (parts.length < 3) return <p className="dash-sub">Rubric: {raw}</p>;
  const startsWithPoint = /^\(\d+\)\s/.test(parts[0]);
  const head = startsWithPoint ? "" : parts[0];
  const items = startsWithPoint ? parts.slice() : parts.slice(1);
  let total = "";
  const last = items[items.length - 1];
  const m = last.match(/^(.*?)\s*(Total:.*)$/);
  if (m) {
    items[items.length - 1] = m[1];
    total = m[2];
  }
  return (
    <div className="dash-sub" style={{ marginTop: 6 }}>
      <div><strong>Rubric:</strong> {head}</div>
      {items.map((it, i) => (
        <div key={i} style={{ paddingLeft: 14, marginTop: 2 }}>{it}</div>
      ))}
      {total && <div style={{ marginTop: 4 }}><strong>{total}</strong></div>}
    </div>
  );
}