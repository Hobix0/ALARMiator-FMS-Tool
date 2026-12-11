/* ==========================================================================
   Verwaltung (nur Rolle admin): Freigaben, Rollen, ISSIs, Alarminator-Zugang,
   Protokoll. Die DB-Regeln erzwingen das zusaetzlich serverseitig.
   ========================================================================== */
import "../styles/base.css";
import "../styles/admin.css";
import { limitToLast, onValue, query, ref } from "firebase/database";
import { VEHICLES } from "../data/vehicles";
import type { AccessRequest, Role, UserRecord } from "../domain/types";
import { ISSI_RE } from "../domain/validate";
import { toStatusCode } from "../domain/status";
import { getDb, ovPath } from "../services/firebase";
import {
  grantRole, rejectRequest, revokeUser, setIssis, setSecrets, unblockUser,
  watchBlocked, watchIssis, watchRequests, watchSecrets, watchUsers,
} from "../services/store";
import { badge, confirmDialog, formatTime, h, replaceChildren, toast } from "../ui/dom";
import { type ReadySession, roleLabel, startPage } from "../ui/gate";
import { renderBar } from "../ui/shell";

startPage({ minRole: "admin", onReady: mount });

const ROLES: Role[] = ["viewer", "operator", "admin"];

function panel(title: string, hint: string, body: Node): HTMLElement {
  return h("section", { class: "panel" },
    h("header", null, h("h2", null, title), hint ? h("p", null, hint) : null),
    h("div", { class: "body" }, body));
}

function roleSelect(value: Role, disabled = false): HTMLSelectElement {
  const s = h("select", { disabled, "aria-label": "Rolle" },
    ...ROLES.map((r) => h("option", { value: r }, roleLabel(r))));
  s.value = value;
  return s;
}

