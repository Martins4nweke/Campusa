// Level of study and, for professional programmes (DPT, MBBS...), the professional exam block the student is in.
// Used when a student signs up and when they correct it in their portal.
export const LEVELS = [100, 200, 300, 400, 500, 600, 700];
export const STAGES = [1, 2, 3, 4, 5, 6];
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th"];

export default function StandingFields({ level, stage, onLevel, onStage, idPrefix = "st", streams = [], streamId = "", onStream }) {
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
      <div className="field">
        <label htmlFor={`${idPrefix}-stage`}>Professional exam you are preparing for <span style={{ opacity: 0.7 }}>(optional)</span></label>
        <select id={`${idPrefix}-stage`} value={stage} onChange={(e) => onStage(e.target.value)}>
          <option value="">Not applicable</option>
          {STAGES.map((s) => <option key={s} value={s}>{ORD[s]} professional exam (e.g. {ORD[s]} DPT, {ORD[s]} MBBS)</option>)}
        </select>
      </div>
    </>
  );
}