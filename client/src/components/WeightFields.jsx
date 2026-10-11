// Quiz % + assignment % inputs, with the exam % worked out from them.
// Only the exam is compulsory: its weight is whatever is left and must stay above 0.
// Set quiz and assignment to 0 and the exam counts for 100%.
export function weightsError(quiz, assignment) {
  const q = Number(quiz);
  const a = Number(assignment);
  if (![q, a].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) return "Quiz and assignment weights must be numbers from 0 to 100.";
  if (q + a >= 100) return "The exam is compulsory, so quiz + assignment must be less than 100.";
  return null;
}

export default function WeightFields({ quiz, assignment, onChange, disabled }) {
  const q = Number(quiz) || 0;
  const a = Number(assignment) || 0;
  const exam = 100 - q - a;
  const err = weightsError(quiz, assignment);
  const box = { width: 74 };
  return (
    <div className="weight-fields" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <label className="dash-sub" style={{ margin: 0 }}>
          Assignments %{" "}
          <input type="number" min="0" max="99" step="any" style={box} value={assignment} disabled={disabled}
            onChange={(e) => onChange({ quiz, assignment: e.target.value })} />
        </label>
        <label className="dash-sub" style={{ margin: 0 }}>
          Quizzes %{" "}
          <input type="number" min="0" max="99" step="any" style={box} value={quiz} disabled={disabled}
            onChange={(e) => onChange({ quiz: e.target.value, assignment })} />
        </label>
        <span className="dash-sub" style={{ margin: 0 }}>
          Exam % <strong>{err ? "—" : exam}</strong>
        </span>
      </div>
      <span className="dash-sub" style={{ margin: 0, color: err ? "var(--flag)" : undefined }}>
        {err || (exam === 100 ? "Exam only: the grade goes straight to results with no quiz or assignment." : "Exam is compulsory and gets the rest. Set quizzes or assignments to 0 to leave them out.")}
      </span>
    </div>
  );
}
