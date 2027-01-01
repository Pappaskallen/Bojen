import { describe, expect, it } from "vitest";
import { storageQuote } from "../pricing/storage";
import {
  billableHours,
  blockers,
  closeProblem,
  currentPlacements,
  firstFreeSpot,
  formatMinutes,
  parseMaterials,
  previousSeason,
  proposedBasis,
  readyForPickup,
  rowOrder,
  rowsForSeason,
  rowsToCopy,
  sessionMinutes,
  spotTaken,
  storageSeason,
  yardSettings,
  type Placement,
  type YardRow,
} from "./index";

const at = (iso: string) => new Date(iso);
const place = (
  boatId: string,
  position: number | null,
  iso: string,
  over: Partial<Placement> = {},
): Placement => ({
  boatId,
  season: "2026/27",
  rowId: "hall-a",
  position,
  state: "stored",
  at: at(iso),
  ...over,
});

describe("the yard's map", () => {
  it("knows the storage season from the date", () => {
    expect(storageSeason(at("2026-09-15T10:00:00Z"))).toBe("2026/27");
    expect(storageSeason(at("2027-03-20T10:00:00Z"))).toBe("2026/27");
    expect(storageSeason(at("2027-07-01T10:00:00Z"))).toBe("2027/28");
    expect(previousSeason("2026/27")).toBe("2025/26");
  });

  it("uses the docks' fixed rows every season, and a hall's rows only in their season", () => {
    const rows: YardRow[] = [
      { id: "b1", areaId: "brygga", season: null, name: "Brygga 1", spots: 12 },
      { id: "h1", areaId: "hall", season: "2025/26", name: "Rad A", spots: 4 },
      { id: "h2", areaId: "hall", season: "2026/27", name: "Rad A", spots: 4 },
    ];
    expect(rowsForSeason(rows, "2026/27").map((r) => r.id)).toEqual(["b1", "h2"]);
  });

  it("takes the latest move as the boat's place, and keeps every move", () => {
    const current = currentPlacements(
      [
        place("nimbus", 3, "2026-10-01T08:00:00Z"),
        place("nimbus", 1, "2026-10-02T08:00:00Z"),
        place("buster", 2, "2026-10-01T09:00:00Z"),
        place("buster", null, "2027-04-10T09:00:00Z", { state: "launched", rowId: null }),
        place("old", 1, "2025-10-01T09:00:00Z", { season: "2025/26" }),
      ],
      "2026/27",
    );
    expect(current.get("nimbus")?.position).toBe(1);
    expect(current.get("buster")?.state).toBe("launched");
    expect(current.has("old")).toBe(false);
  });

  it("says what must be moved to get a boat out, and the order they come out", () => {
    const current = currentPlacements(
      [
        place("a", 1, "2026-10-01T08:00:00Z"),
        place("b", 2, "2026-10-01T08:00:00Z"),
        place("c", 3, "2026-10-01T08:00:00Z"),
        place("d", 4, "2026-10-01T08:00:00Z", { rowId: "hall-b" }),
        place("e", 2, "2026-10-01T08:00:00Z", { state: "moved_out" }),
      ],
      "2026/27",
    );
    expect(rowOrder(current, "hall-a").map((p) => p.boatId)).toEqual(["a", "b", "c"]);
    expect(blockers(current, "c").map((p) => p.boatId)).toEqual(["a", "b"]);
    expect(blockers(current, "a")).toEqual([]);
    expect(blockers(current, "e")).toEqual([]);
    expect(blockers(current, "unknown")).toEqual([]);
  });

  it("finds a free spot and sees a taken one", () => {
    const row: YardRow = { id: "hall-a", areaId: "hall", season: "2026/27", name: "A", spots: 3 };
    const current = currentPlacements(
      [place("a", 1, "2026-10-01T08:00:00Z"), place("b", 3, "2026-10-01T08:00:00Z")],
      "2026/27",
    );
    expect(firstFreeSpot(current, row)).toBe(2);
    expect(spotTaken(current, "hall-a", 3, "c")).toBe(true);
    expect(spotTaken(current, "hall-a", 3, "b")).toBe(false);
    const full = currentPlacements(
      [...current.values(), place("c", 2, "2026-10-02T08:00:00Z")],
      "2026/27",
    );
    expect(firstFreeSpot(full, row)).toBeNull();
  });

  it("copies last season's hall rows, never a dock's, and never twice", () => {
    const rows: YardRow[] = [
      { id: "b1", areaId: "brygga", season: null, name: "Brygga 1", spots: 12 },
      { id: "h1", areaId: "hall", season: "2025/26", name: "Rad A", spots: 4 },
      { id: "h2", areaId: "hall", season: "2025/26", name: "Rad B", spots: 3 },
      { id: "h3", areaId: "hall", season: "2026/27", name: "Rad A", spots: 5 },
    ];
    const types = new Map([
      ["brygga", "dock" as const],
      ["hall", "hall" as const],
    ]);
    expect(rowsToCopy(rows, types, "2025/26", "2026/27")).toEqual([
      { areaId: "hall", season: "2026/27", name: "Rad B", spots: 3 },
    ]);
  });

  it("is ready for pick-up when all the boat's work is done", () => {
    expect(readyForPickup([])).toBe(false);
    expect(readyForPickup([{ done: true }, { done: false }])).toBe(false);
    expect(readyForPickup([{ done: true }, { done: true }])).toBe(true);
  });
});

