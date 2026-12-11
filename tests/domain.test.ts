import { describe, expect, it } from "vitest";
import { clusterByDistance, distanceMeters } from "../src/domain/geo";
import { STATUS, toStatusCode } from "../src/domain/status";
import { parseIssiMap, parseUserRecord, parseVehicleStates } from "../src/domain/validate";

describe("status", () => {
  it("hat genau 0-9", () => expect(Object.keys(STATUS).sort()).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]));
  it("toStatusCode", () => {
    expect(toStatusCode(3)).toBe(3);
    expect(toStatusCode(" 4 ")).toBe(4);
    expect(toStatusCode(10)).toBeUndefined();
    expect(toStatusCode("1<b>")).toBeUndefined();
    expect(toStatusCode(1.5)).toBeUndefined();
  });
});

describe("validate", () => {
  const known = new Set(["rs_21_10"]);
  it("verwirft unbekannte Keys und ungueltige Felder", () => {
    const m = parseVehicleStates(
      {
        rs_21_10: { status: "<img onerror=x>", lat: 51, lng: 7, posTs: 5, evil: "x" },
        hacked: { status: 1 },
      },
      known,
    );
    expect([...m.keys()]).toEqual(["rs_21_10"]);
    expect(m.get("rs_21_10")).toEqual({ lat: 51, lng: 7, posTs: 5 });
  });
  it("ISSI nur Ziffern", () => {
    expect([...parseIssiMap({ rs_21_10: "12a" }, known)]).toEqual([]);
    expect([...parseIssiMap({ rs_21_10: "8168" }, known)]).toEqual([["rs_21_10", "8168"]]);
  });
  it("Rolle", () => {
    expect(parseUserRecord({ role: "root", name: "x" })).toBeNull();
    expect(parseUserRecord({ role: "viewer", name: "x" })).toEqual({ role: "viewer", name: "x" });
  });
});

describe("geo", () => {
  it("Entfernung", () => expect(Math.round(distanceMeters(51, 7, 51.001, 7))).toBe(111));
  it("Cluster verkettet transitiv", () => {
    const pts = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 500, y: 0 }];
    const c = clusterByDistance(pts, (p) => p, 70);
    expect(c.map((g) => g.length)).toEqual([3, 1]);
  });
});
