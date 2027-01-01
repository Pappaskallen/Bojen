import { describe, expect, it } from "vitest";
import { modelKey, sizeProblem, storageQuote, typicalSize } from "./storage";

const RATE = { pricePerM2Ore: 12_000, minPriceOre: 250_000 };

describe("storage priced by area", () => {
  it("is length times beam times the price per m², rounded up", () => {
    // 10.4 × 3.6 = 37.44 m², 37.5 × 120 kr = 4500 kr.
    expect(storageQuote(10.4, 3.6, RATE)).toEqual({
      lengthM: 10.4,
      widthM: 3.6,
      areaM2: 37.5,
      priceOre: 450_000,
      minimumApplied: false,
    });
    // 6 × 2.35 = 14.1 m² at 133 kr = 1875.3 kr, up to the next ten: 1880 kr.
    expect(storageQuote(6, 2.35, { pricePerM2Ore: 13_300, minPriceOre: null }).priceOre).toBe(
      188_000,
    );
  });

  it("never goes below the lowest price", () => {
    const quote = storageQuote(4.5, 1.8, RATE);
    expect(quote.priceOre).toBe(250_000);
    expect(quote.minimumApplied).toBe(true);
  });

  it("knows sizes that cannot be a boat's", () => {
    expect(sizeProblem(10.4, 3.6)).toBeNull();
    expect(sizeProblem(104, 3.6)).toBe("length");
    expect(sizeProblem(10, 36)).toBe("width");
    expect(sizeProblem(3, 3)).toBe("widerThanLong");
    expect(sizeProblem(Number.NaN, 3)).toBe("length");
  });

  it("gives a model's usual size from what the firm has seen", () => {
    expect(typicalSize([])).toBeNull();
    expect(
      typicalSize([
        { lengthM: 10.4, widthM: 3.6 },
        { lengthM: 10.5, widthM: 3.7 },
        { lengthM: 10.3, widthM: 3.6 },
        { lengthM: 40, widthM: 3.6 },
      ]),
    ).toEqual({ lengthM: 10.4, widthM: 3.6, samples: 3 });
    expect(
      typicalSize([
        { lengthM: 8, widthM: 2.5 },
        { lengthM: 9, widthM: 3 },
      ]),
    ).toEqual({
      lengthM: 8.5,
      widthM: 2.75,
      samples: 2,
    });
    expect(modelKey(" FAIRLINE ", "34  ")).toBe(modelKey("Fairline", "34"));
  });
});
