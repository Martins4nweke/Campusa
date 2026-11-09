// Live sync between the lecturer and students. Only small view-state messages travel;
// the 3D models are downloaded once, before class. Transport-agnostic: Varsitor plugs in
// LiveKit (transports/livekit.ts); the demo uses an in-memory bus.

import { ATLAS_SYSTEMS, LAYER_KEYS, type AtlasSystem, type AtlasView, type PlayValues, type ViewState } from './types';

export const PROTOCOL = 'medvr/1';

export type SyncMessage =
  // sid identifies one lecturer session, so a lecturer who reloads (seq back to 1) is still followed.
  | { p: typeof PROTOCOL; t: 'state'; seq: number; sid: string; from: string; state: ViewState }
  | { p: typeof PROTOCOL; t: 'hello'; from: string } // a late joiner asks for the current state
  | { p: typeof PROTOCOL; t: 'close'; from: string }; // the lecturer closed the 3D lab

export interface Transport {
  send(bytes: Uint8Array): void;
  onReceive(handler: (bytes: Uint8Array) => void): () => void;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Round camera numbers to millimetres so messages stay small. */
function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

export function encode(msg: SyncMessage): Uint8Array {
  if (msg.t === 'state') {
    const s = msg.state;
    const compact = {
      ...msg,
      state: {
        ...s,
        opacity: round(s.opacity),
        camera: { position: s.camera.position.map(round), target: s.camera.target.map(round) },
      },
    };
    return enc.encode(JSON.stringify(compact));
  }
  return enc.encode(JSON.stringify(msg));
}

/** Returns undefined for anything that is not a well-formed Ossevia message. */
export function decode(bytes: Uint8Array): SyncMessage | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(dec.decode(bytes));
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  if (m.p !== PROTOCOL || typeof m.from !== 'string') return undefined;
  if (m.t === 'hello') return { p: PROTOCOL, t: 'hello', from: m.from };
  if (m.t === 'close') return { p: PROTOCOL, t: 'close', from: m.from };
  if (m.t !== 'state' || typeof m.seq !== 'number' || typeof m.sid !== 'string') return undefined;
  const s = m.state as ViewState | undefined;
  if (!s || typeof s.conceptId !== 'string' || !s.layers || !s.camera) return undefined;
  const isVec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  if (!isVec(s.camera.position) || !isVec(s.camera.target)) return undefined;
  const layers = {} as ViewState['layers'];
  for (const k of LAYER_KEYS) layers[k] = Boolean(s.layers[k]);
  return {
    p: PROTOCOL,
    t: 'state',
    seq: m.seq,
    sid: m.sid,
    from: m.from,
    state: {
      conceptId: s.conceptId,
      layers,
      opacity: Math.min(1, Math.max(0.15, Number(s.opacity) || 1)),
      playing: Boolean(s.playing),
      ...(Number.isFinite(Number(s.playT)) && Number(s.playT) > 0 ? { playT: Math.min(3600, Number(s.playT)) } : {}),
      labels: s.labels !== false,
      side: s.side === true,
      ...(s.atlas ? { atlas: cleanAtlas(s.atlas) } : {}),
      ...(s.play && typeof s.play === 'object' ? { play: cleanPlay(s.play) } : {}),
      ...(s.predict && Number.isInteger(s.predict.i) && s.predict.i >= 0 && s.predict.i < 20
        ? { predict: { i: s.predict.i, revealed: s.predict.revealed === true } }
        : {}),
      ...(s.doc && typeof s.doc.id === 'string' && s.doc.id.length <= 64
        ? {
            doc: {
              id: s.doc.id,
              page: Math.max(1, Math.min(2000, Math.round(Number(s.doc.page) || 1))),
              scroll: Math.max(0, Math.min(1, Number(s.doc.scroll) || 0)),
              ...(s.doc.zoom ? { zoom: Math.max(0.5, Math.min(4, Number(s.doc.zoom) || 1)) } : {}),
              ...(s.doc.fit === 'page' || s.doc.fit === 'width' ? { fit: s.doc.fit } : {}),
            },
          }
        : {}),
      camera: s.camera,
    },
  };
}

/** Control values of a playable concept: at most 16, short keys, plain numbers, booleans or short words. */
function cleanPlay(p: Record<string, unknown>): PlayValues {
  const out: PlayValues = {};
  for (const [k, v] of Object.entries(p).slice(0, 16)) {
    if (!/^[a-zA-Z0-9-]{1,24}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 1000) / 1000;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && /^[a-zA-Z0-9 -]{0,40}$/.test(v)) out[k] = v;
  }
  return out;
}

const strList = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 120).slice(0, max) : undefined;