describe("the work session", () => {
  const start = at("2026-10-05T07:00:00Z");
  const end = at("2026-10-05T09:10:00Z");

  it("cannot be closed without saying what was done", () => {
    expect(closeProblem({ startedAt: start, endedAt: end, doneText: " ", materials: [] })).toBe(
      "noText",
    );
    expect(
      closeProblem({ startedAt: end, endedAt: start, doneText: "Bytt impeller", materials: [] }),
    ).toBe("endBeforeStart");
    expect(
      closeProblem({
        startedAt: start,
        endedAt: end,
        doneText: "Bytt impeller",
        materials: [{ articleNumber: "21951346", name: "Impeller", quantity: 0 }],
      }),
    ).toBe("material");
    expect(
      closeProblem({
        startedAt: start,
        endedAt: end,
        doneText: "Bytt impeller",
        materials: [{ articleNumber: "21951346", name: "Impeller", quantity: 1 }],
      }),
    ).toBeNull();
  });

  it("counts the time, and rounds it up to the firm's step for the invoice", () => {
    expect(sessionMinutes({ startedAt: start, endedAt: end }, end)).toBe(130);
    expect(sessionMinutes({ startedAt: start, endedAt: null }, at("2026-10-05T07:45:00Z"))).toBe(
      45,
    );
    expect(billableHours(130)).toBe(2.25);
    expect(billableHours(130, 30)).toBe(2.5);
    expect(billableHours(0)).toBe(0);
    expect(formatMinutes(130)).toBe("2 h 10 min");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 h");
  });

  it("proposes the invoice basis from time, parts and storage", () => {
    const lines = proposedBasis({
      sessions: [
        {
          startedAt: start,
          endedAt: end,
          doneText: "Bytt impeller",
          materials: [{ articleNumber: "21951346", name: "Impeller", quantity: 1 }],
        },
        {
          startedAt: at("2026-10-06T07:00:00Z"),
          endedAt: at("2026-10-06T07:20:00Z"),
          doneText: "Bytt impeller på styrbord",
          materials: [{ articleNumber: "21951346 ", name: "Impeller", quantity: 1 }],
        },
        // Still running: not on the basis yet.
        { startedAt: at("2026-10-07T07:00:00Z"), endedAt: null, doneText: null, materials: [] },
      ],
      hourlyRateOre: 95_000,
      partPrices: new Map([["21951346", 48_900]]),
      storage: {
        serviceName: "Vinterförvaring inomhus",
        quote: storageQuote(10.4, 3.6, { pricePerM2Ore: 26_000, minPriceOre: null }),
      },
      labourText: "Arbete enligt arbetspass",
    });
    expect(lines).toEqual([
      {
        kind: "labour",
        description: "Arbete enligt arbetspass",
        quantity: 2.5,
        unitPriceOre: 95_000,
      },
      {
        kind: "material",
        description: "Impeller",
        quantity: 2,
        unitPriceOre: 48_900,
        articleNumber: "21951346",
      },
      {
        kind: "storage",
        description: "Vinterförvaring inomhus, 10,4 × 3,6 m = 37,5 m²",
        quantity: 1,
        unitPriceOre: 975_000,
      },
    ]);
  });

  it("is off for a firm until it is turned on", () => {
    expect(yardSettings({})).toEqual({ enabled: false, stepMinutes: 15 });
    expect(yardSettings({ yard: { enabled: true, stepMinutes: 30 } })).toEqual({
      enabled: true,
      stepMinutes: 30,
    });
    expect(yardSettings({ yard: { enabled: "ja", stepMinutes: 7 } })).toEqual({
      enabled: false,
      stepMinutes: 15,
    });
  });
});

describe("parts typed on the phone", () => {
  it("reads one part per line, and refuses a line it cannot read", () => {
    expect(
      parseMaterials("21951346; Impeller; 1\n\n3862228;Packning;2,5\n876069, Zinkanod"),
    ).toEqual([
      { articleNumber: "21951346", name: "Impeller", quantity: 1 },
      { articleNumber: "3862228", name: "Packning", quantity: 2.5 },
      { articleNumber: "876069", name: "Zinkanod", quantity: 1 },
    ]);
    expect(parseMaterials("")).toEqual([]);
    expect(parseMaterials("bara text")).toBeNull();
    expect(parseMaterials("123; Impeller; noll")).toBeNull();
    expect(parseMaterials("123; Impeller; -1")).toBeNull();
  });
});
