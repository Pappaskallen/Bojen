import { describe, expect, it } from "vitest";
import { MARINE_MAKES } from "../catalog/marine";
import { MARINE_PLACES } from "../catalog/places";
import { hintNote, makeHints, soundKey } from "./hints";

const makes = (text: string) => makeHints(text).map((h) => h.make);

describe("hints for misheard makes", () => {
  it("knows what speech recognition makes of a name", () => {
    expect(makeHints("Inombordare, katapult.")).toEqual([
      { heard: "katapult", make: "Caterpillar", kind: "engine" },
    ]);
    expect(makes("Det är en pentad cad diesel")).toEqual(["Volvo Penta"]);
    expect(makes("en prinsess fyrtiofyra")).toEqual(["Princess"]);
  });

  it("hears a make in words that sound like it", () => {
    expect(makes("Två Katerpillar")).toEqual(["Caterpillar"]);
    expect(makes("Det är en Jamaha på hundrafemtio")).toEqual(["Yamaha"]);
    expect(makes("en Chapparal")).toEqual(["Chaparral"]);
    expect(makes("Merkruiser med Bravo")).toEqual(["MerCruiser"]);
    expect(soundKey("Chaparral")).toBe(soundKey("tjaparral"));
  });

  it("stays quiet when the make was heard right, or the words are only Swedish", () => {
    expect(makeHints("En Princess 440 med två Caterpillar")).toEqual([]);
    expect(makeHints("Jag vill boka service på båten vid bryggan")).toEqual([]);
    expect(makeHints("Kan jag parkera vid marinan? Den är av silver.")).toEqual([]);
    expect(makeHints("Ja, det står på land, under presenning")).toEqual([]);
    expect(makeHints("Den ligger i Saltsjöbaden")).toEqual([]);
  });

  it("gives at most three hints and a note for the receptionist", () => {
    expect(makeHints("katapult jamaha susuki merkury").length).toBe(3);
    expect(hintNote(makeHints("katapult"))).toBe(
      '(Systemnotis: taligenkänningen kan ha hört fel. "katapult" är troligen motormärket Caterpillar. Fråga kort om det stämmer.)',
    );
    expect(hintNote([])).toBeNull();
  });

  it("knows misheard marinas, and stays quiet when one was heard right", () => {
    expect(makes("Klockstammarina.")).toEqual(["Slagsta marina"]);
    expect(makes("Lagsta Marina")).toEqual(["Slagsta marina"]);
    expect(makes("Båtskyttebasklubb.")).toEqual(["Botkyrka båtklubb"]);
    expect(hintNote(makeHints("klockstam"))).toContain('"klockstam" är troligen Slagsta marina.');
    expect(makeHints("Slagsta Marina")).toEqual([]);
    expect(makeHints("På Jungfrusund")).toEqual([]);
    expect(makeHints("Jungfrusunds marina")).toEqual([]);
    expect(makeHints("Den ligger i vattnet vid Botkyrka båtklubb")).toEqual([]);
  });

  it("has one entry per make and place, with mishearings in lower case", () => {
    for (const p of MARINE_PLACES) for (const h of p.heard ?? []) expect(h).toBe(h.toLowerCase());
    const names = MARINE_MAKES.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    for (const m of MARINE_MAKES) for (const h of m.heard ?? []) expect(h).toBe(h.toLowerCase());
  });
});
