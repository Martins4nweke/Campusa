// Package entry for host apps: the core plus the LiveKit room adapter.
// (The demo imports ./core directly so it does not bundle LiveKit.)
export * from './core';
export { liveKitTransport, fromLecturerOnly, participantRole, MEDVR_TOPIC } from './core/transports/livekit';
export { mountInLiveRoom, type MountOptions, type MountedMedVR } from './adapters/mountInLiveRoom';
