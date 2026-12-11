/* Strikte Pruefung aller Daten, die von aussen kommen (Firebase, Alarminator).
   Alles Unbekannte wird verworfen - nichts davon landet ungeprueft im DOM. */
import { toStatusCode } from "./status";
import type { AccessRequest, Role, StateSource, UserRecord, VehicleState } from "./types";

export const KEY_RE = /^[a-z0-9_]{1,40}$/;
export const ISSI_RE = /^\d{1,8}$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function isLat(v: unknown): v is number {
  return finite(v) && v >= -90 && v <= 90;
}
export function isLng(v: unknown): v is number {
  return finite(v) && v >= -180 && v <= 180;
}

export function parseVehicleState(raw: unknown): VehicleState | null {
  if (!isObj(raw)) return null;
  const out: VehicleState = {};
  const st = toStatusCode(raw.status);
  if (st !== undefined) out.status = st;
  if (finite(raw.ts) && raw.ts > 0) out.ts = raw.ts;
  if (isLat(raw.lat) && isLng(raw.lng)) {
    out.lat = raw.lat;
    out.lng = raw.lng;
    if (finite(raw.posTs) && raw.posTs > 0) out.posTs = raw.posTs;
  }
  if (raw.source === "app" || raw.source === "alarminator") out.source = raw.source as StateSource;
  return out;
}

/** Nur bekannte Fahrzeug-Keys werden uebernommen. */
export function parseVehicleStates(
  raw: unknown,
  knownKeys: ReadonlySet<string>,
): Map<string, VehicleState> {
  const out = new Map<string, VehicleState>();
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!knownKeys.has(k)) continue;
    const s = parseVehicleState(v);
    if (s) out.set(k, s);
  }
  return out;
}

export function parseRole(v: unknown): Role | null {
  return v === "viewer" || v === "operator" || v === "admin" ? v : null;
}

export function parseUserRecord(raw: unknown): UserRecord | null {
  if (!isObj(raw)) return null;
  const role = parseRole(raw.role);
  if (!role) return null;
  const rec: UserRecord = { role, name: typeof raw.name === "string" ? raw.name.slice(0, 60) : "" };
  if (typeof raw.email === "string") rec.email = raw.email.slice(0, 120);
  return rec;
}

export function parseAccessRequest(raw: unknown): AccessRequest | null {
  if (!isObj(raw)) return null;
  if (typeof raw.name !== "string" || typeof raw.email !== "string" || !finite(raw.ts)) return null;
  return { name: raw.name.slice(0, 60), email: raw.email.slice(0, 120), ts: raw.ts };
}

export function parseIssiMap(raw: unknown, knownKeys: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>();
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (knownKeys.has(k) && typeof v === "string" && ISSI_RE.test(v)) out.set(k, v);
  }
  return out;
}
