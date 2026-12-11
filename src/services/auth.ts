/* ==========================================================================
   Anmeldung (Firebase Auth, E-Mail + Passwort) und Rollen.
   - Einmal pro Geraet anmelden, die Sitzung bleibt dauerhaft bestehen.
   - Zugriff gibt es erst, wenn ein Admin eine Rolle vergeben hat:
       viewer   = Karte/Uebersicht ansehen
       operator = zusaetzlich Status senden
       admin    = zusaetzlich Nutzer, ISSIs und Zugangsdaten verwalten
   ========================================================================== */
import {
  type User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
} from "firebase/auth";
import { onValue, ref, serverTimestamp, set } from "firebase/database";
import type { Role } from "../domain/types";
import { parseUserRecord } from "../domain/validate";
import { LOGIN_FUNCTION_URL } from "../config";
import { getDb, getFbAuth, ovPath, usingEmulator } from "./firebase";

export type Session =
  | { state: "loading" }
  | { state: "signedOut" }
  | { state: "noAccess"; uid: string; email: string; requested: boolean }
  | { state: "ready"; uid: string; email: string; role: Role; name: string };

const RANK: Record<Role, number> = { viewer: 1, operator: 2, admin: 3 };
export const hasRole = (have: Role, need: Role): boolean => RANK[have] >= RANK[need];

export function watchSession(cb: (s: Session) => void): () => void {
  let unsubUser: (() => void) | null = null;
  let unsubReq: (() => void) | null = null;
  const cleanup = () => {
    unsubUser?.();
    unsubReq?.();
    unsubUser = unsubReq = null;
  };

  cb({ state: "loading" });
  const unsubAuth = onAuthStateChanged(getFbAuth(), (user: User | null) => {
    cleanup();
    if (!user) return cb({ state: "signedOut" });
    const email = user.email ?? "";
    let requested = false;
    let role: ReturnType<typeof parseUserRecord> = null;
    let haveUser = false;
    const emit = () => {
      if (!haveUser) return;
      if (role) cb({ state: "ready", uid: user.uid, email, role: role.role, name: role.name });
      else cb({ state: "noAccess", uid: user.uid, email, requested });
    };
    unsubUser = onValue(
      ref(getDb(), ovPath("users", user.uid)),
      (snap) => {
        role = parseUserRecord(snap.val());
        haveUser = true;
        emit();
      },
      () => {
        role = null;
        haveUser = true;
        emit();
      },
    );
    unsubReq = onValue(
      ref(getDb(), ovPath("requests", user.uid)),
      (snap) => {
        requested = snap.exists();
        emit();
      },
      () => undefined,
    );
  });
  return () => {
    cleanup();
    unsubAuth();
  };
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(getFbAuth(), email.trim(), password);
}

/**
 * Anmeldung mit Alarminator-Benutzername und -Passwort.
 * Die Pruefung macht die Cloud Function (serverseitig) – die App selbst
 * kann das Ergebnis nicht faelschen. Das Passwort wird nirgends gespeichert.
 */
export async function signInAlarminator(username: string, password: string): Promise<void> {
  const url = usingEmulator()
    ? "http://127.0.0.1:5001/demo-fms/europe-west1/alarminatorLogin"
    : LOGIN_FUNCTION_URL;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: { username: username.trim(), password } }),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new AuthFailure("Keine Verbindung.");
  }
  const body: unknown = await res.json().catch(() => null);
  const obj = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const result = obj.result as { token?: unknown } | undefined;
  if (res.ok && typeof result?.token === "string") {
    await signInWithCustomToken(getFbAuth(), result.token);
    return;
  }
  const err = obj.error as { message?: unknown } | undefined;
  throw new AuthFailure(typeof err?.message === "string" && err.message.length < 120 ? err.message : "Anmeldung fehlgeschlagen.");
}

/** Fehler mit fertiger deutscher Meldung. */
export class AuthFailure extends Error {}

export async function signUp(email: string, password: string): Promise<void> {
  await createUserWithEmailAndPassword(getFbAuth(), email.trim(), password);
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(getFbAuth(), email.trim());
}

export async function signOut(): Promise<void> {
  await fbSignOut(getFbAuth());
}

/** Zugang beantragen - ein Admin sieht die Anfrage in admin.html. */
export async function requestAccess(name: string): Promise<void> {
  const user = getFbAuth().currentUser;
  if (!user) throw new Error("Nicht angemeldet.");
  await set(ref(getDb(), ovPath("requests", user.uid)), {
    name: name.trim().slice(0, 60),
    email: user.email ?? "",
    ts: serverTimestamp(),
  });
}

/** Verstaendliche deutsche Fehlermeldungen (ohne technische Details). */
export function authErrorMessage(err: unknown): string {
  if (err instanceof AuthFailure) return err.message;
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "E-Mail oder Passwort falsch.";
    case "auth/too-many-requests":
      return "Zu viele Versuche. Bitte kurz warten.";
    case "auth/email-already-in-use":
      return "Für diese E-Mail gibt es schon ein Konto – bitte anmelden.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Passwort zu schwach (mindestens 10 Zeichen).";
    case "auth/network-request-failed":
      return "Keine Verbindung.";
    default:
      return "Anmeldung fehlgeschlagen.";
  }
}
