import { describe, expect, it } from "vitest";
import { lengthFromModelName } from "./modelLength";

const len = (make: string, model: string) => lengthFromModelName(make, model)?.lengthM ?? null;

describe("a boat's length from its model name", () => {
  it("reads feet for yachts and sailing boats", () => {
    expect(len("Azimut", "52")).toBe(15.8);
    expect(len("Princess", "440")).toBe(13.4);
    expect(len("Fairline", "Targa 34")).toBe(10.4);
    expect(len("Hallberg-Rassy", "342")).toBe(10.4);
    expect(len("Nimbus", "305 Coupé")).toBe(9.3);
    expect(lengthFromModelName("princess", "V40")?.unit).toBe("feet");
  });

  it("reads decimetres and centimetres for Nordic day boats", () => {
    expect(len("Yamarin", "63 DC")).toBe(6.3);
    expect(len("Flipper", "640 DC")).toBe(6.4);
    expect(len("Bella", "700 Raid")).toBe(7);
    expect(len("Uttern", "D55")).toBe(5.5);
    expect(len("Askeladden", "C61")).toBe(6.1);
  });

  it("guesses nothing for makes it does not know, or numbers it cannot read", () => {
    expect(len("Storebro", "34")).toBeNull();
    expect(len("Nimbus", "T11")).toBeNull();
    expect(len("Regal", "2800")).toBeNull();
    expect(len("Buster", "Magnum")).toBeNull();
    expect(len("Flipper", "9")).toBeNull();
    // 99 ft is more than any boat the firm stores.
    expect(len("Azimut", "99")).toBeNull();
  });
});
