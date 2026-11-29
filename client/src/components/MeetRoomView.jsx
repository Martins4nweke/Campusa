// Meetings, final build (2026-11-29). The inside of a meeting, laid out like Google Meet:
//   - a dark stage with one tile per person (initials, a green ring while they speak, mic and hand), or the shared
//     document / screen with the people in a strip beside it;
//   - one bottom bar: Mic, Hand, React, Share, Chat, People, More, Leave;
//   - a side panel (a sheet on phones) for People (waiting room, host actions) and Chat (messages and voice notes).
// Sound is left to LiveKit and the browser (Opus with packet repair, silence sends nothing, the network decides the
// rate), as Meet does. The earlier stage-by-stage tuning (automatic low-data switching, forced rejoins, playback
// cushions, field-test log, music) is gone: it fought LiveKit's own adaptation and made the sound break more.
import { useCallback, useEffect, useRef, useState } from "react";
import { MediaDeviceMenu, useAudioPlayback, useConnectionState, useLocalParticipant, useLocalParticipantPermissions, useParticipants, useRoomContext } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, createLocalAudioTrack } from "livekit-client";
import { meetingsApi } from "../lib/meetingsApi.js";
import MeetingInvitePanel from "./MeetingInvitePanel.jsx";
import MeetingNotes from "./MeetingNotes.jsx";
import { useMeetingDocs } from "./MeetingDocShare.jsx";
import { useMeetingScreen } from "./MeetingScreenShare.jsx";
import { Icon, SignalBars, avatarColors } from "./MeetingIcons.jsx";
import MicHelp, { micProblem } from "./MicHelp.jsx";
import { useNoiseFilter } from "../lib/meetingSound.js";

export const AUDIO_CAPTURE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
// Speech: 32 kbps normally, 20 kbps with data saver. dtx = silence sends nothing; red = each packet carries a copy
// of the one before, so a lost packet does not cut the voice.
export const VOICE_BPS = { normal: 32000, saver: 20000 };
export const publishFor = (saver) => ({ audioPreset: { maxBitrate: saver ? VOICE_BPS.saver : VOICE_BPS.normal }, dtx: true, red: true });

export const roleOf = (p) => {
  try {
    return JSON.parse(p?.metadata || "{}").role || "";
  } catch {
    return "";
  }
};
const initials = (p) =>
  (p?.name || "G")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const isPhone = () => typeof window !== "undefined" && window.matchMedia?.("(max-width: 720px)").matches;

// ---------- small pieces ----------

