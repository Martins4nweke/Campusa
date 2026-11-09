// Ossevia devices (stage 81, 2026-11-09): one account, at most 2 devices, used on one device at a time.
//
//  - Each browser has a random device id (client lib/sessionToken.js getDeviceId); only its SHA-256 is stored.
//  - Opening the 3D lab on a device not yet known adds it, up to 2. A third device is refused: the person sees their
//    2 devices and may remove one, at most once every 7 days. The platform admin can clear an account's devices at any
//    time (a lost or stolen phone).
//  - One at a time: the device that last opened the lab is the account's active device. An open lab asks every 30 s
//    whether it is still the active one; when another device has taken over it says so, and "Use it here" takes it back.
//  - Applies to everyone using Ossevia 3D (personal, department or institution cover, pilots). Follows the same switch as
//    the plans: Ossevia Study accounts always; Varsitor accounts when MEDVR_ENFORCE=yes. Any fault lets the person in.
import crypto from "crypto";
import { pool } from "../db/pool.js";

export const MAX_DEVICES = 2;
export const REMOVE_EVERY_DAYS = 7;

let ready = null;
export function ensureDeviceTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS ossevia_devices (
        holder_kind TEXT NOT NULL,
        holder_id   TEXT NOT NULL,
        device_hash TEXT NOT NULL,
        label       TEXT,
        first_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (holder_kind, holder_id, device_hash)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS ossevia_device_holders (
        holder_kind     TEXT NOT NULL,
        holder_id       TEXT NOT NULL,
        active_device   TEXT,
        active_at       TIMESTAMPTZ,
        last_removed_at TIMESTAMPTZ,
        PRIMARY KEY (holder_kind, holder_id)
      )`);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

// Study accounts have their own ids, so they are kept apart from Varsitor staff and students.
export const holderOf = (who) => ({ kind: who.study ? "study" : who.kind, id: String(who.id) });
const hashOf = (device) => crypto.createHash("sha256").update(String(device)).digest("hex");
export const cleanDevice = (d) => (typeof d === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(d) ? d : null);
export const cleanLabel = (l) => (typeof l === "string" ? l.replace(/[^\w .,()/-]/g, "").slice(0, 60) : "") || "A device";

async function listDevices(h) {
  const r = await pool.query(
    "SELECT device_hash, label, last_seen FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2 ORDER BY last_seen DESC",
    [h.kind, h.id]
  );
  return r.rows.map((x) => ({ key: x.device_hash.slice(0, 24), label: x.label || "A device", lastSeen: x.last_seen }));
}

async function removeAllowedFrom(h) {
  const r = await pool.query("SELECT last_removed_at FROM ossevia_device_holders WHERE holder_kind = $1 AND holder_id = $2", [h.kind, h.id]);
  const last = r.rows[0]?.last_removed_at;
  if (!last) return null;
  const next = new Date(new Date(last).getTime() + REMOVE_EVERY_DAYS * 86_400_000);
  return next > new Date() ? next : null;
}

// Opening the lab on this device: is it one of the account's devices (added if there is room)?
// open: this device becomes the one in use (the other device is told on its next check).
export async function checkDevice(who, device, label, open) {
  await ensureDeviceTables();
  const h = holderOf(who);
  const dh = hashOf(device);
  const known = await pool.query(
    "UPDATE ossevia_devices SET last_seen = now(), label = COALESCE($4, label) WHERE holder_kind = $1 AND holder_id = $2 AND device_hash = $3",
    [h.kind, h.id, dh, label === undefined ? null : cleanLabel(label)]
  );
  if (!known.rowCount) {
    // add it when there is room (counted and added in one statement, so two devices at once cannot both slip in)
    const add = await pool.query(
      `INSERT INTO ossevia_devices (holder_kind, holder_id, device_hash, label)
       SELECT $1, $2, $3, $4
        WHERE (SELECT count(*) FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2) < $5
       ON CONFLICT DO NOTHING`,
      [h.kind, h.id, dh, cleanLabel(label), MAX_DEVICES]
    );
    if (!add.rowCount) {
      return { ok: false, devices: await listDevices(h), removeFrom: await removeAllowedFrom(h), max: MAX_DEVICES };
    }
  }
  if (open) {
    await pool.query(
      `INSERT INTO ossevia_device_holders (holder_kind, holder_id, active_device, active_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (holder_kind, holder_id) DO UPDATE SET active_device = EXCLUDED.active_device, active_at = now()`,
      [h.kind, h.id, dh]
    );
  }
  return { ok: true };
}

// An open lab asks: am I still the device in use? take: "Use it here" (only for one of the account's devices).
export async function stillHere(who, device, take) {
  await ensureDeviceTables();
  const h = holderOf(who);
  const dh = hashOf(device);
  const mine = await pool.query("SELECT 1 FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2 AND device_hash = $3", [h.kind, h.id, dh]);
  if (!mine.rowCount) return { here: false, removed: true };
  if (take) {
    await checkDevice(who, device, undefined, true);
    return { here: true };
  }
  const r = await pool.query("SELECT active_device FROM ossevia_device_holders WHERE holder_kind = $1 AND holder_id = $2", [h.kind, h.id]);
  const active = r.rows[0]?.active_device;
  if (!active || active === dh) {
    if (!active) await checkDevice(who, device, undefined, true);
    else await pool.query("UPDATE ossevia_device_holders SET active_at = now() WHERE holder_kind = $1 AND holder_id = $2", [h.kind, h.id]);
    return { here: true };
  }
  const other = await pool.query("SELECT label FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2 AND device_hash = $3", [h.kind, h.id, active]);
  return { here: false, other: other.rows[0]?.label || "another device" };
}

// The person removes one of their devices (to make room for a new one): at most once every 7 days.
export async function removeDevice(who, key) {
  await ensureDeviceTables();
  const h = holderOf(who);
  const wait = await removeAllowedFrom(h);
  if (wait) return { ok: false, removeFrom: wait };
  if (typeof key !== "string" || !/^[0-9a-f]{24}$/.test(key)) return { ok: false, notFound: true };
  const del = await pool.query("DELETE FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2 AND left(device_hash, 24) = $3", [h.kind, h.id, key]);
  if (!del.rowCount) return { ok: false, notFound: true };
  await pool.query(
    `INSERT INTO ossevia_device_holders (holder_kind, holder_id, last_removed_at) VALUES ($1, $2, now())
     ON CONFLICT (holder_kind, holder_id) DO UPDATE SET last_removed_at = now(),
       active_device = CASE WHEN left(ossevia_device_holders.active_device, 24) = $3 THEN NULL ELSE ossevia_device_holders.active_device END`,
    [h.kind, h.id, key]
  );
  return { ok: true };
}

// Platform admin: clear an account's devices (lost or stolen phone). kind: staff | student | study; id: the account id.
export async function resetDevices(kind, id) {
  await ensureDeviceTables();
  const d = await pool.query("DELETE FROM ossevia_devices WHERE holder_kind = $1 AND holder_id = $2", [kind, String(id)]);
  await pool.query("DELETE FROM ossevia_device_holders WHERE holder_kind = $1 AND holder_id = $2", [kind, String(id)]);
  return { removed: d.rowCount };
}
