import { useMemo } from "react";

// Bloom's taxonomy helpers and the three small widgets built on them:
//   <BloomMixEditor>  percent boxes + presets, used in the Exam Builder
//                     generator panel and in the course default setting
//   <BloomChart>      which levels an exam's questions actually cover
//   <BloomBadge>      a question's level, as a small tag
export const BLOOM_LEVELS = [
  { key: "remember", label: "Remember", hint: "Recall facts, terms and definitions" },
  { key: "understand", label: "Understand", hint: "Explain ideas in own words" },
  { key: "apply", label: "Apply", hint: "Use a concept in a new situation" },
  { key: "analyse", label: "Analyse", hint: "Compare, find causes and relationships" },
  { key: "evaluate", label: "Evaluate", hint: "Judge and justify using criteria" },
  { key: "create", label: "Create", hint: "Combine ideas into something new" },
];

export const BLOOM_PRESETS = [
  { name: "Quiz (recall-heavy)", mix: { remember: 35, understand: 35, apply: 20, analyse: 10, evaluate: 0, create: 0 } },
  { name: "Balanced", mix: { remember: 15, understand: 25, apply: 30, analyse: 20, evaluate: 10, create: 0 } },
  { name: "Final exam (higher-order)", mix: { remember: 5, understand: 15, apply: 30, analyse: 25, evaluate: 25, create: 0 } },
];

export const EMPTY_MIX = { remember: 0, understand: 0, apply: 0, analyse: 0, evaluate: 0, create: 0 };
export const BALANCED_MIX = BLOOM_PRESETS[1].mix;

export function mixTotal(mix) {
  return BLOOM_LEVELS.reduce((s, l) => s + (Number(mix?.[l.key]) || 0), 0);
}

// Same largest-remainder rounding the server uses, so the preview matches.
export function countsFor(mix, count) {
  const rows = BLOOM_LEVELS.map((l) => {
    const exact = ((Number(mix?.[l.key]) || 0) / 100) * count;
    return { key: l.key, n: Math.floor(exact), rem: exact - Math.floor(exact), on: (Number(mix?.[l.key]) || 0) > 0 };
  });
  let left = count - rows.reduce((s, r) => s + r.n, 0);
  [...rows].sort((a, b) => b.rem - a.rem).forEach((r) => {
    if (left > 0 && r.on) { r.n += 1; left -= 1; }
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.n]));
}

export function BloomMixEditor({ mix, onChange, mcqCount }) {
  const total = mixTotal(mix);
  const counts = useMemo(() => (mcqCount > 0 && total === 100 ? countsFor(mix, mcqCount) : null), [mix, mcqCount, total]);
  return (
    <div className="bloom-editor">
      <div className="bloom-presets">
        <span className="mini-label-text">Start from:</span>
        {BLOOM_PRESETS.map((p) => (
          <button key={p.name} type="button" className="btn small" onClick={() => onChange({ ...p.mix })}>{p.name}</button>
        ))}
      </div>
      <div className="bloom-grid">
        {BLOOM_LEVELS.map((l) => (
          <label key={l.key} className="bloom-cell" title={l.hint}>
            <span>{l.label}</span>
            <span className="bloom-input">
              <input
                type="number" min="0" max="100" step="5"
                value={mix[l.key]}
                onChange={(e) => onChange({ ...mix, [l.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
              />%
            </span>
            {counts && <span className="bloom-count">{counts[l.key]} Q</span>}
          </label>
        ))}
      </div>
      <p className={`bloom-total ${total === 100 ? "ok" : "bad"}`}>
        Total: {total}% {total === 100 ? "✓" : `— adjust to make exactly 100% (${total < 100 ? 100 - total + "% to add" : total - 100 + "% too many"})`}
      </p>
    </div>
  );
}

export function BloomBadge({ level }) {
  const l = BLOOM_LEVELS.find((x) => x.key === level);
  if (!l) return null;
  return <span className={`bloom-badge bl-${l.key}`} title={l.hint}>{l.label}</span>;
}

export function BloomChart({ questions }) {
  const data = useMemo(() => {
    const counts = Object.fromEntries(BLOOM_LEVELS.map((l) => [l.key, 0]));
    let untagged = 0;
    (questions || []).forEach((q) => {
      const k = q.bloom_level || q.bloomLevel;
      if (k && counts[k] !== undefined) counts[k] += 1; else untagged += 1;
    });
    return { counts, untagged, total: (questions || []).length };
  }, [questions]);
  if (data.total === 0) return null;
  const max = Math.max(1, ...Object.values(data.counts), data.untagged);
  const tagged = data.total - data.untagged;
  return (
    <div className="bloom-chart">
      <span className="eyebrow">Bloom's taxonomy coverage</span>
      {BLOOM_LEVELS.map((l) => (
        <div key={l.key} className="bloom-bar-row" title={l.hint}>
          <span className="bloom-bar-label">{l.label}</span>
          <span className="bloom-bar-track"><span className={`bloom-bar bl-${l.key}`} style={{ width: `${(data.counts[l.key] / max) * 100}%` }} /></span>
          <span className="bloom-bar-num">{data.counts[l.key]}{tagged > 0 ? ` · ${Math.round((data.counts[l.key] / tagged) * 100)}%` : ""}</span>
        </div>
      ))}
      {data.untagged > 0 && (
        <div className="bloom-bar-row">
          <span className="bloom-bar-label">Not tagged</span>
          <span className="bloom-bar-track"><span className="bloom-bar bl-none" style={{ width: `${(data.untagged / max) * 100}%` }} /></span>
          <span className="bloom-bar-num">{data.untagged}</span>
        </div>
      )}
      <p className="dash-sub" style={{ marginTop: 6 }}>{data.total} question(s). Percentages are of the tagged questions.</p>
    </div>
  );
}
