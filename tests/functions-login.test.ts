import { describe, expect, it } from "vitest";
import { bump, checkAlarminator, isLocked, LIMITS, parseCredentials, uidFor } from "../functions/src/login";

const ORIGIN = "https://alarm.example";
const fakeFetch = (status: number, body: string, seen?: { auth?: string | undefined; redirect?: string | undefined }) =>
  (async (_url: string, init: RequestInit) => {
    if (seen) {
      seen.auth = (init.headers as Record<string, string>).Authorization;
      seen.redirect = init.redirect ?? undefined;
    }
    return new Response(body, { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;

describe("Alarminator-Login (Cloud Function)", () => {
  it("prüft Eingaben", () => {
    expect(parseCredentials({ username: " max ", password: "x" })).toEqual({ username: "max", password: "x" });
    expect(parseCredentials({ username: "a:b", password: "x" })).toBeNull();
    expect(parseCredentials({ username: "", password: "x" })).toBeNull();
    expect(parseCredentials({ username: "a", password: "" })).toBeNull();
    expect(parseCredentials({ username: "a\u0001b", password: "x" })).toBeNull();
    expect(parseCredentials({ username: "a".repeat(65), password: "x" })).toBeNull();
    expect(parseCredentials("x")).toBeNull();
  });

  it("feste UID, unabhängig von Groß/Klein", () => {
    expect(uidFor("Max.Baron")).toBe(uidFor("max.baron"));
    expect(uidFor("a")).not.toBe(uidFor("b"));
    expect(uidFor("a")).toMatch(/^am_[0-9a-f]{40}$/);
  });

  it("wertet die Alarminator-Antwort aus", async () => {
    const seen: { auth?: string | undefined; redirect?: string | undefined } = {};
    const c = { username: "jörg", password: "pa:ss" };
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(200, "[]", seen))).toBe("ok");
    expect(seen.auth).toBe("Basic " + Buffer.from("jörg:pa:ss", "utf8").toString("base64"));
    expect(seen.redirect).toBe("manual");
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(401, ""))).toBe("wrong");
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(403, ""))).toBe("wrong");
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(302, ""))).toBe("wrong");
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(200, "<html>Login</html>"))).toBe("wrong");
    expect(await checkAlarminator(ORIGIN, c, fakeFetch(500, ""))).toBe("unavailable");
    const boom = (async () => { throw new Error("net"); }) as unknown as typeof fetch;
    expect(await checkAlarminator(ORIGIN, c, boom)).toBe("unavailable");
  });

  it("sperrt nach zu vielen Fehlversuchen für 15 Minuten", () => {
    let c = null as ReturnType<typeof bump> | null;
    const t = 1_000_000;
    for (let i = 0; i < LIMITS.userMaxFails; i++) c = bump(c, t + i);
    expect(isLocked(c, LIMITS.userMaxFails, t + 10)).toBe(true);
    expect(isLocked(c, LIMITS.userMaxFails, t + LIMITS.windowMs + 1)).toBe(false);
    expect(bump(c, t + LIMITS.windowMs + 1)).toEqual({ n: 1, since: t + LIMITS.windowMs + 1 });
  });
});
