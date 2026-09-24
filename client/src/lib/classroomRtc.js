import { getIceServers } from "./rtc.js";

// Shared WebRTC glue for Classroom's live lecture broadcast, used by
// both the lecturer page (LectureLive.jsx) and a student page
// (LectureWatch.jsx) once that student is granted the floor. Being "the
// presenter" works exactly the same either way — one outgoing camera-or-
// screen-share track fanned out to every other participant as its own
// RTCPeerConnection (a star topology centered on whoever currently holds
// the floor) — so this is written once here instead of twice. See
// server/src/ws/signaling.js's "floor control" section for the other
// half of this protocol.

// Two quality tiers, stepped between automatically as class size changes
// (see ADAPTIVE_VIEWER_THRESHOLD and applyQualityTier below — this is
// unrelated to and doesn't touch proctoring's own camera capture in
// DeviceCheck.jsx/ExamRoom.jsx, which is a separate, uncapped
// getUserMedia call entirely). HD is the default starting point — most
// lectures start with only a handful of students in the room — and the
// moderate tier is what the old fixed defaults used to be, kept as the
// fallback once the room fills up enough that the presenter's own
// upload (shared across one connection per viewer in this star
// topology — see ws/signaling.js) gets expensive per viewer.
export const CAMERA_CONSTRAINTS_HD = {
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
  audio: true,
};
export const CAMERA_CONSTRAINTS_MODERATE = {
  video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 20 } },
  audio: true,
};
const SCREEN_SHARE_HINTS = {
  // Excludes this Classroom browser tab itself from the share picker's
  // list of capturable sources. Without this, picking "Entire Screen"
  // (and on some browsers, even a specific window) can end up capturing
  // this very tab's own live preview of what's being shared — a
  // recursive "hall of mirrors" of shrinking nested frames. This only
  // removes the classroom tab as an option; sharing a different app
  // window (e.g. PowerPoint in Presenter view) is unaffected. Harmlessly
  // ignored by browsers that don't support the hint yet (Safari,
  // Firefox) — they just keep today's behavior.
  selfBrowserSurface: "exclude",
};
// `displaySurface` on the video constraint biases which tab of the
// share picker's UI opens by default (Chrome). Most Classroom
// screen-shares are "one window/app, not my whole desktop" (slides,
// a code editor, a PDF) — nudging the picker to open on "window"
// rather than defaulting to "monitor" makes it a little less likely
// someone shares their entire screen (still possible — this is a UI
// default, not an enforced restriction — and entire-screen sharing is
// exactly the case selfBrowserSurface above is there to make safer,
// not to block). Harmlessly ignored by browsers that don't support it.
export const SCREEN_CONSTRAINTS_HD = {
  video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 10 }, displaySurface: "window" },
  ...SCREEN_SHARE_HINTS,
};
export const SCREEN_CONSTRAINTS_MODERATE = {
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 8 }, displaySurface: "window" },
  ...SCREEN_SHARE_HINTS,
};

// Kept as the names the rest of the app (and the initial
// getUserMedia/getDisplayMedia calls) imports — start at the HD tier;
// createPresenter steps individual live tracks down via
// applyConstraints() once the room is big enough to warrant it.
export const CAMERA_CONSTRAINTS = CAMERA_CONSTRAINTS_HD;
export const SCREEN_CONSTRAINTS = SCREEN_CONSTRAINTS_HD;

// Above this many simultaneous viewers, step every viewer's stream down
// to the moderate tier rather than let a big room's total upload keep
// climbing with HD frames per connection. Below it, everyone gets HD.
// Picked as a reasonable "still basically a normal class" cutoff, not a
// hard technical limit — easy to retune here if it turns out wrong in
// practice.
const ADAPTIVE_VIEWER_THRESHOLD = 15;

