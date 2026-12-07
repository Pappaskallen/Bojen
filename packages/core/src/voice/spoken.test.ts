import { describe, expect, it } from "vitest";
import { numberWords, ordinalWords, spokenText } from "./spoken";

describe("figures read aloud", () => {
  it("says numbers as one says them", () => {
    expect(numberWords(0)).toBe("noll");
    expect(numberWords(17)).toBe("sjutton");
    expect(numberWords(42)).toBe("fyrtiotvå");
    expect(numberWords(100)).toBe("hundra");
    expect(numberWords(250)).toBe("tvåhundrafemtio");
    expect(numberWords(1000)).toBe("tusen");
    expect(numberWords(2950)).toBe("tvåtusen niohundrafemtio");
    expect(numberWords(12_500)).toBe("tolvtusen femhundra");
    expect(numberWords(1_200_000)).toBe("en miljon tvåhundratusen");
  });

  it("says days as ordinals", () => {
    expect(ordinalWords(1)).toBe("första");
    expect(ordinalWords(20)).toBe("tjugonde");
    expect(ordinalWords(21)).toBe("tjugoförsta");
    expect(ordinalWords(30)).toBe("trettionde");
  });

  it("reads the agent's lines from the test call", () => {
    expect(spokenText("Vårservice kostar 2950 kronor exklusive moms.")).toBe(
      "Vårservice kostar tvåtusen niohundrafemtio kronor exklusive moms.",
    );
    expect(spokenText("Vårservice kostar 2 950 kr.")).toBe(
      "Vårservice kostar tvåtusen niohundrafemtio kr.",
    );
    expect(spokenText("Jonas ringer dig på 0700 222 005.")).toBe(
      "Jonas ringer dig på noll sju noll noll, två två två, noll noll fem.",
    );
    expect(spokenText("Numret är 0701740610?")).toBe(
      "Numret är noll sju noll ett sju fyra noll sex ett noll?",
    );
    expect(spokenText("Ring +46 70-174 06 10.")).toBe(
      "Ring plus fyrtiosex, sju noll, ett sju fyra, noll sex, ett noll.",
    );
  });

  it("reads dates, times and ranges", () => {
    expect(spokenText("onsdag 21 april, 08–12")).toBe("onsdag tjugoförsta april, åtta till tolv");
    expect(spokenText("kl. 8.30")).toBe("kl. åtta och trettio");
    expect(spokenText("klockan 13:00")).toBe("klockan tretton");
    expect(spokenText("en Volvo Penta D4 på 2,5 ton")).toBe(
      "en Volvo Penta D4 på två komma fem ton",
    );
  });

  it("says boat models as the trade does, and engines by their size", () => {
    expect(spokenText("Okej, en Flipper 840.")).toBe("Okej, en Flipper åtta fyrtio.");
    expect(spokenText("En Princess 440")).toBe("En Princess fyra fyrtio");
    expect(spokenText("Jeanneau Merry Fisher 795")).toBe("Jeanneau Merry Fisher sju nittiofem");
    expect(spokenText("Flipper 805 och Flipper 600")).toBe(
      "Flipper åtta noll fem och Flipper sexhundra",
    );
    expect(spokenText("Princess 44")).toBe("Princess fyrtiofyra");
    expect(spokenText("Mercury 150")).toBe("Mercury hundrafemtio");
    expect(spokenText("Yamaha F150")).toBe("Yamaha F hundrafemtio");
    expect(spokenText("Volvo Penta D4-300")).toBe("Volvo Penta D4-trehundra");
    expect(spokenText("Mercruiser 5.0")).toBe("Mercruiser fem komma noll");
  });

  it("leaves text without figures alone", () => {
    expect(spokenText("Tack, Kalle.")).toBe("Tack, Kalle.");
  });
});