function cleanAtlas(a: AtlasView): AtlasView {
  const systems = (strList(a.systems, 10) ?? []).filter((x): x is AtlasSystem => (ATLAS_SYSTEMS as readonly string[]).includes(x));
  return {
    systems,
    peel: a.peel === true,
    both: a.both === true,
    labels: a.labels === 'off' || a.labels === 'all' ? a.labels : 'key',
    focus: strList(a.focus, 90),
    trace: strList(a.trace, 20),
    attach: strList(a.attach, 20),
    caption: typeof a.caption === 'string' ? a.caption.slice(0, 200) : undefined,
    ...(typeof a.action === 'string' && /^[a-z0-9-]{1,40}$/.test(a.action) ? { action: a.action } : {}),
  };
}

/** Lecturer side: broadcasts state (throttled while dragging), answers late joiners. */
export class LecturerSync {
  private seq = 0;
  private last?: ViewState;
  private timer?: ReturnType<typeof setTimeout>;
  private lastSentAt = 0;
  private off: () => void;
  private sid = Math.random().toString(36).slice(2, 10);
  bytesSent = 0;
  messagesSent = 0;
  lastMessageBytes = 0;

  constructor(private transport: Transport, private id: string, private minIntervalMs = 100) {
    this.off = transport.onReceive((b) => {
      const m = decode(b);
      if (m?.t === 'hello' && this.last) this.flush(this.last);
    });
  }

  /** Call on every change; camera drags are throttled to one message per minIntervalMs. */
  publish(state: ViewState) {
    this.last = state;
    const wait = this.minIntervalMs - (Date.now() - this.lastSentAt);
    if (wait <= 0) return this.flush(state);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.last && this.flush(this.last), wait);
  }

  private flush(state: ViewState) {
    clearTimeout(this.timer);
    const bytes = encode({ p: PROTOCOL, t: 'state', seq: ++this.seq, sid: this.sid, from: this.id, state });
    this.transport.send(bytes);
    this.lastSentAt = Date.now();
    this.bytesSent += bytes.byteLength;
    this.messagesSent += 1;
    this.lastMessageBytes = bytes.byteLength;
  }

  /** Send the current view again (for students who joined or reconnected since). */
  resend() {
    if (this.last) this.flush(this.last);
  }

  /** Tell students the 3D lab is closed (their panels close). */
  close() {
    clearTimeout(this.timer);
    this.last = undefined;
    this.transport.send(encode({ p: PROTOCOL, t: 'close', from: this.id }));
  }

  dispose() {
    clearTimeout(this.timer);
    this.off();
  }
}

/** Student side: applies the lecturer's state unless the student is exploring on their own. */
export class StudentSync {
  private lastSeq = 0;
  private sid = '';
  private off: () => void;
  following = true;
  latest?: ViewState;

  constructor(
    transport: Transport,
    id: string,
    private apply: (s: ViewState) => void,
    private onClose?: () => void,
  ) {
    this.off = transport.onReceive((b) => {
      const m = decode(b);
      if (m?.t === 'close') {
        this.latest = undefined;
        this.onClose?.();
        return;
      }
      if (!m || m.t !== 'state') return;
      if (m.sid !== this.sid) {
        this.sid = m.sid; // new lecturer session: start counting again
        this.lastSeq = 0;
      }
      if (m.seq <= this.lastSeq) return; // ignore stale or duplicate
      this.lastSeq = m.seq;
      this.latest = m.state;
      if (this.following) this.apply(m.state);
    });
    transport.send(encode({ p: PROTOCOL, t: 'hello', from: id }));
  }

  /** Stop mirroring so the student can turn the model themselves. */
  explore() {
    this.following = false;
  }

  /** Jump back to the lecturer's current view. */
  follow() {
    this.following = true;
    if (this.latest) this.apply(this.latest);
  }

  dispose() {
    this.off();
  }
}

/** In-memory transport for demos and tests: every endpoint hears every other endpoint. */
export class LocalBus {
  private handlers = new Set<{ owner: object; fn: (b: Uint8Array) => void }>();
  endpoint(): Transport {
    const owner = {};
    return {
      send: (bytes) => {
        for (const h of this.handlers) if (h.owner !== owner) queueMicrotask(() => h.fn(bytes));
      },
      onReceive: (fn) => {
        const h = { owner, fn };
        this.handlers.add(h);
        return () => this.handlers.delete(h);
      },
    };
  }
}

/** Same-browser transport across tabs (open the demo as lecturer in one tab, student in another). */
export function broadcastChannelTransport(name = 'medvr'): Transport {
  const ch = new BroadcastChannel(name);
  return {
    send: (bytes) => ch.postMessage(bytes),
    onReceive: (fn) => {
      const h = (e: MessageEvent) => e.data instanceof Uint8Array && fn(e.data);
      ch.addEventListener('message', h);
      return () => ch.removeEventListener('message', h);
    },
  };
}
