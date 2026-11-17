import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Track, RoomEvent, TrackEvent, LocalVideoTrack, ScreenSharePresets, VideoPresets, DisconnectReason } from "livekit-client";
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
  StartAudio,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import "@livekit/components-styles";
import Brand from "../components/Brand.jsx";
import EndLectureDialog from "../components/EndLectureDialog.jsx";
import Whiteboard from "../components/Whiteboard.jsx";
import HybridRoster from "../components/HybridRoster.jsx";
import { LecturerPolls, StudentPoll } from "../components/LecturePolls.jsx";
import { LecturerMedVR, StudentMedVR } from "../components/MedVRLaunch.jsx";
import { DocFullScreen, LecturerDocSync, StudentBoardBeside, StudentDocSync } from "../components/LectureDocs.jsx";
import SplitHandle from "../components/SplitHandle.jsx";
import { staffApi, getToken } from "../lib/staffApi.js";
import { lectureApi } from "../lib/lectureApi.js";
import "./Classroom.css";
import { useAttendancePing } from "../lib/useAttendancePing.js";
import { startRecordingUpload } from "../lib/recordingUploads.js"; // fast End (2026-11-17)
import { beginSegment, addChunk } from "../lib/recordingSafe.js"; // safety copy of the recording (2026-11-17)

// Screen shares and the whiteboard are sent at 720p, 5 frames a second: sharp text, little data.
const SCREEN_SHARE_ENCODING = ScreenSharePresets.h720fps5.encoding;
// Phones get a lighter camera so the lecture stays smooth on mobile data.
const CAMERA_PHONE = (() => {
  try {
    return /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || "");
  } catch {
    return false;
  }
})();

// Meet-style live lecture (LiveKit). Reached at:
//   lecturer: /staff/classroom/live/:lectureId   (also /staff/classroom/meet/:lectureId)
//   student:  /lecture/:attendanceId/meet        (the watch link redirects here while live)
// Everyone can hear everyone. Students join with their microphone off and
// switch it on or off themselves. Chat uses LiveKit's data channel, which
// is never stored, so it disappears when the lecture ends.
// Whiteboard: the lecturer's board is published as a shared screen, so
// students see it big, and a snapshot is saved when it is closed.
// Recording: made in the lecturer's browser (everyone's audio mixed with
// the main picture - board, shared screen or camera) and uploaded after
// the lecture ends, using the same server routes as the original room.
// The original peer-to-peer room is still available at
// /staff/classroom/classic/:lectureId and /lecture/:attendanceId/classic.

const enc = new TextEncoder();
const dec = new TextDecoder();

// Same rule as staffApi.js and lectureApi.js: the live site sets VITE_API_URL,
// local development uses the "/api" proxy.
const BASE = import.meta.env.VITE_API_URL || "/api";

// Kept outside the component so its identity never changes (a changed
// options object would make LiveKit reconnect).
// Camera and sound (2026-10-21). The lecturer picks the camera quality before starting (Classroom page):
//   HD 720p (default)  1280x720 at 30 fps, up to 1.7 Mbps  (phones: 24 fps, up to 1.2 Mbps)
//   Full HD 1080p      1920x1080 at 30 fps, up to 3 Mbps   (needs a good connection and a 1080p camera)
// Video travels over WebRTC (LiveKit). Students get only what they need: simulcast also sends smaller copies,
// adaptive streaming picks the one that fits each student's screen and connection, dynacast stops copies
// nobody watches, and when the connection or computer is strained the frame rate drops before the resolution (a sharp face). Data
// saver still turns video off. Sound: echo cancellation, noise suppression and automatic volume, with voice
// isolation where the browser supports it. The camera's own exposure, white balance and focus are set to
// automatic where the camera allows it (CameraTuner below).
const AUDIO_CAPTURE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true, channelCount: 1 };
function roomOptionsFor(quality) {
  const full = quality === "fullhd" && !CAMERA_PHONE;
  return {
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: {
      resolution: full ? { width: 1920, height: 1080, frameRate: 30 } : CAMERA_PHONE ? { width: 1280, height: 720, frameRate: 24 } : { width: 1280, height: 720, frameRate: 30 },
    },
    audioCaptureDefaults: AUDIO_CAPTURE,
    publishDefaults: {
      simulcast: true,
      videoEncoding: full ? { maxBitrate: 3_000_000, maxFramerate: 30 } : CAMERA_PHONE ? { maxBitrate: 1_200_000, maxFramerate: 24 } : { maxBitrate: 1_700_000, maxFramerate: 30 },
      videoSimulcastLayers: full ? [VideoPresets.h360, VideoPresets.h720] : [VideoPresets.h180, VideoPresets.h360],
      // Keep the face sharp: when the computer is busy (e.g. drawing the 3D lab) or the upload is weak, drop frames
      // before resolution. "balanced" lowered resolution first, so students saw a blurred lecturer.
      degradationPreference: "maintain-resolution",
      dtx: true, // no data while the lecturer is silent
      red: true, // audio survives lost packets on a weak connection
      screenShareEncoding: SCREEN_SHARE_ENCODING,
      // Shared screens (slides) go out as ONE full-size copy, not small copies as well: a student watching
      // in a smaller box (e.g. slides beside the 3D lab) would otherwise get a small, blurry copy of the text.
      // Uses about the same data: each student still receives one copy, and a still slide sends very little.
      screenShareSimulcastLayers: [],
    },
  };
}
// Built once each, so an options object never changes identity (that would make LiveKit reconnect).
const ROOM_OPTIONS_BY_QUALITY = { hd: roomOptionsFor("hd"), fullhd: roomOptionsFor("fullhd") };
export const CAMERA_QUALITY_KEY = "varsitor:lectureCameraQuality";
function storedCameraQuality() {
  try {
    return localStorage.getItem(CAMERA_QUALITY_KEY) === "fullhd" ? "fullhd" : "hd";
  } catch {
    return "hd";
  }
}

// The whiteboard is published as a screen share too, so it needs its own
// screen-share encoding (LiveKit ignores videoEncoding for screen shares).
const BOARD_ENCODING = { maxBitrate: 400000, maxFramerate: 12 };

// True on phones (and small touch tablets), where mobile data is the norm.
function isPhone() {
  try {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === "boolean") {
      return navigator.userAgentData.mobile;
    }
    return /Android|iPhone|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent || "");
  } catch {
    return false;
  }
}

// Shrinks a shared screen to at most 1280x720 at 5 frames a second as soon
// as it is published (the browser captures at full size by default), for
// anyone in the room who shares a screen. The whiteboard keeps its own size.
// Shared screens and the whiteboard are marked as text: on a weak connection the
// frame rate drops first and the text stays sharp (no extra data).
function ScreenShareLimiter() {
  const room = useRoomContext();
  useEffect(() => {
    const limit = (pub) => {
      if (!pub || pub.source !== Track.Source.ScreenShare) return;
      const mst = pub.track && pub.track.mediaStreamTrack;
      try {
        if (mst && "contentHint" in mst) mst.contentHint = "text";
        pub.track?.setDegradationPreference?.("maintain-resolution");
      } catch {
        // older browsers: keep the defaults
      }
      if (pub.trackName === "whiteboard") return;
      if (!mst || !mst.applyConstraints) return;
      mst
        .applyConstraints({ width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 5 } })
        .catch(() => {});
    };
    room.localParticipant.trackPublications.forEach(limit);
    room.on(RoomEvent.LocalTrackPublished, limit);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, limit);
    };
  }, [room]);
  return null;
}

