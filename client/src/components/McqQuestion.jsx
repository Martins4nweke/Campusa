import { useState } from "react";
import { api } from "../lib/api.js";
import { enqueue } from "../lib/offlineQueue.js";

export default function McqQuestion({ sessionId, question, locked, onSaved }) {
  const [selected, setSelected] = useState(question.answer?.selected_option_id || null);
  const [saving, setSaving] = useState(false);
  const [queued, setQueued] = useState(false);

  async function choose(optionId) {
    if (locked) return;
    setSelected(optionId);
    setSaving(true);
    setQueued(false);
    try {
      const { answer } = await api.saveMcq(sessionId, question.id, optionId);
      onSaved?.(answer);
    } catch {
      enqueue(sessionId, "mcq", [sessionId, question.id, optionId]);
      setQueued(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mcq-block">
      {question.options.map((opt) => (
        <label
          key={opt.id}
          className={`mcq-option ${selected === opt.id ? "selected" : ""}`}
        >
          <input
            type="radio"
            name={question.id}
            checked={selected === opt.id}
            onChange={() => choose(opt.id)}
            disabled={locked}
          />
          {opt.label}
        </label>
      ))}
      {saving && <span className="save-state editing">Saving…</span>}
      {queued && <span className="save-state queued">Offline — will save once reconnected</span>}
    </div>
  );
}