function Clock({ startedAt, maxMinutes }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    return `${h ? h + ":" : ""}${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  };
  const start = new Date(startedAt).getTime();
  const left = start + (maxMinutes || 180) * 60000 - now;
  return (
    <span className={"mr-clock" + (left < 600000 ? " late" : "")} title={`Ends by itself in ${fmt(left)}`}>
      {fmt(now - start)}
      {left < 600000 && <> &middot; ends in {fmt(left)}</>}
    </span>
  );
}

function useKeepAwake() {
  useEffect(() => {
    let lock = null;
    let dead = false;
    const ask = async () => {
      try {
        if (dead || !navigator.wakeLock || document.visibilityState !== "visible" || (lock && !lock.released)) return;
        lock = await navigator.wakeLock.request("screen");
      } catch {
        /* the browser said no */
      }
    };
    ask();
    const again = () => document.visibilityState === "visible" && ask();
    document.addEventListener("visibilitychange", again);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", again);
      try {
        lock?.release();
      } catch {
        /* already released */
      }
    };
  }, []);
}

// Phones block sound until a tap, and can pause it while the page is hidden. Any tap restarts it; coming back to the
// page restarts it; a connection that was closed while hidden goes straight back in.
function useSoundKeeper(room, onLost) {
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      room.startAudio().catch(() => {});
      if (room.state === ConnectionState.Disconnected) onLost();
    };
    const tap = () => {
      if (!room.canPlaybackAudio) room.startAudio().catch(() => {});
    };
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("pointerdown", tap, true);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("pointerdown", tap, true);
    };
  }, [room, onLost]);
  return { canPlayAudio, startAudio };
}

// Reactions travel as tiny data messages: a bubble for 4 s, the emoji on the sender's tile for 8 s.
const REACTIONS = [
  { k: "clap", e: "\u{1F44F}", w: "Clap" },
  { k: "congrats", e: "\u{1F389}", w: "Congratulations" },
  { k: "love", e: "❤️", w: "Love it" },
  { k: "haha", e: "\u{1F602}", w: "Haha" },
  { k: "agree", e: "\u{1F44D}", w: "Agree" },
  { k: "thanks", e: "\u{1F64F}", w: "Thank you" },
];
const reactionOf = (k) => REACTIONS.find((r) => r.k === k) || null;
function useReactions(room) {
  const [recent, setRecent] = useState([]);
  const [, tick] = useState(0);
  const add = useCallback((k, identity, name) => {
    if (!reactionOf(k)) return;
    setRecent((r) => [...r.filter((x) => Date.now() - x.at < 8000), { id: Math.random(), k, identity, name, at: Date.now() }].slice(-100));
  }, []);
  useEffect(() => {
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== "reaction" || !participant) return;
      try {
        add(String(JSON.parse(new TextDecoder().decode(payload)).k || ""), participant.identity, participant.name || "Guest");
      } catch {
        /* not a reaction */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      clearInterval(t);
    };
  }, [room, add]);
  const last = useRef(0);
  const send = async (k) => {
    if (Date.now() - last.current < 1500) return;
    last.current = Date.now();
    const me = room.localParticipant;
    add(k, me.identity, "You");
    try {
      await me.publishData(new TextEncoder().encode(JSON.stringify({ k })), { reliable: true, topic: "reaction" });
    } catch {
      /* lost on a weak line: nothing else breaks */
    }
  };
  const now = Date.now();
  const live = recent.filter((x) => now - x.at < 8000);
  const byPerson = new Map(live.map((x) => [x.identity, x.k]));
  const bubbles = live.filter((x) => now - x.at < 4000).slice(-4);
  return { send, byPerson, bubbles };
}

// Who spoke most recently, so the tiles show the people talking (as Meet does in big meetings).
function useSpeakerOrder(room) {
  const lastSpoke = useRef(new Map());
  const [, bump] = useState(0);
  useEffect(() => {
    const on = (speakers) => {
      const now = Date.now();
      for (const p of speakers || []) lastSpoke.current.set(p.identity, now);
      bump((n) => n + 1);
    };
    room.on(RoomEvent.ActiveSpeakersChanged, on);
    return () => room.off(RoomEvent.ActiveSpeakersChanged, on);
  }, [room]);
  return lastSpoke.current;
}

// Data saver lowers how much data your own voice uses, without leaving or re-sending the microphone.
async function capVoice(lp, bps) {
  try {
    const sender = lp?.getTrackPublication(Track.Source.Microphone)?.track?.sender;
    if (!sender?.getParameters) return;
    const p = sender.getParameters();
    if (!p.encodings?.length || p.encodings[0].maxBitrate === bps) return;
    p.encodings[0].maxBitrate = bps;
    await sender.setParameters(p);
  } catch {
    /* the browser keeps its own rate */
  }
}

function Tile({ p, reaction, small }) {
  const [bg, fg] = avatarColors(p.identity);
  const role = roleOf(p);
  return (
    <div className={"mr-tile" + (p.isSpeaking ? " speaking" : "") + (small ? " small" : "")}>
      <span className="mr-av" style={{ background: bg, color: fg }} aria-hidden="true">
        {initials(p)}
      </span>
      {reaction && (
        <span className="mr-tile-react" aria-hidden="true">
          {reactionOf(reaction)?.e}
        </span>
      )}
      {p.attributes?.hand ? (
        <span className="mr-tile-hand" title="Hand raised">
          <Icon name="hand" size={small ? 14 : 18} label="Hand raised" />
        </span>
      ) : null}
      <span className="mr-tile-name">
        {!p.isMicrophoneEnabled && <Icon name="micOff" size={14} label="Muted" />}
        <span className="t">
          {p.name || "Guest"}
          {p.isLocal ? " (you)" : ""}
        </span>
        {role === "host" && <span className="mr-pill">Host</span>}
        {role === "cohost" && <span className="mr-pill">Co-host</span>}
      </span>
    </div>
  );
}

// ---------- the room ----------

export default function MeetRoomView({ host, roomToken, code, info, who, dataSaver, onDataSaver, onEnd, onLeave, onLost }) {
  useKeepAwake();
  const room = useRoomContext();
  const conn = useConnectionState();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const people = useParticipants();
  const perms = useLocalParticipantPermissions();
  const { canPlayAudio, startAudio } = useSoundKeeper(room, onLost);
  const role = roleOf(localParticipant);
  const cohost = !host && role === "cohost";
  const canControl = host || cohost;
  const canSpeak = canControl || (perms?.canPublish !== false && (!perms?.canPublishSources?.length || perms.canPublishSources.includes(2)));

  useEffect(() => {
    meetingsApi.setRoomToken(roomToken);
  }, [roomToken]);

  const [panel, setPanel] = useState(() => (isPhone() ? null : "people")); // "people" | "chat" | null
  const [more, setMore] = useState(false);
  const [picking, setPicking] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toast, setToast] = useState(null); // { text, bad }
  const say = useCallback((text, bad = false) => setToast({ text, bad, at: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.bad ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const closeMenus = () => {
    setMore(false);
    setPicking(false);
    setLeaveAsk(false);
  };

  // Share (document or screen): one at a time, either takes the stage.
  const shareBus = useRef({});
  const screen = useMeetingScreen({ room, code, canControl, bus: shareBus });
  const docs = useMeetingDocs({ room, code, roomToken, canControl, bus: shareBus });
  const sharing = !!(screen.sharing || docs.active);

  // Sound extras: Krisp noise removal (on by default where it works) and data saver.
  const noise = useNoiseFilter({ room, lp: localParticipant, music: false, lowData: dataSaver, allowed: info.noiseFilter !== false });
  useEffect(() => {
    const bps = dataSaver ? VOICE_BPS.saver : VOICE_BPS.normal;
    capVoice(localParticipant, bps);
    const later = (pub) => pub?.source === Track.Source.Microphone && setTimeout(() => capVoice(localParticipant, bps), 400);
    room.on(RoomEvent.LocalTrackPublished, later);
    return () => room.off(RoomEvent.LocalTrackPublished, later);
  }, [dataSaver, localParticipant, room]);

  // ----- microphone -----
  const [micHelp, setMicHelp] = useState("");
  const [micBusy, setMicBusy] = useState(false);
  const busyRef = useRef(false);
  // The first unmute is slow on a weak line (the microphone starts, then the sound is set up with the server). If the
  // browser has already allowed the microphone, it is got ready right after joining, muted and sending nothing.
  const warm = useRef(null);
  useEffect(() => {
    let dead = false;
    const go = async () => {
      if (dead || warm.current || localParticipant.getTrackPublication(Track.Source.Microphone)) return;
      try {
        if ((await navigator.permissions.query({ name: "microphone" })).state !== "granted") return;
      } catch {
        return;
      }
      warm.current = (async () => {
        let track = null;
        try {
          track = await createLocalAudioTrack(AUDIO_CAPTURE);
          await track.mute();
          if (dead || localParticipant.getTrackPublication(Track.Source.Microphone)) return track.stop();
          await localParticipant.publishTrack(track, { ...publishFor(dataSaver), source: Track.Source.Microphone });
        } catch {
          try {
            track?.stop();
          } catch {
            /* nothing */
          }
        }
        return undefined;
      })();
      await warm.current;
      warm.current = null;
    };
    if (room.state === ConnectionState.Connected) go();
    else room.once(RoomEvent.Connected, go);
    return () => {
      dead = true;
      room.off(RoomEvent.Connected, go);
    };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleMic() {
    if (busyRef.current) return;
    busyRef.current = true;
    setMicBusy(true);
    let timer;
    try {
      if (warm.current) await warm.current.catch?.(() => {});
      const on = !localParticipant.isMicrophoneEnabled;
      const work = localParticipant.setMicrophoneEnabled(on, AUDIO_CAPTURE, publishFor(dataSaver));
      const slow = new Promise((_, no) => {
        timer = setTimeout(() => no(Object.assign(new Error("No answer"), { name: "MicTimeout" })), 8000);
      });
      await (on ? Promise.race([work, slow]) : work);
      setMicHelp("");
    } catch (e) {
      setMicHelp(await micProblem(e));
    } finally {
      clearTimeout(timer);
      busyRef.current = false;
      setMicBusy(false);
    }
  }
  // Space bar = mute / unmute (computers), as in Meet.
  useEffect(() => {
    const k = (e) => {
      if (e.code !== "Space" || e.repeat || /INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      e.preventDefault();
      if (canSpeak) toggleMic();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const hand = !!localParticipant.attributes?.hand;
  const toggleHand = () => localParticipant.setAttributes({ hand: hand ? "" : "1" }).catch(() => {});
  // A host who lets you speak: your hand comes down by itself once you unmute.
  useEffect(() => {
    if (isMicrophoneEnabled && hand) localParticipant.setAttributes({ hand: "" }).catch(() => {});
  }, [isMicrophoneEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const reactions = useReactions(room);

  // ----- host: waiting room, floor, actions -----
  const [waiting, setWaiting] = useState([]);
  useEffect(() => {
    if (!canControl || !info.approval) return undefined;
    let dead = false;
    const tick = () =>
      meetingsApi
        .waiting(code)
        .then((r) => !dead && setWaiting(r.waiting || []))
        .catch(() => {});
    tick();
    const t = setInterval(tick, 4000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [canControl, code, info.approval]);
  const seenWaiting = useRef(0);
  useEffect(() => {
    if (waiting.length > seenWaiting.current) say(`${waiting[waiting.length - 1]?.name || "Someone"} wants to join. Open People to let them in.`);
    seenWaiting.current = waiting.length;
  }, [waiting.length]); // eslint-disable-line react-hooks/exhaustive-deps
  async function decide(body) {
    setWaiting((w) => (body.all ? [] : w.filter((x) => x.id !== body.id)));
    try {
      await meetingsApi.admit(code, body);
    } catch (e) {
      say(e.message, true);
    }
  }
  const [floor, setFloorState] = useState({ on: false, allowed: [] });
  useEffect(() => {
    if (canControl) meetingsApi.floor(code).then(setFloorState).catch(() => {});
  }, [canControl, code]);
  useEffect(() => {
    if (cohost) say("You are now a co-host.");
  }, [cohost]); // eslint-disable-line react-hooks/exhaustive-deps
  async function hostDo(fn, done) {
    try {
      const r = await fn();
      if (done) say(done);
      return r;
    } catch (e) {
      say(e.message, true);
      return null;
    }
  }

  // Host dropped out: tell everyone the meeting goes on.
  const hostHere = host || people.some((p) => roleOf(p) === "host");
  const [hostAway, setHostAway] = useState(false);
  useEffect(() => {
    if (hostHere) return setHostAway(false);
    const t = setTimeout(() => setHostAway(true), 10000);
    return () => clearTimeout(t);
  }, [hostHere]);

  // Reconnecting: shown only if it lasts more than 4 s (a short dip mends itself).
  const dipping = conn === ConnectionState.Reconnecting || conn === ConnectionState.SignalReconnecting;
  const [dipLate, setDipLate] = useState(false);
  useEffect(() => {
    if (!dipping) return setDipLate(false);
    const t = setTimeout(() => setDipLate(true), 4000);
    return () => clearTimeout(t);
  }, [dipping]);

  // ----- tiles -----
  const lastSpoke = useSpeakerOrder(room);
  const score = (p) => (p.attributes?.spot ? 4e15 : 0) + (p.attributes?.hand ? 2e15 : 0) + (lastSpoke.get(p.identity) || 0) + (roleOf(p) === "host" ? 1 : 0);
  const order = [...people].sort((a, b) => score(b) - score(a));
  const [phone, setPhone] = useState(isPhone());
  useEffect(() => {
    const m = window.matchMedia?.("(max-width: 720px)");
    if (!m) return undefined;
    const f = () => setPhone(m.matches);
    m.addEventListener?.("change", f);
    return () => m.removeEventListener?.("change", f);
  }, []);
  const maxTiles = sharing ? (phone ? 4 : 6) : phone ? 6 : 12;
  const overflow = order.length > maxTiles ? order.length - (maxTiles - 1) : 0;
  const tiles = overflow ? order.slice(0, maxTiles - 1) : order;
  const cols = sharing ? 1 : Math.min(phone ? 2 : 4, Math.ceil(Math.sqrt(tiles.length + (overflow ? 1 : 0))));
  const hands = people.filter((p) => p.attributes?.hand).length;
  const openMics = people.filter((p) => p.isMicrophoneEnabled).length;

  const link = `${window.location.origin}/meet/${code}`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      say("Meeting link copied.");
    } catch {
      say("Could not copy. The link is " + link);
    }
  };
  const togglePanel = (name) => {
    closeMenus();
    setPanel((p) => (p === name ? null : name));
  };

  return (
    <div className={"mr-main" + (panel ? " with-panel" : "")} onClick={(e) => e.target === e.currentTarget && closeMenus()}>
      <div className="mr-topline">
        <Clock startedAt={info.startedAt} maxMinutes={info.maxMinutes} />
        <span className="mr-count">
          <Icon name="users" size={15} /> {people.length}
        </span>
      </div>

      <div className="mr-banners" aria-live="polite">
        {dipLate && <p className="mr-banner bad">Your connection dipped. Reconnecting... keep this page open.</p>}
        {!canPlayAudio && (
          <button className="mr-banner tap" onClick={() => startAudio().catch(() => {})}>
            &#x1F50A; Tap here to hear the meeting
          </button>
        )}
        {hostAway && <p className="mr-banner">The host lost connection. Stay here, the meeting goes on.</p>}
        {!canSpeak && <p className="mr-banner">Only chosen people can speak now. Raise your hand to ask.</p>}
        {canControl && openMics > 3 && <p className="mr-banner">{openMics} microphones are open. Ask people to mute, or use Mute everyone.</p>}
      </div>

      <section className={"mr-stage" + (sharing ? " sharing" : "")} aria-label="Meeting">
        {sharing && (
          <div className="mr-share">
            {screen.stage}
            {docs.stage}
          </div>
        )}
        {!sharing && (
          <>
            {screen.stage}
            {docs.stage}
          </>
        )}
        <div className={"mr-grid" + (sharing ? " strip" : "")} style={sharing ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {tiles.map((p) => (
            <Tile key={p.identity} p={p} reaction={reactions.byPerson.get(p.identity)} small={sharing || tiles.length > 6} />
          ))}
          {overflow > 0 && (
            <button type="button" className={"mr-tile more" + (sharing ? " small" : "")} onClick={() => setPanel("people")}>
              <span className="mr-av">+{overflow}</span>
              <span className="mr-tile-name">
                <span className="t">{overflow} more</span>
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Side panel: People / Chat. Chat stays mounted so messages keep arriving while it is closed. */}
      <aside className={"mr-panel" + (panel ? " open" : "")} aria-label={panel === "chat" ? "Chat" : "People"} hidden={!panel}>
        <div className="mr-panel-head">
          <div className="mr-tabs" role="tablist">
            <button role="tab" aria-selected={panel === "people"} className={panel === "people" ? "on" : ""} onClick={() => setPanel("people")}>
              People ({people.length})
            </button>
            <button role="tab" aria-selected={panel === "chat"} className={panel === "chat" ? "on" : ""} onClick={() => setPanel("chat")}>
              Chat
            </button>
          </div>
          <button className="mr-x" onClick={() => setPanel(null)} aria-label="Close panel">
            &times;
          </button>
        </div>
        <div className="mr-panel-body" hidden={panel !== "people"}>
          <PeopleList people={order} canControl={canControl} host={host} approval={info.approval} waiting={waiting} decide={decide} floor={floor} setFloorState={setFloorState} code={code} hostDo={hostDo} />
        </div>
        <div className="mr-panel-body chat" hidden={panel !== "chat"}>
          <MeetingNotes code={code} token={roomToken} room={room} host={host} />
        </div>
      </aside>

      {/* Pop-ups above the bar */}
      {reactions.bubbles.length > 0 && (
        <div className="mr-bubbles" aria-live="polite">
          {reactions.bubbles.map((b) => (
            <p key={b.id} className="mr-bubble">
              <span aria-hidden="true">{reactionOf(b.k)?.e}</span> {b.name}
            </p>
          ))}
        </div>
      )}
      {toast && (
        <div className={"mr-toast" + (toast.bad ? " bad" : "")} role="status">
          {toast.text}
        </div>
      )}
      {picking && (
        <div className="mr-pop react" role="menu" aria-label="Send a reaction">
          {REACTIONS.map((r) => (
            <button
              key={r.k}
              type="button"
              role="menuitem"
              title={r.w}
              onClick={() => {
                reactions.send(r.k);
                setPicking(false);
              }}
            >
              {r.e}
            </button>
          ))}
        </div>
      )}
      {more && (
        <div className="mr-pop menu" role="menu">
          <div className="mr-menu-group">
            <span className="mr-dev">
              <MediaDeviceMenu kind="audioinput">&#x1F399;&#xFE0F; Microphone</MediaDeviceMenu>
            </span>
            <span className="mr-dev">
              <MediaDeviceMenu kind="audiooutput">&#x1F50A; Speaker</MediaDeviceMenu>
            </span>
          </div>
          {noise.possible && (
            <button role="menuitemcheckbox" aria-checked={noise.wanted} onClick={noise.toggle}>
              <span>&#x1F92B; Noise removal</span>
              <b>{!noise.wanted ? "Off" : { on: "On", loading: "Starting...", waiting: "On when you unmute", unavailable: "Not on this browser", off: "Off" }[noise.state] || "On"}</b>
            </button>
          )}
          <button role="menuitemcheckbox" aria-checked={dataSaver} onClick={onDataSaver} title="Your voice uses less data. You can still talk.">
            <span>&#x1F4F6; Data saver</span>
            <b>{dataSaver ? "On" : "Off"}</b>
          </button>
          <button onClick={() => { copyLink(); setMore(false); }}>
            <span>&#x1F517; Copy meeting link</span>
          </button>
          {canControl && (
            <>
              <hr />
              <button
                role="menuitemcheckbox"
                aria-checked={floor.on}
                onClick={async () => {
                  const next = await hostDo(() => meetingsApi.setFloor(code, !floor.on));
                  if (next) {
                    setFloorState(next);
                    say(next.on ? "Everyone is muted. Use Allow to speak in People." : "Everyone can unmute again.");
                  }
                  setMore(false);
                }}
              >
                <span>&#x1F512; Only chosen people speak</span>
                <b>{floor.on ? "On" : "Off"}</b>
              </button>
              <button onClick={() => { hostDo(() => meetingsApi.muteAll(code), "Everyone else is muted."); setMore(false); }}>
                <span>&#x1F507; Mute everyone</span>
              </button>
              {host && who && info.hostKind === who && (
                <button onClick={() => { setInviteOpen(true); setMore(false); }}>
                  <span>&#x1F4DE; Invite and ring people</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
      {leaveAsk && (
        <div className="mr-pop leave" role="menu">
          <button onClick={onLeave}>Leave the meeting<small>It goes on for the others</small></button>
          <button className="danger" onClick={onEnd}>End for everyone</button>
        </div>
      )}
      {inviteOpen && (
        <div className="mr-modal" role="dialog" aria-label="Invite and ring people" onClick={(e) => e.target === e.currentTarget && setInviteOpen(false)}>
          <div className="mr-modal-box">
            <MeetingInvitePanel who={who} code={code} onClose={() => setInviteOpen(false)} />
          </div>
        </div>
      )}
      <MicHelp kind={micHelp} onRetry={toggleMic} onClose={() => setMicHelp("")} docked />

      {/* The one bar */}
      <nav className="mr-bar" aria-label="Meeting controls">
        <div className="mr-bar-mid">
          <button
            className={"mr-btn mic" + (isMicrophoneEnabled ? " on" : " off")}
            onClick={toggleMic}
            disabled={!canSpeak || micBusy}
            aria-pressed={isMicrophoneEnabled}
            title={canSpeak ? (isMicrophoneEnabled ? "Mute (space)" : "Unmute (space)") : "Raise your hand to ask to speak"}
          >
            <Icon name={isMicrophoneEnabled ? "mic" : "micOff"} size={22} />
            <span className="lbl">{micBusy ? "..." : isMicrophoneEnabled ? "Mute" : "Unmute"}</span>
          </button>
          <button className={"mr-btn" + (hand ? " lit" : "")} onClick={toggleHand} aria-pressed={hand} title={hand ? "Lower hand" : "Raise hand"}>
            <Icon name="hand" size={22} />
            <span className="lbl">{hand ? "Lower" : "Hand"}</span>
          </button>
          <button className={"mr-btn" + (picking ? " lit" : "")} onClick={() => { const v = !picking; closeMenus(); setPicking(v); }} aria-expanded={picking} title="React">
            <span className="emo" aria-hidden="true">&#x1F60A;</span>
            <span className="lbl">React</span>
          </button>
          <span className="mr-btn-share">{docs.button}</span>
          <button className={"mr-btn" + (panel === "chat" ? " lit" : "")} onClick={() => togglePanel("chat")} title="Chat and voice notes">
            <Icon name="message" size={22} />
            <span className="lbl">Chat</span>
          </button>
          <button className={"mr-btn" + (panel === "people" ? " lit" : "")} onClick={() => togglePanel("people")} title="People">
            <Icon name="users" size={22} />
            <span className="lbl">People</span>
            {(canControl && waiting.length > 0) || hands > 0 ? <span className="mr-badge">{canControl && waiting.length ? waiting.length : hands}</span> : null}
          </button>
          <button className={"mr-btn" + (more ? " lit" : "")} onClick={() => { const v = !more; closeMenus(); setMore(v); }} aria-expanded={more} title="More">
            <Icon name="dots" size={22} />
            <span className="lbl">More</span>
          </button>
          <button className="mr-btn leave" onClick={() => (host ? (closeMenus(), setLeaveAsk((v) => !v)) : onLeave())} title={host ? "Leave or end" : "Leave"}>
            <Icon name="phone" size={22} style={{ transform: "rotate(135deg)" }} />
            <span className="lbl">{host ? "End" : "Leave"}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

function PeopleList({ people, canControl, host, approval, waiting, decide, floor, setFloorState, code, hostDo }) {
  const [find, setFind] = useState("");
  const [menuFor, setMenuFor] = useState("");
  const [showAll, setShowAll] = useState(false);
  const q = find.trim().toLowerCase();
  const matched = q ? people.filter((p) => (p.name || "guest").toLowerCase().includes(q)) : people;
  const shown = q || showAll ? matched.slice(0, 500) : matched.slice(0, 60);
  const name = (p) => p.name || "Guest";
  return (
    <>
      {canControl && approval && waiting.length > 0 && (
        <div className="mr-wait">
          <div className="mr-wait-head">
            <strong>Waiting to join ({waiting.length})</strong>
            {waiting.length > 1 && (
              <button className="mr-chip go" onClick={() => decide({ all: true })}>
                Admit all
              </button>
            )}
          </div>
          {waiting.map((w) => (
            <div key={w.id} className="mr-wait-row">
              <span className="grow">
                {w.name}
                <small>{w.email}</small>
              </span>
              <button className="mr-chip go" onClick={() => decide({ id: w.id })}>
                Admit
              </button>
              <button className="mr-chip" onClick={() => decide({ id: w.id, allow: false })}>
                Deny
              </button>
            </div>
          ))}
        </div>
      )}
      {people.length > 8 && <input className="mr-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find someone" aria-label="Find someone" />}
      <ul className="mr-people">
        {shown.map((p) => {
          const [bg, fg] = avatarColors(p.identity);
          const r = roleOf(p);
          const open = menuFor === p.identity;
          const spot = !!p.attributes?.spot;
          return (
            <li key={p.identity}>
              <div className="mr-person">
                <span className={"mr-av sm" + (p.isSpeaking ? " speaking" : "")} style={{ background: bg, color: fg }} aria-hidden="true">
                  {initials(p)}
                </span>
                <span className="nm">
                  {name(p)}
                  {p.isLocal ? " (you)" : ""}
                  <small>{[r === "host" && "Host", r === "cohost" && "Co-host", spot && "Spotlight", r === "guest" && "Guest"].filter(Boolean).join(" · ")}</small>
                </span>
                {p.attributes?.hand ? <Icon name="hand" color="#BA7517" label="Hand raised" /> : null}
                <SignalBars p={p} size={16} />
                {p.isMicrophoneEnabled ? <Icon name="mic" color="#3B6D11" label="Microphone on" /> : <Icon name="micOff" color="#8a8983" label="Muted" />}
                {canControl && (
                  <button className="mr-dots" aria-expanded={open} aria-label={`Actions for ${name(p)}`} onClick={() => setMenuFor(open ? "" : p.identity)}>
                    <Icon name="dots" size={18} />
                  </button>
                )}
              </div>
              {open && canControl && (
                <div className="mr-person-acts">
                  {floor.on && !p.isLocal && r !== "host" && (
                    <button className={"mr-chip" + (floor.allowed.includes(p.identity) ? "" : " go")} onClick={async () => { const f = await hostDo(() => meetingsApi.allow(code, p.identity, !floor.allowed.includes(p.identity))); if (f) setFloorState(f); }}>
                      {floor.allowed.includes(p.identity) ? "Stop speaking" : "Allow to speak"}
                    </button>
                  )}
                  {p.isMicrophoneEnabled && !p.isLocal && (
                    <button className="mr-chip" onClick={() => hostDo(() => meetingsApi.mute(code, p.identity), `${name(p)} is muted.`)}>
                      Mute
                    </button>
                  )}
                  <button className="mr-chip" onClick={() => hostDo(() => meetingsApi.spotlight(code, p.identity, !spot), spot ? `Spotlight removed.` : `${name(p)} is in the spotlight.`)}>
                    {spot ? "Remove spotlight" : "Spotlight"}
                  </button>
                  {host && !p.isLocal && r !== "host" && (
                    <button className="mr-chip" onClick={() => hostDo(() => meetingsApi.cohost(code, p.identity, r !== "cohost"), r === "cohost" ? `${name(p)} is no longer a co-host.` : `${name(p)} is now a co-host.`)}>
                      {r === "cohost" ? "Remove co-host" : "Make co-host"}
                    </button>
                  )}
                  {!p.isLocal && r !== "host" && (
                    <button
                      className="mr-chip danger"
                      onClick={() => {
                        if (window.confirm(`Remove ${name(p)} from the meeting?`)) hostDo(() => meetingsApi.remove(code, p.identity), `${name(p)} was removed.`);
                        setMenuFor("");
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!q && matched.length > 60 && (
        <button className="mr-chip" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show everyone (${matched.length})`}
        </button>
      )}
      {!canControl && people.length === 1 && <p className="mr-empty">You are the only one here. Share the link from More.</p>}
    </>
  );
}
