// The draggable divider between the left pane (note, slides or whiteboard) and the right pane (3D lab or
// whiteboard). Lecturer only; students follow the width over the same channels as the rest of the view.
// split = per cent of the width the left pane takes. Also moves with the arrow keys; double-tap resets to half.
export const SPLIT_MIN = 30;
export const SPLIT_MAX = 78;
export const clampSplit = (v) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(Number(v) || 50)));

export default function SplitHandle({ split, onChange, top = 8, bottom = 76 }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to change how wide the left side is"
      aria-valuemin={SPLIT_MIN}
      aria-valuemax={SPLIT_MAX}
      aria-valuenow={split}
      tabIndex={0}
      title="Drag to make the left side wider or narrower (double-tap to reset)"
      style={{ position: "absolute", top, bottom, left: `calc(${split}% - 7px)`, width: 14, zIndex: 17, cursor: "col-resize", touchAction: "none", display: "flex", alignItems: "center", justifyContent: "center" }}
      onDoubleClick={() => onChange(50, true)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onChange(split - 3, true);
        else if (e.key === "ArrowRight") onChange(split + 3, true);
        else return;
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        const box = e.currentTarget.offsetParent?.getBoundingClientRect();
        if (!box) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const move = (ev) => onChange(((ev.clientX - box.left) / box.width) * 100, false);
        const up = (ev) => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          onChange(((ev.clientX - box.left) / box.width) * 100, true);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        e.preventDefault();
      }}
    >
      <span style={{ width: 5, height: 56, borderRadius: 3, background: "var(--verify, #2a8f6a)", boxShadow: "0 0 0 2px rgba(255,255,255,0.8)" }} />
    </div>
  );
}
