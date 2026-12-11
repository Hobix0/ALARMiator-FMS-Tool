import { describe, expect, it, vi } from "vitest";
import { basicAuthHeader, buildSetStateUrl, parseGearList, sendStatus } from "../src/services/alarminator";

describe("buildSetStateUrl", () => {
  it("baut die Swagger-URL", () => {
    expect(buildSetStateUrl("5781238", 1, "TOKEN", "https://alarm.thw-remscheid.de")).toBe(
      "https://alarm.thw-remscheid.de/api/gear/setState?issi=5781238&radioStatusShort=1&token=TOKEN",
    );
  });
  it("kodiert Sonderzeichen im Token", () => {
    expect(buildSetStateUrl("1", 0, "a&b=c", "https://x.de")).toContain("token=a%26b%3Dc");
  });
});

describe("basicAuthHeader", () => {
  it("kodiert benutzer:passwort (UTF-8)", () => {
    expect(basicAuthHeader("user:pass")).toBe("Basic dXNlcjpwYXNz");
    expect(basicAuthHeader("jörg:ä")).toBe("Basic " + Buffer.from("jörg:ä", "utf8").toString("base64"));
  });
  it("laesst Base64 und entfernt Praefix", () => {
    expect(basicAuthHeader("dXNlcjpwYXNz")).toBe("Basic dXNlcjpwYXNz");
    expect(basicAuthHeader("Basic dXNlcjpwYXNz")).toBe("Basic dXNlcjpwYXNz");
    expect(basicAuthHeader("  ")).toBe("");
  });
});

describe("sendStatus", () => {
  const ok = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("meldet Erfolg", async () => {
    const r = await sendStatus("81365", 3, { token: "T" }, ok({ success: 1, description: "success" }));
    expect(r).toEqual({ ok: true, code: 200, message: "success" });
  });
  it("meldet success:0 als Fehler", async () => {
    const r = await sendStatus("81365", 3, { token: "T" }, ok({ success: 0, description: "bad token" }, 200));
    expect(r.ok).toBe(false);
  });
  it("sendet nichts ohne gueltige ISSI oder Token", async () => {
    const f = ok({ success: 1 });
    expect((await sendStatus("", 1, { token: "T" }, f)).ok).toBe(false);
    expect((await sendStatus("12a", 1, { token: "T" }, f)).ok).toBe(false);
    expect((await sendStatus("1", 1, { token: " " }, f)).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("faengt Netzwerkfehler ab", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fail");
    }) as unknown as typeof fetch;
    expect(await sendStatus("1", 1, { token: "T" }, f)).toEqual({ ok: false, message: "Netzwerkfehler." });
  });
});

describe("parseGearList", () => {
  const vehicles = [
    { key: "a", name: "Heros RS 21/10" },
    { key: "b", name: "Anh EGS" },
  ];
  const issis = new Map([["a", "81365"]]);

  it("ordnet per ISSI und Name zu und prueft Werte", () => {
    const res = parseGearList(
      {
        gear: [
          { issi: "81365", radioStatusShort: "3", latitude: 51.1, longitude: 7.2 },
          { title: "anh egs", radioStatusShort: 2 },
          { title: "Unbekannt", radioStatusShort: 1 },
          { title: "Anh EGS", radioStatusShort: "<script>" },
        ],
      },
      vehicles,
      issis,
    );
    expect(res.get("a")).toEqual({ status: 3, lat: 51.1, lng: 7.2 });
    expect(res.get("b")).toEqual({});
    expect(res.size).toBe(2);
  });
  it("ignoriert Muell", () => {
    expect(parseGearList("x", vehicles, issis).size).toBe(0);
    expect(parseGearList(null, vehicles, issis).size).toBe(0);
  });
});