// ---- Presenter (broadcaster) side -----------------------------------
// One RTCPeerConnection per other participant. `send` takes a plain
// object and is expected to JSON.stringify + ws.send it (the caller
// already owns the socket).
export function createPresenter({ lectureId, send, onLog }) {
  const peers = new Map(); // targetId -> RTCPeerConnection
  const videoSenders = new Map(); // targetId -> RTCRtpSender, tracked explicitly
  const audioSenders = new Map(); // targetId -> RTCRtpSender, tracked explicitly
  const videoWanted = new Map(); // targetId -> bool (that receiver's own audio-only preference)
  let localStream = null;
  let activeVideoTrack = null; // whichever of camera/screen-share is currently live
  let activeVideoKind = "camera"; // "camera" | "screen" — which constraint tier applies to activeVideoTrack
  let currentQualityTier = "hd"; // "hd" | "moderate" — the tier actually applied to activeVideoTrack right now
  let activeAudioTrack = null; // the current outgoing microphone track — see replaceAudioTrack

  function log(...a) {
    if (onLog) onLog(...a);
  }

  function tierVideoConstraints(kind, tier) {
    if (kind === "screen") return (tier === "hd" ? SCREEN_CONSTRAINTS_HD : SCREEN_CONSTRAINTS_MODERATE).video;
    return (tier === "hd" ? CAMERA_CONSTRAINTS_HD : CAMERA_CONSTRAINTS_MODERATE).video;
  }

  // Steps the live video track's capture resolution/frame-rate up or
  // down based on how many viewers are currently connected, via
  // applyConstraints() on the track itself rather than touching any
  // individual RTCRtpSender — since the same track instance is shared
  // across every sender (see replaceVideoTrack/addTarget below), this
  // one call re-encodes at the new resolution for every connection at
  // once, with no renegotiation needed, same as the rest of this
  // module. Screen-share tracks accept the frame-rate half of this
  // reliably; browsers vary in how much they honor a resolution change
  // mid-capture for an already-open display surface, so a screen-share
  // downscale is best-effort, not guaranteed — harmless either way,
  // since applyConstraints never throws just because a hint was
  // ignored.
  async function applyQualityTier() {
    if (!activeVideoTrack) return;
    const nextTier = peers.size > ADAPTIVE_VIEWER_THRESHOLD ? "moderate" : "hd";
    if (nextTier === currentQualityTier) return;
    currentQualityTier = nextTier;
    try {
      await activeVideoTrack.applyConstraints(tierVideoConstraints(activeVideoKind, nextTier));
      log("quality tier ->", nextTier, `(${peers.size} viewers)`);
    } catch (err) {
      log("applyConstraints failed for quality tier", nextTier, err);
    }
  }

  // Always open both transceivers up front — even with no track yet —
  // rather than only calling addTrack when a track happens to already
  // exist. That matters for two real cases: a student whose camera/mic
  // permission was denied still needs a video *sender* to later attach
  // a screen-share track to (no renegotiation-free replaceTrack works
  // without one already existing), and this also gives every target a
  // predictable, unambiguous sender to look up by kind instead of
  // guessing from getSenders() (which breaks once more than one sender
  // can have a null track at the same time — see the audio-only /
  // camera-denied cases this was written to fix).
  async function addTarget(id, wantsVideo = true) {
    if (peers.has(id)) return;
    // Reserve the slot synchronously before the await below — getIceServers()
    // is async now (it may fetch TURN credentials from the server), which
    // opens a window where a duplicate call for the same id could otherwise
    // race past the `peers.has(id)` check above and create two connections.
    peers.set(id, null);
    videoWanted.set(id, wantsVideo);
    applyQualityTier(); // room just grew — step down early if this pushes us over threshold
    const iceServers = await getIceServers();
    if (peers.get(id) !== null) return; // removed (or already handled) while we were awaiting
    const pc = new RTCPeerConnection({ iceServers });
    peers.set(id, pc);

    const audioTransceiver = pc.addTransceiver("audio", { direction: "sendonly" });
    const videoTransceiver = pc.addTransceiver("video", { direction: "sendonly" });
    audioSenders.set(id, audioTransceiver.sender);
    videoSenders.set(id, videoTransceiver.sender);

    if (activeAudioTrack) audioTransceiver.sender.replaceTrack(activeAudioTrack);
    if (activeVideoTrack && wantsVideo) videoTransceiver.sender.replaceTrack(activeVideoTrack);

    pc.onicecandidate = (e) => {
      if (e.candidate) send({ type: "presenter-ice", lectureId, targetId: id, candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => log("presenter pc", id, pc.connectionState);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: "presenter-offer", lectureId, targetId: id, sdp: pc.localDescription });
    } catch (err) {
      log("presenter offer failed for", id, err);
    }
  }

  function removeTarget(id) {
    peers.get(id)?.close();
    peers.delete(id);
    videoSenders.delete(id);
    audioSenders.delete(id);
    videoWanted.delete(id);
    applyQualityTier(); // room just shrank — step back up to HD once comfortably under threshold
  }

  async function handleAnswer(fromId, sdp) {
    const pc = peers.get(fromId);
    if (pc) await pc.setRemoteDescription(sdp);
  }

  async function handleIce(fromId, candidate) {
    const pc = peers.get(fromId);
    if (pc && candidate) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        /* candidate arrived after the connection settled/closed — harmless */
      }
    }
  }

  // Call once media is ready, and safe to call again later (e.g. camera
  // access finishing after a target was already added with no track, or
  // failing the first time and the student retrying) — pushes the
  // current tracks onto every sender that's still missing one, without
  // renegotiating (replaceTrack never triggers a new offer/answer).
  function setLocalStream(stream) {
    localStream = stream;
    activeVideoTrack = stream?.getVideoTracks()[0] || null;
    activeVideoKind = "camera";
    // A fresh getUserMedia track was requested at CAMERA_CONSTRAINTS
    // (the HD tier) by the caller, so that's genuinely where capture
    // starts — applyQualityTier below steps it down immediately if the
    // room's already over threshold (e.g. setLocalStream running again
    // after a camera-switch mid-lecture).
    currentQualityTier = "hd";
    activeAudioTrack = stream?.getAudioTracks()[0] || null;
    for (const [id, sender] of audioSenders) {
      if (!sender.track && activeAudioTrack) sender.replaceTrack(activeAudioTrack);
    }
    for (const [id, sender] of videoSenders) {
      if (!sender.track && activeVideoTrack && videoWanted.get(id) !== false) sender.replaceTrack(activeVideoTrack);
    }
    applyQualityTier();
  }

  // Swap the outgoing video source (camera <-> screen share) for every
  // target currently receiving video — a target that's gone audio-only
  // keeps a null sender, respecting their preference rather than
  // silently turning their video back on. `kind` picks which constraint
  // tier applies to this track for the adaptive step-down above — the
  // caller always requests the track fresh at that kind's HD constants
  // (CAMERA_CONSTRAINTS/SCREEN_CONSTRAINTS), so capture genuinely starts
  // at HD and applyQualityTier steps it down again if still warranted.
  function replaceVideoTrack(track, kind = "camera") {
    activeVideoTrack = track;
    activeVideoKind = kind;
    currentQualityTier = "hd";
    for (const [id, sender] of videoSenders) {
      if (videoWanted.get(id) !== false) sender.replaceTrack(track);
    }
    applyQualityTier();
  }

  // Swap the outgoing microphone track for every target — e.g. the
  // presenter picking a different physical microphone mid-lecture from
  // the new device picker (LectureLive.jsx). Unlike video there's no
  // per-viewer audio-only preference to respect: everyone always gets
  // whatever the current mic track is.
  function replaceAudioTrack(track) {
    activeAudioTrack = track;
    for (const sender of audioSenders.values()) sender.replaceTrack(track);
  }

  // A single receiver asked for audio-only (or asked for video back) —
  // stop (or resume) sending them frames without touching anyone else's
  // connection or renegotiating.
  function setTargetVideoPref(id, wantsVideo) {
    videoWanted.set(id, wantsVideo);
    const sender = videoSenders.get(id);
    if (!sender) return;
    sender.replaceTrack(wantsVideo ? activeVideoTrack : null);
  }

  function stop() {
    for (const pc of peers.values()) pc.close();
    peers.clear();
    videoSenders.clear();
    audioSenders.clear();
    videoWanted.clear();
  }

  return { addTarget, removeTarget, handleAnswer, handleIce, setLocalStream, replaceVideoTrack, replaceAudioTrack, setTargetVideoPref, stop };
}

