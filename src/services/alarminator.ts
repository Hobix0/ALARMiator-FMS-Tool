/* ==========================================================================
   Alarminator-API
     GET /api/gear/setState?issi=&radioStatusShort=&token=
     GET /api/gear/getGearAndExternalGear   (Basic-Auth)
   Der Server ist fest konfiguriert (ALARMINATOR_ORIGIN), Zugangsdaten kommen
   zur Laufzeit aus der geschuetzten DB und werden nirgends gespeichert.
   ========================================================================== */
import { ALARMINATOR_ORIGIN } from "../config";
import { toStatusCode } from "../domain/status";
import type { AlarminatorSecrets, StatusCode } from "../domain/types";
import { ISSI_RE, isLat, isLng } from "../domain/validate";

const REQUEST_TIMEOUT_MS = 10_000;

export interface SendResult {
  ok: boolean;
  message: string;
  code?: number;
}

export function buildSetStateUrl(issi: string, status: StatusCode, token: string, origin = ALARMINATOR_ORIGIN): string {
  const url = new URL("/api/gear/setState", origin);
  url.searchParams.set("issi", issi);
  url.searchParams.set("radioStatusShort", String(status));
  url.searchParams.set("token", token.trim());
  return url.toString();
}

/** "benutzer:passwort" wird Base64-kodiert (UTF-8), ein bereits kodierter
 *  Wert bleibt unveraendert. Ein vorangestelltes "Basic " wird entfernt. */
export function basicAuthHeader(basic: string): string {
  const raw = basic.trim().replace(/^Basic\s+/i, "");
  if (!raw) return "";
  if (raw.includes(":")) {
    const bytes = new TextEncoder().encode(raw);
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return "Basic " + btoa(bin);
  }
  return "Basic " + raw;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function sendStatus(
  issi: string,
  status: StatusCode,
  secrets: AlarminatorSecrets,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!ISSI_RE.test(issi)) return { ok: false, message: "Keine gültige ISSI hinterlegt." };
  if (!secrets.token.trim()) return { ok: false, message: "Kein API-Token hinterlegt." };

  try {
    const res = await fetchImpl(buildSetStateUrl(issi, status, secrets.token), {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* leere / Nicht-JSON-Antwort */
    }
    const success = isObj(data) ? data.success === 1 || data.success === true : true;
    const desc = isObj(data) && typeof data.description === "string" ? data.description.slice(0, 120) : "";
    if (res.ok && success) return { ok: true, code: res.status, message: desc || "OK" };
    return { ok: false, code: res.status, message: "HTTP " + res.status + (desc ? " – " + desc : "") };
  } catch (err) {
    const timeout = err instanceof DOMException && err.name === "TimeoutError";
    return { ok: false, message: timeout ? "Zeitüberschreitung." : "Netzwerkfehler." };
  }
}

export interface RemoteGearState {
  status?: StatusCode;
  lat?: number;
  lng?: number;
}

/** Ordnet die Alarminator-Antwort den eigenen Fahrzeugen zu (per ISSI,
 *  ersatzweise per Name). Unbekannte/ungueltige Eintraege werden verworfen. */
export function parseGearList(
  json: unknown,
  vehicles: readonly { key: string; name: string }[],
  issiByKey: ReadonlyMap<string, string>,
): Map<string, RemoteGearState> {
  const list: unknown[] = Array.isArray(json)
    ? json
    : isObj(json) && Array.isArray(json.gear)
      ? json.gear
      : isObj(json) && Array.isArray(json.gears)
        ? json.gears
        : [];

  const keyByIssi = new Map<string, string>();
  issiByKey.forEach((issi, key) => keyByIssi.set(issi, key));
  const keyByName = new Map(vehicles.map((v) => [v.name.trim().toLowerCase(), v.key]));

  const out = new Map<string, RemoteGearState>();
  for (const item of list) {
    if (!isObj(item)) continue;
    const issi = String(item.issi ?? item.gearIdentifier ?? "").trim();
    const name = String(item.title ?? item.gearname ?? "").trim().toLowerCase();
    const key = (issi && keyByIssi.get(issi)) || (name && keyByName.get(name));
    if (!key) continue;

    const st: RemoteGearState = {};
    const status = toStatusCode(item.radioStatusShort ?? item.status);
    if (status !== undefined) st.status = status;
    const lat = Number(item.latitude ?? item.lat);
    const lng = Number(item.longitude ?? item.lng ?? item.lon);
    if (item.latitude != null || item.lat != null) {
      if (isLat(lat) && isLng(lng) && !(lat === 0 && lng === 0)) {
        st.lat = lat;
        st.lng = lng;
      }
    }
    out.set(key, st);
  }
  return out;
}

export async function fetchGearStates(
  secrets: AlarminatorSecrets,
  vehicles: readonly { key: string; name: string }[],
  issiByKey: ReadonlyMap<string, string>,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, RemoteGearState> | null> {
  const auth = basicAuthHeader(secrets.basic ?? "");
  if (!auth) return null;
  try {
    const res = await fetchImpl(new URL("/api/gear/getGearAndExternalGear", ALARMINATOR_ORIGIN).toString(), {
      method: "GET",
      headers: { Accept: "application/json", Authorization: auth },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return parseGearList(await res.json(), vehicles, issiByKey);
  } catch {
    return null;
  }
}
