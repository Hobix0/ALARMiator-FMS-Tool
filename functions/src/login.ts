/* ==========================================================================
   Anmeldung mit Alarminator-Zugangsdaten – reine Logik (testbar, ohne Firebase).
   Die Zugangsdaten werden NUR an den Alarminator weitergereicht, nie
   gespeichert oder protokolliert.
   ========================================================================== */
import { createHash } from "node:crypto";

export const LIMITS = {
  userMaxFails: 5,
  ipMaxFails: 30,
  windowMs: 15 * 60_000,
  requestTimeoutMs: 8_000,
} as const;

export interface Credentials { username: string; password: string }

/** Prueft Form und Laenge der Eingaben. Wirft bei Unsinn. */
export function parseCredentials(data: unknown): Credentials | null {
  if (typeof data !== "object" || data === null) return null;
  const { username, password } = data as Record<string, unknown>;
  if (typeof username !== "string" || typeof password !== "string") return null;
  const u = username.trim();
  // Basic-Auth: Benutzername darf keinen Doppelpunkt enthalten; keine Steuerzeichen.
  if (u.length < 1 || u.length > 64 || u.includes(":") || /[\u0000-\u001f\u007f]/.test(u)) return null;
  if (password.length < 1 || password.length > 128 || /[\u0000-\u001f\u007f]/.test(password)) return null;
  return { username: u, password };
}

export const sha = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** Feste Firebase-UID pro Alarminator-Benutzer (Gross/Kleinschreibung egal). */
export const uidFor = (username: string): string => "am_" + sha("am:" + username.toLowerCase()).slice(0, 40);

export const basicHeader = (c: Credentials): string =>
  "Basic " + Buffer.from(`${c.username}:${c.password}`, "utf8").toString("base64");

export type CheckResult = "ok" | "wrong" | "unavailable";

/** Fragt beim Alarminator nach, ob die Zugangsdaten gueltig sind. */
export async function checkAlarminator(
  origin: string,
  c: Credentials,
  fetchImpl: typeof fetch = fetch,
): Promise<CheckResult> {
  let res: Response;
  try {
    res = await fetchImpl(new URL("/api/gear/getGearAndExternalGear", origin).toString(), {
      method: "GET",
      headers: { Accept: "application/json", Authorization: basicHeader(c) },
      redirect: "manual", // Weiterleitung auf eine Login-Seite gilt NICHT als Erfolg
      signal: AbortSignal.timeout(LIMITS.requestTimeoutMs),
    });
  } catch {
    return "unavailable";
  }
  if (res.status === 401 || res.status === 403) return "wrong";
  if (res.status !== 200) return res.status >= 300 && res.status < 400 ? "wrong" : "unavailable";
  // Nur eine echte JSON-Antwort zaehlt (keine HTML-Fehlerseite mit Status 200).
  try {
    const body: unknown = await res.json();
    return typeof body === "object" && body !== null ? "ok" : "wrong";
  } catch {
    return "wrong";
  }
}

/** Fehlversuchs-Zaehler: zaehlt innerhalb eines Zeitfensters. */
export interface Counter { n: number; since: number }

export function isLocked(c: Counter | null | undefined, max: number, now: number): boolean {
  return !!c && now - c.since < LIMITS.windowMs && c.n >= max;
}

export function bump(c: Counter | null | undefined, now: number): Counter {
  if (!c || now - c.since >= LIMITS.windowMs) return { n: 1, since: now };
  return { n: c.n + 1, since: c.since };
}
