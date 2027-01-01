import { describe, expect, it } from "vitest";
import { parseServiceSheet, serviceTemplate } from "./serviceImport";

const HEADER = [
  "Tjänst",
  "Prisenhet",
  "Pris (kr exkl. moms)",
  "Lägsta pris (kr)",
  "Tid (minuter)",
  "Båten ska",
  "Att göra före besöket",
];

describe("the service import", () => {
  it("reads the template's own examples without a problem", () => {
    const { data } = serviceTemplate();
    const plan = parseServiceSheet(data);
    expect(plan.problems).toEqual([]);
    expect(plan.services).toHaveLength(5);
    expect(plan.services[3]).toEqual({
      row: 5,
      name: "Vinterförvaring utomhus",
      unit: "per_m2",
      priceOre: 12_000,
      minPriceOre: 250_000,
      minutes: 0,
      requiredMode: null,
      preparation: null,
    });
    expect(plan.services[1]?.requiredMode).toBe("land");
    expect(plan.services[2]?.priceOre).toBeNull();
  });

  it("takes prices and units as people write them, in any column order", () => {
    const plan = parseServiceSheet([
      ["Prislista 2027"],
      ["Tid (minuter)", "Tjänst", "Pris (kr exkl. moms)", "Prisenhet"],
      ["90 min", "Felsökning", "1 250 kr", ""],
      ["", "Förvaring hall", "260,50", "kvm"],
    ]);
    expect(plan.problems).toEqual([]);
    expect(plan.services.map((s) => [s.row, s.name, s.unit, s.priceOre, s.minutes])).toEqual([
      [3, "Felsökning", "fixed", 125_000, 90],
      [4, "Förvaring hall", "per_m2", 26_050, 0],
    ]);
  });

  it("names every row with a mistake and keeps only the good ones", () => {
    const plan = parseServiceSheet([
      HEADER,
      ["Vårservice", "", "2950", "", "", "", ""],
      ["Förvaring", "per m²", "", "", "", "", ""],
      ["", "", "100", "", "60", "", ""],
      ["Bälgbyte", "per timme", "abc", "", "60", "flytande", ""],
      ["Bottenmålning", "", "4000", "", "180", "", ""],
      ["bottenmålning", "", "4000", "", "180", "", ""],
    ]);
    expect(plan.services.map((s) => s.name)).toEqual(["Bottenmålning"]);
    expect(plan.problems).toEqual([
      { row: 2, message: "Tid (minuter) krävs för ett jobb, till exempel 120." },
      { row: 3, message: "Förvaring per m² behöver ett pris per m²." },
      { row: 4, message: "Tjänstens namn saknas." },
      { row: 5, message: "per timme är ingen prisenhet. Skriv per jobb eller per m²." },
      { row: 5, message: "Pris (kr exkl. moms): abc är inget tal." },
      {
        row: 5,
        message: "Båten ska: flytande är inget av stå på land, ligga i sjön, stå inomhus.",
      },
      { row: 7, message: "Samma tjänst som rad 6." },
    ]);
  });

  it("says where the header should be when it is missing", () => {
    expect(parseServiceSheet([["Namn", "Pris"]]).problems).toEqual([
      { row: 1, message: "Hittar inte raden med kolumnnamn. Den ska börja med Tjänst." },
    ]);
  });
});
