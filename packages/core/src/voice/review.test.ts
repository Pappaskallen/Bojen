import { describe, expect, it } from "vitest";
import { normaliseReview, reviewText, reviewTranscript } from "./review";

describe("the call review", () => {
  it("writes the turns as lines, marks a cut-off reply and scrubs card numbers", () => {
    expect(
      reviewTranscript(
        [
          { caller: "Inombordare, katapult.", agent: "Okej.", interrupted: false },
          { caller: "0799.", agent: "", interrupted: true },
          {
            caller: "Kortet är 4111 1111 1111 1111",
            agent: "Det tar vi inte.",
            interrupted: false,
          },
        ],
        "Hej, det är Bojen.",
      ),
    ).toBe(
      [
        "Receptionist: Hej, det är Bojen.",
        "Kund: Inombordare, katapult.",
        "Receptionist: Okej.",
        "Kund: 0799.",
        "Receptionist: (avbruten)",
        "Kund: Kortet är [kortnummer]",
        "Receptionist: Det tar vi inte.",
      ].join("\n"),
    );
  });

  it("keeps only findings with a known kind and target, and at most ten", () => {
    const good = {
      kind: "felhorning",
      quote: "Inombordare, katapult.",
      meant: "Caterpillar",
      problem: "Motormärket hördes fel.",
      fix: "Lägg Caterpillar i ordlistan.",
      target: "ordlista",
    };
    const review = normaliseReview({
      verdict: "  Bokningen gick bra.  ",
      findings: [
        good,
        { ...good, kind: "annat" },
        { ...good, target: "allt" },
        { ...good, fix: "" },
        "skräp",
        ...Array.from({ length: 12 }, () => ({ ...good, meant: "" })),
      ],
    });
    expect(review.verdict).toBe("Bokningen gick bra.");
    expect(review.findings).toHaveLength(10);
    expect(review.findings[0]).toEqual(good);
    expect(review.findings[1]?.meant).toBeNull();
    expect(normaliseReview(null)).toEqual({ verdict: "", findings: [] });
  });

  it("reads as Swedish text, a finding per paragraph", () => {
    expect(
      reviewText({
        verdict: "Bokningen gick bra.",
        findings: [
          {
            kind: "felhorning",
            quote: "katapult",
            meant: "Caterpillar",
            problem: "Motormärket hördes fel.",
            fix: "Lägg Caterpillar i ordlistan.",
            target: "ordlista",
          },
        ],
      }),
    ).toBe(
      [
        "Bokningen gick bra.",
        '1. Felhörning: "katapult" (troligen "Caterpillar")',
        "   Motormärket hördes fel.",
        "   Åtgärd i ordlistan: Lägg Caterpillar i ordlistan.",
      ].join("\n"),
    );
    expect(reviewText({ verdict: "", findings: [] })).toBe("Ingen bedömning.\nInga fynd.");
  });
});
