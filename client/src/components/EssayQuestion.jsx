import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { enqueue } from "../lib/offlineQueue.js";
import PhotoCapture from "./PhotoCapture.jsx";

export default function EssayQuestion({ sessionId, question, locked, onSaved, typedOnly = false }) {
  const [pickedMode, setMode] = useState(question.answer?.mode === "photo" ? "photo" : "typed");
  // Standard mode: essays are typed. Pen-and-paper uploads belong to Scratch mode.
  const mode = typedOnly ? "typed" : pickedMode;
  const [text, setText] = useState(question.answer?.typed_text || "");
  const [pages, setPages] = useState(question.pages || []);
  const [saveState, setSaveState] = useState(question.answer?.last_saved_at ? "saved" : "idle");
  const debounceRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(debounceRef.current);
  }, []);

  function onTextChange(value) {
    setText(value);
    setSaveState("editing");
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const { answer } = await api.saveTyped(sessionId, question.id, value);
        setSaveState("saved");
        onSaved?.(answer);
      } catch {
        // Connection likely dropped — queue it rather than lose the
        // keystrokes. A later successful save for this same question
        // overwrites it anyway, so queuing an intermediate draft is safe.
        enqueue(sessionId, "typed", [sessionId, question.id, value]);
        setSaveState("queued");
      }
    }, 1200);
  }

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="essay-block">
      {!typedOnly && (
      <div className="mode-toggle" role="tablist">
        <button
          type="button"
          className={mode === "typed" ? "active" : ""}
          onClick={() => setMode("typed")}
          disabled={locked}
        >
          Type answer
        </button>
        <button
          type="button"
          className={mode === "photo" ? "active" : ""}
          onClick={() => setMode("photo")}
          disabled={locked}
        >
          Write on paper &amp; upload
        </button>
      </div>
      )}

      {mode === "typed" ? (
        <div>
          <textarea
            className="essay-textarea"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="Type your answer here — it autosaves as you write."
            disabled={locked}
            rows={10}
          />
          <div className="essay-meta">
            <span>{wordCount} words</span>
            <span className={`save-state ${saveState}`}>
              {saveState === "editing" && "Saving…"}
              {saveState === "saved" && "Saved"}
              {saveState === "queued" && "Offline — will save once reconnected"}
              {saveState === "idle" && "Not started"}
            </span>
          </div>
        </div>
      ) : (
        <PhotoCapture
          sessionId={sessionId}
          questionId={question.id}
          pages={pages}
          onPagesChange={setPages}
        />
      )}

      {!locked && !typedOnly && (
        <p className="essay-hint">
          You can switch between typing and photo upload any time before you submit — whatever
          is saved in either mode is what gets graded.
        </p>
      )}
    </div>
  );
}
