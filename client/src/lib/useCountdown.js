import { useEffect, useRef, useState } from "react";

// Ticks down to a server-issued deadline (ISO string). The deadline is the
// source of truth — this hook never extends it locally, so a slow client
// clock or a tab that was backgrounded just recomputes a smaller number on
// its next tick rather than drifting.
export function useCountdown(deadlineIso, onElapsed) {
  const deadline = useRef(deadlineIso ? new Date(deadlineIso).getTime() : null);
  const firedRef = useRef(false);
  const [msLeft, setMsLeft] = useState(() =>
    deadline.current ? Math.max(0, deadline.current - Date.now()) : null
  );

  useEffect(() => {
    deadline.current = deadlineIso ? new Date(deadlineIso).getTime() : null;
    firedRef.current = false;
  }, [deadlineIso]);

  useEffect(() => {
    if (!deadline.current) return;
    const tick = () => {
      const left = Math.max(0, deadline.current - Date.now());
      setMsLeft(left);
      if (left <= 0 && !firedRef.current) {
        firedRef.current = true;
        onElapsed?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadlineIso, onElapsed]);

  return msLeft;
}

export function formatMs(ms) {
  if (ms == null) return "--:--";
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
