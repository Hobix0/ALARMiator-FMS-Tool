/* Prueft database.rules.json gegen den Firebase-Emulator.
   Ausfuehren: npm run test:rules  (startet den Emulator automatisch) */
import { readFileSync } from "node:fs";
import {
  type RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { get, ref, remove, serverTimestamp, set, update } from "firebase/database";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;
const P = "fms/remscheid";

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-fms",
    database: { rules: readFileSync("database.rules.json", "utf8"), host: "127.0.0.1", port: 9000 },
  });
});
afterAll(async () => env.cleanup());

beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await set(ref(ctx.database(), P), {
      users: {
        admin1: { role: "admin", name: "Admin" },
        op1: { role: "operator", name: "Operator" },
        view1: { role: "viewer", name: "Viewer" },
      },
      vehicles: { rs_21_10: { status: 2, ts: 1, by: "op1", source: "app" } },
      private: { issi: { rs_21_10: "81365" }, alarminator: { token: "SECRET" } },
      requests: { new1: { name: "Neu", email: "neu@example.org", ts: 1 } },
    });
  });
});

const db = (uid: string | null, email?: string) =>
  uid ? env.authenticatedContext(uid, email ? { email } : {}).database() : env.unauthenticatedContext().database();

const statusUpd = (uid: string, status: unknown = 3) => ({
  [`vehicles/rs_21_10/status`]: status,
  [`vehicles/rs_21_10/ts`]: serverTimestamp(),
  [`vehicles/rs_21_10/source`]: "app",
  [`vehicles/rs_21_10/by`]: uid,
});

describe("ohne Anmeldung", () => {
  it("kann nichts lesen", async () => {
    await assertFails(get(ref(db(null), `${P}/vehicles`)));
    await assertFails(get(ref(db(null), `${P}/private`)));
    await assertFails(get(ref(db(null), `${P}/users`)));
    await assertFails(get(ref(db(null), "/")));
  });
  it("kann nichts schreiben", async () => {
    await assertFails(update(ref(db(null), P), statusUpd("x")));
  });
});

describe("angemeldet, aber nicht freigeschaltet", () => {
  it("sieht keine Fahrzeuge und keine Geheimnisse", async () => {
    await assertFails(get(ref(db("stranger"), `${P}/vehicles`)));
    await assertFails(get(ref(db("stranger"), `${P}/private/issi`)));
  });
  it("kann sich keine Rolle geben", async () => {
    await assertFails(set(ref(db("stranger"), `${P}/users/stranger`), { role: "admin", name: "x" }));
  });
  it("kann genau eine eigene Anfrage stellen", async () => {
    const d = db("stranger", "s@example.org");
    await assertSucceeds(
      set(ref(d, `${P}/requests/stranger`), { name: "S", email: "s@example.org", ts: serverTimestamp() }),
    );
    await assertSucceeds(get(ref(d, `${P}/requests/stranger`)));
    await assertFails(get(ref(d, `${P}/requests`)));
  });
  it("kann keine Anfrage fuer andere oder mit fremder E-Mail stellen", async () => {
    const d = db("stranger", "s@example.org");
    await assertFails(set(ref(d, `${P}/requests/other`), { name: "S", email: "s@example.org", ts: serverTimestamp() }));
    await assertFails(
      set(ref(d, `${P}/requests/stranger`), { name: "S", email: "chef@example.org", ts: serverTimestamp() }),
    );
  });
});

describe("viewer", () => {
  it("liest Fahrzeuge, aber keine Geheimnisse/Nutzer/Protokoll", async () => {
    await assertSucceeds(get(ref(db("view1"), `${P}/vehicles`)));
    await assertFails(get(ref(db("view1"), `${P}/private`)));
    await assertFails(get(ref(db("view1"), `${P}/users`)));
    await assertFails(get(ref(db("view1"), `${P}/log`)));
    await assertSucceeds(get(ref(db("view1"), `${P}/users/view1`)));
  });
  it("kann keinen Status setzen", async () => {
    await assertFails(update(ref(db("view1"), P), statusUpd("view1")));
  });
});

