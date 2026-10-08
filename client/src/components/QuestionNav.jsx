function isAnswered(q) {
  if (q.type === "mcq") return !!q.answer?.selected_option_id;
  const hasText = (q.answer?.typed_text || "").trim().length > 0;
  const hasPages = (q.pages || []).length > 0;
  return hasText || hasPages;
}

export default function QuestionNav({ questions, current, onSelect, startNumber = 1 }) {
  return (
    <div className="question-nav">
      <h4>Progress</h4>
      <div className="nav-grid">
        {questions.map((q, i) => (
          <button
            key={q.id}
            type="button"
            className={[
              isAnswered(q) ? "done" : "",
              i === current ? "now" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => onSelect(i)}
            title={`Question ${startNumber + i} — ${q.type === "mcq" ? "MCQ" : "Essay"}`}
          >
            {startNumber + i}
          </button>
        ))}
      </div>
      <div className="nav-legend">
        <span><i className="dot done" /> Answered</span>
        <span><i className="dot" /> Not yet</span>
      </div>
    </div>
  );
}
