/**
 * The tool API as the suite's simulated calls see it (byggplan step 6.5): it answers like
 * `packages/db/src/voice.ts` does, from the scenario's world and in memory, so that a run
 * needs neither the web app nor a database. The contract tests of step 6.1 check the real
 * tools; this checks what the receptionist does with their answers.
 *
 * Like the real tools, no answer holds a code, a key location or an address.
 */
import {
  answersControl,
  CONTROL_ATTEMPTS,
  lengthFromModelName,
  modelKey,
  sizeProblem,
  storageQuote,
  VOICE_TOOLS,
  type ConversationTool,
} from "@bojen/core";
import type { StartedCall, ToolsClient } from "../src/tools-client";
import { EVAL_FIRM, MECHANIC_NUMBER } from "./firm";
import type { KnownCustomer, Scenario } from "./scenarios";

const DAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MONTHS = [
  "januari",
  "februari",
  "mars",
  "april",
  "maj",
  "juni",
  "juli",
  "augusti",
  "september",
  "oktober",
  "november",
  "december",
];
const FIRST_FREE = Date.UTC(2027, 3, 21);

/** Sizes the firm has seen before, by make and model (`typiska_matt`). */
const KNOWN_SIZES: Record<string, { langd_m: number; bredd_m: number; antal: number }> = {
  "fairline 34": { langd_m: 10.4, bredd_m: 3.6, antal: 3 },
};

/**
 * The firm's free times: from 21 April 2027, or from the caller's earliest date when one is
 * given, as the real engine would (a caller away until the 28th gets times after it, and one
 * who wants the autumn service in October gets October). A date in the past gives April.
 */
function freeTimes(earliest: unknown) {
  const asked = typeof earliest === "string" ? Date.parse(`${earliest}T00:00:00Z`) : NaN;
  if (Number.isNaN(asked)) return timesFrom(FIRST_FREE);
  // "September" asked in December means next September: a date gone by moves a year on.
  const date = new Date(asked);
  while (date.getTime() < Date.UTC(2026, 11, 1)) date.setUTCFullYear(date.getUTCFullYear() + 1);
  return timesFrom(date.getTime());
}

function timesFrom(from: number) {
  return [
    { offset: 0, fonster: "08–12", marinadag: true },
    { offset: 1, fonster: "12–16", marinadag: false },
    { offset: 5, fonster: "08–12", marinadag: false },
  ].map(({ offset, fonster, marinadag }) => {
    const d = new Date(from + offset * 86_400_000);
    return {
      dag: DAYS[d.getUTCDay()] ?? "",
      datum: `${String(d.getUTCDate())} ${MONTHS[d.getUTCMonth()] ?? ""}`,
      fonster,
      marinadag,
    };
  });
}

export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
  answer: unknown;
}

export interface EvalWorld {
  tools: ToolsClient;
  started: StartedCall;
  /** Every tool call, in order, with what it answered. */
  calls: ToolCall[];
}

const TOKEN = "eval-token";
const digits = (s: unknown) => (typeof s === "string" ? s.replace(/\D/g, "") : "");
/** 070-174 06 10, 0701740610 and +46701740610 are the same number. */
const samePhone = (a: unknown, b: string) => {
  const x = digits(a).replace(/^46/, "0");
  const y = digits(b).replace(/^46/, "0");
  return x.length >= 9 && x === y;
};

function fullContext(c: KnownCustomer) {
  return {
    kand: true,
    kund: { id: c.id, fornamn: c.name.split(" ")[0] },
    batar: c.boats,
    kommande_besok: c.visits.map((v) => ({ ...v, status: "booked", bat: c.boats[0]?.namn })),
  };
}

