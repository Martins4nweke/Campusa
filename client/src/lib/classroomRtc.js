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
// practice. Only applies while the lecturer hasn't picked a manual
// quality tier themselves — see setQualityOverride below.
const ADAPTIVE_VIEWER_THRESHOLD = 15;

// ---- Broadcast compositor --------------------------------------------
// Everything the presenter sends out — camera, screen-share, or the
// whiteboard — is drawn onto ONE <canvas>, and canvas.captureStream()'s
// video track is the only outgoing video track ever handed to viewers or
// to the recorder (see DECISIONS.md "Live lecture recording +
// whiteboard"). Two things fall out of that for free:
//
// 1. Swapping camera <-> screen <-> whiteboard never touches the
//    canvas's own track identity — only what gets drawn onto it changes
//    frame to frame — so it's exactly as renegotiation-free as the old
//    per-source-track replaceTrack scheme was, and a viewer's
//    RTCRtpReceiver never even notices a swap happened.
// 2. A MediaRecorder attached to this same canvas track keeps recording
//    smoothly straight through every source swap, because from its
//    point of view it's always "the same track" — nothing to restart or
//    re-negotiate. That's what makes continuous whole-session recording
//    practical at all; recording the raw swapped tracks directly would
//    mean stopping/restarting (and later stitching together) a new
//    MediaRecorder segment on every single swap.
//
// The background layer (camera or screen-share) is played into a hidden
// <video> element and drawn from there each frame; the whiteboard layer,
// when active, is drawn directly from its own <canvas> instead (see
// Whiteboard.jsx).
//
// Frame delivery: `requestFrame()` fires on EVERY rAF tick (~display
// refresh rate), never hand-throttled. An earlier version of this
// gated requestFrame() behind a timer ("only push a frame every Nms for
// the current quality tier") to control the effective frame rate — that
// backfired badly in practice (see DECISIONS.md "Live lecture recording
// + whiteboard: frame-pacing regression"): a single late rAF tick (a GC
// pause, a slow drawImage, the tab losing focus) meant a frame arrived
// late, and irregular delivery timing like that confuses the browser's
// own WebRTC bandwidth estimator, which reacts by hammering the bitrate
// down — visible as heavy compression noise/"static," and in a bad
// enough stall, a frozen frame until the next tick landed. Quality
// control now happens the standards-based way instead: canvas
// resolution (below) plus explicit bitrate/frame-rate caps set on each
// RTCRtpSender's encoding parameters (see applySenderQualityParams in
// createPresenter) — both of which the browser's own rate control is
// built to work with smoothly, unlike a hand-rolled capture-side gate.
function createBroadcastCompositor() {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d", { alpha: false });
  const track = canvas.captureStream(0).getVideoTracks()[0]; // 0 = manual frames only, via requestFrame()

  const bgVideo = document.createElement("video");
  bgVideo.muted = true;
  bgVideo.playsInline = true;
  // Kept out of the visible layout (not display:none — some browsers
  // throttle rendering/decoding of display:none media) but never shown;
  // this element exists purely as a decode target for drawImage below.
  Object.assign(bgVideo.style, { position: "fixed", left: "-99999px", top: "0", width: "1px", height: "1px" });
  document.body.appendChild(bgVideo);

  let whiteboardCanvas = null; // set via setWhiteboardSource; drawn instead of bgVideo when non-null
  let rafId = null;

  function drawFrame() {
    rafId = requestAnimationFrame(drawFrame);
    const source = whiteboardCanvas || bgVideo;
    const sw = whiteboardCanvas ? whiteboardCanvas.width : bgVideo.videoWidth;
    const sh = whiteboardCanvas ? whiteboardCanvas.height : bgVideo.videoHeight;
    if (!sw || !sh) return; // nothing decoded yet (e.g. bgVideo hasn't loaded its first frame)
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // "Contain" fit — letterboxed, never cropped, since a whiteboard
    // sketch or a slide's text getting cropped at the edges is worse
    // than a black bar.
    const scale = Math.min(canvas.width / sw, canvas.height / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    track.requestFrame();
  }
  rafId = requestAnimationFrame(drawFrame);

  function setBackgroundStream(stream) {
    bgVideo.srcObject = stream || null;
    if (stream) bgVideo.play().catch(() => {});
  }

  function setWhiteboardSource(canvasEl) {
    whiteboardCanvas = canvasEl || null;
  }

  // tier: "hd" | "moderate" | "low" — only the canvas's own resolution
  // now (frame rate is capped separately, per-sender — see
  // applySenderQualityParams in createPresenter). "low" is the extra
  // tier the manual quality selector adds on top of the two automatic
  // ones (see setQualityOverride in createPresenter).
  function setQualityTier(tier) {
    if (tier === "low") {
      canvas.width = 640;
      canvas.height = 360;
    } else if (tier === "moderate") {
      canvas.width = 854;
      canvas.height = 480;
    } else {
      canvas.width = 1280;
      canvas.height = 720;
    }
  }

  function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    bgVideo.pause();
    bgVideo.srcObject = null;
    bgVideo.remove();
    track.stop();
  }

  return { track, setBackgroundStream, setWhiteboardSource, setQualityTier, stop };
}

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
  let activeAudioTrack = null; // the current outgoing microphone track — see replaceAudioTrack

  // See createBroadcastCompositor above — every outgoing video frame
  // (camera, screen-share, or whiteboard) is drawn onto one canvas, and
  // its captureStream() track is the ONE video track ever sent to
  // viewers. activeVideoTrack is therefore fixed for the whole session —
  // "switching sources" only ever changes what the compositor draws, not
  // which track is attached to each RTCRtpSender.
  const compositor = createBroadcastCompositor();
  const activeVideoTrack = compositor.track;
  let currentQualityTier = "hd"; // "hd" | "moderate" | "low" — the tier actually applied right now
  let qualityOverride = null; // "hd" | "low" | null — a manual pick from the presenter disables auto-stepping (see setQualityOverride)
  let mediaRecorder = null;
  let recordedChunks = [];

  function log(...a) {
    if (onLog) onLog(...a);
  }

  // Real bandwidth/frame-rate caps applied to every RTCRtpSender's own
  // encoding parameters — the standards-based lever the browser's rate
  // control is designed around, replacing the old hand-rolled
  // capture-side frame throttle (see createBroadcastCompositor's own
  // comment on why that caused the reported freezing/compression-noise
  // regression). Figures are per-viewer connection, not aggregate — a
  // lecture with many viewers multiplies this by peers.size in total
  // upload, which is exactly why the viewer-count-based auto-stepping
  // above exists at all.
  const SENDER_QUALITY = {
    hd: { maxBitrate: 1_500_000, maxFramerate: 24 },
    moderate: { maxBitrate: 700_000, maxFramerate: 15 },
    low: { maxBitrate: 300_000, maxFramerate: 10 },
  };

  async function applySenderQualityParams(sender, tier) {
    if (!sender) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
      const { maxBitrate, maxFramerate } = SENDER_QUALITY[tier] || SENDER_QUALITY.hd;
      params.encodings[0].maxBitrate = maxBitrate;
      params.encodings[0].maxFramerate = maxFramerate;
      await sender.setParameters(params);
    } catch (err) {
      // Some browsers reject setParameters before the first negotiation
      // completes (no current encodings yet) — harmless, addTarget's own
      // call (once negotiated) or the next quality-tier change picks it
      // up.
      log("setParameters failed (non-fatal)", err);
    }
  }

  // Steps the composited broadcast's resolution/frame-rate up or down
  // based on how many viewers are currently connected — unless the
  // presenter has picked a manual tier via setQualityOverride, in which
  // case that pick wins outright and this auto-stepping is skipped
  // entirely (see DECISIONS.md "Live lecture recording + whiteboard":
  // the presenter explicitly asked for a "pick high when I have data,
  // low when I don't" override, not just a suggestion layered under the
  // existing automatic behavior).
  function applyQualityTier() {
    const nextTier = qualityOverride || (peers.size > ADAPTIVE_VIEWER_THRESHOLD ? "moderate" : "hd");
    if (nextTier === currentQualityTier) return;
    currentQualityTier = nextTier;
    compositor.setQualityTier(nextTier);
    for (const sender of videoSenders.values()) applySenderQualityParams(sender, nextTier);
    log("quality tier ->", nextTier, qualityOverride ? "(manual)" : `(${peers.size} viewers)`);
  }

  // Presenter-driven manual override (the video-quality selector in
  // LectureLive.jsx) — "high" maps to the hd tier, "low" to the existing
  // moderate constants (renamed "low" in the UI, since from the
  // presenter's side there are now only two choices, not three).
  // Passing null hands control back to the automatic viewer-count
  // stepping above.
  function setQualityOverride(tier) {
    qualityOverride = tier === "low" ? "moderate" : tier === "high" ? "hd" : null;
    applyQualityTier();
  }

  // Draws the whiteboard canvas instead of the camera/screen background
  // whenever it's open (see Whiteboard.jsx) — pass null to go back to
  // showing the background source. Nothing else in this module needs to
  // change: the outgoing track (activeVideoTrack) never changes identity.
  function setWhiteboardSource(canvasEl) {
    compositor.setWhiteboardSource(canvasEl);
  }

  // Continuous recording of the whole session (see DECISIONS.md "Live
  // lecture recording + whiteboard") — one MediaRecorder over the
  // compositor's own video track (so it survives every camera/screen/
  // whiteboard swap untouched) plus whichever mic track is active right
  // now. Known limitation: if the presenter switches microphones
  // mid-lecture (switchMic in LectureLive.jsx), the recording keeps the
  // ORIGINAL mic track — replaceAudioTrack only re-points what viewers
  // hear live, not this already-started recorder's own stream. Good
  // enough for now since switching mics mid-lecture is rare; a future
  // pass could restart the recorder segment-per-mic-switch if that turns
  // out to matter in practice.
  function startRecording() {
    if (mediaRecorder) return;
    const tracks = [compositor.track];
    if (activeAudioTrack) tracks.push(activeAudioTrack);
    const recordingStream = new MediaStream(tracks);
    try {
      mediaRecorder = new MediaRecorder(recordingStream, { mimeType: "video/webm;codecs=vp8,opus" });
    } catch {
      try {
        mediaRecorder = new MediaRecorder(recordingStream); // let the browser pick a supported mimeType
      } catch (err) {
        log("MediaRecorder unavailable, no recording will be made:", err);
        return;
      }
    }
    recordedChunks = [];
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.start(1000); // 1s timeslices, so a crash mid-lecture still leaves most of the recording in chunks already fired
  }

  // Stops recording and resolves with the assembled Blob (or null if
  // nothing was recorded/MediaRecorder wasn't available) — the caller
  // (LectureLive.jsx's endLecture) uploads it via staffApi.uploadLiveRecording.
  function stopRecording() {
    return new Promise((resolve) => {
      if (!mediaRecorder || mediaRecorder.state === "inactive") return resolve(null);
      mediaRecorder.onstop = () => {
        const blob = recordedChunks.length ? new Blob(recordedChunks, { type: "video/webm" }) : null;
        recordedChunks = [];
        mediaRecorder = null;
        resolve(blob);
      };
      mediaRecorder.stop();
    });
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
    // A brand-new sender starts with no encoding caps of its own — apply
    // whatever tier is already in effect so a viewer joining mid-lecture
    // gets the same quality cap as everyone already connected, not an
    // uncapped sender until the next tier change happens to fire.
    applySenderQualityParams(videoTransceiver.sender, currentQualityTier);

    if (activeAudioTrack) audioTransceiver.sender.replaceTrack(activeAudioTrack);
    if (activeVideoTrack && wantsVideo) videoTransceiver.sender.replaceTrack(activeVideoTrack);

    pc.onicecandidate = (e) => {
      if (e.candidate) send({ type: "presenter-ice", lectureId, targetId: id, candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      log("presenter pc", id, pc.connectionState);
      // The pre-negotiation applySenderQualityParams call above can
      // silently no-op on some browsers (no encodings to set params on
      // yet) — re-apply once the connection is actually up, so a viewer
      // never ends up permanently uncapped just because the first
      // attempt landed too early.
      if (pc.connectionState === "connected") applySenderQualityParams(videoTransceiver.sender, currentQualityTier);
    };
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
    // The raw camera track becomes the compositor's background layer
    // rather than the outgoing track itself — see createBroadcastCompositor
    // above. activeVideoTrack (the compositor's own track) never changes,
    // so every sender only ever needs replaceTrack called on it once,
    // here, the first time it has no track at all.
    compositor.setBackgroundStream(stream);
    activeAudioTrack = stream?.getAudioTracks()[0] || null;
    for (const [id, sender] of audioSenders) {
      if (!sender.track && activeAudioTrack) sender.replaceTrack(activeAudioTrack);
    }
    for (const [id, sender] of videoSenders) {
      if (!sender.track && videoWanted.get(id) !== false) sender.replaceTrack(activeVideoTrack);
    }
    applyQualityTier();
  }

  // Swap the outgoing video source (camera <-> screen share) — just
  // re-points what the compositor draws each frame; the outgoing track
  // itself (activeVideoTrack) never changes, so there's no sender to
  // touch and no renegotiation, same as before this compositor existed.
  // `kind` is accepted for backward compatibility with existing callers
  // (LectureLive.jsx) but no longer changes which constraint tier
  // applies — quality is now controlled by applyQualityTier/
  // setQualityOverride alone, uniformly across camera/screen/whiteboard.
  function replaceVideoTrack(track, kind = "camera") {
    const stream = track ? new MediaStream([track]) : null;
    compositor.setBackgroundStream(stream);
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

  // Closes peer connections only — deliberately leaves the compositor
  // and any in-progress recording running. This is called both on a
  // true teardown (component unmount) AND on a temporary one (the
  // lecturer handing the floor to a student — see LectureLive.jsx's
  // becomeReceiver): in the floor-handoff case, setLocalStream/addTarget
  // get called again the moment the floor comes back, and the
  // compositor/recorder need to still be alive for that to work. Killing
  // the recording specifically on every floor handoff would silently
  // truncate it, which is worse than the alternative (the recording
  // just holds its last frame while a student presents instead — see
  // destroyMedia for the real, one-time teardown).
  function stop() {
    for (const pc of peers.values()) pc.close();
    peers.clear();
    videoSenders.clear();
    audioSenders.clear();
    videoWanted.clear();
  }

  // The real, final teardown — call once, on unmount, never on a
  // temporary floor handoff (see stop() above). Stops the compositor's
  // rAF loop/canvas track and, if a recording is still running, stops it
  // too (its Blob is available via stopRecording()'s own return value if
  // called first — call that BEFORE this if you need the Blob).
  function destroyMedia() {
    compositor.stop();
    if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  }

  return {
    addTarget,
    removeTarget,
    handleAnswer,
    handleIce,
    setLocalStream,
    replaceVideoTrack,
    replaceAudioTrack,
    setTargetVideoPref,
    setWhiteboardSource,
    setQualityOverride,
    startRecording,
    stopRecording,
    stop,
    destroyMedia,
  };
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