async function postJson(url, body, token) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const floatingBox = {
  position: "absolute",
  zIndex: 5,
  background: "var(--surface)",
  color: "var(--ink)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  boxShadow: "var(--shadow)",
  padding: 10,
  fontSize: 13,
};

// Student-only tools, rendered inside <LiveKitRoom>: raise hand, data saver
// (stops receiving other people's camera video, keeps audio and shared
// screens), and a notice while the lecturer has not joined yet.
function StudentTools({ inRoom = false }) {
  const room = useRoomContext();
  const participants = useParticipants();
  const [raised, setRaised] = useState(false);
  // On by default on phones to save mobile data (Stage 4); a student can
  // switch it off at any time.
  const [autoSaver] = useState(() => isPhone());
  const [dataSaver, setDataSaver] = useState(autoSaver);
  const raisedRef = useRef(false);

  const lecturerPresent = participants.some((p) => String(p.identity).startsWith("staff-"));

  const publishHand = useCallback(
    (value) =>
      room.localParticipant.publishData(enc.encode(JSON.stringify({ raised: value })), {
        reliable: true,
        topic: "hand",
      }),
    [room]
  );

  function toggleHand() {
    const next = !raisedRef.current;
    raisedRef.current = next;
    setRaised(next);
    Promise.resolve(publishHand(next)).catch(() => {});
  }

  useEffect(() => {
    const onData = (payload, participant, kind, topic) => {
      if (topic === "hand-lower") {
        raisedRef.current = false;
        setRaised(false);
      }
    };
    // A lecturer who joins late has not seen an earlier raised hand.
    const onJoin = () => {
      if (raisedRef.current) Promise.resolve(publishHand(true)).catch(() => {});
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantConnected, onJoin);
    };
  }, [room, publishHand]);

  useEffect(() => {
    const apply = () => {
      room.remoteParticipants.forEach((p) => {
        p.trackPublications.forEach((pub) => {
          if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera) {
            pub.setSubscribed(!dataSaver);
          }
        });
      });
    };
    apply();
    room.on(RoomEvent.TrackPublished, apply);
    room.on(RoomEvent.ParticipantConnected, apply);
    return () => {
      room.off(RoomEvent.TrackPublished, apply);
      room.off(RoomEvent.ParticipantConnected, apply);
    };
  }, [room, dataSaver]);

  // Sitting in the classroom: this phone must make no sound at all, or the lecturer's microphone
  // picks it up again (echo). LiveKit's ready-made VideoConference plays every remote voice by itself,
  // so rather than relying on leaving out our own audio player, the audio is not received at all, and any
  // audio element that does appear is muted.
  useEffect(() => {
    if (!inRoom) return undefined;
    const muteElements = () => {
      document.querySelectorAll("audio").forEach((el) => {
        el.muted = true;
        el.volume = 0;
      });
    };
    const silence = () => {
      room.remoteParticipants.forEach((p) => {
        p.trackPublications.forEach((pub) => {
          if (pub.kind === Track.Kind.Audio) pub.setSubscribed(false);
        });
      });
      muteElements();
    };
    silence();
    room.on(RoomEvent.TrackPublished, silence);
    room.on(RoomEvent.TrackSubscribed, silence);
    room.on(RoomEvent.ParticipantConnected, silence);
    const observer = typeof MutationObserver !== "undefined" ? new MutationObserver(muteElements) : null;
    if (observer && document.body) observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      room.off(RoomEvent.TrackPublished, silence);
      room.off(RoomEvent.TrackSubscribed, silence);
      room.off(RoomEvent.ParticipantConnected, silence);
      if (observer) observer.disconnect();
    };
  }, [room, inRoom]);

  // The tools live behind a small three-dots button so they never sit over
  // anyone's face. The menu closes by itself after a choice, or when tapping elsewhere.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [menuOpen]);

  // Server notice while no lecturer is in the room: minutes left before the lecture ends by itself.
  const [awayLeft, setAwayLeft] = useState(null);
  useEffect(() => {
    const onAway = (payload, participant, kind, topic) => {
      if (topic !== "away") return;
      try {
        const d = JSON.parse(dec.decode(payload));
        if (d.ended) setAwayLeft(0);
        else if (typeof d.minutesLeft === "number") setAwayLeft(d.minutesLeft);
      } catch {
        /* ignore */
      }
    };
    room.on(RoomEvent.DataReceived, onAway);
    return () => room.off(RoomEvent.DataReceived, onAway);
  }, [room]);
  useEffect(() => {
    if (lecturerPresent) setAwayLeft(null);
  }, [lecturerPresent]);

  const dotBtn = {
    width: 30,
    height: 30,
    borderRadius: 15,
    border: "1px solid var(--border)",
    background: "rgba(20, 24, 32, 0.55)",
    color: "#fff",
    fontSize: 18,
    lineHeight: 1,
    cursor: "pointer",
    padding: 0,
    position: "relative",
  };

  return (
    <div ref={menuRef} style={{ position: "absolute", top: 8, left: 8, zIndex: 10, display: "flex", flexDirection: "column", gap: 6, maxWidth: 260 }}>
      <button type="button" aria-label="Classroom tools" title="Raise hand, data saver" style={dotBtn} onClick={() => setMenuOpen((v) => !v)}>
        {"\u22EE"}
        {raised && (
          <span style={{ position: "absolute", top: -6, right: -6, fontSize: 14, lineHeight: 1 }} aria-hidden="true">
            {"\u270B"}
          </span>
        )}
      </button>
      {menuOpen && (
        <div style={{ ...floatingBox, position: "static", display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            className="btn"
            style={{ padding: "6px 10px", fontSize: 12 }}
            onClick={() => {
              toggleHand();
              setMenuOpen(false);
            }}
          >
            {raised ? "\u270B Lower hand" : "\u270B Raise hand"}
          </button>
          <button
            className="btn"
            style={{ padding: "6px 10px", fontSize: 12 }}
            onClick={() => {
              setDataSaver((v) => !v);
              setMenuOpen(false);
            }}
          >
            Data saver: {dataSaver ? "On" : "Off"}
          </button>
          {dataSaver && (
            <div style={{ color: "var(--ink-soft)", fontSize: 12 }}>
              {autoSaver ? "On by default on phones to save data. " : ""}Other people's camera video is paused. You still hear everyone and see the whiteboard and shared screens.
            </div>
          )}
          {inRoom && (
            <div style={{ color: "var(--ink-soft)", fontSize: 12 }}>
              You are marked as in the classroom. Your attendance is recorded. Sound is off here so there is no echo - listen to your lecturer in the room.
            </div>
          )}
        </div>
      )}
      {!lecturerPresent && (
        <div style={{ ...floatingBox, position: "static", color: "var(--ink-soft)" }}>
          {awayLeft === 0
            ? "This lecture has ended."
            : awayLeft
              ? `The lecturer has left the room. This lecture will end automatically in about ${awayLeft} minute${awayLeft === 1 ? "" : "s"} if they do not return.`
              : "Waiting for the lecturer to join..."}
        </div>
      )}
    </div>
  );
}

// Lecturer-only, inside <LiveKitRoom>: asks the camera for automatic exposure, white balance and focus where the
// camera supports it (many webcams do in Chrome and Edge). Silent and harmless where it doesn't.
function CameraTuner() {
  const room = useRoomContext();
  useEffect(() => {
    let done = null;
    const tune = () => {
      try {
        const track = room?.localParticipant?.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack;
        if (!track || track === done || track.readyState !== "live" || !track.getCapabilities) return;
        done = track;
        const caps = track.getCapabilities() || {};
        const advanced = [];
        for (const key of ["exposureMode", "whiteBalanceMode", "focusMode"]) {
          if (Array.isArray(caps[key]) && caps[key].includes("continuous")) advanced.push({ [key]: "continuous" });
        }
        if (advanced.length) track.applyConstraints({ advanced }).catch(() => {});
      } catch {
        /* optional */
      }
    };
    tune();
    const id = setInterval(tune, 5000); // also after the camera is turned off and on again
    return () => clearInterval(id);
  }, [room]);
  return null;
}

// Lecturer-only, inside <LiveKitRoom>: checks how bright the lecturer's camera picture is every 15 seconds
// (a 32x18 sample, nothing is sent anywhere). When it is dark twice in a row, it suggests a light in front of
// the face - the cheapest and biggest fix for a grainy picture at night.
function LowLightTip() {
  const room = useRoomContext();
  const [dark, setDark] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (dismissed) return undefined;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 18;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let darkCount = 0;
    const check = () => {
      try {
        const track = room?.localParticipant?.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack;
        if (!track || track.readyState !== "live" || !ctx) return;
        if (!video.srcObject || video.srcObject.getVideoTracks()[0] !== track) {
          video.srcObject = new MediaStream([track]);
          video.play().catch(() => {});
          return;
        }
        if (video.readyState < 2) return;
        ctx.drawImage(video, 0, 0, 32, 18);
        const d = ctx.getImageData(0, 0, 32, 18).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const avg = sum / (d.length / 4);
        darkCount = avg < 70 ? darkCount + 1 : 0;
        setDark(darkCount >= 2);
      } catch {
        /* the tip is optional */
      }
    };
    const id = setInterval(check, 15_000);
    setTimeout(check, 3000);
    return () => {
      clearInterval(id);
      video.srcObject = null;
    };
  }, [room, dismissed]);
  if (!dark || dismissed) return null;
  return (
    <div
      role="status"
      style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", zIndex: 15, maxWidth: 520, background: "#fff8e1", color: "#5d4300", border: "1px solid #f0d58a", borderRadius: 10, padding: "10px 14px", fontSize: 14, boxShadow: "0 4px 14px rgba(0,0,0,0.2)" }}
    >
      <strong>Your picture is dark, so students see it grainy.</strong> Turn on a light in front of you (a lamp or the room light facing your face, not behind you). It makes the biggest difference.{" "}
      <button type="button" className="btn tiny" onClick={() => setDismissed(true)} style={{ marginLeft: 6 }}>OK</button>
    </div>
  );
}

