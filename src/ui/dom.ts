/* Sichere DOM-Erzeugung: Texte werden IMMER als Textknoten gesetzt,
   nie als HTML. Im ganzen Projekt gibt es kein innerHTML mit Daten. */
import { statusInfo } from "../domain/status";
import type { StatusCode } from "../domain/types";

type Child = Node | string | number | null | undefined | false;
type Handlers = Partial<{ [K in keyof HTMLElementEventMap]: (ev: HTMLElementEventMap[K]) => unknown }>;
type AttrValue = string | number | boolean | null | undefined;
interface Attrs {
  on?: Handlers;
  [name: string]: AttrValue | Handlers;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "on") {
        for (const [ev, fn] of Object.entries(v as Handlers)) {
          el.addEventListener(ev, fn as EventListener);
        }
      } else if (k === "class") {
        el.className = String(v);
      } else if (v === true) {
        el.setAttribute(k, "");
      } else if (v !== false && v !== null && v !== undefined) {
        el.setAttribute(k, String(v));
      }
    }
  }
  append(el, ...children);
  return el;
}

export function append(el: Node, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
}

export function replaceChildren(el: Element, ...children: Child[]): void {
  el.replaceChildren();
  append(el, ...children);
}

export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error("Element #" + id + " fehlt");
  return el as T;
}

/** Setzt die Statusfarben (einziges Farbschema) als CSS-Variablen. */
export function paintStatus(el: HTMLElement, s: StatusCode | undefined): void {
  const info = statusInfo(s);
  el.style.setProperty("--st-bg", info.color);
  el.style.setProperty("--st-fg", info.text);
}

export function badge(s: StatusCode | undefined, extraClass = ""): HTMLSpanElement {
  const b = h("span", { class: ("badge " + extraClass).trim(), title: statusInfo(s).label }, s ?? "?");
  paintStatus(b, s);
  return b;
}

let toastTimer: number | undefined;
export function toast(msg: string, kind: "ok" | "err" | "" = ""): void {
  let t = document.getElementById("toast");
  if (!t) {
    t = h("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" });
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = "toast show" + (kind ? " " + kind : "");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t!.className = "toast"), 4000);
}

/** Bestaetigungsdialog (natives <dialog>, per Tastatur bedienbar). */
export function confirmDialog(opts: {
  title: string;
  text: string;
  confirm: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const ok = h("button", { class: "btn " + (opts.danger ? "danger" : "primary"), value: "ok" }, opts.confirm);
    const cancel = h("button", { class: "btn", value: "cancel", autofocus: true }, "Abbrechen");
    const dlg = h(
      "dialog",
      { class: opts.danger ? "danger" : "" },
      h("form", { method: "dialog" }, h("h2", null, opts.title), h("p", { class: "hint" }, opts.text),
        h("div", { class: "actions" }, cancel, ok)),
    );
    dlg.addEventListener("close", () => {
      resolve(dlg.returnValue === "ok");
      dlg.remove();
    });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

export function formatAge(ts: number | undefined, now = Date.now()): string {
  if (!ts) return "";
  const min = Math.floor((now - ts) / 60000);
  if (min < 1) return "gerade eben";
  if (min < 60) return "vor " + min + " min";
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return "vor " + hrs + " h";
  return new Date(ts).toLocaleDateString("de-DE");
}

export function formatTime(ts: number | undefined): string {
  return ts ? new Date(ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
}
