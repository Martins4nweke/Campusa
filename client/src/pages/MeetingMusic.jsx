// The Music button for staff meetings.
//  - A YouTube link: the host or a co-host pastes it and every person's page plays it in step. Works on phones too.
//  - Share my computer's sound: sends any sound the computer is playing (computers only, Chrome or Edge).
// Only the host and co-hosts can start, pause or stop. Everyone can lower the volume on their own screen.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDataChannel, useLocalParticipant } from "@livekit/components-react";
import { AudioPresets, Track } from "livekit-client";

const enc = new TextEncoder();
const dec = new TextDecoder();
const roleOf = (p) => {
  try {
    return JSON.parse(p?.metadata || "{}").role || "";
  } catch {
    return "";
  }
};

function videoId(text) {
  const s = String(text || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/);
  return m ? m[1] : "";
}

let ytApi = null;
function loadYouTube() {
  if (typeof window !== "undefined" && window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise((resolve, reject) => {
      const before = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (before) before();
        resolve(window.YT);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => {
        ytApi = null;
        reject(new Error("YouTube could not be loaded"));
      };
      document.head.appendChild(s);
    });
  }
  return ytApi;
}

export default function MeetingMusic({ canControl }) {
  const { localParticipant } = useLocalParticipant();
  const [now, setNow] = useState(null); // { id, playing, pos, stamp, mine }
  const [vol, setVol] = useState(80);
  const [needTap, setNeedTap] = useState(false);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [sharing, setSharing] = useState(false);
  const holder = useRef(null);
  const playerRef = useRef(null);
  const lastHeard = useRef(0);
  const nowRef = useRef(null);
  const volRef = useRef(80);
  const sharedRef = useRef(null);
  nowRef.current = now;
  volRef.current = vol;

  const { send } = useDataChannel("music", (msg) => {
    if (!["host", "cohost"].includes(roleOf(msg.from))) return; // only the host and co-hosts can control the music
    let d;
    try {
      d = JSON.parse(dec.decode(msg.payload));
    } catch {
      return;
    }
    lastHeard.current = Date.now();
    if (d.t === "stop") {
      setNow(null);
      return;
    }
    if (!d.id) return;
    setErr("");
    setNow({ id: String(d.id).slice(0, 20), playing: !!d.playing, pos: Number(d.pos) || 0, stamp: Date.now(), mine: false });
  });
  const tell = useCallback(
    (d) => {
      try {
        const r = send(enc.encode(JSON.stringify(d)), { reliable: true });
        if (r && r.catch) r.catch(() => {});
      } catch {
        /* the next sync will repeat it */
      }
    },
    [send]
  );

  const position = () => {
    const n = nowRef.current;
    if (!n) return 0;
    const p = playerRef.current;
    if (n.mine && p && p.getCurrentTime) {
      try {
        return p.getCurrentTime();
      } catch {
        /* fall through */
      }
    }
    return n.pos + (n.playing ? (Date.now() - n.stamp) / 1000 : 0);
  };

  // The person who started the music repeats where it is every 8 seconds, so late joiners catch up and drifting stops.
  useEffect(() => {
    const t = setInterval(() => {
      const n = nowRef.current;
      if (n && n.mine) tell({ t: "sync", id: n.id, playing: n.playing, pos: position() });
      else if (n && Date.now() - lastHeard.current > 30000) setNow(null); // the person who started it has gone
    }, 8000);
    return () => clearInterval(t);
  }, [tell]);

  // Make the YouTube player when a new song arrives.
  useEffect(() => {
    if (!now || !now.id) {
      destroyPlayer();
      return undefined;
    }
    let dead = false;
    loadYouTube()
      .then((YT) => {
        if (dead || !holder.current) return;
        destroyPlayer();
        const el = document.createElement("div");
        holder.current.appendChild(el);
        const n = nowRef.current;
        const target = n ? n.pos + (n.playing ? (Date.now() - n.stamp) / 1000 : 0) : 0;
        playerRef.current = new YT.Player(el, {
          width: 240,
          height: 135,
          videoId: now.id,
          playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, disablekb: 1, start: Math.floor(target) },
          events: {
            onReady: (e) => {
              try {
                e.target.setVolume(volRef.current);
                if (nowRef.current && nowRef.current.playing) e.target.playVideo();
                else e.target.pauseVideo();
              } catch {
                /* ignore */
              }
              setTimeout(() => {
                try {
                  const st = e.target.getPlayerState();
                  if (nowRef.current && nowRef.current.playing && st !== 1 && st !== 3) setNeedTap(true);
                } catch {
                  /* ignore */
                }
              }, 2000);
            },
            onStateChange: (e) => {
              if (e.data === 1) setNeedTap(false);
            },
            onError: (e) => setErr([101, 150].includes(e.data) ? "This video cannot be played in other apps. Please choose another link." : "This video could not be played. Please choose another link."),
          },
        });
      })
      .catch(() => setErr("YouTube could not be loaded. Please check your connection."));
    return () => {
      dead = true;
    };
  }, [now && now.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow play, pause and position changes.
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !now || !p.getVideoData) return;
    try {
      if (p.getVideoData().video_id !== now.id) return;
      const target = now.pos + (now.playing ? (Date.now() - now.stamp) / 1000 : 0);
      if (!now.mine && Math.abs(p.getCurrentTime() - target) > 2) p.seekTo(target, true);
      if (now.playing) p.playVideo();
      else p.pauseVideo();
    } catch {
      /* the player is still starting */
    }
  }, [now]);

  function destroyPlayer() {
    try {
      if (playerRef.current && playerRef.current.destroy) playerRef.current.destroy();
    } catch {
      /* ignore */
    }
    playerRef.current = null;
    if (holder.current) holder.current.innerHTML = "";
  }
  useEffect(
    () => () => {
      destroyPlayer();
      stopSharing();
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  function playLink() {
    const id = videoId(link);
    if (!id) {
      setErr("That does not look like a YouTube link. Copy it from the YouTube app or the address bar.");
      return;
    }
    setErr("");
    setNeedTap(false);
    setNow({ id, playing: true, pos: 0, stamp: Date.now(), mine: true });
    tell({ t: "load", id, playing: true, pos: 0 });
  }
  function pauseResume() {
    const n = nowRef.current;
    if (!n) return;
    const pos = position();
    const playing = !n.playing;
    setNow({ ...n, playing, pos, stamp: Date.now(), mine: true });
    tell({ t: "state", id: n.id, playing, pos });
  }
  function stopMusic() {
    setNow(null);
    setNeedTap(false);
    tell({ t: "stop" });
  }
  function setVolume(v) {
    setVol(v);
    try {
      if (playerRef.current && playerRef.current.setVolume) playerRef.current.setVolume(v);
    } catch {
      /* ignore */
    }
  }
  function tap() {
    try {
      playerRef.current.playVideo();
    } catch {
      /* ignore */
    }
    setNeedTap(false);
  }

  const canShare = typeof navigator !== "undefined" && !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  async function shareSound() {
    setErr("");
    try {
      const tracks = await localParticipant.createScreenTracks({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000 },
        video: true,
        resolution: { width: 320, height: 180, frameRate: 1 },
        selfBrowserSurface: "exclude",
        systemAudio: "include",
      });
      const audio = tracks.find((t) => t.kind === Track.Kind.Audio);
      if (!audio) {
        tracks.forEach((t) => t.stop());
        setErr("No sound was shared. Choose Entire Screen and tick \"Also share system audio\", or choose a Chrome Tab and tick \"Share tab audio\".");
        return;
      }
      await localParticipant.publishTrack(audio, { source: Track.Source.ScreenShareAudio, audioPreset: { maxBitrate: 128_000 }, dtx: false, red: false, forceStereo: true });
      sharedRef.current = tracks;
      audio.mediaStreamTrack.addEventListener("ended", stopSharing);
      setSharing(true);
    } catch (e) {
      setErr(e && e.name === "NotAllowedError" ? "Sharing was cancelled." : "The sound could not be shared. Please use Chrome or Edge on a computer.");
    }
  }
  function stopSharing() {
    const tracks = sharedRef.current;
    sharedRef.current = null;
    if (tracks) {
      for (const t of tracks) {
        try {
          if (t.kind === Track.Kind.Audio) localParticipant.unpublishTrack(t, true);
          t.stop();
        } catch {
          /* already stopped */
        }
      }
    }
    setSharing(false);
  }

  return (
    <>
      {canControl && (
        <button className={"btn" + (open || now || sharing ? " primary" : "")} onClick={() => setOpen((o) => !o)}>
          {"\u{1F3B5} Music"}
        </button>
      )}
      {canControl && open && (
        <div className="mtg-music">
          <strong>&#x1F3B5; Play music for everyone</strong>
          <div className="mtg-music-row">
            <input className="mtg-input" type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a YouTube link" aria-label="YouTube link" />
            <button className="btn primary" onClick={playLink}>Play for everyone</button>
          </div>
          {now && (
            <div className="mtg-music-row">
              <button className="btn" onClick={pauseResume}>{now.playing ? "⏸️ Pause for everyone" : "▶️ Resume for everyone"}</button>
              <button className="btn" onClick={stopMusic}>{"⏹️ Stop music"}</button>
            </div>
          )}
          {canShare && (
            <div className="mtg-music-row">
              {sharing ? (
                <button className="btn" onClick={stopSharing}>{"⏹️ Stop sharing my computer's sound"}</button>
              ) : (
                <button className="btn" onClick={shareSound}>{"\u{1F50A} Share my computer's sound"}</button>
              )}
            </div>
          )}
          {canShare && !sharing && (
            <p className="mtg-music-hint">
              <b>A player on your computer</b> (VLC, Spotify and others): choose the <b>Entire Screen</b> tab, then tick <b>Also share system audio</b>.
              <br />
              <b>YouTube in a browser tab:</b> choose the <b>Chrome Tab</b> tab, pick that tab, and tick <b>Share tab audio</b>.
            </p>
          )}
          <p className="mtg-music-hint">&#x1F3A7; Use headphones to avoid echo, if unmuted.</p>
        </div>
      )}
      <div className="mtg-music" style={{ display: now ? undefined : "none" }}>
        <strong>&#x1F3B5; Music is playing</strong>
        <div ref={holder} className="mtg-music-player" />
        <label className="mtg-music-row">
          Volume <input type="range" min="0" max="100" value={vol} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Music volume" />
        </label>
        {needTap && <button className="btn primary" onClick={tap}>Tap to hear the music</button>}
      </div>
      {err && <p className="mtg-net warn" role="status" style={{ flexBasis: "100%" }}>&#x26A0;&#xFE0F; {err}</p>}
    </>
  );
}