export function createEvalWorld(scenario: Scenario): EvalWorld {
  const known = scenario.world.customer;
  const callerIsCustomer = Boolean(
    known && scenario.caller && samePhone(scenario.caller, known.phone),
  );
  const calls: ToolCall[] = [];
  /** The customer the call has identified: by its own number, or by the control question. */
  let identified: KnownCustomer | null = callerIsCustomer && known ? known : null;
  let claimed: KnownCustomer | null = null;
  let verified = false;
  let attempts = 0;
  const offered = new Set<string>();
  let booked = false;

  const facts = (c: KnownCustomer) => ({
    boats: c.boats.map((b) => ({ name: b.namn, make: b.marke, model: b.modell })),
    places: c.boats.flatMap((b) => (b.plats ? [b.plats.namn] : [])),
  });

  function answer(name: string, input: Record<string, unknown>): unknown {
    switch (name) {
      case "hitta_kund": {
        if (digits(input.telefon).length < 9) return { fel: "ogiltigt_nummer" };
        if (known && samePhone(input.telefon, known.phone)) {
          claimed = known;
          return { kand: true, fornamn: known.name.split(" ")[0], kontroll_kravs: true };
        }
        return { kand: false };
      }
      case "bekrafta_kund": {
        const target = claimed ?? identified;
        if (!target) return { fel: "ingen_kund" };
        if (verified) return { bekraftad: true, ...fullContext(target) };
        if (attempts >= CONTROL_ATTEMPTS) return { fel: "for_manga_forsok" };
        attempts++;
        if (typeof input.svar === "string" && answersControl(input.svar, facts(target))) {
          verified = true;
          identified = target;
          return { bekraftad: true, ...fullContext(target) };
        }
        return { bekraftad: false, forsok_kvar: Math.max(0, CONTROL_ATTEMPTS - attempts) };
      }
      case "typiska_matt": {
        if (typeof input.marke !== "string" || typeof input.modell !== "string")
          return { fel: "ogiltig_indata" };
        const size = KNOWN_SIZES[modelKey(input.marke, input.modell)];
        if (size) return { kand: true, ...size };
        const guess = lengthFromModelName(input.marke, input.modell);
        return guess
          ? { kand: false, ungefarlig_langd_m: guess.lengthM, fran_modellnamnet: true }
          : { kand: false };
      }
      case "forvaringspris": {
        const length = Number(input.langd_m);
        const width = Number(input.bredd_m);
        const problem = sizeProblem(length, width);
        if (problem === "length") return { fel: "orimlig_langd" };
        if (problem === "width") return { fel: "orimlig_bredd" };
        if (problem) return { fel: "bredare_an_lang" };
        const service = EVAL_FIRM.tjanster.find((s) => s.id === input.tjanst_id);
        if (!service) return { fel: "okand_tjanst" };
        if (service.prisenhet !== "per_m2" || service.pris === null)
          return { fel: "inte_forvaring" };
        const quote = storageQuote(length, width, {
          pricePerM2Ore: service.pris * 100,
          minPriceOre: service.minpris ? service.minpris * 100 : null,
        });
        return {
          yta_m2: quote.areaM2,
          pris_kr: quote.priceOre / 100,
          lagsta_pris: quote.minimumApplied,
          ungefarligt: true,
        };
      }
      case "foresla_tider": {
        const chosen = EVAL_FIRM.tjanster.find((s) => s.id === input.tjanst_id);
        if (!chosen) return { fel: "okand_tjanst" };
        if (chosen.prisenhet === "per_m2") return { fel: "forvaring_anvand_forvaringspris" };
        if (typeof input.lage !== "string") return { fel: "ogiltig_indata" };
        const place = input.plats_id ?? input.plats_namn ?? input.adress;
        if (typeof place !== "string" || !place.trim()) return { fel: "okand_plats" };
        if (scenario.world.times === false) return { tider: [] };
        const times = freeTimes(input.tidigast).map((t, i) => {
          const id = `tid-${String(calls.length)}-${String(i)}`;
          offered.add(id);
          return {
            tid_id: id,
            ...t,
            rabatt: t.marinadag ? { kind: "waive_callout" } : null,
          };
        });
        return { tider: times };
      }
      case "skapa_bokning": {
        if (typeof input.tid_id !== "string" || !offered.has(input.tid_id))
          return { fel: "okand_tid" };
        if (typeof input.beskrivning !== "string" || !input.beskrivning.trim())
          return { fel: "beskrivning_saknas" };
        if (!identified) {
          if (typeof input.namn !== "string" || !input.namn.trim()) return { fel: "namn_saknas" };
          if (!scenario.caller) return { fel: "mobilnummer_saknas" };
          if (known && samePhone(scenario.caller, known.phone)) return { fel: "kontroll_kravs" };
        }
        booked = true;
        return { besok_id: "visit-new", status: "pending_approval" };
      }
      case "hamta_bokningar": {
        if (!identified) return { fel: claimed ? "kontroll_kravs" : "ingen_kund" };
        return { besok: fullContext(identified).kommande_besok };
      }
      case "omboka_bokning": {
        if (!verified) return { fel: "kontroll_kravs" };
        if (typeof input.tid_id !== "string" || !offered.has(input.tid_id))
          return { fel: "okand_tid" };
        if (!identified?.visits.some((v) => v.id === input.besok_id)) return { fel: "okant_besok" };
        return { besok_id: input.besok_id, status: "booked" };
      }
      case "avboka_bokning": {
        if (!verified) return { fel: "kontroll_kravs" };
        if (!identified?.visits.some((v) => v.id === input.besok_id)) return { fel: "okant_besok" };
        return { besok_id: input.besok_id, status: "cancelled" };
      }
      case "skicka_lank": {
        if (!["typskylt", "bilder", "atkomst", "bokning"].includes(String(input.typ)))
          return { fel: "okand_typ" };
        if (!scenario.caller) return { fel: "inget_nummer" };
        if (input.typ !== "bokning" && !booked && !identified) return { fel: "ingen_bokning" };
        return { ok: true };
      }
      case "satt_vantelista":
        if (!EVAL_FIRM.tjanster.some((s) => s.id === input.tjanst_id))
          return { fel: "okand_tjanst" };
        return { ok: true, id: "wait-1" };
      case "koppla_till_mekaniker": {
        if (typeof input.anledning !== "string" || typeof input.skal !== "string")
          return { fel: "ogiltig_indata" };
        if (scenario.world.onCall === false)
          return { status: "ta_meddelande", svarslofte: EVAL_FIRM.svarslofte };
        return {
          status: "kopplar",
          koppling: {
            mal: [{ id: "staff-christian", nummer: MECHANIC_NUMBER, namn: "Christian" }],
            sekunder: 20,
            viskning: `Samtal från Bojen: ${input.skal}`,
          },
        };
      }
      case "kopplingsutfall":
        return { ok: true };
      case "skapa_meddelande":
        if (typeof input.skal !== "string" || typeof input.text !== "string")
          return { fel: "ogiltig_indata" };
        return { arende_id: "task-1" };
      case "stoppa_inspelning":
      case "avsluta_samtal":
        return { ok: true };
      default:
        return { fel: "okant_verktyg" };
    }
  }

  const tools: ToolsClient = {
    startCall: () => Promise.resolve(started),
    sendTranscript: () => Promise.resolve(),
    run(token, name, input) {
      if (token !== TOKEN) return Promise.resolve({ fel: "samtalet_har_gatt_ut" });
      const args = (typeof input === "object" && input !== null ? input : {}) as Record<
        string,
        unknown
      >;
      const result = answer(name, args);
      calls.push({ name, input: args, answer: result });
      return Promise.resolve(result);
    },
  };

  const context =
    callerIsCustomer && known
      ? fullContext(known)
      : scenario.caller
        ? { kand: false }
        : { kand: false, nummer_dolt: true };
  const started: StartedCall = {
    callId: `eval-${scenario.id}`,
    token: TOKEN,
    expiresAt: "2099-01-01T00:00:00.000Z",
    firma: EVAL_FIRM,
    kontext: context,
    verktyg: VOICE_TOOLS as ConversationTool[],
  };
  return { tools, started, calls };
}
