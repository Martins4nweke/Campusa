const LABEL = {
  clean: "Session verified",
  watch: "Under review",
  flagged: "Flagged for review",
};

export default function IntegrityBadge({ status }) {
  const s = status || "clean";
  return (
    <div className={`integrity-badge integrity-${s}`}>
      <span className="integrity-dot" />
      {LABEL[s]}
    </div>
  );
}
