import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Copy, Gauge, Send, Trash2 } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminBulkPublishKpiValues, adminBulkSaveKpiDrafts, adminDeleteKpiValue, adminListKpiDefinitions, adminListKpiValuesForPeriod,
  type KpiDefinition, type KpiValue,
} from "../../api/operations";
import { KPI_AREA, KPI_WORDS, formatKpi, goalPhrase, monthWord, rateKpi, say, unitWord } from "./opsModel";
import { OpsButton, OpsEmpty, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton } from "./OpsKit";
import { defaultEntryMonth, monthBounds, monthOf, parseNumber, rowNumber, sameRow, shiftMonth, storedFor, toRow, type EntryRow } from "./kpiEntry";
import { LoadFailed } from "./TodayBoard";
import { errorText, useOpsData } from "./useOpsData";

async function loadMonth(month: string) {
  const now = monthBounds(month);
  const before = monthBounds(shiftMonth(month, -1));
  const [definitions, values, previous] = await Promise.all([
    adminListKpiDefinitions(), adminListKpiValuesForPeriod("month", now.periodStart, now.periodEnd), adminListKpiValuesForPeriod("month", before.periodStart, before.periodEnd),
  ]);
  return { month, definitions: definitions.filter((kpi) => kpi.active), values, previous: previous.filter((value) => value.status === "published") };
}

