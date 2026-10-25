// LiveKit transport: MedVR messages ride the lecture room as data packets on their own topic,
// so they never mix with chat, polls or hand-raising.
//
// Security: in Varsitor every participant may publish data (chat, polls), so a student could
// try to send a fake view. Students therefore accept MedVR messages only from a participant whose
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

export function liveKitTransport(room: Room, opts: LiveKitTransportOptions = {}): Transport {
  return {
    send: (bytes) => {
      Promise.resolve(room.localParticipant.publishData(new Uint8Array(bytes), { reliable: true, topic: MEDVR_TOPIC })).catch(
        () => undefined, // a dropped packet is recovered by the next state message
      );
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

/** For students: only the lecturer's MedVR messages count. */
export const fromLecturerOnly = (p?: Participant) => participantRole(p) === 'lecturer';