function mount(session: ReadySession): () => void {
  const bar = renderBar(session, "admin", "Verwaltung");
  const reqBody = h("div");
  const usersBody = h("div");
  const blockedBody = h("div");
  const issiBody = h("div");
  const secretBody = h("div");
  const logBody = h("div");
  const main = h("main", { class: "scroll" }, h("div", { class: "admin" },
    panel("Zugangsanfragen", "Neue Konten erscheinen hier. Nur Personen freischalten, die du eindeutig zuordnen kannst.", reqBody),
    panel("Nutzer", "Wer sich mit Alarminator-Zugangsdaten anmeldet, erscheint hier automatisch mit „Status senden“. „Ansehen“ zeigt nur Karte und Liste, „Admin“ alles. Deine eigene Rolle kannst du nicht ändern.", usersBody),
    panel("Gesperrt", "Gesperrte Personen können sich auch mit gültigen Alarminator-Daten nicht anmelden.", blockedBody),
    panel("ISSIs", "Nur Ziffern. Sichtbar ausschließlich für Konten mit „Status senden“ oder „Admin“.", issiBody),
    panel("Alarminator-Zugang", "Wird nie im Browser gespeichert, nur in der geschützten Datenbank.", secretBody),
    panel("Protokoll", "Die letzten 50 Statuswechsel.", logBody)));
  document.body.append(bar, main);

  let users = new Map<string, UserRecord>();
  const unsubs: (() => void)[] = [];

  /* ---------- Anfragen ---------- */
  unsubs.push(watchRequests((reqs: Map<string, AccessRequest>) => {
    if (!reqs.size) return replaceChildren(reqBody, h("p", { class: "empty muted" }, "Keine offenen Anfragen."));
    replaceChildren(reqBody, h("ul", { class: "requests" }, ...[...reqs].map(([uid, r]) => {
      const sel = roleSelect("viewer");
      return h("li", null,
        h("div", { class: "who" }, h("strong", null, r.name), h("span", { class: "muted" }, r.email),
          h("span", { class: "muted" }, "Angefragt " + new Date(r.ts).toLocaleString("de-DE"))),
        h("div", { class: "do" }, sel,
          h("button", { class: "btn small", type: "button", on: { click: async () => {
            if (await confirmDialog({ title: "Anfrage ablehnen", text: `${r.name} (${r.email}) ablehnen?`, confirm: "Ablehnen", danger: true }))
              await rejectRequest(uid).catch(() => toast("Ablehnen fehlgeschlagen.", "err"));
          } } }, "Ablehnen"),
          h("button", { class: "btn small primary", type: "button", on: { click: async () => {
            await grantRole(uid, sel.value as Role, r.name, r.email)
              .then(() => toast(`${r.name} freigeschaltet.`, "ok"), () => toast("Freischalten fehlgeschlagen.", "err"));
          } } }, "Freischalten")));
    })));
  }));

  /* ---------- Nutzer ---------- */
  unsubs.push(watchUsers((u) => {
    users = u;
    const list = [...u].sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
    replaceChildren(usersBody, h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Name"), h("th", { class: "hide-sm" }, "Anmeldung"), h("th", null, "Rolle"), h("th", null))),
      h("tbody", null, ...list.map(([uid, r]) => {
        const self = uid === session.uid;
        const sel = roleSelect(r.role, self);
        sel.addEventListener("change", async () => {
          const role = sel.value as Role;
          const ok = await confirmDialog({ title: "Rolle ändern", text: `${r.name}: ${roleLabel(r.role)} → ${roleLabel(role)}?`, confirm: "Ändern" });
          if (!ok) { sel.value = r.role; return; }
          await grantRole(uid, role, r.name, r.email ?? "").catch(() => { sel.value = r.role; toast("Fehlgeschlagen.", "err"); });
        });
        return h("tr", null,
          h("td", null, r.name || "–", self ? h("span", { class: "muted" }, " (du)") : null),
          h("td", { class: "hide-sm" }, uid.startsWith("am_") ? "Alarminator" : r.email ?? ""),
          h("td", null, sel),
          h("td", { class: "act" }, self ? null : h("button", { class: "btn small", type: "button", on: { click: async () => {
            if (await confirmDialog({ title: "Zugang entziehen", text: `${r.name} sofort sperren?`, confirm: "Entziehen", danger: true }))
              await revokeUser(uid, r.name).catch(() => toast("Fehlgeschlagen.", "err"));
          } } }, "Entziehen")));
      }))));
  }));

  /* ---------- Gesperrt ---------- */
  unsubs.push(watchBlocked((b) => {
    if (!b.size) return replaceChildren(blockedBody, h("p", { class: "empty muted" }, "Niemand gesperrt."));
    replaceChildren(blockedBody, h("table", { class: "tbl" },
      h("tbody", null, ...[...b].map(([uid, name]) => h("tr", null,
        h("td", null, name || "–"),
        h("td", { class: "act" }, h("button", { class: "btn small", type: "button", on: { click: async () => {
          if (await confirmDialog({ title: "Entsperren", text: `${name || "Diese Person"} wieder zulassen? Bei der nächsten Anmeldung gibt es „Status senden“.`, confirm: "Entsperren" }))
            await unblockUser(uid).catch(() => toast("Fehlgeschlagen.", "err"));
        } } }, "Entsperren")))))));
  }));

  /* ---------- ISSIs ----------
     Geaenderte Felder werden gemerkt und nie von eingehenden DB-Daten
     ueberschrieben; gespeichert wird alles in einem Schritt. */
  const issiInputs = new Map<string, HTMLInputElement>();
  const dirty = new Set<string>();
  const issiStatus = h("span", { class: "saved", role: "status" });
  const saveBtn = h("button", { class: "btn primary", type: "button", disabled: true }, "ISSIs speichern");
  const updateSaveBtn = () => {
    saveBtn.disabled = dirty.size === 0;
    saveBtn.textContent = dirty.size ? `ISSIs speichern (${dirty.size})` : "ISSIs speichern";
  };
  replaceChildren(issiBody,
    h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Fahrzeug"), h("th", null, "ISSI"))),
      h("tbody", null, ...VEHICLES.map((v) => {
        const inp = h("input", { class: "input", inputmode: "numeric", pattern: "[0-9]*", maxlength: 8, autocomplete: "off", "aria-label": `ISSI ${v.name}` });
        inp.addEventListener("input", () => {
          inp.value = inp.value.replace(/\D/g, "");
          if (inp.value === (currentIssis.get(v.key) ?? "")) dirty.delete(v.key);
          else dirty.add(v.key);
          issiStatus.textContent = "";
          updateSaveBtn();
        });
        issiInputs.set(v.key, inp);
        return h("tr", null, h("td", null, v.name), h("td", { class: "num" }, inp));
      }))),
    h("div", { class: "actions" }, saveBtn, issiStatus));
  let currentIssis = new Map<string, string>();
  unsubs.push(watchIssis((m) => {
    currentIssis = m;
    issiInputs.forEach((inp, k) => { if (!dirty.has(k)) inp.value = m.get(k) ?? ""; });
  }));
  saveBtn.addEventListener("click", async () => {
    // Werte VOR dem Speichern einsammeln
    const changes = new Map([...dirty].map((k) => [k, issiInputs.get(k)!.value.trim()] as const));
    if ([...changes.values()].some((v) => v && !ISSI_RE.test(v))) return toast("Ungültige ISSI (nur Ziffern, max. 8).", "err");
    saveBtn.disabled = true;
    try {
      await setIssis(changes);
      changes.forEach((_, k) => dirty.delete(k));
      issiStatus.textContent = `${changes.size} gespeichert, ${formatTime(Date.now())} Uhr`;
    } catch {
      toast("Speichern fehlgeschlagen. Bitte erneut versuchen.", "err");
    } finally {
      updateSaveBtn();
    }
  });

  /* ---------- Alarminator ---------- */
  const tok = h("input", { id: "aTok", class: "input", type: "password", autocomplete: "off", maxlength: 300 });
  const basic = h("input", { id: "aBasic", class: "input", type: "password", autocomplete: "off", maxlength: 300, placeholder: "benutzer:passwort" });
  const show = h("input", { type: "checkbox" });
  show.addEventListener("change", () => { tok.type = basic.type = show.checked ? "text" : "password"; });
  const secStatus = h("span", { class: "saved", role: "status" });
  replaceChildren(secretBody,
    h("div", { class: "field" }, h("label", { for: "aTok" }, "API-Token (Status senden)"), tok),
    h("div", { class: "field" }, h("label", { for: "aBasic" }, "Basic-Auth (Status abrufen)"), basic,
      h("small", null, "„benutzer:passwort“ oder bereits Base64-kodiert. Leer = kein Abgleich mit Alarminator.")),
    h("label", { class: "check" }, h("span", null, "Werte anzeigen"), show),
    h("div", { class: "actions" }, h("button", { class: "btn primary", type: "button", on: { click: async () => {
      if (!tok.value.trim()) return toast("API-Token fehlt.", "err");
      const sec = basic.value.trim() ? { token: tok.value, basic: basic.value } : { token: tok.value };
      await setSecrets(sec).then(() => { secDirty = false; secStatus.textContent = "Gespeichert " + formatTime(Date.now()); },
        () => toast("Speichern fehlgeschlagen.", "err"));
    } } }, "Zugang speichern"), secStatus));
  let secDirty = false;
  tok.addEventListener("input", () => (secDirty = true));
  basic.addEventListener("input", () => (secDirty = true));
  unsubs.push(watchSecrets((s) => {
    if (secDirty) return; // ungespeicherte Eingaben nicht ueberschreiben
    tok.value = s?.token ?? "";
    basic.value = s?.basic ?? "";
  }));

  /* ---------- Protokoll ---------- */
  const byKey = new Map(VEHICLES.map((v) => [v.key, v.name]));
  unsubs.push(onValue(query(ref(getDb(), ovPath("log")), limitToLast(50)), (snap) => {
    const rows: { ts: number; key: string; status: ReturnType<typeof toStatusCode>; source: string; by: string }[] = [];
    snap.forEach((c) => {
      const v = c.val() as Record<string, unknown> | null;
      if (v && typeof v.ts === "number" && typeof v.key === "string") {
        rows.push({ ts: v.ts, key: v.key, status: toStatusCode(v.status), source: String(v.source ?? ""), by: String(v.by ?? "") });
      }
    });
    rows.reverse();
    if (!rows.length) return replaceChildren(logBody, h("p", { class: "empty muted" }, "Noch keine Einträge."));
    replaceChildren(logBody, h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Zeit"), h("th", null, "Fahrzeug"), h("th", null, "St."), h("th", { class: "hide-sm" }, "Von"))),
      h("tbody", null, ...rows.map((r) => h("tr", null,
        h("td", { class: "num" }, new Date(r.ts).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })),
        h("td", null, byKey.get(r.key) ?? r.key),
        h("td", null, badge(r.status)),
        h("td", { class: "hide-sm" }, r.source === "alarminator" ? "Alarminator" : users.get(r.by)?.name ?? "–"))))));
  }, () => undefined));

  return () => {
    unsubs.forEach((u) => u());
    bar.remove();
    main.remove();
  };
}