export default function ValueEntry({ onSetup }: { onSetup: () => void }) {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [params] = useSearchParams();
  const wanted = params.get("monat");
  const [month, setMonth] = useState(() => (wanted && /^\d{4}-\d{2}$/.test(wanted) ? wanted : defaultEntryMonth()));
  const { data, failed, reload } = useOpsData(() => loadMonth(month), month);
  const [typed, setTyped] = useState<Record<number, EntryRow>>({});
  const [busy, setBusy] = useState<"" | "publish" | "draft">("");
  const [notice, setNotice] = useState<{ tone: "good" | "critical" | "info"; text: string } | null>(null);
  const ready = data?.month === month ? data : null;

  const rows = useMemo(() => (ready ? ready.definitions.map((kpi) => {
    const stored = storedFor(ready.values, kpi.id);
    const base = toRow(stored.current, isGerman);
    const row = typed[kpi.id] || base;
    const number = rowNumber(row, kpi);
    return { kpi, ...stored, row, number, changed: !sameRow(row, base), before: ready.previous.find((value) => value.kpiId === kpi.id) || null };
  }) : []), [ready, typed, isGerman]);

  const changed = rows.filter((row) => row.changed);
  const invalid = changed.filter((row) => row.number === null || Number.isNaN(row.number));
  const waiting = rows.filter((row) => row.draft && !row.changed);
  const missing = rows.filter((row) => !row.current && !row.changed).length;

  useEffect(() => {
    if (changed.length === 0) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed.length]);

  function move(by: number) {
    if (changed.length && !window.confirm(isGerman ? "Du hast noch nicht gespeichert. Eingaben verwerfen?" : "You have not saved yet. Discard what you typed?")) return;
    setTyped({});
    setNotice(null);
    setMonth(shiftMonth(month, by));
  }

  const edit = (kpi: KpiDefinition, row: EntryRow, patch: Partial<EntryRow>) => setTyped((all) => ({ ...all, [kpi.id]: { ...row, ...patch } }));

  function copyPrevious() {
    const next = { ...typed };
    let count = 0;
    for (const { kpi, row, before } of rows) {
      if (!before || row.value.trim() || row.done.trim()) continue;
      next[kpi.id] = { ...toRow(before, isGerman), comment: "" };
      count += 1;
    }
    setTyped(next);
    setNotice({ tone: "info", text: count
      ? isGerman ? `${count} ${count === 1 ? "Wert" : "Werte"} aus dem Vormonat eingesetzt. Bitte prüfen und dann speichern.` : `${count} ${count === 1 ? "value" : "values"} filled in from the previous month. Please check, then save.`
      : isGerman ? "Es gibt nichts zu übernehmen: Alle Felder sind ausgefüllt oder der Vormonat ist leer." : "Nothing to copy: all fields are filled or the previous month is empty." });
  }

  async function save(mode: "publish" | "draft") {
    if (invalid.length) {
      setNotice({ tone: "critical", text: isGerman ? `Bitte eine Zahl eintragen bei: ${invalid.map((row) => row.kpi.name).join(", ")}.` : `Please enter a number for: ${invalid.map((row) => row.kpi.name).join(", ")}.` });
      return;
    }
    setBusy(mode);
    setNotice(null);
    const period = { periodType: "month" as const, ...monthBounds(month) };
    const names = (ids: number[]) => rows.filter((row) => ids.includes(row.kpi.id)).map((row) => row.kpi.name).join(", ");
    try {
      let failedIds: number[] = [];
      let savedIds: number[] = [];
      if (changed.length) {
        const result = await adminBulkSaveKpiDrafts(changed.map(({ kpi, row, number }) => {
          const ratio = kpi.unit === "percent" && row.done.trim() && row.total.trim();
          return { kpiId: kpi.id, ...period, value: number, numerator: ratio ? parseNumber(row.done) : null, denominator: ratio ? parseNumber(row.total) : null, comment: row.comment.trim() || null };
        }));
        failedIds = result.errors.map((item) => item.kpiId);
        savedIds = result.saved.map((item) => item.kpiId);
      }
      let shown = 0;
      if (mode === "publish") {
        const ids = [...new Set([...savedIds, ...waiting.map((row) => row.kpi.id)])];
        if (ids.length) {
          const result = await adminBulkPublishKpiValues(ids.map((kpiId) => ({ kpiId, periodType: "month", periodStart: period.periodStart })));
          shown = result.published.filter(Boolean).length;
          failedIds = [...failedIds, ...result.errors.map((item) => item.kpiId)];
        }
      }
      await reload();
      setTyped((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !savedIds.includes(Number(id)))));
      if (failedIds.length) setNotice({ tone: "critical", text: `${isGerman ? "Nicht gespeichert" : "Not saved"}: ${names(failedIds)}.` });
      else setNotice({ tone: "good", text: mode === "publish"
        ? isGerman ? `Fertig. ${shown} ${shown === 1 ? "Wert ist" : "Werte sind"} jetzt für alle sichtbar.` : `Done. ${shown} ${shown === 1 ? "value is" : "values are"} now visible to everybody.`
        : isGerman ? "Zwischengespeichert. Die Werte sieht noch niemand außer der Verwaltung." : "Saved for later. Only the administration can see the values so far." });
    } catch (error) {
      setNotice({ tone: "critical", text: errorText(error, isGerman ? "Speichern hat nicht geklappt. Deine Eingaben sind noch da." : "Saving failed. What you typed is still here.") });
    } finally { setBusy(""); }
  }

  async function remove(value: KpiValue, kpi: KpiDefinition) {
    if (!window.confirm(isGerman ? `Wert von „${kpi.name}“ für ${monthWord(`${month}-01`, true)} löschen?` : `Delete the value of “${kpi.name}” for ${monthWord(`${month}-01`, false)}?`)) return;
    try {
      await adminDeleteKpiValue(value.id);
      setTyped((all) => { const next = { ...all }; delete next[kpi.id]; return next; });
      await reload();
      setNotice({ tone: "good", text: isGerman ? "Der Wert ist gelöscht." : "The value is deleted." });
    } catch (error) { setNotice({ tone: "critical", text: errorText(error, isGerman ? "Löschen hat nicht geklappt." : "Deleting failed.") }); }
  }

  const monthName = monthWord(`${month}-01`, isGerman);
  const pending = changed.length + waiting.length;

  return (
    <>
      <OpsIntro title={isGerman ? "Werte eintragen" : "Enter values"}
        text={isGerman ? "Monat wählen, Zahlen eintippen, speichern. Rechts siehst du sofort, ob der Wert gut ist." : "Choose the month, type the numbers, save. On the right you see at once whether a value is good."} />
      <div className="ops-bar">
        <div className="ops-stepper">
          <button type="button" className="ops-icon-btn" onClick={() => move(-1)} aria-label={isGerman ? "Monat zurück" : "Previous month"}><ChevronLeft /></button>
          <b aria-live="polite">{monthName}</b>
          <button type="button" className="ops-icon-btn" onClick={() => move(1)} disabled={month >= monthOf(new Date())} aria-label={isGerman ? "Monat vor" : "Next month"}><ChevronRight /></button>
        </div>
        {ready && rows.length ? <>
          <OpsPill tone={missing ? "warning" : "good"}>{missing ? (isGerman ? `Es ${missing === 1 ? "fehlt" : "fehlen"} noch ${missing}` : `${missing} still missing`) : isGerman ? "Alles ausgefüllt" : "Everything filled in"}</OpsPill>
          <OpsButton kind="quiet" icon={Copy} onClick={copyPrevious} disabled={missing === 0}>{isGerman ? "Leere Felder aus dem Vormonat füllen" : "Fill empty fields from the previous month"}</OpsButton>
        </> : null}
      </div>
      {notice ? <OpsNotice tone={notice.tone}>{notice.text}</OpsNotice> : null}
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!ready ? (failed ? null : <OpsSkeleton rows={5} />) : rows.length === 0 ? (
        <OpsEmpty icon={Gauge} title={isGerman ? "Noch keine Kennzahlen" : "No key figures yet"} text={isGerman ? "Lege zuerst fest, was gemessen wird." : "First decide what is measured."} action={<OpsButton onClick={onSetup}>{isGerman ? "Kennzahl anlegen" : "Create a key figure"}</OpsButton>} />
      ) : (
        <>
          {(["operational", "workforce"] as const).map((area) => {
            const part = rows.filter((row) => row.kpi.category === area);
            if (!part.length) return null;
            return (
              <section key={area} className="ops-card">
                <div className="ops-card-head"><h2>{say(isGerman, KPI_AREA[area])}</h2></div>
                {part.map(({ kpi, row, number, draft, current, before, changed: isChanged }) => {
                  const wrong = Number.isNaN(number);
                  const rating = KPI_WORDS[wrong ? "no_data" : rateKpi(kpi, number)];
                  const goal = goalPhrase(kpi, isGerman);
                  const unit = unitWord(kpi, isGerman);
                  const fromRatio = kpi.unit === "percent" && Boolean(row.done.trim() && row.total.trim());
                  return (
                    <div key={kpi.id} className="ops-entry">
                      <div><h3>{kpi.name}</h3><p>{[kpi.description, goal ? `${isGerman ? "Ziel" : "Goal"}: ${goal}` : null].filter(Boolean).join(" · ")}</p></div>
                      <div>
                        <div className="ops-entry-input">
                          <input className="ops-input" inputMode="decimal" aria-label={`${kpi.name}, ${monthName}`} aria-invalid={wrong || undefined} placeholder="–"
                            value={fromRatio && !wrong && number !== null ? formatKpi(number, { ...kpi, unit: "count" }, isGerman) : row.value} onChange={(event) => edit(kpi, row, { value: event.target.value, done: "", total: "" })} />
                          {unit ? <span>{unit}</span> : null}
                        </div>
                        <p>{wrong ? (isGerman ? "Bitte nur eine Zahl eintragen." : "Please enter a number only.") : `${isGerman ? "Vormonat" : "Previous month"}: ${formatKpi(before?.value, kpi, isGerman)}`}</p>
                      </div>
                      <div>
                        {number === null ? <span className="ops-muted">{isGerman ? "Noch leer" : "Still empty"}</span> : wrong ? null : <OpsPill tone={rating.tone}>{say(isGerman, rating)}</OpsPill>}
                        {isChanged ? <p>{isGerman ? "noch nicht gespeichert" : "not saved yet"}</p> : draft ? <p>{isGerman ? "zwischengespeichert, noch nicht sichtbar" : "saved for later, not visible yet"}</p> : null}
                      </div>
                      <OpsMore label={row.comment ? (isGerman ? "Weitere Angaben (mit Notiz)" : "More details (with note)") : isGerman ? "Weitere Angaben" : "More details"}>
                        <div className="ops-form">
                          {kpi.unit === "percent" ? <OpsField label={isGerman ? "Prozent ausrechnen lassen" : "Let us work out the percentage"} hint={isGerman ? "Beispiel: 45 von 50 ergibt 90 %." : "Example: 45 of 50 makes 90%."}>
                            <span className="ops-inline">
                              <input className="ops-input" inputMode="decimal" aria-label={isGerman ? "Erreicht" : "Achieved"} value={row.done} onChange={(event) => edit(kpi, row, { done: event.target.value })} />
                              {isGerman ? "von" : "of"}
                              <input className="ops-input" inputMode="decimal" aria-label={isGerman ? "Insgesamt" : "In total"} value={row.total} onChange={(event) => edit(kpi, row, { total: event.target.value })} />
                            </span>
                          </OpsField> : null}
                          <OpsField label={isGerman ? "Notiz zum Wert" : "Note on the value"} optional={isGerman ? "freiwillig" : "optional"} wide={kpi.unit !== "percent"}>
                            <input className="ops-input" maxLength={500} placeholder={isGerman ? "z. B. zwei Tage Wartungsfenster" : "e.g. two days of maintenance"} value={row.comment} onChange={(event) => edit(kpi, row, { comment: event.target.value })} />
                          </OpsField>
                          {current ? <div className="is-wide"><OpsButton kind="danger" icon={Trash2} onClick={() => void remove(current, kpi)}>{isGerman ? "Diesen Wert löschen" : "Delete this value"}</OpsButton></div> : null}
                        </div>
                      </OpsMore>
                    </div>
                  );
                })}
              </section>
            );
          })}
          <div className="ops-sticky">
            <span className="ops-muted">{pending === 0 ? (isGerman ? "Alles gespeichert." : "Everything is saved.")
              : changed.length ? (isGerman ? `${changed.length} ${changed.length === 1 ? "Eingabe" : "Eingaben"} noch nicht gespeichert` : `${changed.length} not saved yet`)
                : isGerman ? `${waiting.length} zwischengespeichert, noch nicht sichtbar` : `${waiting.length} saved for later, not visible yet`}</span>
            <div>
              <OpsButton kind="plain" busy={busy === "draft"} disabled={busy !== "" || changed.length === 0} onClick={() => void save("draft")}>{isGerman ? "Nur zwischenspeichern" : "Save for later"}</OpsButton>
              <OpsButton icon={Send} busy={busy === "publish"} disabled={busy !== "" || pending === 0} onClick={() => void save("publish")}>{isGerman ? "Speichern und allen zeigen" : "Save and show to everybody"}</OpsButton>
            </div>
          </div>
        </>
      )}
    </>
  );
}
