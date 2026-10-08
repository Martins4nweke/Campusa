import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LectureChat from "../components/LectureChat.jsx";
import { ReactionPicker, ReactionOverlay, REACTION_TTL_MS } from "../components/LectureReactions.jsx";
import { lectureApi } from "../lib/lectureApi.js";
import { openSignalingSocket } from "../lib/rtc.js";
import { createPresenter, createReceiver, CAMERA_CONSTRAINTS, SCREEN_CONSTRAINTS } from "../lib/classroomRtc.js";
import "./StaffDashboard.css";
import "./Classroom.css";
import { useAttendancePing } from "../lib/useAttendancePing.js";

// Student side of Classroom. A 'recorded' lecture is just a <video>
// player against the signed URL the server hands back — and generally
// the more data-friendly choice, since it can be watched at whatever
// pace and quality suits a slow connection rather than needing a live
// stream to keep up in real time.
//
// A 'live' one normally just *receives* the lecturer's stream (one
// RTCPeerConnection, same star topology as before) — but the lecturer
// can grant this student the floor to present instead (screen-share or
// camera), at which point this page switches into the same broadcaster
// role LectureLive.jsx uses. Only one participant presents at a time;
// see ws/signaling.js's "floor control" section.
export default function LectureWatch() {
  const { attendanceId } = useParams();
  const navigate = useNavigate();
  const [lecture, setLecture] = useState(null);
  useAttendancePing(attendanceId, lecture?.kind === "live" && lecture?.status === "live");
  const [videoUrl, setVideoUrl] = useState(null);
  const [boardSnapshots, setBoardSnapshots] = useState([]);
  const [error, setError] = useState(null);
  const [liveStatus, setLiveStatus] = useState("connecting"); // connecting | live | ended | waiting
  const [participants, setParticipants] = useState([]);
  const [viewerId, setViewerId] = useState(null);
  const [reactions, setReactions] = useState([]);
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState("receiving"); // receiving | presenting
  const [presenterName, setPresenterName] = useState(null);
  // Whether the CURRENT presenter is the lecturer, as opposed to a
  // student who was granted the floor — used to avoid showing a
  // misleading "lecturer disconnected" overlay on top of a student's
  // still-perfectly-fine live video just because the lecturer's own
  // control connection happened to drop (see the "lecturer-disconnected"
  // handler below).
  const [presenterIsLecturer, setPresenterIsLecturer] = useState(true);
  const [audioOnly, setAudioOnly] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [mediaError, setMediaError] = useState(null);

  const remoteVideoRef = useRef(null);
  const localVideoRef = useRef(null);
  const wsRef = useRef(null);
  const presenterRef = useRef(null);
  const receiverRef = useRef(null);
  const camStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const reactionIdRef = useRef(0);
  // Bumped by both becomeReceiver and becomePresenter — see
  // becomePresenter's own comment below for why this exists: a floor
  // grant→revoke arriving fast enough (a lecturer clicking give/take
  // floor back to back) can otherwise let a stale, still-pending
  // becomePresenter() call finish its work *after* a newer
  // becomeReceiver() already tore things down, corrupting state on top
  // of a clean teardown instead of being a no-op.
  const floorTokenRef = useRef(0);

  // Derived, not its own state — the participant roster (kept in sync
  // by the server's "lecture-participants" broadcast) is the source of
  // truth for hand-raised state, same as it already is for "presenting"
  // — this just reads this student's own row out of it.
  const handRaised = !!participants.find((p) => p.viewerId === viewerId)?.handRaised;

  const load = useCallback(() => {
    lectureApi
      .getContext(attendanceId)
      .then(({ lecture, videoUrl, boardSnapshots }) => {
        setLecture(lecture);
        setVideoUrl(videoUrl);
        setBoardSnapshots(boardSnapshots || []);
        // A 'live' lecture that already ended before this student ever
        // opened the page (they clicked "Watch recording" from the
        // portal, not "Join live") never goes through the WS
        // live->ended transition below (that effect only even connects
        // while status === 'live' — see its own guard) — so liveStatus
        // needs setting directly from the fetched lecture here, or the
        // page would sit on "connecting" forever instead of showing the
        // recording.
        if (lecture.kind === "live" && lecture.status === "ended") setLiveStatus("ended");
      })
      .catch((err) => setError(err.message));
    lectureApi.getChat(attendanceId).then(({ messages }) => setMessages(messages)).catch(() => {});
  }, [attendanceId]);

  useEffect(() => {
    load();
  }, [load]);

  // The lecturer's browser uploads the whole-session recording only
  // AFTER the /end call returns (see LectureLive.jsx's endLecture) — so
  // the "lecture-ended" broadcast this page receives below normally
  // arrives before the recording is actually in Storage yet. Re-fetch a
  // few times, a few seconds apart, once this lecture shows as ended, so
  // the recording appears without the student needing to refresh
  // themselves. Harmless to keep polling briefly even if the lecture was
  // already 'recorded'-kind (load() just returns the same thing again).
  useEffect(() => {
    if (liveStatus !== "ended") return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      load();
      if (attempts >= 5) clearInterval(timer);
    }, 4000);
    return () => clearInterval(timer);
  }, [liveStatus, load]);

  // Navigating away with the browser's own Back/Forward buttons (not
  // an in-app link) can restore this page from the browser's
  // back-forward cache (bfcache) instead of truly reloading it — the
  // page gets frozen rather than unmounted, the browser silently closes
  // the WebSocket and WebRTC connections underneath it while frozen,
  // and on restore the page just looks alive with a dead connection:
  // no React effect re-runs, nothing reconnects. `pageshow`'s
  // `persisted` flag is exactly the signal for "this was a bfcache
  // restore, not a fresh load" — forcing a real reload here is the
  // simplest reliable fix (reconnecting in place would mean carefully
  // resetting every ref/state this page owns by hand, and getting that
  // wrong silently is worse than a visible reload).
  useEffect(() => {
    function handlePageShow(e) {
      if (e.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  function send(msg) {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(msg));
  }

  // Adds one floating emoji to the overlay — see LectureReactions.jsx
  // for why this is fed by the server's broadcast (including the
  // sender's own reaction) rather than added optimistically on click.
  function addReaction(emoji, name) {
    const id = ++reactionIdRef.current;
    setReactions((prev) => [...prev, { id, emoji, name, x: Math.random() * 70 + 15 }]);
    setTimeout(() => setReactions((prev) => prev.filter((r) => r.id !== id)), REACTION_TTL_MS);
  }

  function sendReaction(emoji) {
    send({ type: "lecture-reaction", lectureId: lecture.id, emoji });
  }

  function toggleHand() {
    send({ type: "raise-hand", lectureId: lecture.id, raised: !handRaised });
  }

  function becomeReceiver(newPresenterId, newPresenterName) {
    floorTokenRef.current++; // supersede any in-flight becomePresenter() — see its comment
    // Always safe to call even if I wasn't presenting — stopPresenting()
    // just no-ops on already-null streams. (Can't gate this on the
    // `mode` state here: this runs inside a WS handler set up once by
    // the effect below, so `mode` would be stale.)
    stopPresenting();
    presenterRef.current?.stop();
    setMode("receiving");
    setPresenterName(newPresenterName || "the lecturer");
    setPresenterIsLecturer(newPresenterId === "lecturer" || !newPresenterId);
    setAudioOnly(false);
    setNeedsAudioUnlock(false);
  }

  // A real click, so the browser will always allow the play() this
  // triggers — see the onTrack handler below for why this can be
  // needed at all.
  function unlockAudio() {
    remoteVideoRef.current
      ?.play()
      .then(() => setNeedsAudioUnlock(false))
      .catch(() => {});
  }

  async function becomePresenter(roster) {
    const myToken = ++floorTokenRef.current;
    receiverRef.current?.stop();
    setMediaError(null);
    setNeedsAudioUnlock(false);
    let cam = null;
    try {
      cam = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
    } catch (err) {
      // Still check staleness below even on failure — a lecturer who
      // already took the floor back doesn't need to see this error.
      if (floorTokenRef.current === myToken) {
        setMediaError(`Couldn't access your camera/microphone (${err.message}). You can still share your screen — use chat if you need to say something, since your mic isn't available.`);
      }
    }
    // getUserMedia above can take a while (a permission prompt the
    // student has to click through), which is plenty of time for the
    // lecturer to revoke the floor again before this resumes — a fast
    // grant→revoke "back and forth". If that happened, floorTokenRef
    // has already moved on (becomeReceiver bumped it) and this call is
    // stale: applying its effects now would flip the student back into
    // "presenting" mode and start hanging peer connections off a
    // presenter object that was just torn down, on top of a teardown
    // that already completed correctly — exactly the kind of corrupted,
    // frozen-looking state this guard exists to prevent. Release the
    // now-orphaned camera/mic and stop here instead.
    if (floorTokenRef.current !== myToken) {
      cam?.getTracks().forEach((t) => t.stop());
      return;
    }
    camStreamRef.current = cam;
    if (cam && localVideoRef.current) localVideoRef.current.srcObject = cam;
    setMode("presenting");
    setPresenterIsLecturer(false);
    presenterRef.current.setLocalStream(camStreamRef.current);
    for (const p of roster || []) presenterRef.current.addTarget(p.id, p.wantsVideo);
  }

  function stopPresenting() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setSharingScreen(false);
  }

  // Explicit "Leave lecture" (see DECISIONS.md "Live lecture: leave
  // button + lecturer notification") — records left_at on the
  // attendance row (POST .../leave, which already existed but had no
  // caller until now), stops any local camera/mic/screen-share, and
  // closes the signaling socket. Closing the socket is what makes the
  // lecturer's page find out in real time: ws/signaling.js's own
  // "close" handler removes this viewer from the room's roster and
  // sends the lecturer a named "viewer-left" notice — same server-side
  // path an accidental disconnect (closed tab, dropped wifi) already
  // went through, this just triggers it on purpose instead of by
  // surprise. Navigating away unmounts the page, whose own effect
  // cleanup would do the same teardown a second time — harmless
  // (closing an already-closed socket / stopping already-stopped
  // tracks is a no-op) but this way it also actually leaves before that
  // unmount happens, in case navigation is ever slow.
  function leaveLecture() {
    lectureApi.leave(attendanceId).catch(() => {
      /* best-effort — an attendance record is nice-to-have, not a reason to block leaving */
    });
    stopPresenting();
    presenterRef.current?.stop();
    receiverRef.current?.stop();
    wsRef.current?.close();
    navigate("/student");
  }

  useEffect(() => {
    if (!lecture || lecture.kind !== "live" || lecture.status !== "live") return;

    const ws = openSignalingSocket();
    wsRef.current = ws;
    // onLog wired to console.log so a connection drop shows up as a
    // "failed"/"disconnected" state transition in DevTools instead of
    // silently going dark with nothing to diagnose from.
    presenterRef.current = createPresenter({ lectureId: lecture.id, send, onLog: (...a) => console.log("[classroom]", ...a) });
    receiverRef.current = createReceiver({
      send: (m) => send({ ...m, lectureId: lecture.id }),
      onLog: (...a) => console.log("[classroom]", ...a),
      onTrack: (stream) => {
        if (!remoteVideoRef.current) return;
        remoteVideoRef.current.srcObject = stream;
        // Same autoplay-with-audio caveat as LectureLive.jsx: this
        // video is unmuted (it carries the presenter's audio) and the
        // stream only arrives once the WebRTC handshake completes,
        // well after whatever click got this student onto the page —
        // so the browser can silently refuse to autoplay it. Call
        // play() explicitly and surface a one-tap unlock button if it
        // gets rejected, instead of leaving a student "connected" with
        // no sound and no explanation.
        remoteVideoRef.current.play().catch(() => setNeedsAudioUnlock(true));
      },
    });

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "register-viewer", lectureId: lecture.id, attendanceId }));
    };
    ws.onerror = () => setError("Connection to the classroom relay failed.");
    ws.onmessage = async (evt) => {
      const msg = JSON.parse(evt.data);
      switch (msg.type) {
        case "viewer-registered":
          setLiveStatus("live");
          setViewerId(msg.viewerId);
          if (msg.presenterId && msg.presenterId !== "lecturer") setPresenterName(msg.presenterName);
          setPresenterIsLecturer(!msg.presenterId || msg.presenterId === "lecturer");
          break;
        case "lecture-auth-error":
        case "lecture-not-live":
          // The initial page load already checked lecture.status === "live"
          // before even opening this socket (see the effect's guard
          // above), but that value can go stale between that fetch and
          // this WS registering (the lecture ended in the meantime) —
          // the server re-checks and can still refuse. Either way, stop
          // any camera/mic/screen-share this student had started (if
          // they'd been given the floor) and show the same "ended"
          // screen a normal lecture-ended would, rather than leaving a
          // broken "Connecting…" tile up forever.
          setError(msg.message);
          setLiveStatus("ended");
          stopPresenting();
          break;
        case "participant-joined":
          presenterRef.current.addTarget(msg.id, msg.wantsVideo);
          break;
        case "participant-left":
          presenterRef.current.removeTarget(msg.id);
          break;
        case "peer-video-pref":
          presenterRef.current.setTargetVideoPref(msg.id, msg.wantsVideo);
          break;
        case "presenter-answer":
          await presenterRef.current.handleAnswer(msg.fromId, msg.sdp);
          break;
        case "presenter-offer":
          await receiverRef.current.handleOffer(msg.fromId, msg.sdp);
          break;
        case "presenter-ice":
          await presenterRef.current.handleIce(msg.fromId, msg.candidate);
          await receiverRef.current.handleIce(msg.candidate);
          break;
        case "floor-granted":
          becomePresenter(msg.participants);
          break;
        case "floor-revoked":
          becomeReceiver(msg.presenterId, msg.presenterName);
          break;
        case "presenter-changed":
          becomeReceiver(msg.presenterId, msg.presenterName);
          break;
        case "lecture-participants":
          setParticipants(msg.participants);
          break;
        case "lecture-chat":
          setMessages((prev) => [...prev, msg.message]);
          break;
        case "lecture-reaction":
          addReaction(msg.emoji, msg.name);
          break;
        case "lecturer-disconnected":
          setLiveStatus("waiting");
          break;
        case "lecture-ended":
          setLiveStatus("ended");
          // If I'm mid-presentation when the lecturer ends the lecture,
          // don't leave my camera/mic/screen-share running in the
          // background just because the "ended" screen replaces the
          // controls that would otherwise let me turn them off.
          stopPresenting();
          presenterRef.current?.stop();
          receiverRef.current?.stop();
          break;
        default:
          break;
      }
    };

    return () => {
      ws.close();
      presenterRef.current?.stop();
      receiverRef.current?.stop();
      stopPresenting();
    };
  }, [lecture, attendanceId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleScreenShare() {
    if (!sharingScreen) {
      let screen;
      try {
        screen = await navigator.mediaDevices.getDisplayMedia(SCREEN_CONSTRAINTS);
      } catch {
        return; // picker cancelled
      }
      const track = screen.getVideoTracks()[0];
      screenStreamRef.current = screen;
      presenterRef.current.replaceVideoTrack(track, "screen");
      if (localVideoRef.current) localVideoRef.current.srcObject = screen;
      track.onended = () => stopScreenShareOnly();
      setSharingScreen(true);
    } else {
      stopScreenShareOnly();
    }
  }

  function stopScreenShareOnly() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    const camTrack = camStreamRef.current?.getVideoTracks()[0] || null;
    presenterRef.current.replaceVideoTrack(camTrack, "camera");
    if (localVideoRef.current) localVideoRef.current.srcObject = camStreamRef.current;
    setSharingScreen(false);
  }

  function toggleMic() {
    const t = camStreamRef.current?.getAudioTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    setMicOn(t.enabled);
  }

  function toggleCam() {
    const t = camStreamRef.current?.getVideoTracks()[0];
    if (!t || sharingScreen) return;
    t.enabled = !t.enabled;
    setCamOn(t.enabled);
  }

  function toggleAudioOnly() {
    const next = !audioOnly;
    setAudioOnly(next);
    send({ type: "set-video-pref", lectureId: lecture.id, wantsVideo: !next });
  }

  function giveBackFloor() {
    send({ type: "release-floor", lectureId: lecture.id });
  }

  function sendChat(body) {
    send({ type: "lecture-chat", lectureId: lecture.id, body });
  }

  if (error) {
    return (
      <div className="onboard-shell">
        <Brand size={26} />
        <div className="card onboard-card">
          <div className="error-box">{error}</div>
        </div>
      </div>
    );
  }

  if (!lecture) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{lecture.title}</span>
          <span className="dash-exam-name mono">{lecture.kind === "live" ? "Live lecture" : "Recorded lecture"}</span>
        </div>
        {lecture.kind === "live" && liveStatus !== "ended" && (
          <div className="dash-header-right">
            <button className="btn" onClick={leaveLecture}>Leave lecture</button>
          </div>
        )}
      </header>

      <div style={{ padding: "20px 22px 40px", maxWidth: 1280, margin: "0 auto" }}>
        {lecture.kind === "recorded" ? (
          <div className="card builder-card">
            <p className="data-hint">Recorded lectures usually use less data than joining live — watch whenever and at whatever pace suits your connection.</p>
            {videoUrl ? (
              <video controls src={videoUrl} style={{ width: "100%", borderRadius: 10, background: "#111" }} />
            ) : (
              <p className="dash-sub">Video not available yet.</p>
            )}
            {lecture.notes_text && (
              <div style={{ marginTop: 16 }}>
                <span className="eyebrow">Lecture notes</span>
                <p style={{ whiteSpace: "pre-wrap", fontSize: 13.5 }}>{lecture.notes_text}</p>
              </div>
            )}
          </div>
        ) : liveStatus === "ended" ? (
          <div className="card builder-card">
            <p>This lecture has ended. Watch out for a CA quiz from your lecturer.</p>
            {videoUrl ? (
              <>
                <span className="eyebrow">Recording</span>
                <video controls src={videoUrl} style={{ width: "100%", borderRadius: 10, marginTop: 8, background: "#111" }} />
              </>
            ) : (
              <p className="dash-sub">The recording will appear here shortly.</p>
            )}
            {boardSnapshots.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <span className="dash-sub">Whiteboard snapshots</span>
                <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                  {boardSnapshots.map((s) => (
                    <a key={s.id} href={s.imageUrl} target="_blank" rel="noreferrer" title={`${Math.floor(s.captured_at_seconds / 60)}m${s.captured_at_seconds % 60}s into the lecture`}>
                      <img src={s.imageUrl} alt="Whiteboard snapshot" style={{ width: 120, borderRadius: 6, border: "1px solid var(--border)" }} />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="lecture-stage">
            <div>
              <div className="video-tile">
                {mode === "presenting" ? (
                  <>
                    <video ref={localVideoRef} autoPlay muted playsInline style={{ display: mediaError && !sharingScreen ? "none" : "block" }} />
                    {mediaError && !sharingScreen && <div className="video-tile-empty">Camera unavailable — click "Share screen" below to present</div>}
                    <div className="video-tile-badge">You have the floor</div>
                  </>
                ) : (
                  <>
                    <video ref={remoteVideoRef} autoPlay playsInline style={{ display: audioOnly ? "none" : "block" }} />
                    {liveStatus === "live" && (
                      <div className="video-tile-badge">
                        {presenterName || "the lecturer"}{lecture ? ` — ${lecture.title}` : ""}
                      </div>
                    )}
                    {audioOnly && liveStatus === "live" && <div className="video-tile-empty">Audio only — video paused to save data</div>}
                    {needsAudioUnlock && liveStatus === "live" && (
                      <div className="audio-unlock-overlay">
                        <button className="audio-unlock-btn" onClick={unlockAudio}>🔊 Tap to enable audio</button>
                      </div>
                    )}
                    {liveStatus !== "live" && (liveStatus !== "waiting" || presenterIsLecturer) && (
                      <div className="video-tile-empty">
                        {liveStatus === "waiting" ? "Lecturer disconnected — waiting to reconnect…" : "Connecting…"}
                      </div>
                    )}
                  </>
                )}
                <ReactionOverlay reactions={reactions} />
              </div>
              {mediaError && <div className="error-box" style={{ marginTop: 10 }}>{mediaError}</div>}
              <div className="lecture-controls">
                {mode === "presenting" ? (
                  <>
                    <button className="btn" onClick={toggleMic} disabled={!!mediaError}>{micOn ? "Mute mic" : "Unmute mic"}</button>
                    <button className="btn" onClick={toggleCam} disabled={!!mediaError || sharingScreen}>{camOn ? "Turn camera off" : "Turn camera on"}</button>
                    <button className="btn" onClick={toggleScreenShare}>{sharingScreen ? "Stop screen share" : "Share screen"}</button>
                    <button className="btn primary" onClick={giveBackFloor}>Give back the floor</button>
                  </>
                ) : (
                  liveStatus === "live" && (
                    <>
                      <button className={`btn ${handRaised ? "hand-raised" : ""}`} onClick={toggleHand}>
                        {handRaised ? "✋ Lower hand" : "✋ Raise hand"}
                      </button>
                      <button className="btn" onClick={toggleAudioOnly}>{audioOnly ? "Turn video back on" : "Audio only (save data)"}</button>
                    </>
                  )
                )}
                {liveStatus === "live" && <ReactionPicker onSend={sendReaction} />}
              </div>
            </div>
            <div className="lecture-side-panel">
              <div className="card builder-card">
                <span className="eyebrow">Participants ({participants.length})</span>
                <div className="participant-list">
                  {participants.map((p) => (
                    <div key={p.viewerId} className="participant-row">
                      <span className={`participant-chip ${p.presenting ? "presenting" : ""}`}>{p.name}{p.presenting ? " · presenting" : ""}</span>
                      {p.handRaised && <span className="hand-badge" title={`${p.name} raised their hand`}>✋</span>}
                    </div>
                  ))}
                </div>
              </div>
              <LectureChat messages={messages} onSend={sendChat} disabled={liveStatus !== "live"} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
