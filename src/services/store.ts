/* ==========================================================================
   Geteilter Zustand in der Firebase Realtime Database.
   Einzige Datenquelle fuer alle Ansichten (kein localStorage mehr):

   fms/<ov>/vehicles/<key>   {status, ts, lat, lng, posTs, source, by}   viewer lesen, operator schreiben
   fms/<ov>/log/<id>         {key, status, ts, source, by}               admin lesen, operator anhaengen
   fms/<ov>/private/issi/<key>   "12345"                                 operator lesen, admin schreiben
   fms/<ov>/private/alarminator  {token, basic}                          operator lesen, admin schreiben
   fms/<ov>/users/<uid>      {role, name, email}                         admin verwalten
   fms/<ov>/requests/<uid>   {name, email, ts}                           Nutzer selbst anlegen
   Die Rechte erzwingt database.rules.json - nicht der Client.
   ========================================================================== */
import { onValue, push, ref, remove, serverTimestamp, set, update } from "firebase/database";
import { VEHICLES } from "../data/vehicles";
import type { AccessRequest, AlarminatorSecrets, Role, StateSource, StatusCode, UserRecord, VehicleState } from "../domain/types";
import { ISSI_RE, KEY_RE, parseAccessRequest, parseIssiMap, parseUserRecord, parseVehicleStates } from "../domain/validate";
import { getDb, getFbAuth, ovPath } from "./firebase";

export const VEHICLE_KEYS: ReadonlySet<string> = new Set(VEHICLES.map((v) => v.key));

type Unsub = () => void;
const noop = () => undefined;

function uid(): string {
  const u = getFbAuth().currentUser;
  if (!u) throw new Error("Nicht angemeldet.");
  return u.uid;
}

export function watchVehicles(cb: (states: Map<string, VehicleState>) => void): Unsub {
  return onValue(ref(getDb(), ovPath("vehicles")), (s) => cb(parseVehicleStates(s.val(), VEHICLE_KEYS)), noop);
}

export function watchIssis(cb: (issis: Map<string, string>) => void): Unsub {
  return onValue(ref(getDb(), ovPath("private", "issi")), (s) => cb(parseIssiMap(s.val(), VEHICLE_KEYS)), noop);
}

export function watchSecrets(cb: (s: AlarminatorSecrets | null) => void): Unsub {
  return onValue(
    ref(getDb(), ovPath("private", "alarminator")),
    (s) => {
      const v: unknown = s.val();
      if (typeof v === "object" && v && typeof (v as Record<string, unknown>).token === "string") {
        const o = v as Record<string, unknown>;
        const sec: AlarminatorSecrets = { token: String(o.token) };
        if (typeof o.basic === "string" && o.basic) sec.basic = o.basic;
        cb(sec);
      } else cb(null);
    },
    () => cb(null),
  );
}

/** Status fuer mehrere Fahrzeuge setzen - atomar inkl. Protokolleintrag. */
export async function writeStatus(keys: readonly string[], status: StatusCode, source: StateSource): Promise<void> {
  const by = uid();
  const upd: Record<string, unknown> = {};
  for (const key of keys) {
    if (!VEHICLE_KEYS.has(key) || !KEY_RE.test(key)) continue;
    upd[`vehicles/${key}/status`] = status;
    upd[`vehicles/${key}/ts`] = serverTimestamp();
    upd[`vehicles/${key}/source`] = source;
    upd[`vehicles/${key}/by`] = by;
    const id = push(ref(getDb(), ovPath("log"))).key!;
    upd[`log/${id}`] = { key, status, ts: serverTimestamp(), source, by };
  }
  if (Object.keys(upd).length) await update(ref(getDb(), ovPath()), upd);
}

