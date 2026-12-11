/* ==========================================================================
   Seitenstart mit Anmelde-Sperre.
   Inhalte werden erst aufgebaut, wenn der Nutzer angemeldet ist UND die
   noetige Rolle hat. Daten liefert die DB ohnehin nur dann (Regeln).
   ========================================================================== */
import { onValue, ref } from "firebase/database";
import type { Role } from "../domain/types";
import {
  type Session,
  authErrorMessage,
  hasRole,
  requestAccess,
  resetPassword,
  signIn,
  signInAlarminator,
  signOut,
  signUp,
  watchSession,
} from "../services/auth";
import { getDb, isConfigured } from "../services/firebase";
import { h, replaceChildren, toast } from "./dom";
import { applyTheme, loadPrefs, purgeLegacyStorage } from "./prefs";

export type ReadySession = Extract<Session, { state: "ready" }>;

const ROLE_LABEL: Record<Role, string> = { viewer: "Ansehen", operator: "Status senden", admin: "Admin" };
export const roleLabel = (r: Role): string => ROLE_LABEL[r];

export interface PageOptions {
  minRole: Role;
  /** Darf die Seite in einem iframe laufen? (nur die Embed-Karte) */
  allowFrame?: boolean;
  onReady: (s: ReadySession) => (() => void) | void;
}


const LOGO = "icons/mark.svg";

export function startPage(opts: PageOptions): void {
  purgeLegacyStorage();
  applyTheme(loadPrefs().dark);

  const headTitle = h("h1", null, "FMS-Statusgeber");
  const headText = h("p", null, "THW OV Remscheid");
  const gate = h("div", { class: "gate", role: "dialog", "aria-modal": "true", "aria-label": "Anmeldung" },
    h("div", { class: "gate-head" }, h("img", { src: LOGO, alt: "" }), headTitle, headText));
  const card = h("div", { class: "gate-card" });
  gate.appendChild(card);
  document.body.appendChild(gate);
  const setHead = (title: string, text: string) => {
    headTitle.textContent = title;
    headText.textContent = text;
  };

  // Schutz vor Clickjacking: Bedienseiten nicht in fremden Rahmen anzeigen.
  if (!opts.allowFrame && window.top !== window.self) {
    setHead("Nicht verfügbar", "Diese Seite darf aus Sicherheitsgründen nicht eingebettet werden.");
    return;
  }
  if (!isConfigured()) {
    setHead("Nicht eingerichtet", "Firebase ist noch nicht konfiguriert (siehe README, Abschnitt Einrichtung).");
    return;
  }

  watchConnection();
  registerServiceWorker();

  let running: { key: string; cleanup: (() => void) | void } | null = null;
  const stop = () => {
    if (running?.cleanup) running.cleanup();
    running = null;
  };

  watchSession((s) => {
    if (s.state === "ready" && hasRole(s.role, opts.minRole)) {
      gate.hidden = true;
      const key = s.uid + ":" + s.role;
      if (running?.key !== key) {
        stop();
        running = { key, cleanup: opts.onReady(s) };
      }
      return;
    }
    stop();
    gate.hidden = false;
    renderGate(card, setHead, s, opts.minRole);
  });
}

type SetHead = (title: string, text: string) => void;

function renderGate(card: HTMLElement, setHead: SetHead, s: Session, minRole: Role): void {
  switch (s.state) {
    case "loading":
      setHead("FMS-Statusgeber", "THW OV Remscheid");
      replaceChildren(card, h("div", { class: "spinner", role: "progressbar", "aria-label": "Lädt" }));
      return;
    case "signedOut":
      replaceChildren(card, ...loginForm(setHead));
      return;
    case "noAccess":
      replaceChildren(card, ...noAccess(s, setHead));
      return;
    case "ready":
      setHead("Keine Berechtigung", `Diese Seite braucht die Rolle „${roleLabel(minRole)}“, dein Konto hat „${roleLabel(s.role)}“.`);
      replaceChildren(card,
        h("div", { class: "actions" }, h("a", { class: "btn primary", href: "./karte.html" }, "Karte öffnen"),
          h("button", { class: "btn", type: "button", on: { click: () => void signOut() } }, "Abmelden")));
      return;
  }
}

function loginForm(setHead: SetHead): Node[] {
  return alarminatorForm(setHead);
}

