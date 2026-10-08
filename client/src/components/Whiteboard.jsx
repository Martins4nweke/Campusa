import { useEffect, useRef, useState } from "react";

// A black-pen (+ eraser) canvas, drawn over the lecturer's video tile
// whenever they toggle "Whiteboard" during a LIVE lecture (see
// DECISIONS.md "Live lecture recording + whiteboard" — this component
// is never mounted on a 'recorded' lecture or outside an actual live
// broadcast, so "usable only during a live lecture" is enforced simply
// by where LectureLive.jsx chooses to render it, not by anything in
// here). The canvas this draws on is the SAME canvas the compositor in
// classroomRtc.js reads from each frame (via setWhiteboardSource) — so
// what the lecturer draws here is exactly what viewers see and what the
// recording captures, with no extra copying step. That compositor reads
// this canvas's *current* width/height on every frame and letterboxes
// it in, so this component is free to resize its own backing store
// however it likes without anything elsewhere needing to change.
//
// `onReady(canvasEl)` fires once, with the raw <canvas> element, so the
// parent can hand it straight to presenterRef.current.setWhiteboardSource.
//
// ---- Everything below is one connected design, evolved over several
// rounds of feedback (see DECISIONS.md's "Whiteboard: ..." entries for
// the blow-by-blow) — this comment describes where it ended up.
//
// INFINITE VERTICAL BOARD (see DECISIONS.md "Whiteboard: unending
// (infinite scroll) board"). The visible canvas is a WINDOW onto a
// vertically unbounded drawing surface, not the whole surface. Every
// point (in a stroke, live or stored) is kept in "board units," where
// one unit is defined as one canvas-WIDTH (not height) — that choice is
// what makes a pen stroke's shape/thickness stay visually consistent
// regardless of how tall the current viewport happens to be, and
// regardless of vertical scroll position. A separate `scrollRef` (also
// in board units, unbounded — can go negative, keeps growing either
// direction, never clamped) says which vertical slice is currently
// visible; drawing/erasing/redrawing all subtract `scrollRef.current`
// before turning a board coordinate into an actual on-canvas pixel.
// Scrolling is wheel/trackpad (desktop) or the ↑/↓ buttons in the
// toolbar (works from any device, including touch-only) — both just
// change `scrollRef` and redraw; nothing about a stroke itself changes
// when you scroll past it. This is what "never gets full" means: there
// is no top or bottom edge to run out of, ever — you just haven't
// scrolled to see the blank part yet.
//
// STROKES ARE STORED, NOT JUST PAINTED. Every completed pen stroke is
// kept as its own list of points (in the board-unit coordinates above)
// in `strokesRef`. The canvas is just the rendering of that list for
// whatever's currently in view; `redrawAll()` clears it and replays
// every stroke, skipping anything the current scroll position doesn't
// show. This is what makes erasing and resizing both simple:
//   - ERASING A WHOLE STROKE BY TOUCHING IT: in "erase" mode, every
//     pointer sample is hit-tested (in board units, so scroll position
//     doesn't matter) against every stroke's points; the first stroke
//     with any point within the eraser's radius is dropped from the
//     list entirely and the canvas is redrawn without it — touching any
//     part of a letter removes that whole stroke, like lifting a real
//     pencil mark, not a white paintbrush that only clears exactly
//     where it passes. A letter drawn as more than one stroke (crossing
//     a "t") erases stroke by stroke, not as one grouped "letter" —
//     there's no handwriting recognition here, just "what did the pen
//     touch."
//   - RESIZING WITHOUT LOSING THE DRAWING: resizing a <canvas> element
//     clears it outright (a browser fact, not something this code
//     controls) — replaying stored board-unit points after a resize
//     reproduces the exact same drawing, correctly scaled, with no
//     separate "remember the old pixels" logic.
//
// DEVICE-INDEPENDENT BACKING RESOLUTION. A ResizeObserver keeps the
// canvas's actual backing store matched 1:1 to its real displayed size
// in device pixels (`getBoundingClientRect()` × `devicePixelRatio`) —
// without this, a small, controlled hand movement on a display where
// the tile renders smaller than some fixed internal resolution would
// get scaled UP into a much bigger movement in canvas-pixel space,
// which is what "letters occupy too much space" and "not controlled"
// turned out to actually be about. Line width is likewise set relative
// to device pixels (~2 CSS pixels) rather than a fixed number that read
// as thick on some screens and thin on others.
//
// EVERY INPUT DEVICE, THE SAME CODE PATH. Pointer Events (not separate
// mouse/touch handlers) unify a mouse, a trackpad, a touchscreen finger,
// and a stylus into one event model — no touch-specific or
// mouse-specific branch anywhere below.
//
// SMOOTHING: each raw sample is blended toward a running smoothed point
// before being curved through a rolling 3-point quadratic — see the
// SMOOTHING_MIN/SMOOTHING_MAX constants. The blend factor itself scales
// with how fast the pointer is moving, so a quick stroke lags the
// actual pen position less than a slow one does.
export default function Whiteboard({ onReady }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);

  const [mode, setMode] = useState("pen"); // "pen" | "erase"
  // Pen colour (black/red/green/blue). Tapping "Pen" opens a small colour
  // row; picking a colour closes it straight away and the board is ready
  // to write. Each stroke remembers its own colour, so redraws (resize,
  // scroll, erase) keep red/green/blue strokes the colour they were drawn in.
  const [penColor, setPenColor] = useState("#000000");
  const penColorRef = useRef("#000000");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const drawingRef = useRef(false);
  const currentStrokeRef = useRef(null); // { points: [{x,y} board-units...] } — the in-progress pen stroke
  const strokesRef = useRef([]); // completed strokes: [{ points: [{x,y} board-units...] }]
  const liveBufferRef = useRef([]); // last few DENORMALIZED (canvas-pixel) points, for the live quadratic-curve renderer
  const smoothedRef = useRef(null); // last smoothed point, in BOARD-UNIT coordinates
  // How far down the infinite board the current viewport starts, in
  // board units (1 unit = 1 canvas width) — see file comment. Never
  // clamped in either direction; that's what makes the board "unending."
  const scrollRef = useRef(0);

  // How strongly each new raw sample pulls the smoothed pen position
  // toward it — lower = smoother/heavier pen with slightly more lag,
  // higher = snappier but closer to raw input. VELOCITY-ADAPTIVE (see
  // DECISIONS.md "Whiteboard: faster pen for quick handwriting") rather
  // than one fixed value: a slow, careful stroke stays at
  // SMOOTHING_MIN (de-jitters a shaky slow line the same as before),
  // but a fast stroke ramps toward SMOOTHING_MAX — less lag behind the
  // actual pointer position, which is what was cutting the corners off
  // quick shorthand-style writing and making it blur together. Ramp is
  // by distance between consecutive raw samples (a fast pointer covers
  // more board-units per sample than a slow one), not by wall-clock
  // time, so it doesn't depend on the device's own sampling rate.
  const SMOOTHING_MIN = 0.35;
  const SMOOTHING_MAX = 0.75;
  // Raw-sample distance (in board units — 1 unit = 1 canvas width) at
  // which the ramp reaches SMOOTHING_MAX. Below this, blended linearly
  // between SMOOTHING_MIN and SMOOTHING_MAX.
  const SMOOTHING_FULL_SPEED_BOARD_UNITS = 0.02;
  // Eraser hit-test radius, in CSS pixels (device-independent — divided
  // by the canvas's actual displayed width at hit-test time, same idea
  // as the line-width fix above), converted to board units below.
  const ERASE_RADIUS_CSS_PX = 16;
  // How much of a viewport-height's worth to jump per ↑/↓ button click —
  // a "page" scroll with a little overlap for context, not a full jump.
  const SCROLL_STEP_FRACTION = 0.6;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    function applyPenStyle() {
      const dpr = window.devicePixelRatio || 1;
      ctx.strokeStyle = penColorRef.current;
      ctx.fillStyle = penColorRef.current;
      ctx.lineWidth = Math.max(1.5, 2 * dpr); // ~2 CSS px wide, regardless of backing resolution
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }

    // Matches the canvas's backing store to its real displayed size in
    // device pixels — see the file comment above. Resizing a canvas
    // clears it, so this always ends with a redraw from the stored
    // strokes, not a bare clear.
    function resize() {
      const rect = wrapRef.current.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const nextWidth = Math.max(1, Math.round(rect.width * dpr));
      const nextHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width === nextWidth && canvas.height === nextHeight) return;
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      applyPenStyle();
      redrawAll();
    }

    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current);
    resize();
    // Exposed on the canvas element itself, right alongside the element
    // `onReady` already hands the parent — so the parent (LectureLive.jsx)
    // can check "was anything actually drawn?" before it snapshots on
    // close, without this component needing to know anything about
    // snapshots at all (see DECISIONS.md "Whiteboard: skip blank-page
    // snapshots").
    canvas.hasWhiteboardContent = () => strokesRef.current.length > 0;
    onReady?.(canvas);

    // Wheel/trackpad scrolling (desktop) — native, non-passive listener
    // so preventDefault actually stops the page itself from scrolling.
    // Ignored mid-stroke (see the drawingRef check) to avoid a scroll
    // landing between two samples of the same in-progress pen stroke,
    // which would otherwise misalign its live-drawn segment against the
    // new scroll position.
    function onWheel(e) {
      if (drawingRef.current) return;
      e.preventDefault();
      const rect = wrapRef.current.getBoundingClientRect();
      scrollRef.current += e.deltaY / rect.width;
      redrawAll();
    }
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  // Screen coordinates -> board-unit coordinates (x: fraction of
  // canvas width; y: same unit, PLUS the current scroll offset, so it's
  // an absolute position on the infinite board, not just this
  // viewport). Resolution- and scroll-independent by construction.
  function boardFromClient(clientX, clientY) {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / rect.width,
      y: scrollRef.current + (clientY - rect.top) / rect.width,
    };
  }
  // Board-unit coordinates -> actual canvas pixel coordinates for the
  // CURRENT scroll position — the only place scrollRef gets subtracted
  // back out.
  function denorm(p) {
    const canvas = canvasRef.current;
    return { x: p.x * canvas.width, y: (p.y - scrollRef.current) * canvas.width };
  }

  // Redraws the whole visible viewport from `strokesRef` — used after
  // an erase, a resize, and a scroll. Each stroke's already-smoothed
  // board-unit points are replayed through the same rolling-quadratic
  // renderer the live pen uses, so a redrawn stroke looks identical to
  // how it looked while being drawn. Strokes entirely outside the
  // current viewport just end up drawn off-canvas — harmless, and not
  // worth the extra bookkeeping to skip at the stroke counts a single
  // lecture's board realistically reaches.
  // Replays every stored stroke onto `ctx` for the CURRENT scroll position.
  // Shared by the on-screen redraw and by "Copy" (which draws onto a
  // separate canvas, so it can have a transparent background).
  function paintStrokes(ctx, widthPx) {
    const dpr = window.devicePixelRatio || 1;
    ctx.lineWidth = Math.max(1.5, 2 * dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const toPx = (p) => ({ x: p.x * widthPx, y: (p.y - scrollRef.current) * widthPx });
    for (const stroke of strokesRef.current) {
      const pts = stroke.points.map(toPx);
      if (pts.length === 0) continue;
      ctx.strokeStyle = stroke.color || "#000000";
      ctx.fillStyle = stroke.color || "#000000";
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const buf = [pts[0], pts[0]];
      for (let i = 1; i < pts.length; i++) {
        buf.push(pts[i]);
        if (buf.length > 4) buf.shift();
        if (buf.length < 3) continue;
        const [p1, p2, p3] = buf.slice(-3);
        const start = midpoint(p1, p2);
        const end = midpoint(p2, p3);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(p2.x, p2.y, end.x, end.y);
        ctx.stroke();
      }
    }
  }

  function redrawAll() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    paintStrokes(ctx, canvas.width);
  }

  // ---- Copy to clipboard ---------------------------------------------
  // "Copy": what is on the board now, on white. "Copy signature": only the
  // ink, cropped tight, on a transparent background (for pasting onto a
  // letter or form). Everything happens in this browser - nothing is sent
  // anywhere. Only the part of the board currently in view is copied.
  const [copyNote, setCopyNote] = useState("");
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const copyTimerRef = useRef(null);
  function flashNote(text) {
    setCopyNote(text);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyNote(""), 2500);
  }
  async function copyBoard(cropToInk) {
    const canvas = canvasRef.current;
    if (!strokesRef.current.length) return flashNote("Nothing to copy yet");
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext("2d");
    if (!cropToInk) {
      octx.fillStyle = "#fff";
      octx.fillRect(0, 0, out.width, out.height);
    }
    paintStrokes(octx, out.width);
    let finalCanvas = out;
    if (cropToInk) {
      const { data, width, height } = octx.getImageData(0, 0, out.width, out.height);
      let minX = width, minY = height, maxX = -1, maxY = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) return flashNote("Nothing in view to copy");
      const pad = Math.round(10 * (window.devicePixelRatio || 1));
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(width - 1, maxX + pad);
      maxY = Math.min(height - 1, maxY + pad);
      finalCanvas = document.createElement("canvas");
      finalCanvas.width = maxX - minX + 1;
      finalCanvas.height = maxY - minY + 1;
      finalCanvas.getContext("2d").drawImage(out, minX, minY, finalCanvas.width, finalCanvas.height, 0, 0, finalCanvas.width, finalCanvas.height);
    }
    const blob = await new Promise((resolve) => finalCanvas.toBlob(resolve, "image/png"));
    if (!blob) return flashNote("Could not make the picture");
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      flashNote(cropToInk ? "Signature copied" : "Board copied");
    } catch {
      // Clipboard blocked (e.g. not a secure page): save the picture instead.
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = cropToInk ? "signature.png" : "whiteboard.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      flashNote("Clipboard blocked - saved as a file instead");
    }
  }

  function scrollBy(direction) {
    const canvas = canvasRef.current;
    const viewportHeightUnits = canvas.height / canvas.width;
    scrollRef.current += direction * viewportHeightUnits * SCROLL_STEP_FRACTION;
    redrawAll();
  }

  // ---- Pen -------------------------------------------------------------

  function pushSmoothed(rawBoard, ctx) {
    const prev = smoothedRef.current;
    let smoothed = rawBoard;
    if (prev) {
      const dist = Math.hypot(rawBoard.x - prev.x, rawBoard.y - prev.y);
      const speedT = Math.min(1, dist / SMOOTHING_FULL_SPEED_BOARD_UNITS);
      const alpha = SMOOTHING_MIN + (SMOOTHING_MAX - SMOOTHING_MIN) * speedT;
      smoothed = { x: prev.x + (rawBoard.x - prev.x) * alpha, y: prev.y + (rawBoard.y - prev.y) * alpha };
    }
    smoothedRef.current = smoothed;
    currentStrokeRef.current.points.push(smoothed);

    const buf = liveBufferRef.current;
    buf.push(denorm(smoothed));
    if (buf.length > 4) buf.shift();
    if (buf.length < 3) return;
    const [p1, p2, p3] = buf.slice(-3);
    const start = midpoint(p1, p2);
    const end = midpoint(p2, p3);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(p2.x, p2.y, end.x, end.y);
    ctx.stroke();
  }

  function startPen(e) {
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const board = boardFromClient(e.clientX, e.clientY);
    currentStrokeRef.current = { points: [board], color: penColorRef.current };
    smoothedRef.current = board;
    const denormPt = denorm(board);
    liveBufferRef.current = [denormPt, denormPt];
    const ctx = canvasRef.current.getContext("2d");
    ctx.strokeStyle = penColorRef.current;
    ctx.fillStyle = penColorRef.current;
    ctx.beginPath();
    ctx.arc(denormPt.x, denormPt.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function movePen(e) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const samples = events.length > 0 ? events : [e];
    for (const sample of samples) {
      pushSmoothed(boardFromClient(sample.clientX, sample.clientY), ctx);
    }
  }

  function endPen(e) {
    if (e?.pointerId != null) canvasRef.current?.releasePointerCapture?.(e.pointerId);
    drawingRef.current = false;
    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
      strokesRef.current.push(currentStrokeRef.current);
    }
    currentStrokeRef.current = null;
    liveBufferRef.current = [];
    smoothedRef.current = null;
  }

  // ---- Eraser ------------------------------------------------------------

  function eraseAt(board) {
    const rect = canvasRef.current.getBoundingClientRect();
    const radius = ERASE_RADIUS_CSS_PX / rect.width; // same board-unit scale as everything else
    const remaining = [];
    let removedAny = false;
    for (const stroke of strokesRef.current) {
      const hit = stroke.points.some((p) => {
        const dx = p.x - board.x;
        const dy = p.y - board.y;
        return dx * dx + dy * dy <= radius * radius;
      });
      if (hit) removedAny = true;
      else remaining.push(stroke);
    }
    if (removedAny) {
      strokesRef.current = remaining;
      redrawAll();
    }
  }

  function startErase(e) {
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    eraseAt(boardFromClient(e.clientX, e.clientY));
  }

  function moveErase(e) {
    if (!drawingRef.current) return;
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const samples = events.length > 0 ? events : [e];
    for (const sample of samples) eraseAt(boardFromClient(sample.clientX, sample.clientY));
  }

  function endErase(e) {
    if (e?.pointerId != null) canvasRef.current?.releasePointerCapture?.(e.pointerId);
    drawingRef.current = false;
  }

  // ---- Shared pointer entry points (dispatch on current mode) -----------

  function onPointerDown(e) {
    e.preventDefault();
    if (modeRef.current === "erase") startErase(e);
    else startPen(e);
  }
  function onPointerMove(e) {
    e.preventDefault();
    if (modeRef.current === "erase") moveErase(e);
    else movePen(e);
  }
  function onPointerUp(e) {
    if (modeRef.current === "erase") endErase(e);
    else endPen(e);
  }

  function clear() {
    strokesRef.current = [];
    redrawAll();
  }

  const PEN_COLORS = [
    { value: "#000000", label: "Black" },
    { value: "#d62828", label: "Red" },
    { value: "#1a8f3c", label: "Green" },
    { value: "#1d4ed8", label: "Blue" },
  ];
  function choosePenColor(value) {
    penColorRef.current = value;
    setPenColor(value);
    setMode("pen");
    setPaletteOpen(false); // disappears at once; ready to write
  }
  function onPenButton() {
    if (mode !== "pen") setMode("pen");
    setPaletteOpen((o) => !o);
    setCopyMenuOpen(false);
  }

  return (
    <div className="whiteboard-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className={`whiteboard-canvas ${mode === "erase" ? "erasing" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <div className="whiteboard-toolbar">
        <button type="button" className={`btn tiny ${mode === "pen" ? "primary" : ""}`} onClick={onPenButton} aria-expanded={paletteOpen}>
          <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: penColor, border: "1px solid #fff", marginRight: 6, verticalAlign: "middle" }} />
          Pen
        </button>
        {paletteOpen && (
          <span role="group" aria-label="Pen colour" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            {PEN_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                title={c.label}
                aria-label={c.label}
                onClick={() => choosePenColor(c.value)}
                style={{ width: 24, height: 24, borderRadius: "50%", background: c.value, border: c.value === penColor ? "3px solid #999" : "2px solid #fff", cursor: "pointer", padding: 0 }}
              />
            ))}
          </span>
        )}
        <button type="button" className={`btn tiny ${mode === "erase" ? "primary" : ""}`} onClick={() => { setMode("erase"); setPaletteOpen(false); }}>Erase</button>
        <button type="button" className="btn tiny" title="Scroll up the board" onClick={() => scrollBy(-1)}>↑</button>
        <button type="button" className="btn tiny" title="Scroll down the board" onClick={() => scrollBy(1)}>↓</button>
        <button type="button" className={`btn tiny ${copyMenuOpen ? "primary" : ""}`} title="Copy as a picture" aria-expanded={copyMenuOpen} onClick={() => { setCopyMenuOpen((o) => !o); setPaletteOpen(false); }}>Copy</button>
        {copyMenuOpen && (
          <span role="group" aria-label="Copy options" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            <button type="button" className="btn tiny" title="Whole board, white background" onClick={() => { setCopyMenuOpen(false); copyBoard(false); }}>Whole board</button>
            <button type="button" className="btn tiny" title="Only what you wrote, cropped, transparent background" onClick={() => { setCopyMenuOpen(false); copyBoard(true); }}>Signature</button>
          </span>
        )}
        <button type="button" className="btn tiny" onClick={clear}>Clear</button>
        {copyNote && <span className="btn tiny" role="status" style={{ pointerEvents: "none" }}>{copyNote}</span>}
      </div>
    </div>
  );
}
