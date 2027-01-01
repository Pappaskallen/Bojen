/**
 * The boats and engines a mechanic in Swedish waters meets, gathered 2026-12-10 from the trade:
 * Nordic builders, the big imports, and the engine families on sale and in the fleet. There is
 * no public sales statistics per make (Sweboat and Transportstyrelsen count boat types only),
 * so the list is the trade's own knowledge; add to it when a call shows a gap.
 *
 * It is shared reference data, not a firm's data, so it lives here and not in a table: every
 * table has a tenant, and the receptionist reads this list in real time on each line it hears.
 *
 * `heard` holds what speech recognition on a phone line makes of the name ("katapult" for
 * Caterpillar); the receptionist is told the likely make when it hears one.
 */
export interface MarineMake {
  name: string;
  kind: "boat" | "engine";
  /** Model names and series, as they are written. */
  models: readonly string[];
  /** What speech recognition has made of the name, in lower case. */
  heard?: readonly string[];
}

const boat = (
  name: string,
  models: readonly string[],
  more: Partial<Pick<MarineMake, "heard">> = {},
): MarineMake => ({ name, kind: "boat", models, ...more });
const engine = (
  name: string,
  models: readonly string[],
  heard: readonly string[] = [],
): MarineMake => ({ name, kind: "engine", models, ...(heard.length ? { heard } : {}) });