/** Standard: Anmeldung mit den Alarminator-Zugangsdaten. */
function alarminatorForm(setHead: SetHead): Node[] {
  setHead("Anmelden", "Mit deinem Alarminator-Benutzernamen und -Passwort. Danach bleibst du angemeldet.");
  const user = h("input", { id: "gUser", type: "text", autocomplete: "username", required: true, maxlength: 64,
    autocapitalize: "none", autocorrect: "off", spellcheck: "false" });
  const pw = h("input", { id: "gPw", type: "password", autocomplete: "current-password", required: true, maxlength: 128 });
  const err = h("p", { class: "error", role: "alert" });
  const submit = h("button", { class: "btn primary", type: "submit" }, "Anmelden");
  const other = h("button", { class: "btn link", type: "button" }, "Mit E-Mail anmelden (Reserve)");
  const holder = h("div");
  other.addEventListener("click", () => replaceChildren(holder, ...emailForm(setHead, () => replaceChildren(holder, ...alarminatorForm(setHead)))));
  const form = h("form", {
    on: {
      submit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        submit.disabled = true;
        submit.textContent = "Prüfe …";
        try {
          await signInAlarminator(user.value, pw.value);
        } catch (ex) {
          err.textContent = authErrorMessage(ex);
          pw.value = "";
          pw.focus();
        } finally {
          submit.disabled = false;
          submit.textContent = "Anmelden";
        }
      },
    },
  },
    h("div", { class: "field" }, h("label", { for: "gUser" }, "Alarminator-Benutzername"), user),
    h("div", { class: "field" }, h("label", { for: "gPw" }, "Passwort"), pw),
    err, submit,
    h("div", { class: "row" }, other));
  replaceChildren(holder, form);
  return [holder];
}

/** Reserve: Firebase-Konto mit E-Mail und Passwort. */
function emailForm(setHead: SetHead, back: () => void): Node[] {
  let mode: "login" | "signup" = "login";
  const email = h("input", { id: "gEmail", type: "email", autocomplete: "username", required: true, inputmode: "email" });
  const pw = h("input", { id: "gPw", type: "password", autocomplete: "current-password", required: true, minlength: 6 });
  const pw2 = h("input", { id: "gPw2", type: "password", autocomplete: "new-password", minlength: 10 });
  const pw2Field = h("div", { class: "field", hidden: true }, h("label", { for: "gPw2" }, "Passwort wiederholen"), pw2);
  const err = h("p", { class: "error", role: "alert" });
  const submit = h("button", { class: "btn primary", type: "submit" }, "Anmelden");
  const toggle = h("button", { class: "btn link", type: "button" }, "Neues Konto erstellen");
  const forgot = h("button", { class: "btn link", type: "button" }, "Passwort vergessen");

  const setMode = (m: typeof mode) => {
    mode = m;
    const signup = m === "signup";
    if (signup) setHead("Konto erstellen", "Danach schaltet dich ein Admin frei.");
    else setHead("Anmelden", "Einmal pro Gerät. Danach bleibst du angemeldet.");
    submit.textContent = signup ? "Konto erstellen" : "Anmelden";
    toggle.textContent = signup ? "Ich habe schon ein Konto" : "Neues Konto erstellen";
    pw.setAttribute("autocomplete", signup ? "new-password" : "current-password");
    pw.minLength = signup ? 10 : 6;
    pw2Field.hidden = !signup;
    pw2.required = signup;
    forgot.hidden = signup;
    err.textContent = "";
  };
  setMode("login");
  toggle.addEventListener("click", () => setMode(mode === "login" ? "signup" : "login"));
  forgot.addEventListener("click", async () => {
    if (!email.value.trim()) {
      err.textContent = "Bitte zuerst die E-Mail eintragen.";
      email.focus();
      return;
    }
    try {
      await resetPassword(email.value);
    } catch {
      /* bewusst keine Info, ob das Konto existiert */
    }
    toast("Falls das Konto existiert, wurde eine E-Mail zum Zurücksetzen verschickt.", "ok");
  });

  const form = h("form", {
    on: {
      submit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        if (mode === "signup" && pw.value !== pw2.value) {
          err.textContent = "Die Passwörter stimmen nicht überein.";
          return;
        }
        submit.disabled = true;
        try {
          if (mode === "login") await signIn(email.value, pw.value);
          else await signUp(email.value, pw.value);
        } catch (ex) {
          err.textContent = authErrorMessage(ex);
          pw.select();
        } finally {
          submit.disabled = false;
        }
      },
    },
  },
    h("div", { class: "field" }, h("label", { for: "gEmail" }, "E-Mail"), email),
    h("div", { class: "field" }, h("label", { for: "gPw" }, "Passwort"), pw),
    pw2Field, err, submit,
    h("div", { class: "row" }, toggle, forgot),
    h("div", { class: "row" }, h("button", { class: "btn link", type: "button", on: { click: back } }, "Zurück zur Alarminator-Anmeldung")));
  return [form];
}

