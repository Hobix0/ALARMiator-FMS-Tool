/* Kopfleiste + Einstellungsdialog (fuer alle Seiten gleich). */
import { hasRole, signOut } from "../services/auth";
import { h } from "./dom";
import { type ReadySession, roleLabel } from "./gate";
import { type Prefs, applyTheme, loadPrefs, savePrefs } from "./prefs";

type PageId = "bedienteil" | "karte" | "uebersicht" | "admin";

export function renderBar(session: ReadySession, current: PageId, title: string, extra?: () => Node[]): HTMLElement {
  const link = (id: PageId, href: string, text: string) =>
    h("a", { href, "aria-current": id === current ? "page" : null }, text);
  const nav = h("nav", { "aria-label": "Navigation" },
    hasRole(session.role, "operator") && current !== "bedienteil" ? link("bedienteil", "./index.html", "Status") : null,
    current !== "karte" ? link("karte", "./karte.html", "Karte") : null,
    current !== "uebersicht" ? link("uebersicht", "./uebersicht.html", "Liste") : null,
    session.role === "admin" && current !== "admin" ? link("admin", "./admin.html", "Admin") : null,
    h("button", { type: "button", "aria-haspopup": "dialog", on: { click: () => openSettings(session, extra) } }, "Menü"),
  );
  const bar = h("header", { class: "bar" },
    h("a", { class: "brand", href: "./index.html", "aria-label": "Startseite" },
      h("img", { src: "icons/logo-mark.png", alt: "" }), h("span", null, "FMS")),
    h("div", { class: "title" }, title),
    nav);
  return bar;
}

export function checkRow(label: string, sub: string, checked: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
  const input = h("input", { type: "checkbox", role: "switch" });
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  return h("label", { class: "check" }, h("span", null, label, sub ? h("small", null, sub) : null), input);
}

export function updatePrefs(patch: Partial<Prefs>): Prefs {
  const p = { ...loadPrefs(), ...patch };
  savePrefs(p);
  return p;
}

function openSettings(session: ReadySession, extra?: () => Node[]): void {
  const prefs = loadPrefs();
  const dlg: HTMLDialogElement = h("dialog", { "aria-label": "Menü" },
    h("h2", null, "Menü"),
    h("p", { class: "hint" }, `Angemeldet als ${session.name || session.email} (${roleLabel(session.role)})`),
    checkRow("Dunkles Design", "Für Nachteinsatz", prefs.dark, (v) => applyTheme(updatePrefs({ dark: v }).dark)),
    ...(extra ? extra() : []),
    h("div", { class: "actions" },
      h("button", { class: "btn", type: "button", on: { click: (): void => void signOut().then(() => dlg.close()) } }, "Abmelden"),
      h("button", { class: "btn primary", type: "button", autofocus: true, on: { click: (): void => dlg.close() } }, "Fertig")),
  );
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e: MouseEvent) => { if (e.target === dlg) dlg.close(); });
  document.body.appendChild(dlg);
  dlg.showModal();
}
