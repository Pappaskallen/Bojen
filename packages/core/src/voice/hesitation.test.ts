import { describe, expect, it } from "vitest";
import { soundsUnfinished } from "./hesitation";

describe("a caller still finding the words", () => {
  it("is heard in hesitation, a trailing voice and a sentence cut in the middle", () => {
    expect(soundsUnfinished("Eh.")).toBe(true);
    expect(soundsUnfinished("Eh, jag eh...")).toBe(true);
    expect(soundsUnfinished("Ja du, det är en eh")).toBe(true);
    expect(soundsUnfinished("Skulle behöva")).toBe(false);
    expect(soundsUnfinished("Jag skulle")).toBe(true);
    expect(soundsUnfinished("Den ligger i…")).toBe(true);
  });

  it("is not heard in a whole answer, however short", () => {
    expect(soundsUnfinished("Nej.")).toBe(false);
    expect(soundsUnfinished("Mm.")).toBe(false);
    expect(soundsUnfinished("I vattnet.")).toBe(false);
    expect(soundsUnfinished("En Storebro 640.")).toBe(false);
    expect(soundsUnfinished("Jag har gått på grund.")).toBe(false);
    expect(soundsUnfinished("")).toBe(false);
  });
});