function noAccess(s: Extract<Session, { state: "noAccess" }>, setHead: SetHead): Node[] {
  const logout = h("button", { class: "btn", type: "button", on: { click: () => void signOut() } }, "Abmelden");
  if (s.uid.startsWith("am_")) {
    setHead("Kein Zugang", "Dein Zugang wurde gesperrt. Bitte an einen Admin wenden.");
    return [h("div", { class: "actions" }, logout)];
  }
  if (s.requested) {
    setHead("Warte auf Freigabe", "Ein Admin muss dein Konto freischalten. Danach geht es hier von selbst weiter.");
    // Benutzer-ID anzeigen: wird fuer den allerersten Admin in der
    // Firebase-Konsole gebraucht (siehe README, "Ersten Admin anlegen").
    const copy = h("button", { class: "btn small", type: "button" }, "Kopieren");
    copy.addEventListener("click", () => {
      void navigator.clipboard?.writeText(s.uid).then(() => toast("Benutzer-ID kopiert.", "ok"), () => undefined);
    });
    return [h("p", null, `Angemeldet als ${s.email}.`),
      h("div", { class: "field" }, h("label", { for: "gUid" }, "Deine Benutzer-ID"),
        h("div", { class: "uid-row" }, h("input", { id: "gUid", readonly: true, value: s.uid }), copy)),
      h("div", { class: "actions" }, logout)];
  }
  setHead("Zugang beantragen", "Gib deinen Namen an, damit ein Admin dich zuordnen kann.");
  const name = h("input", { id: "gName", required: true, maxlength: 60, autocomplete: "name" });
  const btn = h("button", { class: "btn primary", type: "submit" }, "Zugang beantragen");
  return [h("p", null, `Angemeldet als ${s.email}.`),
    h("form", {
      on: {
        submit: async (e) => {
          e.preventDefault();
          btn.disabled = true;
          try {
            await requestAccess(name.value);
          } catch {
            toast("Anfrage nicht gesendet. Bitte erneut versuchen.", "err");
            btn.disabled = false;
          }
        },
      },
    }, h("div", { class: "field" }, h("label", { for: "gName" }, "Vor- und Nachname"), name),
      h("div", { class: "actions" }, logout, btn))];
}

/** Hinweisleiste, wenn keine Verbindung zur Datenbank besteht. */
function watchConnection(): void {
  const banner = h("div", { class: "notice offline", role: "status", hidden: true },
    "Keine Verbindung. Angezeigte Daten sind evtl. nicht aktuell.");
  document.body.prepend(banner);
  let connected = false;
  let timer: number | undefined;
  onValue(ref(getDb(), ".info/connected"), (snap) => {
    connected = snap.val() === true;
    window.clearTimeout(timer);
    // kurze Aussetzer (z. B. beim Start) nicht sofort melden
    if (connected) banner.hidden = true;
    else timer = window.setTimeout(() => (banner.hidden = connected), 4000);
  });
}

/** Service-Worker: neue Versionen werden automatisch geladen. Laeuft die App
 *  gerade, erscheint ein Hinweis - es wird nie ungefragt neu geladen. */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || location.protocol !== "https:") return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || document.querySelector(".notice.update")) return;
    document.body.prepend(h("div", { class: "notice update", role: "status" }, "Neue Version verfügbar.",
      h("button", { class: "btn", type: "button", on: { click: () => location.reload() } }, "Neu laden")));
  });
  navigator.serviceWorker.register("./service-worker.js").then((reg) => {
    // regelmaessig nach Updates schauen (App bleibt am Handy oft lange offen)
    window.setInterval(() => void reg.update().catch(() => undefined), 30 * 60_000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void reg.update().catch(() => undefined); });
  }).catch(() => undefined);
}
