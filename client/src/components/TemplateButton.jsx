import { useState } from "react";

// A small, gold "Download template" button (the gold of the Varsitor logo). Give it either `csv`
// text to save as `filename`, or an async `onDownload` that does its own saving.
export function saveCsv(filename, text) {
  const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const TEMPLATES = {
  hodResults: {
    filename: "results-bulk-upload-template.csv",
    csv: "course_code,matric_number,ca_score,main_score\nPHT 821,DUFUHS/PG/MSC/25/0001,25,50\n",
  },
  essay: {
    filename: "essay-questions-template.csv",
    csv:
      'type,prompt,points,rubric\n' +
      'essay,"Answer any two questions in section A and any four questions in section B. Answers must demonstrate application, critical reasoning and integration of principles. [Section A, Question 1 - 10 marks] Write your short essay question here.",10,"Award credit for: (1) First marking point [3]; (2) Second marking point [4]; (3) Third marking point [3]. Total: 10 marks."\n' +
      'essay,"[Section A, Question 2 - 10 marks] Write your short essay question here.",10,"Award credit for: (1) First marking point [5]; (2) Second marking point [5]. Total: 10 marks."\n' +
      'essay,"[Section B, Question 1 - 20 marks] Write your long essay question here.",20,"Award credit for: (1) First marking point [4]; (2) Second marking point [4]; (3) Third marking point [4]; (4) Fourth marking point [4]; (5) Fifth marking point [4]. Total: 20 marks."\n',
  },
  mcq: {
    filename: "mcq-questions-template.csv",
    csv:
      "type,prompt,points,rubric,option_1,option_1_correct,option_2,option_2_correct,option_3,option_3_correct,option_4,option_4_correct\n" +
      'mcq,"Write your question here?",1,,First option,true,Second option,false,Third option,false,Fourth option,false\n',
  },
  roster: {
    filename: "course-roster-template.csv",
    csv: "matric_number,full_name,email,extra_minutes\nDUFUHS/PG/MSC/25/0001,Surname Firstname,student@example.com,0\n",
  },
  admission: {
    filename: "admission-batch-template.csv",
    csv: "full_name,email,phone,level\nSurname Firstname,applicant@example.com,08012345678,100\n",
  },
};

export default function TemplateButton({ label = "Download template", template, filename, csv, onDownload }) {
  const [err, setErr] = useState(null);
  async function go() {
    setErr(null);
    try {
      if (onDownload) await onDownload();
      else saveCsv(filename || TEMPLATES[template].filename, csv || TEMPLATES[template].csv);
    } catch (e) {
      setErr(e?.message || "Download failed.");
    }
  }
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <button
        type="button"
        onClick={go}
        title="Download a ready-to-fill CSV with the right columns"
        style={{
          background: "var(--signal)",
          color: "var(--ink)",
          border: "1px solid var(--signal)",
          borderRadius: 6,
          padding: "3px 9px",
          fontSize: 12,
          fontWeight: 700,
          lineHeight: 1.4,
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        &#11015; {label}
      </button>
      {err && <span style={{ color: "var(--flag)", fontSize: 12 }}>{err}</span>}
    </span>
  );
}