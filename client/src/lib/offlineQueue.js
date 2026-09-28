// Offline resilience for exam writes. A dropped connection during a
// timed exam can't just fail silently — a typed answer, an MCQ pick, or
// a proctoring event that couldn't reach the server gets queued here and
// retried, in order, as soon as the connection comes back. This is what
// answers "what happens when a student's connection drops mid-exam?"
// without needing a heavier sync framework for a single-writer,
// append/overwrite-style workload like exam answers.
//
// Queue state lives in localStorage per session, so it survives a
// refresh or a tab that was closed and reopened before reconnecting.

const keyFor = (sessionId) => `varsitor_queue_${sessionId}`;

function readQueue(sessionId) {
  try {
    const raw = localStorage.getItem(keyFor(sessionId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeQueue(sessionId, queue) {
  try {
    localStorage.setItem(keyFor(sessionId), JSON.stringify(queue));
  } catch {
    // best-effort — if storage is unavailable, retries just won't persist across a refresh
  }
}

export function enqueue(sessionId, kind, args) {
  const queue = readQueue(sessionId);
  queue.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, kind, args, createdAt: Date.now() });
  writeQueue(sessionId, queue);
  return queue.length;
}

export function queueLength(sessionId) {
  return readQueue(sessionId).length;
}

// Processes the queue oldest-first. Stops at the first failure (so a
// typed-answer overwrite from 20 seconds ago never lands after a newer
// one) and lets the caller retry later — a later successful autosave
// call for the SAME question will naturally supersede a stuck typed-text
// entry anyway, since saveTyped is an overwrite, not an append.
export async function flush(sessionId, handlers, onProgress) {
  let queue = readQueue(sessionId);
  let processed = 0;
  while (queue.length > 0) {
    const task = queue[0];
    const handler = handlers[task.kind];
    if (!handler) {
      queue = queue.slice(1); // no handler registered — drop rather than block forever
      continue;
    }
    try {
      await handler(...task.args);
      queue = queue.slice(1);
      writeQueue(sessionId, queue);
      processed++;
      onProgress?.(queue.length);
    } catch {
      break; // still offline (or a real error) — stop and retry on the next flush
    }
  }
  return processed;
}
