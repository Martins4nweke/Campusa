import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LectureChat from "../components/LectureChat.jsx";
import { ReactionPicker, ReactionOverlay, REACTION_TTL_MS } from "../components/LectureReactions.jsx";
import { examinerApi, getStoredExaminer, getToken } from "../lib/examinerApi.js";
import { openSignalingSocket } from "../lib/rtc.js";
import { createPresenter, createReceiver, CAMERA_CONSTRAINTS, SCREEN_CONSTRAINTS } from "../lib/classroomRtc.js";
import "./ExaminerDashboard.css";
import "./Classroom.css";

// The lecturer's classroom page. By default the lecturer holds the
// floor (camera OR screen-share, swapped in place via replaceTrack) and
// broadcasts to every connected student — but the floor can be handed to
// a student instead (see "Give floor" in the participant list below),
// at which point this page switches to *receiving* that student's
// stream, same as a viewer would. Only one person presents at a time;
// see ws/signaling.js's "floor control" section and DECISIONS.md
// "Classroom: presenter handoff" for why.
export default function LectureLive() {
  const navigate = useNavigate();
  const { lectureId } = useParams();
  const examiner = getStoredExaminer();

  const [lecture, setLecture] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("connecting"); // connecting | live | ended | not-live
  const [participants, setParticipants] = useState([]);
  const [messages, setMessages] = useState([]);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [mode, setMode] = useState("presenting"); // presenting | receiving
  const [presenterName, setPresenterName] = useState(null); // who I'm receiving from, when not presenting
  const [audioOnly, setAudioOnly] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [videoDevices, setVideoDevices] = useState([]);
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [selectedMicId, setSelectedMicId] = useState("");
  const [reactions, setReactions] = useState([]);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const wsRef = useRef(null);
  const reactionIdRef = useRef(0);
  const presenterRef = useRef(null);
  const receiverRef = useRef(null);
  const camStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const activeVideoTrackRef = useRef(null);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    examinerApi.getLecture(lectureId).then(({ lecture }) => setLecture(lecture)).catch((err) => setError(err.message));
    examinerApi.getLectureChat(lectureId).then(({ messages }) => setMessages(messages)).catch(() => {});
  }, [lectureId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Navigating away with the browser's own Back/Forward buttons (not an
  // in-app link) can restore this page from the browser's back-forward
  // cache (bfcache) instead of truly reloading it — see the matching
  // comment in LectureWatch.jsx for the full explanation. Same fix here:
  // a lecturer's broadcast connection is exactly as vulnerable to this
  // as a student's viewing connection is.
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

  // Adds one floating emoji to the overlay and lets it expire itself —
  // see LectureReactions.jsx for why this is fed by the server's
  // broadcast (including the sender's own reaction) rather than added
  // optimistically on click.
  function addReaction(emoji, name) {
    const id = ++reactionIdRef.current;
    setReactions((prev) => [...prev, { id, emoji, name, x: Math.random() * 70 + 15 }]);
    setTimeout(() => setReactions((prev) => prev.filter((r) => r.id !== id)), REACTION_TTL_MS);
  }

  function sendReaction(emoji) {
    send({ type: "lecture-reaction", lectureId, emoji });
  }

  function toggleHandFor(viewerId) {
    send({ type: "lower-hand", lectureId, viewerId });
  }

  // Listing devices only returns real labels ("Logitech BRIO", not just
  // "Camera 1") once the browser has already granted mic/camera access
  // at least once — which by the time this is called (right after the
  // initial getUserMedia in setup()) it has. Re-called on devicechange
  // too, so plugging in a USB webcam/headset mid-lecture shows up in the
  // pickers without needing a page refresh.
  async function refreshDeviceList() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setVideoDevices(devices.filter((d) => d.kind === "videoinput"));
      setAudioDevices(devices.filter((d) => d.kind === "audioinput"));
    } catch {
      /* enumerateDevices can fail in some embedded/older browser contexts — the pickers just stay empty */
    }
  }

  function stopAllMedia() {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
  }

  function becomeReceiver(newPresenterId, newPresenterName) {
    presenterRef.current?.stop();
    setMode("receiving");
    setPresenterName(newPresenterName || (newPresenterId === "lecturer" ? "the lecturer" : "a student"));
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

  function becomePresenter(roster) {
    receiverRef.current?.stop();
    setMode("presenting");
    setPresenterName(null);
    setNeedsAudioUnlock(false);
    if (localVideoRef.current) localVideoRef.current.srcObject = camStreamRef.current;
    presenterRef.current.setLocalStream(camStreamRef.current);
    for (const p of roster || []) presenterRef.current.addTarget(p.id, p.wantsVideo);
  }

  const setup = useCallback(async () => {
    try {
      const cam = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
      camStreamRef.current = cam;
      activeVideoTrackRef.current = cam.getVideoTracks()[0] || null;
      if (localVideoRef.current) localVideoRef.current.srcObject = cam;
      setSelectedCameraId(cam.getVideoTracks()[0]?.getSettings().deviceId || "");
      setSelectedMicId(cam.getAudioTracks()[0]?.getSettings().deviceId || "");
      refreshDeviceList();
      navigator.mediaDevices.addEventListener?.("devicechange", refreshDeviceList);
    } catch (err) {
      setError(`Couldn't access camera/microphone: ${err.message}`);
      return;
    }

    const ws = openSignalingSocket();
    wsRef.current = ws;
    // onLog wired to console.log so a connection drop shows up as a
    // "failed"/"disconnected" state transition in DevTools instead of
    // silently going dark with nothing to diagnose from.
    presenterRef.current = createPresenter({ lectureId, send, onLog: (...a) => console.log("[classroom]", ...a) });
    receiverRef.current = createReceiver({
      send: (m) => send({ ...m, lectureId }),
      onLog: (...a) => console.log("[classroom]", ...a),
      onTrack: (stream) => {
        if (!remoteVideoRef.current) return;
        remoteVideoRef.current.srcObject = stream;
        // The `autoPlay` attribute alone isn't reliable here: this
        // video is unmuted (it needs to carry the presenter's audio),
        // and browsers routinely block autoplay of unmuted media that
        // isn't started from a fresh click — which this isn't, since
        // the stream only exists once the WebRTC handshake finishes,
        // well after whatever click got this student onto the page.
        // When that happens the element just sits there silently
        // (looks "connected" but plays nothing), so call play()
        // explicitly and surface a one-tap unlock button on failure
        // instead of leaving the student wondering why there's no
        // audio.
        remoteVideoRef.current.play().catch(() => setNeedsAudioUnlock(true));
      },
    });

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "register-lecturer", token: getToken(), lectureId }));
    };
    ws.onerror = () => setError("Connection to the classroom relay failed.");
    ws.onmessage = async (evt) => {
      const msg = JSON.parse(evt.data);
      switch (msg.type) {
        case "lecturer-registered":
          setStatus("live");
          if (msg.presenterId === "lecturer") becomePresenter(msg.participants);
          else becomeReceiver(msg.presenterId, msg.presenterName);
          break;
        case "lecture-auth-error":
        case "lecture-not-live":
          // Either way, this browser is not going to be broadcasting —
          // release the camera/mic immediately rather than leaving the
          // camera light on and full presenting controls up for a
          // connection that was refused. See render logic below: the
          // "not-live" status shows a plain message + a way back to
          // Classroom instead of the live stage.
          setError(msg.message);
          setStatus("not-live");
          stopAllMedia();
          break;
        case "participant-joined":
          // The server only ever sends this to whoever currently holds
          // the floor, so receiving it at all means that's me right now
          // — no need to check local state (which would be stale inside
          // this closure anyway, since `setup` only runs once).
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
          // Could be either side depending on current mode — try the one
          // that's actually active; the other is a no-op (no matching pc).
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
        case "lecture-ended":
          setStatus("ended");
          presenterRef.current?.stop();
          receiverRef.current?.stop();
          camStreamRef.current?.getTracks().forEach((t) => t.stop());
          screenStreamRef.current?.getTracks().forEach((t) => t.stop());
          break;
        default:
          break;
      }
    };
  }, [lectureId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setup();
    return () => {
      wsRef.current?.close();
      presenterRef.current?.stop();
      receiverRef.current?.stop();
      stopAllMedia();
      navigator.mediaDevices.removeEventListener?.("devicechange", refreshDeviceList);
    };
  }, [setup]); // eslint-disable-line react-hooks/exhaustive-deps

  // Switch which physical camera feeds the broadcast — stops the old
  // video track, starts a fresh one from the chosen device, and pushes
  // it to every connected viewer via replaceTrack (no renegotiation).
  // If a screen share is currently live, the new camera becomes active
  // as soon as the screen share stops (stopScreenShare already reads
  // camStreamRef's current video track), not immediately.
  async function switchCamera(deviceId) {
    if (!deviceId || deviceId === selectedCameraId) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { ...CAMERA_CONSTRAINTS.video, deviceId: { exact: deviceId } },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const oldTrack = camStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        camStreamRef.current.removeTrack(oldTrack);
      }
      camStreamRef.current.addTrack(newTrack);
      newTrack.enabled = camOn;
      setSelectedCameraId(deviceId);
      if (!sharingScreen) {
        activeVideoTrackRef.current = newTrack;
        if (localVideoRef.current) localVideoRef.current.srcObject = camStreamRef.current;
        presenterRef.current.replaceVideoTrack(newTrack, "camera");
      }
    } catch (err) {
      setError(`Couldn't switch camera: ${err.message}`);
    }
  }

  // Same idea for the microphone — independent of the video swap above,
  // since a presenter might want to change one without the other (e.g.
  // plugging in a headset mid-lecture without touching the camera).
  async function switchMic(deviceId) {
    if (!deviceId || deviceId === selectedMicId) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
      const newTrack = newStream.getAudioTracks()[0];
      const oldTrack = camStreamRef.current?.getAudioTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        camStreamRef.current.removeTrack(oldTrack);
      }
      camStreamRef.current.addTrack(newTrack);
      newTrack.enabled = micOn;
      setSelectedMicId(deviceId);
      presenterRef.current.replaceAudioTrack(newTrack);
    } catch (err) {
      setError(`Couldn't switch microphone: ${err.message}`);
    }
  }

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
      activeVideoTrackRef.current = track;
      presenterRef.current.replaceVideoTrack(track, "screen");
      if (localVideoRef.current) localVideoRef.current.srcObject = screen;
      track.onended = () => stopScreenShare();
      setSharingScreen(true);
    } else {
      stopScreenShare();
    }
  }

  function stopScreenShare() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    const camTrack = camStreamRef.current?.getVideoTracks()[0] || null;
    activeVideoTrackRef.current = camTrack;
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
    if (!t || sharingScreen) return; // don't fight the screen-share swap
    t.enabled = !t.enabled;
    setCamOn(t.enabled);
  }

  function toggleAudioOnly() {
    const next = !audioOnly;
    setAudioOnly(next);
    send({ type: "set-video-pref", lectureId, wantsVideo: !next });
  }

  function giveFloor(viewerId) {
    send({ type: "grant-floor", lectureId, viewerId });
  }

  function takeFloorBack() {
    send({ type: "revoke-floor", lectureId });
  }

  function sendChat(body) {
    send({ type: "lecture-chat", lectureId, body });
  }

  async function endLecture() {
    if (!confirm("End this lecture? Students will be disconnected and a CA quiz will be generated from your notes.")) return;
    setEnding(true);
    setError(null);
    try {
      await examinerApi.endLecture(lectureId);
      setStatus("ended");
      navigate(`/examiner/classroom`);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnding(false);
    }
  }

  if (!examiner) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{examiner.institutionName}</span>
          <span className="dash-exam-name mono">{lecture ? lecture.title : "Live lecture"}</span>
        </div>
        <div className="dash-header-right">
          <span className={`lecture-status-chip ${status === "live" ? "live" : status === "ended" ? "ended" : "scheduled"}`}>{status}</span>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div style={{ padding: "20px 22px 40px", maxWidth: 1280, margin: "0 auto" }}>
        {status === "ended" || status === "not-live" ? (
          <div className="card builder-card">
            <p>{status === "ended" ? "This lecture has ended." : (error || "This lecture isn't live right now.")}</p>
            <button className="btn primary" onClick={() => navigate("/examiner/classroom")}>Back to Classroom</button>
          </div>
        ) : (
          <div className="lecture-stage">
            <div>
              <div className="video-tile">
                {mode === "presenting" ? (
                  <>
                    <video ref={localVideoRef} autoPlay muted playsInline />
                    {/* The lecturer's own broadcast previously had no on-video
                        identification at all — students only saw a bare video
                        tile. Showing "<name> — <lecture title>" here (visible to
                        the lecturer too, as a WYSIWYG check of what's on air)
                        matters more once co-teaching lets several named
                        lecturers run lectures on the same course. */}
                    <div className="video-tile-badge">{examiner.fullName}{lecture ? ` — ${lecture.title}` : ""}</div>
                  </>
                ) : (
                  <>
                    <video ref={remoteVideoRef} autoPlay playsInline style={{ display: audioOnly ? "none" : "block" }} />
                    <div className="video-tile-badge">{presenterName}{lecture ? ` — ${lecture.title}` : ""}</div>
                    {audioOnly && <div className="video-tile-empty">Audio only — video paused to save data</div>}
                    {needsAudioUnlock && (
                      <div className="audio-unlock-overlay">
                        <button className="audio-unlock-btn" onClick={unlockAudio}>🔊 Tap to enable audio</button>
                      </div>
                    )}
                  </>
                )}
                <ReactionOverlay reactions={reactions} />
              </div>
              <div className="lecture-controls">
                {mode === "presenting" ? (
                  <>
                    <button className="btn" onClick={toggleMic}>{micOn ? "Mute mic" : "Unmute mic"}</button>
                    <button className="btn" onClick={toggleCam} disabled={sharingScreen}>{camOn ? "Turn camera off" : "Turn camera on"}</button>
                    <button className="btn" onClick={toggleScreenShare}>{sharingScreen ? "Stop screen share" : "Share screen"}</button>
                    <select className="btn device-select" value={selectedCameraId} onChange={(e) => switchCamera(e.target.value)} title="Camera">
                      {videoDevices.length === 0 && <option value="">Camera</option>}
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>
                      ))}
                    </select>
                    <select className="btn device-select" value={selectedMicId} onChange={(e) => switchMic(e.target.value)} title="Microphone">
                      {audioDevices.length === 0 && <option value="">Microphone</option>}
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>
                      ))}
                    </select>
                  </>
                ) : (
                  <>
                    <button className="btn primary" onClick={takeFloorBack}>Take back the floor</button>
                    <button className="btn" onClick={toggleAudioOnly}>{audioOnly ? "Turn video back on" : "Audio only (save data)"}</button>
                  </>
                )}
                <ReactionPicker onSend={sendReaction} disabled={status !== "live"} />
                {lecture?.created_by === examiner.id && (
                  <button className="btn" style={{ background: "#a30000", color: "#fff", borderColor: "#a30000" }} disabled={ending} onClick={endLecture}>
                    {ending ? "Ending…" : "End lecture"}
                  </button>
                )}
              </div>
            </div>

            <div className="lecture-side-panel">
              <div className="card builder-card">
                <span className="eyebrow">Participants ({participants.length})</span>
                <div className="participant-list">
                  {participants.map((p) => (
                    <div key={p.viewerId} className="participant-row">
                      <span className={`participant-chip ${p.presenting ? "presenting" : ""}`}>{p.name}{p.presenting ? " · presenting" : ""}</span>
                      {p.handRaised && (
                        <button className="hand-badge" title={`${p.name} raised their hand — click to acknowledge`} onClick={() => toggleHandFor(p.viewerId)}>
                          ✋
                        </button>
                      )}
                      {!p.presenting && (
                        <button className="btn tiny" onClick={() => giveFloor(p.viewerId)}>Give floor</button>
                      )}
                    </div>
                  ))}
                  {participants.length === 0 && <p className="dash-sub">No students have joined yet.</p>}
                </div>
              </div>
              <LectureChat messages={messages} onSend={sendChat} disabled={status !== "live"} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
