// Level of study and, for professional programmes (DPT, MBBS...), the professional exam block the student is in.
// Used when a student signs up and when they correct it in their portal.
export const LEVELS = [100, 200, 300, 400, 500, 600, 700];
export const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];
// The exam numbers a programme has (set by the HOD), e.g. { first: 2, last: 5 } for a medical school. No range = none.
export const stagesOf = (range) => {
  const a = Number(range?.first), b = Number(range?.last);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) return [];
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
};

export default function StandingFields({ level, stage, onLevel, onStage, idPrefix = "st", streams = [], streamId = "", onStream, range = null, programmes = [], programmeId = "", onProgramme }) {
  const stages = stagesOf(range);
  function pick(id) {
    onStream?.(id);
    const s = streams.find((x) => x.id === id);
    if (s) {
      onLevel(String(s.level));
      onStage(s.professionalStage ? String(s.professionalStage) : "");
    }
  }
  return (
    <>
      {programmes.length > 0 && onProgramme && (
        <div className="field">
          <label htmlFor={`${idPrefix}-programme`}>Your programme</label>
          <select id={`${idPrefix}-programme`} value={programmeId} onChange={(e) => onProgramme(e.target.value)}>
            <option value="">Choose your programme</option>
            {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      {streams.length > 0 && (
        <div className="field">
          <label htmlFor={`${idPrefix}-stream`}>Your stream (batch)</label>
          <select id={`${idPrefix}-stream`} value={streamId} onChange={(e) => pick(e.target.value)}>
            <option value="">No stream</option>
            {streams.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.level} level{s.professionalStage ? `, ${ORD[s.professionalStage]} professional exam` : ""}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${idPrefix}-level`}>Level of study</label>
        <select id={`${idPrefix}-level`} value={level} onChange={(e) => onLevel(e.target.value)} required>
          <option value="">Choose your level</option>
          {LEVELS.map((l) => <option key={l} value={l}>{l} level</option>)}
        </select>
      </div>
      {stages.length > 0 && (
        <div className="field">
          <label htmlFor={`${idPrefix}-stage`}>Professional exam you are preparing for <span style={{ opacity: 0.7 }}>(optional)</span></label>
          <select id={`${idPrefix}-stage`} value={stage} onChange={(e) => onStage(e.target.value)}>
            <option value="">Not applicable</option>
            {stages.map((s) => <option key={s} value={s}>{ORD[s]} {range?.examName || "professional exam"}</option>)}
          </select>
          <small style={{ opacity: 0.7 }}>Choose the number your school uses.</small>
        </div>
      )}
    </>
  );
}