// ---- Receiver side ----------------------------------------------------
// Exactly one RTCPeerConnection at a time, to whoever is currently
// presenting. `onTrack` is called with a fresh MediaStream whenever a
// new presenter's tracks start arriving (including on handoff, when this
// resets to a brand new connection).
export function createReceiver({ send, onTrack, onLog }) {
  let pc = null;
  let presenterId = null;
  // In-flight open() promise — getIceServers() is async (it may fetch
  // TURN credentials from the server), so there's a real window where an
  // ICE candidate can arrive from the signaling relay before `pc` exists
  // yet. handleIce awaits this instead of silently dropping that
  // candidate.
  let opening = null;

  function log(...a) {
    if (onLog) onLog(...a);
  }

  async function open(newPresenterId) {
    pc?.close();
    pc = null;
    presenterId = newPresenterId;
    const iceServers = await getIceServers();
    const newPc = new RTCPeerConnection({ iceServers });
    pc = newPc;
    const remoteStream = new MediaStream();
    newPc.ontrack = (e) => {
      remoteStream.addTrack(e.track);
      onTrack(remoteStream);
    };
    newPc.onicecandidate = (e) => {
      if (e.candidate) send({ type: "presenter-ice", candidate: e.candidate });
    };
    newPc.onconnectionstatechange = () => log("receiver pc", newPc.connectionState);
    return newPc;
  }

  async function handleOffer(fromId, sdp) {
    if (!pc || presenterId !== fromId) {
      opening = open(fromId);
      await opening;
      opening = null;
    }
    await pc.setRemoteDescription(sdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    send({ type: "presenter-answer", sdp: pc.localDescription });
  }

  async function handleIce(candidate) {
    if (opening) await opening;
    if (pc && candidate) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        /* harmless — see presenter side note above */
      }
    }
  }

  function stop() {
    pc?.close();
    pc = null;
    presenterId = null;
    opening = null;
  }

  return { handleOffer, handleIce, stop };
}
