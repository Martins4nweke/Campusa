// LiveKit transport: Ossevia messages ride the lecture room as data packets on their own topic,
// so they never mix with chat, polls or hand-raising.
//
// Security: in Varsitor every participant may publish data (chat, polls), so a student could
// try to send a fake view. Students therefore accept Ossevia messages only from a participant whose
// token metadata (set by the server, not the browser) says role "lecturer".

import { RoomEvent, type Participant, type Room } from 'livekit-client';
import type { Transport } from '../sync';

export const MEDVR_TOPIC = 'medvr';

export function participantRole(p?: Participant): string | undefined {
  if (!p?.metadata) return undefined;
  try {
    return JSON.parse(p.metadata).role;
  } catch {
    return undefined;
  }
}

export interface LiveKitTransportOptions {
  /** Accept a packet only if this returns true for its sender. Default: accept all. */
  acceptFrom?: (p: Participant | undefined) => boolean;
}

/**
 * Send a data packet safely. Two traps in livekit-client: a packet sent before the room is connected fails,
 * and the engine then keeps that failed connection attempt, so EVERY later packet from this browser fails
 * too (chat, hand-raising, the 3D lab, documents), although audio and video carry on. So: nothing is sent
 * until connected, and after a failure the stored attempt is cleared so the next packet tries again.
 */
export function publishSafe(room: Room, bytes: Uint8Array, topic: string): Promise<boolean> {
  if (room.state !== 'connected') return Promise.resolve(false);
  return Promise.resolve(room.localParticipant.publishData(new Uint8Array(bytes), { reliable: true, topic }))
    .then(() => true)
    .catch(() => {
      const engine = (room as unknown as { engine?: { publisherConnectionPromise?: unknown } }).engine;
      if (engine) engine.publisherConnectionPromise = undefined;
      return false;
    });
}

export function liveKitTransport(room: Room, opts: LiveKitTransportOptions = {}): Transport {
  return {
    send: (bytes) => {
      void publishSafe(room, new Uint8Array(bytes), MEDVR_TOPIC); // a dropped packet is recovered by the next state message
    },
    onReceive: (fn) => {
      const handler = (payload: Uint8Array, participant?: Participant, _kind?: unknown, topic?: string) => {
        if (topic !== MEDVR_TOPIC) return;
        if (opts.acceptFrom && !opts.acceptFrom(participant)) return;
        fn(payload);
      };
      room.on(RoomEvent.DataReceived, handler);
      return () => {
        room.off(RoomEvent.DataReceived, handler);
      };
    },
  };
}

/** For students: only the lecturer's Ossevia messages count. */
export const fromLecturerOnly = (p?: Participant) => participantRole(p) === 'lecturer';