// Lecturer-only panel, rendered inside <LiveKitRoom>: who is here, who has
// a hand up, mute all, remove.
function modeOf(p) {
  try {
    return JSON.parse(p.metadata || "{}").mode === "in_room" ? "in_room" : "online";
  } catch {
    return "online";
  }
}

function LecturerPanel({ lectureId, onMessage, hidden }) {
  const room = useRoomContext();
  const participants = useParticipants();
  const [hands, setHands] = useState({}); // identity -> true while a hand is up
  const [collapsed, setCollapsed] = useState(false);

  const students = participants.filter((p) => String(p.identity).startsWith("student-"));
  const sorted = [...students].sort((a, b) => {
    const ha = hands[a.identity];
    const hb = hands[b.identity];
    if (ha && hb) return ha - hb; // earliest hand first
    return (hb ? 1 : 0) - (ha ? 1 : 0);
  });
  const handCount = students.filter((p) => hands[p.identity]).length;
  const roomCount = students.filter((p) => modeOf(p) === "in_room").length;

  useEffect(() => {
    const onData = (payload, participant, kind, topic) => {
      if (topic !== "hand" || !participant) return;
      try {
        const { raised } = JSON.parse(dec.decode(payload));
        // The time a hand went up is kept so hands are taken in the order they were raised.
        setHands((h) => ({ ...h, [participant.identity]: raised ? h[participant.identity] || Date.now() : false }));
        if (raised) onMessage(`${participant.name || "A student"} raised a hand.`);
      } catch {
        // Ignore anything that is not a hand message.
      }
    };
    const onLeft = (participant) => {
      setHands((h) => {
        const next = { ...h };
        delete next[participant.identity];
        return next;
      });
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantDisconnected, onLeft);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantDisconnected, onLeft);
    };
  }, [room, onMessage]);

  async function muteAll() {
    try {
      const { muted } = await postJson(`${BASE}/staff/lectures/${lectureId}/livekit/mute-all`, {}, getToken());
      onMessage(`Muted ${muted} student${muted === 1 ? "" : "s"}.`);
    } catch (err) {
      onMessage(err.message);
    }
  }

  async function removeStudent(p) {
    if (!window.confirm(`Remove ${p.name || "this student"} from the lecture?`)) return;
    try {
      await postJson(`${BASE}/staff/lectures/${lectureId}/livekit/remove`, { identity: p.identity }, getToken());
    } catch (err) {
      onMessage(err.message);
    }
  }

  function lowerHand(p) {
    setHands((h) => ({ ...h, [p.identity]: false }));
    Promise.resolve(
      room.localParticipant.publishData(enc.encode("{}"), {
        reliable: true,
        topic: "hand-lower",
        destinationIdentities: [p.identity],
      })
    ).catch(() => {});
  }

  return (
    <div style={{ ...floatingBox, top: 8, right: 8, width: 300, maxHeight: "70%", overflowY: "auto", display: hidden ? "none" : "block" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>
          Students ({students.length}{roomCount > 0 ? `, ${roomCount} in the classroom` : ""}){handCount > 0 ? ` - \u270B ${handCount}` : ""}
        </strong>
        <button className="btn" style={{ padding: "4px 8px", fontSize: 11 }} onClick={() => setCollapsed((c) => !c)}>
          {collapsed ? "Show" : "Hide"}
        </button>
      </div>
      {!collapsed && (
        <>
          <div style={{ marginTop: 8 }}>
            <button className="btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={muteAll}>
              Mute all
            </button>
            {handCount > 0 && (
              <button
                className="btn"
                style={{ padding: "5px 10px", fontSize: 12, marginLeft: 6 }}
                onClick={() => {
                  const first = sorted.find((p) => hands[p.identity]);
                  if (!first) return;
                  onMessage(`Next: ${first.name || "A student"}`);
                  lowerHand(first);
                }}
              >
                {"\u270B"} Next hand
              </button>
            )}
          </div>
          <HybridRoster lectureId={lectureId} />
          {students.length === 0 && <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>Nobody has joined yet.</p>}
          {sorted.map((p) => {
            const up = !!hands[p.identity];
            const place = up ? sorted.filter((x) => hands[x.identity]).indexOf(p) + 1 : 0;
            return (
              <div
                key={p.identity}
                style={{
                  marginTop: 6,
                  padding: "6px 8px",
                  borderRadius: 8,
                  background: up ? "var(--signal-soft)" : "var(--surface-2)",
                  border: up ? "1px solid var(--signal)" : "1px solid transparent",
                }}
              >
                <div style={{ fontWeight: 600, wordBreak: "break-word" }}>
                  {up ? `\u270B #${place} ` : ""}
                  {p.name || "Student"}
                  {modeOf(p) === "in_room" ? " (in the classroom)" : ""}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <span style={{ color: "var(--ink-soft)", fontSize: 12 }}>{p.isMicrophoneEnabled ? "Mic on" : "Muted"}</span>
                  <span style={{ display: "flex", gap: 4 }}>
                    {up && (
                      <button className="btn" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => lowerHand(p)}>
                        Lower
                      </button>
                    )}
                    <button className="btn" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => removeStudent(p)}>
                      Remove
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </>
      )}
      {/* Always mounted (only hidden when collapsed) so a running poll keeps collecting answers. */}
      <div style={{ display: collapsed ? "none" : "block" }}>
        <LecturerPolls />
      </div>
    </div>
  );
}

// ---- Whiteboard (lecturer) -------------------------------------------------
// The board stays mounted (hidden when closed) so its strokes survive
// closing and reopening, exactly as in the original room. While it is open
// it is copied ~10 times a second onto a hidden "mirror" canvas, and the
// mirror is published to the room as a shared screen named "whiteboard":
// the mirror keeps frames flowing even when nothing is being drawn.
function LecturerBoard({ on, canvasRef, mirrorRef, onError, beside, right = false, split = 50 }) {
  const room = useRoomContext();

  useEffect(() => {
    if (!on) return undefined;
    let cancelled = false;
    let track = null;
    let timer = null;
    let swap = null; // set while the board is shown in place of a running screen share

    async function start() {
      const src = canvasRef.current;
      if (!src || !HTMLCanvasElement.prototype.captureStream) {
        onError("This browser cannot share the whiteboard.");
        return;
      }
      // Screen share already running: the board is shown to everyone IN PLACE
      // of the shared screen (the browser's capture of the screen is left
      // untouched and keeps running underneath), and closing the board puts
      // the screen back, without ever stopping the share.
      const screenPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      const sharedTrack =
        room.localParticipant.isScreenShareEnabled && screenPub && screenPub.trackName !== "whiteboard" ? screenPub.track : null;
      const mirror = document.createElement("canvas");
      mirror.width = 1280;
      mirror.height = 720;
      const g = mirror.getContext("2d");
      const copy = () => {
        const w = src.width;
        const h = src.height;
        if (w && h && (mirror.width !== w || mirror.height !== h)) {
          mirror.width = w;
          mirror.height = h;
        }
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, mirror.width, mirror.height);
        if (w && h) g.drawImage(src, 0, 0, mirror.width, mirror.height);
      };
      copy();
      mirrorRef.current = mirror;
      timer = setInterval(copy, 100);
      if (sharedTrack) {
        const sender = sharedTrack.sender;
        if (!sender) {
          onError("Could not show the whiteboard over the shared screen in this browser.");
          return;
        }
        const boardTrack = mirror.captureStream(12).getVideoTracks()[0];
        const apply = () => sender.replaceTrack(boardTrack).catch(() => {});
        // LiveKit puts the screen back on the sender whenever it resumes a
        // paused upstream (e.g. when the first student joins), so put the
        // board back right after that.
        const onResume = () => setTimeout(() => { if (swap) apply(); }, 250);
        swap = { sharedTrack, sender, original: sharedTrack.mediaStreamTrack, boardTrack, onResume, rates: null };
        sharedTrack.on(TrackEvent.UpstreamResumed, onResume);
        await apply();
        try {
          const params = sender.getParameters();
          swap.rates = (params.encodings || []).map((e) => e.maxFramerate);
          (params.encodings || []).forEach((e) => { e.maxFramerate = 12; });
          await sender.setParameters(params);
        } catch {
          // keep the screen-share frame rate; pen strokes just look less smooth
        }
        return;
      }
      try {
        const mediaTrack = mirror.captureStream(12).getVideoTracks()[0];
        track = new LocalVideoTrack(mediaTrack);
        await room.localParticipant.publishTrack(track, {
          source: Track.Source.ScreenShare,
          name: "whiteboard",
          simulcast: false,
          videoEncoding: BOARD_ENCODING,
          screenShareEncoding: BOARD_ENCODING,
        });
        if (cancelled && track) {
          await room.localParticipant.unpublishTrack(track, false).catch(() => {});
        }
      } catch (err) {
        onError("Could not share the whiteboard: " + (err && err.message ? err.message : "unknown problem"));
      }
    }
    start();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      mirrorRef.current = null;
      if (swap) {
        const sw = swap;
        swap = null;
        try {
          sw.sharedTrack.off(TrackEvent.UpstreamResumed, sw.onResume);
        } catch {
          // already detached
        }
        (async () => {
          try {
            // Put the real screen back (if the share is still running).
            if (sw.original && sw.original.readyState === "live") await sw.sender.replaceTrack(sw.original);
            const params = sw.sender.getParameters();
            (params.encodings || []).forEach((e, i) => {
              if (sw.rates && sw.rates[i] !== undefined) e.maxFramerate = sw.rates[i];
              else delete e.maxFramerate;
            });
            await sw.sender.setParameters(params);
          } catch {
            // the share may have ended meanwhile
          }
          try {
            sw.boardTrack.stop();
          } catch {
            // already stopped
          }
        })();
      }
      if (track) {
        const t = track;
        track = null;
        Promise.resolve(room.localParticipant.unpublishTrack(t, false))
          .catch(() => {})
          .then(() => {
            try {
              t.mediaStreamTrack.stop();
            } catch {
              // already stopped
            }
          });
      }
    };
  }, [on, room, canvasRef, mirrorRef, onError]);

  return (
    <div
      style={{
        position: "absolute",
        // Beside the 3D lab: the board takes the left half (the lab the right), so it can still be drawn on.
        // Beside the document (lab closed): the board takes the right half, the document the left.
        ...(right
          ? { top: 8, left: `calc(${split}% + 4px)`, right: 8, borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)" }
          : beside
          ? { top: 8, left: 8, right: `calc(${100 - split}% + 4px)`, borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)" }
          : { top: 0, left: 0, right: 0 }),
        bottom: 76,
        zIndex: 4,
        background: "#ffffff",
        display: on ? "block" : "none",
      }}
    >
      <Whiteboard
        onReady={(canvas) => {
          canvasRef.current = canvas;
        }}
      />
    </div>
  );
}

// ---- Recording (lecturer) --------------------------------------------------
// Records in this browser: every participant's audio mixed together, plus
// one picture - the whiteboard while it is open, else the lecturer's shared
// screen, else the lecturer's camera. The result is uploaded after the
// lecture has ended. Nothing here can stop the lecture itself: if recording
// cannot start, the lecture carries on and the page says so.
function startRecorder(room, { getBoardCanvas, title, lectureId }) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error("This browser cannot record.");
  }

  // Audio: one destination that every audio track is wired into.
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const nodes = new Map(); // mediaStreamTrack.id -> source node
  const connect = (mst) => {
    if (!mst || mst.kind !== "audio" || nodes.has(mst.id)) return;
    try {
      const node = audioCtx.createMediaStreamSource(new MediaStream([mst]));
      node.connect(dest);
      nodes.set(mst.id, node);
    } catch {
      // A track that cannot be tapped is skipped; the recording continues.
    }
  };
  const disconnect = (mst) => {
    const node = mst && nodes.get(mst.id);
    if (!node) return;
    try {
      node.disconnect();
    } catch {
      // already disconnected
    }
    nodes.delete(mst.id);
  };
  const resume = () => audioCtx.resume().catch(() => {});
  resume();
  document.addEventListener("pointerdown", resume);
  document.addEventListener("keydown", resume);

  // Picture: a hidden canvas redrawn ~12 times a second.
  const W = 960;
  const H = 540;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  const makeVideo = () => {
    const v = document.createElement("video");
    v.muted = true;
    v.autoplay = true;
    v.playsInline = true;
    return v;
  };
  const camEl = makeVideo();
  const scrEl = makeVideo();
  let camOn = false;
  let scrOn = false;

  const takeLocal = (pub) => {
    const t = pub && pub.track;
    if (!t) return;
    if (t.kind === Track.Kind.Audio) {
      connect(t.mediaStreamTrack);
    } else if (pub.source === Track.Source.Camera) {
      t.attach(camEl);
      camOn = true;
    } else if (pub.source === Track.Source.ScreenShare && pub.trackName !== "whiteboard") {
      t.attach(scrEl);
      scrOn = true;
    }
  };
  const dropLocal = (pub) => {
    const t = pub && pub.track;
    if (!t) return;
    if (t.kind === Track.Kind.Audio) disconnect(t.mediaStreamTrack);
    else if (pub.source === Track.Source.Camera) camOn = false;
    else if (pub.source === Track.Source.ScreenShare && pub.trackName !== "whiteboard") scrOn = false;
  };
  const onRemoteSub = (track) => {
    if (track && track.kind === Track.Kind.Audio) connect(track.mediaStreamTrack);
  };
  const onRemoteUnsub = (track) => {
    if (track && track.kind === Track.Kind.Audio) disconnect(track.mediaStreamTrack);
  };

  room.localParticipant.trackPublications.forEach(takeLocal);
  room.remoteParticipants.forEach((p) => {
    p.trackPublications.forEach((pub) => {
      if (pub.track && pub.kind === Track.Kind.Audio) connect(pub.track.mediaStreamTrack);
    });
  });
  room.on(RoomEvent.LocalTrackPublished, takeLocal);
  room.on(RoomEvent.LocalTrackUnpublished, dropLocal);
  room.on(RoomEvent.TrackSubscribed, onRemoteSub);
  room.on(RoomEvent.TrackUnsubscribed, onRemoteUnsub);

  const drawFrame = () => {
    g.fillStyle = "#0e1420";
    g.fillRect(0, 0, W, H);
    let src = null;
    let sw = 0;
    let sh = 0;
    let whiteBackdrop = false;
    const board = getBoardCanvas();
    if (board && board.width) {
      src = board;
      sw = board.width;
      sh = board.height;
      whiteBackdrop = true;
    } else if (scrOn && scrEl.videoWidth) {
      src = scrEl;
      sw = scrEl.videoWidth;
      sh = scrEl.videoHeight;
    } else if (camOn && camEl.videoWidth) {
      src = camEl;
      sw = camEl.videoWidth;
      sh = camEl.videoHeight;
    }
    if (src) {
      const scale = Math.min(W / sw, H / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      if (whiteBackdrop) {
        g.fillStyle = "#ffffff";
        g.fillRect((W - dw) / 2, (H - dh) / 2, dw, dh);
      }
      g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      g.fillStyle = "#ffffff";
      g.font = "28px sans-serif";
      g.textAlign = "center";
      g.fillText(title || "Lecture", W / 2, H / 2);
    }
  };
  drawFrame();
  const drawTimer = setInterval(drawFrame, 1000 / 12);

  const stream = new MediaStream([
    ...canvas.captureStream(12).getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);
  const mimeType = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"].find((m) =>
    MediaRecorder.isTypeSupported(m)
  );
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 300000,
    audioBitsPerSecond: 48000,
  });
  const chunks = [];
  // Safety copy (2026-11-17): each 5-second piece is also written to this browser's storage, so a crash or a closed
  // tab doesn't lose the recording; Classroom offers to upload it next time.
  const segPromise = lectureId ? beginSegment(lectureId, title) : Promise.resolve(null);
  let seq = 0;
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) {
      chunks.push(e.data);
      const n = seq++;
      const piece = e.data;
      segPromise.then((segId) => segId && addChunk(segId, n, piece));
    }
  };
  recorder.start(5000);

  let stopped = false;
  let result = null;
  const cleanup = () => {
    clearInterval(drawTimer);
    document.removeEventListener("pointerdown", resume);
    document.removeEventListener("keydown", resume);
    room.off(RoomEvent.LocalTrackPublished, takeLocal);
    room.off(RoomEvent.LocalTrackUnpublished, dropLocal);
    room.off(RoomEvent.TrackSubscribed, onRemoteSub);
    room.off(RoomEvent.TrackUnsubscribed, onRemoteUnsub);
    audioCtx.close().catch(() => {});
  };

  // Pause / resume (2026-11-17): a pause leaves the break out of the one recording file; elapsed() is the time
  // actually recorded, for the REC timer.
  let recordedMs = 0;
  let since = Date.now();
  return {
    segment: () => segPromise,
    pause: () => {
      if (recorder.state !== "recording") return;
      try {
        recorder.pause();
        recordedMs += Date.now() - since;
        since = null;
      } catch {
        /* keep recording */
      }
    },
    resume: () => {
      if (recorder.state !== "paused") return;
      try {
        recorder.resume();
        since = Date.now();
      } catch {
        /* stays paused */
      }
    },
    elapsed: () => Math.floor((recordedMs + (since ? Date.now() - since : 0)) / 1000),
    // Resolves with the finished recording (a Blob) or null.
    stop: () => {
      if (stopped) return Promise.resolve(result);
      stopped = true;
      return new Promise((resolve) => {
        const finish = () => {
          result = chunks.length ? new Blob(chunks, { type: "video/webm" }) : null;
          cleanup();
          resolve(result);
        };
        if (recorder.state === "inactive") {
          finish();
          return;
        }
        recorder.onstop = finish;
        try {
          recorder.requestData();
          recorder.stop();
        } catch {
          finish();
        }
      });
    },
  };
}

