import "../styles/base.css";
import "../styles/overview.css";
import { GROUPS, VEHICLES } from "../data/vehicles";
import { statusInfo } from "../domain/status";
import type { Vehicle, VehicleState } from "../domain/types";
import { watchVehicles } from "../services/store";
import { badge, formatAge, h, replaceChildren } from "../ui/dom";
import { startPage } from "../ui/gate";
import { renderBar } from "../ui/shell";

const byKey = new Map(VEHICLES.map((v) => [v.key, v]));

startPage({
  minRole: "viewer",
  allowFrame: true, // reine Anzeige, fuer Dashboards einbettbar
  onReady(session) {
    const bar = renderBar(session, "uebersicht", "Statusliste");
    const grid = h("div", { class: "ov" });
    const main = h("main", { class: "scroll" }, grid);
    document.body.append(bar, main);
    let states: ReadonlyMap<string, VehicleState> = new Map();

    const row = (v: Vehicle) => {
      const s = states.get(v.key);
      return h("li", { class: "ov-row" }, badge(s?.status),
        h("span", { class: "name" }, v.name, h("span", { class: "label" }, statusInfo(s?.status).label)),
        h("span", { class: "age" }, formatAge(s?.ts)));
    };
    const section = (title: string, vs: Vehicle[]) =>
      h("section", { class: "ov-group" }, h("h2", null, h("span", null, title), h("span", null, vs.length)),
        h("ul", { class: "ov-list" }, ...vs.map(row)));

    function render(): void {
      document.body.dataset.layout = window.innerHeight < 300 ? "flat" : "normal";
      const assigned = new Set(GROUPS.flatMap((g) => g.vehicles));
      const rest = VEHICLES.filter((v) => !assigned.has(v.key));
      replaceChildren(grid,
        ...GROUPS.map((g) => section(g.name, g.vehicles.map((k) => byKey.get(k)).filter((v): v is Vehicle => !!v))),
        rest.length ? section("Sonstige", rest) : null);
    }

    const unsub = watchVehicles((s) => { states = s; render(); });
    const t = window.setInterval(render, 30_000);
    window.addEventListener("resize", render);
    render();
    return () => {
      unsub();
      window.clearInterval(t);
      window.removeEventListener("resize", render);
      bar.remove();
      main.remove();
    };
  },
});