export const MARINE_MAKES: readonly MarineMake[] = [
  // Motorboats built in the Nordics.
  boat("Buster", ["Magnum", "Phantom", "Cabin", "Super Magnum", "XL", "L", "M", "S"], {
    heard: ["paster", "baster"],
  }),
  boat("Yamarin", ["Cross", "Q", "DC", "BR", "SC"], { heard: ["jamarin", "jama rin"] }),
  boat("Finnmaster", ["Pro", "T", "R", "S", "Husky"], { heard: ["finn master"] }),
  boat("Ryds", ["Vikingline", "Sport", "DC", "Cabin", "SC"], { heard: ["rüds"] }),
  boat("Linder", ["Sportsman", "Arkip", "Fishing"]),
  boat("Flipper", ["Flipper 640", "Flipper 840", "Flipper 900", "Flipper 1000"], {}),
  boat("Nimbus", ["Nimbus 305", "Nimbus 365", "Nimbus 405", "Coupé", "T11", "W11", "C11"], {
    heard: ["nimbu", "nim bus"],
  }),
  boat("Aquador", ["Aquador 25", "Aquador 28", "Aquador 32", "HT", "C", "DC"], {
    heard: ["akvador", "aqua door", "akva dor"],
  }),
  boat("Grandezza", ["Grandezza 28", "Grandezza 34", "OC", "S"], { heard: ["grandessa"] }),
  boat("Bella", ["Bella 500", "Bella 620", "Bella 700", "Bella 800"]),
  boat("Askeladden", ["Freestyle", "Center", "Cruiser", "Explorer"], {
    heard: ["aske ladden", "askeladen"],
  }),
  boat("Uttern", ["Uttern S", "Uttern T", "Uttern D", "Uttern C"], { heard: ["uttärn"] }),
  boat("Anytec", ["A21", "A25", "A30", "A36"], { heard: ["any tech", "eni tek"] }),
  boat("XO", ["XO 200", "XO 240", "XO 270", "Dscvr", "Rs"]),
  boat("Axopar", ["Axopar 22", "Axopar 25", "Axopar 28", "Axopar 37", "T-Top", "Brabus"], {
    heard: ["axo par", "aksopar"],
  }),
  boat("Saga", ["Saga 27", "Saga 290", "Saga 320", "Saga 365"]),
  boat("Targa", ["Targa 27", "Targa 30", "Targa 32", "Targa 35"]),
  boat("Nord Star", ["Nord Star 24", "Nord Star 28", "Nord Star 33"]),
  boat("Sargo", ["Sargo 25", "Sargo 28", "Sargo 31", "Sargo 36"]),
  boat("Minor", ["Minor 21", "Minor 24", "Minor 27"]),
  boat("Degerö", ["Degerö 28", "Degerö 33"]),
  boat("Storebro", ["Royal Cruiser", "Storebro 34", "Storebro 435"], {
    heard: ["store bro", "stor bru", "store bru"],
  }),
  boat("Coronet", ["Coronet 21", "Coronet 24", "Coronet 32"]),
  boat("Draco", ["Draco 2000", "Draco 2500", "Draco 2700"]),
  boat("Marino", ["Marino Fun", "Marino Prestige"]),
  boat("Silver", ["Silver Hawk", "Silver Eagle", "Silver Shark", "Silver Fox"]),
  boat("Terhi", ["Terhi 400", "Terhi 475", "Terhi Nordic"], { heard: ["terri", "tärri"] }),
  boat("Smartliner", ["Smartliner 19", "Smartliner 21", "Smartliner 22"], {
    heard: ["smart liner"],
  }),
  boat("Windy", ["Windy 27", "Windy 29", "Windy 31", "Windy 37", "Windy 39", "Grand Mistral"], {}),
  boat("Albin", ["Albin 25", "Albin 27", "Albin Vega", "Albin Viggen", "Albin Express"], {}),
  boat("Fjord", ["Fjord 38", "Fjord 41", "Fjord 44"]),
  boat("Marex", ["Marex 310", "Marex 330", "Marex 360", "Marex 375"]),
  boat("Quicksilver", ["Activ 555", "Activ 675", "Activ 805", "Activ 875"], {
    heard: ["quick silver", "kvicksilver"],
  }),
  boat("Cobra", ["Cobra 6", "Cobra 7"]),
  // Motorboats from elsewhere.
  boat("Princess", ["Princess 44", "Princess 440", "Princess V48", "Princess F50", "S66"], {
    heard: ["prinsess"],
  }),
  boat("Fairline", ["Targa", "Squadron", "Phantom", "F-Line"], { heard: ["fair line", "färlajn"] }),
  boat("Sunseeker", ["Manhattan", "Portofino", "Predator", "Hawk"], { heard: ["sun seeker"] }),
  boat("Sealine", ["Sealine 285", "Sealine S28", "Sealine C335", "Sealine F380"], {}),
  boat("Bayliner", ["Bayliner 175", "Bayliner 185", "Bayliner 2655", "Ciera", "VR5", "VR6"], {
    heard: ["bay liner", "bajliner", "bejlajner"],
  }),
  boat("Sea Ray", ["Sea Ray 210", "Sundancer", "SPX", "SLX"], {
    heard: ["si rej", "sea rey"],
  }),
  boat("Chaparral", ["Chaparral 210", "Chaparral 246", "Chaparral 267", "Signature", "SSi"], {
    heard: ["chapparal", "tjaparral", "shaparal"],
  }),
  boat("Four Winns", ["Horizon", "Vista", "H2"], { heard: ["for winns", "four wins"] }),
  boat("Regal", ["Regal 1900", "Regal 2000", "Regal LS4"]),
  boat("Cobalt", ["Cobalt R5", "Cobalt 220"]),
  boat("Azimut", ["Azimut 40", "Azimut 50", "Atlantis"], { heard: ["asimut"] }),
  boat("Galeon", ["Galeon 300", "Galeon 325", "Galeon 405"]),
  boat(
    "Jeanneau",
    ["Merry Fisher 695", "Merry Fisher 795", "Cap Camarat", "Leader", "Sun Odyssey"],
    {
      heard: ["jeanno", "schanno", "sjanå", "janneau"],
    },
  ),
  boat("Beneteau", ["Antares", "Flyer", "Barracuda", "Oceanis", "First"], {
    heard: ["benetoo", "beneto", "bänetå"],
  }),
  boat("Parker", ["Parker 660", "Parker 750", "Parker 800"]),
  boat("Delta", ["Delta 26", "Delta 33", "Delta 54"]),
  boat("Hydrolift", ["S-20", "S-24", "X-26"]),
  boat("Pioner", ["Pioner 14", "Pioner 15", "Pioner 17"]),
  // Sailing boats.
  boat("Hallberg-Rassy", ["Hallberg-Rassy 310", "Hallberg-Rassy 342", "Hallberg-Rassy 40"], {
    heard: ["hallberg rasse", "hallberg rassi"],
  }),
  boat("Najad", ["Najad 331", "Najad 355", "Najad 390"]),
  boat("Maxi", ["Maxi 68", "Maxi 77", "Maxi 84", "Maxi 95", "Maxi 1050"]),
  boat("Arcona", ["Arcona 340", "Arcona 380", "Arcona 410"]),
  boat("Bavaria", ["Bavaria 32", "Bavaria 37", "Bavaria Cruiser", "Bavaria S29"], {
    heard: ["bavarija"],
  }),
  boat("Hanse", ["Hanse 315", "Hanse 348", "Hanse 388"]),
  boat("Dufour", ["Dufour 310", "Dufour 360", "Dufour 390"]),
  boat("Dehler", ["Dehler 30", "Dehler 34", "Dehler 38"]),
  boat("Sunwind", ["Sunwind 20", "Sunwind 27"]),
  boat("Vindö", ["Vindö 30", "Vindö 40", "Vindö 50"]),
  boat("IF", ["IF-båt"]),
  boat("Laurin", ["Laurinkoster", "L28", "L32"]),
  boat("Comfortina", ["Comfortina 32", "Comfortina 35"]),
  boat("Scanmar", ["Scanmar 31", "Scanmar 33", "Scanmar 35"]),

  // Engines and drives.
  engine(
    "Volvo Penta",
    [
      "D1",
      "D2",
      "D3",
      "D4",
      "D6",
      "D8",
      "D11",
      "D13",
      "IPS",
      "KAD32",
      "KAD43",
      "KAD44",
      "KAD300",
      "AQAD",
      "TAMD",
      "MD2020",
      "MD2030",
      "MD2040",
      "MD22",
      "V6",
      "V8",
      "4.3",
      "5.0",
      "5.7",
      "8.1",
      "AQ",
      "SX",
      "DP",
      "DPS",
      "DPH",
    ],
    ["pentad", "pentad cad", "volvo penter"],
  ),
  engine(
    "Mercury",
    ["Verado", "SeaPro", "Pro XS", "FourStroke", "Optimax", "Avator", "F150", "F115", "F60"],
    ["merkury", "merkurius", "mörkjury"],
  ),
  engine(
    "MerCruiser",
    ["Alpha One", "Bravo One", "Bravo Two", "Bravo Three", "3.0", "4.5", "6.2", "350 Mag", "496"],
    ["merkruiser", "mer cruiser", "merc cruiser", "mörk kruser"],
  ),
  engine(
    "Yamaha",
    [
      "F2.5",
      "F4",
      "F6",
      "F9.9",
      "F20",
      "F40",
      "F60",
      "F70",
      "F100",
      "F115",
      "F150",
      "F200",
      "F300",
      "XTO",
    ],
    ["jamaha", "jamaja"],
  ),
  engine(
    "Suzuki",
    ["DF2.5", "DF6", "DF9.9", "DF20", "DF40", "DF60", "DF90", "DF115", "DF140", "DF200", "DF300"],
    ["susuki", "sosuki"],
  ),
  engine("Honda", ["BF2.3", "BF5", "BF10", "BF20", "BF50", "BF100", "BF150", "BF250"]),
  engine("Tohatsu", ["MFS5", "MFS9.9", "MFS20", "MFS50", "MFS115"], ["tohatso", "to hatsu"]),
  engine("Evinrude", ["E-TEC", "G2"], ["evinrud", "ewinrude"]),
  engine("Johnson", ["Johnson 25", "Johnson 40"]),
  engine("Selva", ["Selva 40", "Selva 60"]),
  engine(
    "Yanmar",
    ["1GM10", "2GM20", "3GM30", "3YM20", "3YM30", "4JH", "6LY", "8LV"],
    ["jan mar", "janmar"],
  ),
  engine("Cummins", ["QSB", "QSC", "QSL", "QSM", "6BT"], ["kammins", "cummings"]),
  engine(
    "Caterpillar",
    ["C7", "C9", "C12", "C18", "C32", "3208"],
    ["katapult", "katerpillar", "kater pillar", "cat"],
  ),
  engine("MAN", ["V8", "V12", "R6", "i6"], ["man diesel"]),
  engine("Nanni", ["N3.21", "N4.38", "T4.270"], ["nanny", "nani"]),
  engine("Beta Marine", ["Beta 14", "Beta 25", "Beta 38"]),
  engine("Vetus", ["M2.13", "M3.29", "M4.45"], ["vetos"]),
  engine("Steyr", ["MO144", "MO256"], ["stejr"]),
  engine("Torqeedo", ["Travel", "Cruise", "Deep Blue"], ["torkedo", "tor kido"]),
  engine("ePropulsion", ["Spirit", "Navy", "Vapor"], ["e propulsion"]),
  engine("Craftsman Marine", ["CM2.18", "CM3.27", "CM4.52"], ["craftsman"]),
];

const named = (kind: MarineMake["kind"]) =>
  MARINE_MAKES.filter((m) => m.kind === kind).map((m) => m.name);

/** Boat makes, for the boat form's suggestions; free text is always allowed. */
export const MARINE_BOAT_MAKES: readonly string[] = named("boat");
/** Engine makes, for the boat form's suggestions; free text is always allowed. */
export const MARINE_ENGINE_MAKES: readonly string[] = named("engine");