export async function writePosition(keys: readonly string[], lat: number, lng: number): Promise<void> {
  const by = uid();
  const upd: Record<string, unknown> = {};
  for (const key of keys) {
    if (!VEHICLE_KEYS.has(key)) continue;
    upd[`vehicles/${key}/lat`] = lat;
    upd[`vehicles/${key}/lng`] = lng;
    upd[`vehicles/${key}/posTs`] = serverTimestamp();
    upd[`vehicles/${key}/by`] = by;
  }
  if (Object.keys(upd).length) await update(ref(getDb(), ovPath()), upd);
}

/* ---------------------------- Admin ---------------------------- */

/** Mehrere ISSIs in EINEM Schritt speichern (leer = loeschen). */
export async function setIssis(changes: ReadonlyMap<string, string>): Promise<void> {
  const upd: Record<string, string | null> = {};
  for (const [key, raw] of changes) {
    if (!VEHICLE_KEYS.has(key)) throw new Error("Unbekanntes Fahrzeug.");
    const issi = raw.trim();
    if (issi && !ISSI_RE.test(issi)) throw new Error("ISSI darf nur aus Ziffern bestehen.");
    upd[key] = issi || null;
  }
  if (Object.keys(upd).length) await update(ref(getDb(), ovPath("private", "issi")), upd);
}

export async function setSecrets(s: AlarminatorSecrets): Promise<void> {
  const val: Record<string, string> = { token: s.token.trim() };
  if (s.basic?.trim()) val.basic = s.basic.trim();
  await set(ref(getDb(), ovPath("private", "alarminator")), val);
}

export function watchUsers(cb: (u: Map<string, UserRecord>) => void): Unsub {
  return onValue(
    ref(getDb(), ovPath("users")),
    (s) => {
      const out = new Map<string, UserRecord>();
      Object.entries((s.val() as Record<string, unknown> | null) ?? {}).forEach(([k, v]) => {
        const r = parseUserRecord(v);
        if (r) out.set(k, r);
      });
      cb(out);
    },
    noop,
  );
}

export function watchRequests(cb: (r: Map<string, AccessRequest>) => void): Unsub {
  return onValue(
    ref(getDb(), ovPath("requests")),
    (s) => {
      const out = new Map<string, AccessRequest>();
      Object.entries((s.val() as Record<string, unknown> | null) ?? {}).forEach(([k, v]) => {
        const r = parseAccessRequest(v);
        if (r) out.set(k, r);
      });
      cb(out);
    },
    noop,
  );
}

/** Nutzer freischalten / Rolle aendern (entfernt eine offene Anfrage). */
export async function grantRole(userId: string, role: Role, name: string, email: string): Promise<void> {
  await update(ref(getDb(), ovPath()), {
    [`blocked/${userId}`]: null,
    [`users/${userId}`]: { role, name: name.slice(0, 60), email: email.slice(0, 120) },
    [`requests/${userId}`]: null,
  });
}

/** Zugang entziehen und sperren (sonst wuerde die naechste Alarminator-Anmeldung ihn neu anlegen). */
export async function revokeUser(userId: string, name: string): Promise<void> {
  await update(ref(getDb(), ovPath()), {
    [`users/${userId}`]: null,
    [`blocked/${userId}`]: { name: name.slice(0, 60) },
  });
}

export async function unblockUser(userId: string): Promise<void> {
  await remove(ref(getDb(), ovPath("blocked", userId)));
}

export function watchBlocked(cb: (b: Map<string, string>) => void): Unsub {
  return onValue(
    ref(getDb(), ovPath("blocked")),
    (s) => {
      const out = new Map<string, string>();
      Object.entries((s.val() as Record<string, unknown> | null) ?? {}).forEach(([k, v]) => {
        const name = typeof v === "object" && v !== null ? (v as Record<string, unknown>).name : null;
        out.set(k, typeof name === "string" ? name.slice(0, 60) : "");
      });
      cb(out);
    },
    noop,
  );
}

export async function rejectRequest(userId: string): Promise<void> {
  await remove(ref(getDb(), ovPath("requests", userId)));
}
