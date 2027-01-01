import { describe, expect, it } from "vitest";
import { forSpeech } from "./pronounce";

describe("spelling for the Swedish voice", () => {
  it("spells English-looking names the Swedish way, and nothing else", () => {
    expect(forSpeech("Christian ringer upp. Var det Caterpillar?")).toBe(
      "Kristian ringer upp. Var det Katerpillar?",
    );
    expect(forSpeech("Christer och Christoffer, en caterpillar-motor")).toBe(
      "Krister och Kristoffer, en katerpillar-motor",
    );
    expect(forSpeech("Volvo Penta D4 på Slagsta marina")).toBe("Volvo Penta D4 på Slagsta marina");
  });
});