// The student's "Recording" sign (2026-11-17), from the lecturer's "rec" messages; it goes away after 25 s without one.
function StudentRecSign() {
  const room = useRoomContext();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!room) return undefined;
    let timer = null;
    const onData = (payload, _p, _k, topic) => {
      if (topic !== "rec") return;
      try {
        const v = JSON.parse(new TextDecoder().decode(payload)).on === true;
        setOn(v);
        clearTimeout(timer);
        if (v) timer = setTimeout(() => setOn(false), 25000);
      } catch {
        /* ignore */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      clearTimeout(timer);
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);
  if (!on) return null;
  return (
    <div role="status" style={{ position: "fixed", top: 58, right: 12, zIndex: 40, background: "rgba(255,255,255,0.94)", border: "1px solid #f3b4b4", color: "#b42318", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span aria-hidden="true" className="rec-blink" style={{ ...REC_DOT, marginRight: 0 }} />Recording
    </div>
  );
}

const REC_DOT = { width: 10, height: 10, borderRadius: "50%", background: "#e24b4a", display: "inline-block", marginRight: 6, verticalAlign: "-1px" };
const clockOf = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;

function LectureRecorder({ enabled, apiRef, boardCanvasRef, boardOnRef, mirrorRef, title, onStatus, lectureId, status }) {
  const room = useRoomContext();

  // Tell students while the lecture is being recorded (2026-11-17): sent now and every 10 s, so students who join
  // later see it too; "off" when paused or stopped.
  useEffect(() => {
    if (!room) return undefined;
    const send = () => {
      try {
        room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ on: status === "recording" })), { reliable: true, topic: "rec" });
      } catch {
        /* not connected yet */
      }
    };
    send();
    if (status !== "recording") return undefined;
    const t = setInterval(send, 10000);
    return () => clearInterval(t);
  }, [room, status]);

  useEffect(() => {
    if (!enabled) {
      apiRef.current = { stop: () => Promise.resolve(null) };
      onStatus("off");
      return undefined;
    }
    let rec = null;
    try {
      rec = startRecorder(room, {
        // While the board is open, record the mirror copy of it.
        getBoardCanvas: () => (boardOnRef.current ? mirrorRef.current || boardCanvasRef.current : null),
        title,
        lectureId,
      });
      apiRef.current = rec;
      onStatus("recording");
    } catch (err) {
      apiRef.current = { stop: () => Promise.resolve(null) };
      onStatus("failed");
    }
    return () => {
      // Leaving the page without ending the lecture discards the recording.
      if (rec) rec.stop();
    };
  }, [enabled, room, apiRef, boardCanvasRef, boardOnRef, mirrorRef, title, onStatus, lectureId]);

  return null;
}

