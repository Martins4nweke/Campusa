// The Music button for staff meetings.
//  - A YouTube link: the host or a co-host pastes it and every person's page plays it in step. Works on phones too.
//  - Share my computer's sound: sends any sound the computer is playing (computers only, Chrome or Edge).
// Only the host and co-hosts can start, pause or stop. Everyone can lower the volume on their own screen.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDataChannel, useLocalParticipant } from "@livekit/components-react";
import { AudioPresets, Track } from "livekit-client";
import { meetingsApi } from "../lib/meetingsApi.js";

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

function videoIds(text) {
  return String(text || "")
    .split(/[\s,]+/)
    .map(videoId)
    .filter(Boolean);
}

export default function MeetingMusic({ canControl, host, code, initial, controlsVisible = true }) {
  const { localParticipant } = useLocalParticipant();
  const [now, setNow] = useState(null); // { id, playing, pos, stamp, mine }
  const [vol, setVol] = useState(80);
  const [needTap, setNeedTap] = useState(false);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [sharing, setSharing] = useState(false);
  const [draft, setDraft] = useState([]); // songs chosen but not started yet
  const [repeat, setRepeat] = useState(true);
  const [minutes, setMinutes] = useState(0); // 0 = until stopped
  const [queue, setQueue] = useState(null); // { items, index, repeat, endAt }
  const queueRef = useRef(null);
  const advancedAt = useRef(0);
  const advanceRef = useRef(() => {});
  const errRun = useRef(0);
  const autoRef = useRef(false);
  const [follow, setFollow] = useState(false); // false: each person hears the song from its beginning; true: everyone follows the host
  const followRef = useRef(false);
  const [saved, setSaved] = useState(null); // my saved list: { items, repeat, minutes }
  const holder = useRef(null);
  const playerRef = useRef(null);
  const lastHeard = useRef(0);
  const nowRef = useRef(null);
  const volRef = useRef(80);
  const sharedRef = useRef(null);
  nowRef.current = now;
  queueRef.current = queue;
  volRef.current = vol;
  followRef.current = follow;

  const { send } = useDataChannel("music", (msg) => {
    let d;
    try {
      d = JSON.parse(dec.decode(msg.payload));
    } catch {
      return;
    }
    // Someone has just joined: the person playing answers at once with where the song is.
    if (d.t === "hello") {
      const n = nowRef.current;
      if (n && n.mine) tell({ t: "sync", id: n.id, playing: n.playing, pos: position(), q: queueRef.current || undefined, f: followRef.current ? 1 : 0 });
      return;
    }
    if (!["host", "cohost"].includes(roleOf(msg.from))) return; // only the host and co-hosts can control the music
    if (d.f !== undefined) setFollow(!!d.f);
    if (d.t === "mode") return;
    lastHeard.current = Date.now();
    if (d.t === "stop") {
      setNow(null);
      setQueue(null);
      return;
    }
    if (d.t === "queue") {
      if (d.q) setQueue(d.q);
      return;
    }
    if (!d.id) return;
    // A person's own page may already have moved to the next song a moment before the host's message arrives.
    if (d.t === "sync" && Date.now() - advancedAt.current < 4000 && nowRef.current && d.id !== nowRef.current.id) return;
    setErr("");
    if (d.q) setQueue(d.q);
    else if (d.t === "load") setQueue(null);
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
    let ticks = 0;
    const t = setInterval(() => {
      ticks += 1;
      const n = nowRef.current;
      if (n && n.mine) {
        const pos = position();
        if (followRef.current || ticks % 3 === 0) tell({ t: "sync", id: n.id, playing: n.playing, pos, q: queueRef.current || undefined, f: followRef.current ? 1 : 0 });
        if (ticks % 3 === 0) save(n, pos);
      } else if (n && !queueRef.current && Date.now() - lastHeard.current > 30000) setNow(null); // a single song whose host has gone
    }, 3000);
    return () => clearInterval(t);
  }, [tell]); // eslint-disable-line react-hooks/exhaustive-deps

  // A timed list stops by itself when its time is up, on every page, even if the host is away.
  useEffect(() => {
    const t = setInterval(() => {
      const q = queueRef.current;
      if (q && q.endAt && Date.now() >= q.endAt && nowRef.current) {
        const mine = nowRef.current.mine;
        setNow(null);
        setQueue(null);
        if (mine) {
          tell({ t: "stop" });
          save(null);
        }
      }
    }, 5000);
    return () => clearInterval(t);
  }, [tell]); // eslint-disable-line react-hooks/exhaustive-deps

  // Someone who joins later (or while the host is away) starts from what the meeting remembers.
  useEffect(() => {
    if (!initial || !initial.id) return;
    setFollow(!!initial.follow);
    const pos = initial.follow ? Number(initial.pos) + (initial.playing ? Number(initial.age) || 0 : 0) : 0;
    setNow({ id: initial.id, playing: !!initial.playing, pos, stamp: Date.now(), mine: false });
    if (initial.items && initial.items.length) setQueue({ items: initial.items, index: initial.index || 0, repeat: !!initial.repeat, endAt: initial.endAt || null });
    lastHeard.current = Date.now();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the meeting what the music is doing, so it can carry on without the host.
  function save(n, pos) {
    if (!code || !canControl) return;
    const q = queueRef.current;
    const body = n
      ? { id: n.id, playing: n.playing, pos: pos === undefined ? position() : pos, items: q ? q.items : [n.id], index: q ? q.index : 0, repeat: q ? q.repeat : false, endAt: q ? q.endAt : null, follow: followRef.current }
      : {};
    meetingsApi.setMusic(code, body).catch(() => {});
  }

  // Go to a song in the list (after one ends, or with Next and Previous).
  function jump(index, fromEnd) {
    const q = queueRef.current;
    const n = nowRef.current;
    if (!q || !n || !q.items.length) return;
    const nq = { ...q, index };
    const id = q.items[index];
    advancedAt.current = Date.now();
    setQueue(nq);
    setNeedTap(false);
    if (id === n.id && playerRef.current) {
      try {
        playerRef.current.seekTo(0, true);
        playerRef.current.playVideo();
      } catch {
        /* the next sync fixes it */
      }
    }
    const next = { id, playing: true, pos: 0, stamp: Date.now(), mine: n.mine };
    setNow(next);
    if (n.mine || (!fromEnd && canControl)) {
      tell({ t: "load", id, playing: true, pos: 0, q: nq, f: followRef.current ? 1 : 0 });
      queueRef.current = nq;
      save({ ...next, mine: true }, 0);
    }
  }
  function advance() {
    const q = queueRef.current;
    if (!q || !nowRef.current) return;
    if (q.endAt && Date.now() >= q.endAt) {
      const mine = nowRef.current.mine;
      setNow(null);
      setQueue(null);
      if (mine) {
        tell({ t: "stop" });
        save(null);
      }
      return;
    }
    let next = q.index + 1;
    if (next >= q.items.length) {
      if (!q.repeat) {
        const mine = nowRef.current.mine;
        setNow(null);
        setQueue(null);
        if (mine) {
          tell({ t: "stop" });
          save(null);
        }
        return;
      }
      next = 0;
    }
    jump(next, true);
  }
  advanceRef.current = advance;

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
        const target = n && (n.mine || followRef.current) ? n.pos + (n.playing ? (Date.now() - n.stamp) / 1000 : 0) : 0;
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
              if (e.data === 1) {
                setNeedTap(false);
                errRun.current = 0;
              }
              if (e.data === 0) advanceRef.current();
            },
            onError: (e) => {
              setErr([101, 150].includes(e.data) ? "This video cannot be played in other apps. Please choose another link." : "This video could not be played. Please choose another link.");
              const q = queueRef.current;
              errRun.current += 1;
              if (q && q.items.length > 1 && errRun.current <= q.items.length) setTimeout(() => advanceRef.current(), 800); // skip a song that cannot be played
            },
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
      if (!now.mine && followRef.current && Math.abs(p.getCurrentTime() - target) > 1.5) p.seekTo(target, true);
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

  // Add one or several pasted links to the list.
  function addLinks() {
    const ids = videoIds(link);
    if (!ids.length) {
      setErr("That does not look like a YouTube link. Copy it from the YouTube app or the address bar.");
      return false;
    }
    setErr("");
    setLink("");
    const q = queueRef.current;
    if (q && nowRef.current) {
      const nq = { ...q, items: [...q.items, ...ids].slice(0, 50) };
      setQueue(nq);
      queueRef.current = nq;
      tell({ t: "queue", q: nq });
      save(nowRef.current);
    } else {
      setDraft((d) => [...d, ...ids].slice(0, 50));
    }
    return true;
  }
  function playList() {
    let items = draft;
    const typed = videoIds(link);
    if (typed.length) items = [...items, ...typed].slice(0, 50);
    if (!items.length) {
      setErr("Paste a YouTube link first. Copy it from the YouTube app or the address bar.");
      return;
    }
    setErr("");
    setLink("");
    setDraft([]);
    startItems(items, repeat, minutes);
  }
  function startItems(items, rep, mins) {
    setNeedTap(false);
    errRun.current = 0;
    const q = { items, index: 0, repeat: rep, endAt: mins ? Date.now() + mins * 60000 : null };
    queueRef.current = q;
    setQueue(q);
    const first = { id: items[0], playing: true, pos: 0, stamp: Date.now(), mine: true };
    setNow(first);
    tell({ t: "load", id: first.id, playing: true, pos: 0, q, f: followRef.current ? 1 : 0 });
    save(first, 0);
  }
  // When I join, ask the person playing where the song is.
  useEffect(() => {
    const t = setTimeout(() => tell({ t: "hello" }), 1500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function chooseFollow(on) {
    setFollow(on);
    followRef.current = on;
    tell({ t: "mode", f: on ? 1 : 0 });
    if (nowRef.current) save(nowRef.current);
  }
  // My saved list starts by itself when I start a meeting.
  useEffect(() => {
    if (!canControl) return undefined;
    let dead = false;
    meetingsApi
      .musicDefault()
      .then((d) => {
        if (dead) return;
        const def = d && d.items && d.items.length ? d : null;
        setSaved(def);
        if (def && host && !(initial && initial.id) && !autoRef.current && !nowRef.current && !autoDone()) {
          autoRef.current = true;
          autoDone(true);
          setRepeat(def.repeat !== false);
          setMinutes(def.minutes || 0);
          startItems(def.items, def.repeat !== false, def.minutes || 0);
        }
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Start the saved list once per meeting, so refreshing the page after pressing Stop does not restart it.
  function autoDone(set) {
    try {
      const k = "varsitor-music-auto-" + code;
      if (set) sessionStorage.setItem(k, "1");
      return sessionStorage.getItem(k) === "1";
    } catch {
      return false;
    }
  }
  function saveAsMine(items) {
    meetingsApi
      .setMusicDefault({ items, repeat, minutes })
      .then((d) => {
        setSaved(d && d.items && d.items.length ? d : null);
        setErr("");
      })
      .catch(() => setErr("The list could not be saved. Please try again."));
  }
  function clearMine() {
    meetingsApi
      .setMusicDefault(null)
      .then(() => setSaved(null))
      .catch(() => setErr("The saved list could not be cleared. Please try again."));
  }
  function step(delta) {
    const q = queueRef.current;
    if (!q || !q.items.length) return;
    jump((q.index + delta + q.items.length) % q.items.length, false);
  }
  function pauseResume() {
    const n = nowRef.current;
    if (!n) return;
    const pos = position();
    const playing = !n.playing;
    setNow({ ...n, playing, pos, stamp: Date.now(), mine: true });
    tell({ t: "state", id: n.id, playing, pos, q: queueRef.current || undefined, f: followRef.current ? 1 : 0 });
    save({ ...n, playing }, pos);
  }
  function stopMusic() {
    setNow(null);
    setQueue(null);
    setDraft([]);
    setNeedTap(false);
    autoDone(true);
    tell({ t: "stop" });
    save(null);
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
      {canControl && controlsVisible && (
        <button className={"btn" + (open || now || sharing ? " primary" : "")} onClick={() => setOpen((o) => !o)}>
          {"\u{1F3B5} Music"}
        </button>
      )}
      {canControl && open && controlsVisible && (
        <div className="mtg-music">
          <strong>&#x1F3B5; Play music for everyone</strong>
          <div className="mtg-music-row">
            <input className="mtg-input" type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste one or more YouTube links" aria-label="YouTube links" />
            <button className="btn" onClick={addLinks}>Add to list</button>
          </div>
          {(draft.length > 0 || (queue && queue.items.length > 0)) && (
            <ol className="mtg-music-list">
              {(queue ? queue.items : draft).map((id, i) => (
                <li key={i + id} style={queue && queue.index === i ? { fontWeight: 700 } : undefined}>
                  {queue && queue.index === i ? "\u25B6 " : ""}Song {i + 1} ({id})
                  {!queue && <button className="btn" style={{ marginLeft: 8 }} onClick={() => setDraft((d) => d.filter((_, k) => k !== i))}>Remove</button>}
                </li>
              ))}
            </ol>
          )}
          {!queue && (
            <div className="mtg-music-row">
              <label>
                <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeat the list
              </label>
              <label>
                Play for{" "}
                <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="How long to play">
                  <option value={0}>Until I stop</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                  <option value={240}>4 hours</option>
                </select>
              </label>
              <button className="btn primary" onClick={playList}>Play for everyone</button>
            </div>
          )}
          <div className="mtg-music-row">
            <label>
              People who join while music is playing{" "}
              <select value={follow ? "1" : "0"} onChange={(e) => chooseFollow(e.target.value === "1")} aria-label="Where new people start">
                <option value="0">hear the song from its beginning</option>
                <option value="1">follow the host (choir rehearsal)</option>
              </select>
            </label>
          </div>
          {(draft.length > 0 || queue) && (
            <div className="mtg-music-row">
              <button className="btn" onClick={() => saveAsMine(queue ? queue.items : draft)}>{"\u{1F4BE} Save this list as my default"}</button>
            </div>
          )}
          {saved && (
            <p className="mtg-music-hint">
              Your saved list ({saved.items.length} {saved.items.length === 1 ? "song" : "songs"}) starts by itself when you start a meeting.{" "}
              <button className="btn" onClick={clearMine}>Clear my saved list</button>
            </p>
          )}
          {queue && queue.items.length > 1 && (
            <div className="mtg-music-row">
              <button className="btn" onClick={() => step(-1)}>{"\u23EE\uFE0F Previous"}</button>
              <button className="btn" onClick={() => step(1)}>{"\u23ED\uFE0F Next"}</button>
            </div>
          )}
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