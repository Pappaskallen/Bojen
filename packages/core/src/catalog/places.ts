/**
 * Marinas and places around Stockholm that callers name, with what speech recognition on a
 * phone line has written for them in test calls. Code data, not a table: the same for every
 * firm. A firm's own places come with the call.
 */
export interface MarinePlace {
  name: string;
  /** What the speech recognition has written for it, folded to lower case. */
  heard?: readonly string[];
}

export const MARINE_PLACES: readonly MarinePlace[] = [
  {
    name: "Slagsta marina",
    heard: [
      "lagsta",
      "logsta",
      "slotts marina",
      "klockstam",
      "klockstammarina",
      "klockstam marina",
      "slagstenar",
      "flaggstann",
      "lagsta marina",
      "storsta",
      "slagsdagar",
      "lagstammar",
    ],
  },
  { name: "Jungfrusunds marina", heard: ["jungfru sund", "ungfrusund", "jungfrusun"] },
  {
    name: "Bullandö marina",
    heard: ["bullan dö", "bulla dö", "bullande", "börlande", "bullander"],
  },
  { name: "Botkyrka båtklubb", heard: ["båtskyttebasklubb", "båtskyttebas klubb"] },
  { name: "Stavsnäs" },
  { name: "Vaxholm" },
  { name: "Saltsjöbaden" },
  { name: "Gustavsberg" },
  { name: "Ingarö" },
];