export default function LectureMeet({ mode }) {
  const isStaff = mode === "staff";
  const { lectureId, attendanceId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState(null); // { url, token, role, lecture }
  const [error, setError] = useState(null);
  const [left, setLeft] = useState(false); // false | "left" | "ended"
  const lkErrorRef = useRef(null); // last error text LiveKit reported (shown on the 'left' screen)
  const [leftReason, setLeftReason] = useState(null); // why LiveKit dropped us, shown on the "left" screen
  const [attempt, setAttempt] = useState(0); // bump to fetch a fresh token and reconnect without reloading the page
  const sessionAtRef = useRef(0);
  const attemptRef = useRef(0); // which connection attempt is current; drops from older ones are ignored
  const autoRetriesRef = useRef(0);
  useAttendancePing(attendanceId, !isStaff && !!session && !left);
  // Staff: "still here" every minute, so the lecture is ended automatically only after 15 minutes without staff.
  useEffect(() => {
    if (!isStaff || !session || left) return undefined;
    const beat = () => staffApi.lectureHeartbeat(lectureId).catch(() => {});
    beat();
    const id = setInterval(beat, 60_000);
    return () => clearInterval(id);
  }, [isStaff, session, left, lectureId]);
  const [ending, setEnding] = useState(false);
  const [notice, setNotice] = useState(null);
  const endingRef = useRef(false);

  // Whiteboard + recording (lecturer only)
  const [boardOn, setBoardOn] = useState(false);
  // Ossevia 3D lab (lecturer opens it; students' panels open and close with it)
  const [labOn, setLabOn] = useState(false);
  const [labSide, setLabSide] = useState(false); // slides or whiteboard on the left, 3D lab on the right
  // Lecture document (PDF, Word, pictures, notes): stays chosen while the 3D lab changes views. Beside the
  // model while the lab is open; fills the lecture area when the lab is closed (like the whiteboard).
  const [doc, setDoc] = useState(null);
  const [docsOn, setDocsOn] = useState(false);
  const docRef = useRef(null);
  docRef.current = doc;
  const closeLab = useCallback(() => {
    setLabOn(false);
    if (docRef.current?.id) setDocsOn(true);
  }, []);
  const [studentDoc, setStudentDoc] = useState({ doc: null, full: false, withBoard: false, split: 50 });
  // How wide the left side (note, slides or board) is beside the right (3D lab or board): the lecturer drags a
  // divider; the choice is kept on this device and students follow it (see LecturerDocSync and the lab's view state).
  const [split, setSplitState] = useState(() => {
    try {
      const v = Number(window.localStorage.getItem("medvr-split"));
      return v >= 30 && v <= 78 ? v : 50;
    } catch {
      return 50;
    }
  });
  const setSplit = useCallback((n, final) => {
    setSplitState(n);
    if (final) {
      try {
        window.localStorage.setItem("medvr-split", String(n));
      } catch {
        /* just not remembered */
      }
    }
  }, []);
  const [recStatus, setRecStatus] = useState("off"); // off | recording | failed
  const [savingRecording, setSavingRecording] = useState(false);
  const boardCanvasRef = useRef(null);
  const mirrorRef = useRef(null);
  const boardOnRef = useRef(false);
  const recorderRef = useRef(null);
  const startedAtRef = useRef(null);
  // Chosen in the Classroom start dialog; defaults to recording, as in the
  // original room (a page refresh loses the choice and records).
  // Recording starts only when the lecturer presses Record in the room (2026-11-17), never by itself.
  const [recWanted, setRecWanted] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  useEffect(() => {
    if (recStatus !== "recording") return undefined;
    const t = setInterval(() => setRecSecs(recorderRef.current?.elapsed?.() || 0), 1000);
    return () => clearInterval(t);
  }, [recStatus]);
  // Camera quality chosen on the Classroom page before starting (kept for the whole lecture; see roomOptionsFor).
  const cameraQualityRef = useRef(location.state?.cameraQuality === "fullhd" ? "fullhd" : location.state?.cameraQuality === "hd" ? "hd" : storedCameraQuality());
  boardOnRef.current = boardOn;

  const handleBoardError = useCallback((message) => {
    setNotice(message);
    setBoardOn(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const url = isStaff
      ? `${BASE}/staff/lectures/${lectureId}/livekit-token`
      : `${BASE}/lectures/attendance/${attendanceId}/livekit-token`;
    postJson(url, {}, isStaff ? getToken() : null)
      .then((data) => {
        if (cancelled) return;
        sessionAtRef.current = Date.now();
        setSession(data);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [isStaff, lectureId, attendanceId, navigate, attempt]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const isLecturer = session?.role === "lecturer";

  function toggleBoard() {
    if (boardOn) {
      // Save a snapshot of what was drawn (only if something was), so
      // students can jump back to it later - same as the original room.
      const canvas = boardCanvasRef.current;
      if (canvas && canvas.hasWhiteboardContent && canvas.hasWhiteboardContent()) {
        const at = startedAtRef.current ? Math.round((Date.now() - startedAtRef.current) / 1000) : 0;
        canvas.toBlob((blob) => {
          if (blob) staffApi.uploadBoardSnapshot(lectureId, blob, at).catch(() => {});
        }, "image/png");
      }
      setBoardOn(false);
    } else {
      setBoardOn(true);
      if (labOn) setLabSide(true); // keep the 3D lab open beside the board
    }
  }

  // A lecturer closing the tab or leaving the page mid-lecture would lose the recording
  // and leave the lecture running, so the browser is asked to confirm first.
  useEffect(() => {
    if (!isLecturer) return undefined;
    const warn = (e) => {
      if (endingRef.current) return undefined;
      e.preventDefault();
      e.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isLecturer]);

  // "End lecture" opens EndLectureDialog, which asks whether to make a CA quiz from the notes (optional).
  const [askEnd, setAskEnd] = useState(false);
  async function endLecture(makeQuiz) {
    setAskEnd(false);
    endingRef.current = true;
    setEnding(true);
    try {
      // Stop recording first so it captures right up to this click.
      let recording = null;
      let segId = null;
      try {
        segId = recorderRef.current?.segment ? await recorderRef.current.segment() : null;
        recording = recorderRef.current ? await recorderRef.current.stop() : null;
      } catch {
        recording = null;
      }
      await postJson(`${BASE}/staff/lectures/${lectureId}/livekit/end`, {}, getToken());
      await staffApi.endLecture(lectureId, makeQuiz);
      // Fast End (2026-11-17): back to Classroom at once; the recording keeps uploading there with progress,
      // and Try again if it fails (before, End waited for the whole upload and a failure was only logged).
      if (recording) startRecordingUpload(lectureId, recording, session?.lecture?.title || "", segId);
      navigate("/staff/classroom");
    } catch (err) {
      endingRef.current = false;
      setError(err.message);
      setEnding(false);
      setSavingRecording(false);
    }
  }

  function rejoin() {
    attemptRef.current += 1; // the room being replaced will report a disconnect as it unmounts: ignore it
    setLeft(false);
    setLeftReason(null);
    setSession(null);
    setAttempt((a) => a + 1);
  }

  const REASON_TEXT = {
    [DisconnectReason.DUPLICATE_IDENTITY]:
      "This account joined the same lecture from another tab, window or device, which disconnects this one. Close the other one (including any other browser or the live site), then press Rejoin.",
    [DisconnectReason.CLIENT_INITIATED]:
      "This browser closed the connection: you pressed Leave, or the page reloaded or restarted (this also happens while developing, when a file change reloads the page). Press Rejoin.",
    [DisconnectReason.PARTICIPANT_REMOVED]: "The lecturer removed you from the room.",
    [DisconnectReason.ROOM_DELETED]: "The lecture was ended.",
    [DisconnectReason.SERVER_SHUTDOWN]: "The video server restarted. Press Rejoin.",
    [DisconnectReason.JOIN_FAILURE]: "Could not connect to the video server. Check your internet and press Rejoin.",
    [DisconnectReason.USER_REJECTED]:
      "The video service refused the connection (code 12 = not allowed). This is usually a rejected access token: the server's LiveKit key/secret not matching the LiveKit project, the computer's clock being wrong, or the LiveKit project being over its usage limit.",
  };

  async function handleDisconnected(reason, forAttempt) {
    if (endingRef.current) return;
    if (forAttempt !== undefined && forAttempt !== attemptRef.current) return; // a replaced connection closing down
    // A drop in the first few seconds that is not "joined elsewhere" is a
    // glitch (e.g. the page mounting twice in development), so reconnect
    // quietly with a fresh token, at most twice.
    const early = Date.now() - sessionAtRef.current < 4000;
    if (early && reason !== DisconnectReason.DUPLICATE_IDENTITY && reason !== DisconnectReason.PARTICIPANT_REMOVED && reason !== DisconnectReason.USER_REJECTED && autoRetriesRef.current < 2) {
      autoRetriesRef.current += 1;
      rejoin();
      return;
    }
    const base = REASON_TEXT[reason] || (reason !== undefined ? `Disconnected (code ${reason}).` : "");
    setLeftReason([base, lkErrorRef.current ? `Details from the video service: ${lkErrorRef.current}` : ""].filter(Boolean).join(" ") || null);
    if (isStaff) {
      setLeft("left");
      return;
    }
    lectureApi.leave(attendanceId).catch(() => {});
    try {
      const { lecture } = await lectureApi.getContext(attendanceId);
      setLeft(lecture && lecture.status === "live" ? "left" : "ended");
    } catch {
      setLeft("left");
    }
  }

  const barStyle = {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 16px",
    borderBottom: "1px solid var(--border)",
    background: "var(--surface)",
  };

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <Brand size={22} />
        <div className="card" style={{ marginTop: 16, padding: 20, maxWidth: 520 }}>
          <p style={{ marginBottom: 12 }}>{error}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {isStaff ? (
              <>
                <button className="btn" onClick={() => navigate("/staff/classroom")}>Back to Classroom</button>
              </>
            ) : (
              <>
                <button className="btn primary" onClick={() => window.location.reload()}>Try again</button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return <div style={{ padding: 24 }}>Connecting to the lecture...</div>;
  }

  if (left) {
    return (
      <div style={{ padding: 24 }}>
        <Brand size={22} />
        <div className="card" style={{ marginTop: 16, padding: 20, maxWidth: 520 }}>
          <p style={{ marginBottom: 12 }}>
            {left === "ended" ? "This lecture has ended. Thank you for joining." : "You have left the lecture room."}
          </p>
          {left === "left" && leftReason && <p className="dash-sub" style={{ marginBottom: 12 }}>{leftReason}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            {left === "left" && <button className="btn primary" onClick={rejoin}>Rejoin</button>}
            {!isStaff && left === "ended" && (
              <button className="btn primary" onClick={() => navigate(`/lecture/${attendanceId}/watch`)}>Open the lecture page</button>
            )}
            {isStaff && <button className="btn" onClick={() => navigate("/staff/classroom")}>Back to Classroom</button>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <div style={barStyle}>
        <Brand size={20} />
        <strong style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {session.lecture.title}
        </strong>
        {notice && <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>{notice}</span>}
        {/* Record only when the lecturer presses Record (2026-11-17; before, it started by itself). */}
        {isLecturer && recStatus === "off" && (
          <button className="btn" type="button" onClick={() => setRecWanted(true)} disabled={ending} title="Record this lecture. Students see a Recording sign while it records.">
            <span aria-hidden="true" style={REC_DOT} />Record
          </button>
        )}
        {isLecturer && recStatus === "recording" && (
          <>
            <span role="status" style={{ fontSize: 12, fontWeight: 600, color: "#b42318", background: "#fdecec", border: "1px solid #f3b4b4", borderRadius: 8, padding: "4px 9px", display: "inline-flex", alignItems: "center", gap: 6, fontVariantNumeric: "tabular-nums" }}>
              <span aria-hidden="true" className="rec-blink" style={{ ...REC_DOT, marginRight: 0 }} />REC {clockOf(recSecs)}
            </span>
            <button className="btn" type="button" disabled={ending} onClick={() => { recorderRef.current?.pause?.(); setRecStatus("paused"); }}>Pause</button>
          </>
        )}
        {isLecturer && recStatus === "paused" && (
          <>
            <span style={{ fontSize: 12, color: "var(--ink-soft)", fontVariantNumeric: "tabular-nums" }}>Paused {clockOf(recSecs)}</span>
            <button className="btn" type="button" disabled={ending} onClick={() => { recorderRef.current?.resume?.(); setRecStatus("recording"); }}>
              <span aria-hidden="true" style={REC_DOT} />Resume
            </button>
          </>
        )}
        {isLecturer && recStatus === "failed" && (
          <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Recording unavailable in this browser</span>
        )}
        {isLecturer && (
          <button className="btn" onClick={() => setLabOn((v) => !v)} disabled={ending} aria-pressed={labOn}>
            {labOn ? "Close 3D lab" : "3D lab"}
          </button>
        )}
        {isLecturer && !labOn && (
          <button className="btn" onClick={() => setDocsOn((v) => !v)} disabled={ending} aria-pressed={docsOn}>
            {docsOn ? "Close document" : "Documents"}
          </button>
        )}
        {isLecturer && (
          <button className="btn" onClick={toggleBoard} disabled={ending}>
            {boardOn ? "Close whiteboard" : "Whiteboard"}
          </button>
        )}
        {isLecturer && (
          <button className="btn danger" onClick={() => setAskEnd(true)} disabled={ending}>
            {ending ? "Ending..." : "End lecture"}
          </button>
        )}
        {askEnd && <EndLectureDialog lectureId={lectureId} onChoose={endLecture} onCancel={() => setAskEnd(false)} />}
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <LiveKitRoom
          key={attempt}
          serverUrl={session.url}
          token={session.token}
          connect={true}
          audio={isLecturer}
          video={isLecturer}
          options={ROOM_OPTIONS_BY_QUALITY[cameraQualityRef.current] || ROOM_OPTIONS_BY_QUALITY.hd}
          data-lk-theme="default"
          style={{ height: "100%" }}
          onConnected={() => {
            if (!startedAtRef.current) startedAtRef.current = Date.now();
          }}
          onError={(err) => {
            lkErrorRef.current = err && err.message ? err.message : String(err);
            console.error("[meet] LiveKit error:", err);
          }}
          onDisconnected={(reason) => handleDisconnected(reason, attempt)}
        >
          <VideoConference />
          {session.mode !== "in_room" && <RoomAudioRenderer />}
          {session.mode !== "in_room" && <StartAudio label="Tap to turn on sound" />}
          <ScreenShareLimiter />
          {isLecturer && <LecturerPanel lectureId={lectureId} onMessage={setNotice} hidden={boardOn} />}
          {isLecturer && <LowLightTip />}
          {isLecturer && <CameraTuner />}
          {isLecturer && (
            <LecturerBoard on={boardOn} canvasRef={boardCanvasRef} mirrorRef={mirrorRef} onError={handleBoardError} beside={labOn && labSide} right={!labOn && docsOn && boardOn} split={split} />
          )}
          {isLecturer && (
            <LectureRecorder
              lectureId={lectureId}
              enabled={recWanted}
              status={recStatus}
              apiRef={recorderRef}
              boardCanvasRef={boardCanvasRef}
              boardOnRef={boardOnRef}
              mirrorRef={mirrorRef}
              title={session.lecture.title}
              onStatus={setRecStatus}
            />
          )}
          {session.role === "student" && <StudentTools inRoom={session.mode === "in_room"} />}
          {session.role === "student" && <StudentRecSign />}
          {session.role === "student" && <StudentPoll />}
          {isLecturer && (
            <LecturerMedVR on={labOn} onClose={closeLab} lectureId={lectureId} side={labSide} onSideChange={setLabSide} split={split} onSplitChange={setSplit} boardOn={boardOn} docState={doc} onDoc={setDoc} />
          )}
          {isLecturer && <LecturerDocSync doc={doc} full={!labOn && docsOn && !!doc?.id} withBoard={boardOn} split={split} />}
          {isLecturer && !labOn && docsOn && (
            <DocFullScreen isLecturer docState={doc} onDoc={setDoc} lectureId={lectureId} half={boardOn ? "left" : undefined} split={split} />
          )}
          {isLecturer && !labOn && docsOn && boardOn && <SplitHandle split={split} onChange={setSplit} />}
          {session.role === "student" && <StudentDocSync onChange={setStudentDoc} />}
          {session.role === "student" && studentDoc.full && studentDoc.doc && (
            <DocFullScreen isLecturer={false} docState={studentDoc.doc} attendanceId={attendanceId} half={studentDoc.withBoard ? "left" : undefined} split={studentDoc.split} />
          )}
          {session.role === "student" && studentDoc.full && studentDoc.doc && studentDoc.withBoard && <StudentBoardBeside split={studentDoc.split} />}
          {session.role === "student" && <StudentMedVR attendanceId={attendanceId} docState={studentDoc.withBoard ? null : studentDoc.doc} />}
        </LiveKitRoom>
        {ending && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(14, 20, 32, 0.7)",
              color: "#fff",
              fontSize: 16,
            }}
          >
            {savingRecording ? "Saving the recording - please keep this page open..." : "Ending the lecture..."}
          </div>
        )}
      </div>
    </div>
  );
}