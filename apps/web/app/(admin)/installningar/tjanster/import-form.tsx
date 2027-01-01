"use client";

import { crm } from "@bojen/core/i18n/sv";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ServiceImportAnswer } from "../../../../lib/service-import-routes";

const texts = crm.serviceImport;
type ErrorKey = keyof typeof texts.page.errors;

const fill = (template: string, values: Record<string, number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

/** Upload the filled-in template: check it first, then save it when no row has a problem. */
export function ServiceImportForm() {
  const t = texts.page;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<ServiceImportAnswer | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function send(save: boolean) {
    if (!form.current) return;
    const data = new FormData(form.current);
    if (save) data.set("spara", "1");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/installningar/tjanster", { method: "POST", body: data });
      const body = (await response.json().catch(() => null)) as
        (ServiceImportAnswer & { fel?: undefined }) | { fel: ErrorKey } | null;
      if (!response.ok || !body || body.fel) {
        setAnswer(null);
        setError(body?.fel && body.fel in t.errors ? body.fel : "failed");
        return;
      }
      setAnswer(body);
      if (body.saved) router.refresh();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  const ready = answer !== null && answer.problems.length === 0 && answer.saved === null;

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        void send(false);
      }}
    >
      <label>
        {t.file}
        <input
          type="file"
          name="fil"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          required
          onChange={() => {
            setAnswer(null);
            setError(null);
          }}
        />
      </label>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {t.check}
        </button>
        {ready ? (
          <button type="button" disabled={busy} onClick={() => void send(true)}>
            {t.save}
          </button>
        ) : null}
      </div>

      <div aria-live="polite">
        {busy ? <p>{t.checking}</p> : null}
        {error ? (
          <p role="alert" className="error">
            {t.errors[error]}
          </p>
        ) : null}
        {answer?.saved ? (
          <p role="status">{fill(texts.result.saved, answer.saved)}</p>
        ) : answer && answer.problems.length > 0 ? (
          <>
            <p role="alert" className="error">
              {texts.result.hasErrors}
            </p>
            <h2>{t.problemsTitle}</h2>
            <ul>
              {answer.problems.map((p, i) => (
                <li key={`${String(p.row)}-${String(i)}`}>
                  {t.row(p.row)}: {p.message}
                </li>
              ))}
            </ul>
          </>
        ) : answer ? (
          <>
            <p role="status">{fill(texts.result.ready, { count: answer.services.length })}</p>
            <ul>
              {answer.services.map((s) => (
                <li key={s.row}>
                  {s.name}: {t.price(s.kronor, s.perM2, s.minKronor)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </form>
  );
}