describe("operator", () => {
  it("setzt gueltigen Status inkl. Protokoll", async () => {
    await assertSucceeds(
      update(ref(db("op1"), P), {
        ...statusUpd("op1"),
        "log/abc": { key: "rs_21_10", status: 3, ts: serverTimestamp(), source: "app", by: "op1" },
      }),
    );
  });
  it("setzt Position", async () => {
    await assertSucceeds(
      update(ref(db("op1"), P), {
        "vehicles/rs_21_10/lat": 51.1,
        "vehicles/rs_21_10/lng": 7.2,
        "vehicles/rs_21_10/posTs": serverTimestamp(),
        "vehicles/rs_21_10/by": "op1",
      }),
    );
  });
  it("lehnt Schadcode / ungueltige Werte ab (XSS-Schutz)", async () => {
    await assertFails(update(ref(db("op1"), P), statusUpd("op1", "<img src=x onerror=alert(1)>")));
    await assertFails(update(ref(db("op1"), P), statusUpd("op1", 12)));
    await assertFails(update(ref(db("op1"), P), statusUpd("op1", 2.5)));
    await assertFails(update(ref(db("op1"), P), { ...statusUpd("op1"), "vehicles/rs_21_10/name": "<b>x</b>" }));
    await assertFails(update(ref(db("op1"), P), { "vehicles/rs_21_10/lat": 999, "vehicles/rs_21_10/by": "op1" }));
  });
  it("kann sich nicht als jemand anderes ausgeben oder Zeit faelschen", async () => {
    await assertFails(update(ref(db("op1"), P), statusUpd("admin1")));
    await assertFails(update(ref(db("op1"), P), { ...statusUpd("op1"), "vehicles/rs_21_10/ts": 5 }));
  });
  it("kann keine Fahrzeuge loeschen oder unbekannte Keys anlegen", async () => {
    await assertFails(remove(ref(db("op1"), `${P}/vehicles/rs_21_10`)));
    await assertFails(
      update(ref(db("op1"), P), { "vehicles/Bad Key/status": 1, "vehicles/Bad Key/by": "op1" }),
    );
  });
  it("liest ISSI und Token, darf sie aber nicht aendern", async () => {
    await assertSucceeds(get(ref(db("op1"), `${P}/private`)));
    await assertFails(set(ref(db("op1"), `${P}/private/issi/rs_21_10`), "1"));
    await assertFails(set(ref(db("op1"), `${P}/private/alarminator`), { token: "x" }));
  });
  it("kann Protokoll nicht lesen oder ueberschreiben", async () => {
    await assertFails(get(ref(db("op1"), `${P}/log`)));
  });
  it("kann sich nicht zum Admin machen", async () => {
    await assertFails(set(ref(db("op1"), `${P}/users/op1`), { role: "admin", name: "x" }));
  });
});

describe("admin", () => {
  it("verwaltet Nutzer, ISSI und Token", async () => {
    const d = db("admin1");
    await assertSucceeds(get(ref(d, `${P}/users`)));
    await assertSucceeds(get(ref(d, `${P}/requests`)));
    await assertSucceeds(
      update(ref(d, P), { "users/new1": { role: "viewer", name: "Neu", email: "neu@example.org" }, "requests/new1": null }),
    );
    await assertSucceeds(set(ref(d, `${P}/private/issi/rs_22_51`), "85539"));
    await assertSucceeds(set(ref(d, `${P}/private/alarminator`), { token: "NEW", basic: "u:p" }));
  });
  it("speichert viele ISSIs in einem Schritt", async () => {
    await assertSucceeds(
      update(ref(db("admin1"), `${P}/private/issi`), { rs_22_51: "85539", rs_24_54: "90287", rs_86_45: "8168", rs_21_10: null }),
    );
    await assertFails(update(ref(db("admin1"), `${P}/private/issi`), { rs_22_51: "85539", rs_24_54: "9x" }));
    await assertFails(update(ref(db("op1"), `${P}/private/issi`), { rs_22_51: "1" }));
  });
  it("prueft auch Admin-Eingaben", async () => {
    const d = db("admin1");
    await assertFails(set(ref(d, `${P}/private/issi/rs_22_51`), "12ab"));
    await assertFails(set(ref(d, `${P}/users/new1`), { role: "superuser", name: "x" }));
    await assertFails(set(ref(d, `${P}/private/other`), "x"));
  });
  it("kann die eigene Rolle nicht aendern (kein Aussperren)", async () => {
    await assertFails(set(ref(db("admin1"), `${P}/users/admin1`), { role: "viewer", name: "x" }));
  });
});

describe("Sperrliste (Alarminator-Anmeldung)", () => {
  it("nur Admins sperren, entsperren und lesen", async () => {
    await assertSucceeds(update(ref(db("admin1"), P), { "users/op1": null, "blocked/op1": { name: "Operator" } }));
    await assertSucceeds(get(ref(db("admin1"), `${P}/blocked`)));
    await assertSucceeds(remove(ref(db("admin1"), `${P}/blocked/op1`)));
    await assertFails(get(ref(db("op1"), `${P}/blocked`)));
    await assertFails(set(ref(db("op1"), `${P}/blocked/view1`), { name: "x" }));
    await assertFails(set(ref(db("stranger"), `${P}/blocked/stranger`), { name: "x" }));
  });
  it("Admin kann sich nicht selbst sperren", async () => {
    await assertFails(set(ref(db("admin1"), `${P}/blocked/admin1`), { name: "x" }));
  });
  it("Fehlversuchs-Zaehler sind fuer niemanden lesbar", async () => {
    await assertFails(get(ref(db("admin1"), "ratelimit")));
    await assertFails(set(ref(db("admin1"), "ratelimit/x"), { n: 0, since: 0 }));
  });
});
