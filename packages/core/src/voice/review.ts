/**
 * The call reviewed afterwards, for us who build the receptionist: words the speech
 * recognition misheard, misunderstandings, and replies that sound read out rather than said.
 * Each finding says what to change: the speech recognition's word list, the prompt, or the
 * code. Pure; the review itself comes from Claude Sonnet 5.5 through the `CallReviewer` port.
 */
import { scrubSensitive } from "./scrub";

export const REVIEW_FINDINGS = 10;
export const FINDING_KINDS = ["felhorning", "missforstand", "onaturligt"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];
export const FIX_TARGETS = ["ordlista", "prompt", "kod"] as const;
export type FixTarget = (typeof FIX_TARGETS)[number];

export interface ReviewFinding {
  kind: FindingKind;
  /** The line it is about, as the transcript has it. */
  quote: string;
  /** For a mishearing: what the caller most likely said. */
  meant: string | null;
  problem: string;
  fix: string;
  target: FixTarget;
}

export interface CallReview {
  /** One sentence on how the call went. */
  verdict: string;
  findings: ReviewFinding[];
}

/** A turn of the call as the session logged it. */
export interface ReviewTurn {
  caller: string;
  agent: string;
  interrupted: boolean;
}

/** The turns as the text the reviewer reads, "Kund: …" and "Receptionist: …". */
export function reviewTranscript(turns: readonly ReviewTurn[], firstLine?: string): string {
  const lines = firstLine ? [`Receptionist: ${firstLine}`] : [];
  for (const t of turns) {
    lines.push(`Kund: ${t.caller}`);
    if (t.interrupted) lines.push(`Receptionist: ${t.agent ? `${t.agent} ` : ""}(avbruten)`);
    else if (t.agent) lines.push(`Receptionist: ${t.agent}`);
  }
  return scrubSensitive(lines.join("\n"));
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) =>
  typeof v === "string" ? scrubSensitive(v.replace(/\s+/g, " ").trim().slice(0, max)) : "";

/** The model's review made safe to keep: known kinds and targets, short texts, numbers scrubbed. */
export function normaliseReview(raw: unknown): CallReview {
  const r = isRecord(raw) ? raw : {};
  const findings = (Array.isArray(r.findings) ? r.findings : [])
    .flatMap((f): ReviewFinding[] => {
      if (!isRecord(f)) return [];
      const kind = FINDING_KINDS.find((k) => k === f.kind);
      const target = FIX_TARGETS.find((t) => t === f.target);
      const problem = text(f.problem, 300);
      const fix = text(f.fix, 300);
      if (!kind || !target || !problem || !fix) return [];
      const meant = text(f.meant, 120);
      return [{ kind, quote: text(f.quote, 200), meant: meant || null, problem, fix, target }];
    })
    .slice(0, REVIEW_FINDINGS);
  return { verdict: text(r.verdict, 300), findings };
}

const KIND_NAMES: Record<FindingKind, string> = {
  felhorning: "Felhörning",
  missforstand: "Missförstånd",
  onaturligt: "Onaturligt",
};
const TARGET_NAMES: Record<FixTarget, string> = {
  ordlista: "ordlistan",
  prompt: "prompten",
  kod: "koden",
};

/** The review as Swedish text, a finding per paragraph, for the log and the review file. */
export function reviewText(review: CallReview): string {
  const head = review.verdict || "Ingen bedömning.";
  if (review.findings.length === 0) return `${head}\nInga fynd.`;
  const items = review.findings.map((f, i) => {
    const meant = f.meant ? ` (troligen "${f.meant}")` : "";
    return [
      `${i + 1}. ${KIND_NAMES[f.kind]}: "${f.quote}"${meant}`,
      `   ${f.problem}`,
      `   Åtgärd i ${TARGET_NAMES[f.target]}: ${f.fix}`,
    ].join("\n");
  });
  return [head, ...items].join("\n");
}
