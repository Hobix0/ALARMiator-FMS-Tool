/* ==========================================================================
   Cloud Function "alarminatorLogin":
   Benutzername + Passwort -> Pruefung beim Alarminator -> Firebase-Anmeldung.
   Neue Benutzer erhalten die Rolle "operator" (Status senden).
   Admins werden im Admin-Bereich der App vergeben. Gesperrte Nutzer
   (fms/<ov>/blocked/<uid>) werden abgewiesen.
   ========================================================================== */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { type Counter, LIMITS, bump, checkAlarminator, isLocked, parseCredentials, sha, uidFor } from "./login.js";

initializeApp();

const OV_KEY = "remscheid";
const ORIGIN = process.env.ALARMINATOR_ORIGIN || "https://alarm.thw-remscheid.de";

const MSG_WRONG = "Benutzername oder Passwort falsch.";

export const alarminatorLogin = onCall(
  { region: "europe-west1", maxInstances: 5, memory: "256MiB", timeoutSeconds: 20, invoker: "public" },
  async (req) => {
    const cred = parseCredentials(req.data);
    if (!cred) throw new HttpsError("invalid-argument", MSG_WRONG);

    const db = getDatabase();
    const now = Date.now();
    const userKey = sha("u:" + cred.username.toLowerCase());
    const ipKey = sha("ip:" + (req.rawRequest.ip ?? "unknown"));
    const userRef = db.ref(`ratelimit/${userKey}`);
    const ipRef = db.ref(`ratelimit/${ipKey}`);

    const [uSnap, iSnap] = await Promise.all([userRef.get(), ipRef.get()]);
    if (isLocked(uSnap.val() as Counter | null, LIMITS.userMaxFails, now) ||
        isLocked(iSnap.val() as Counter | null, LIMITS.ipMaxFails, now)) {
      throw new HttpsError("resource-exhausted", "Zu viele Fehlversuche. Bitte 15 Minuten warten.");
    }

    const result = await checkAlarminator(ORIGIN, cred);
    if (result === "unavailable") {
      throw new HttpsError("unavailable", "Alarminator nicht erreichbar. Bitte später erneut versuchen.");
    }
    if (result === "wrong") {
      await Promise.all([
        userRef.transaction((c: Counter | null) => bump(c, now)),
        ipRef.transaction((c: Counter | null) => bump(c, now)),
      ]);
      throw new HttpsError("permission-denied", MSG_WRONG);
    }

    await userRef.remove();
    const uid = uidFor(cred.username);
    const base = db.ref(`fms/${OV_KEY}`);
    if ((await base.child(`blocked/${uid}`).get()).exists()) {
      throw new HttpsError("permission-denied", "Zugang gesperrt. Bitte an einen Admin wenden.");
    }
    // Erstanmeldung: Rolle "operator". Bestehende Rollen (z. B. admin) bleiben.
    await base.child(`users/${uid}`).transaction((cur: unknown) =>
      cur ?? { role: "operator", name: cred.username.slice(0, 60) });

    const token = await getAuth().createCustomToken(uid, { am: true });
    return { token };
  },
);
