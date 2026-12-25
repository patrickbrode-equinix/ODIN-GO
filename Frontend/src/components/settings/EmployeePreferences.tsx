/* ================================================ */
/* Employee Preferences – Mitarbeiterwünsche        */
/* Own wishes of the signed-in person. The form      */
/* itself is components/wishes/WishEditor.tsx.       */
/* ================================================ */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from "lucide-react";
import { api } from "../../api/api";
import { useLanguage } from "../../context/LanguageContext";
import { SearchableSelect } from "../ui/SearchableSelect";
import { Button } from "../ui/button";
import { VacationWishes } from "./VacationWishes";
import { WishEditor } from "../wishes/WishEditor";
import { useWishCheck } from "../wishes/useWishCheck";
import { DEFAULT_RULES, EMPTY_WISHES, buildShiftOptions, readWishes, toPayload, type QuotaProgress, type ShiftOption, type WishConflict, type WishRules, type WishValues } from "../wishes/wishModel";

interface Loaded {
  rules: WishRules;
  specialRule: string | null;
  conflicts: WishConflict[];
  progress: QuotaProgress[];
  colleagues: Array<{ id: number; name: string }>;
  blockedDaysEnabled: boolean;
  colleaguesEnabled: boolean;
}

export default function EmployeePreferences() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [values, setValues] = useState<WishValues>(EMPTY_WISHES);
  const [saved, setSaved] = useState<WishValues>(EMPTY_WISHES);
  const [data, setData] = useState<Loaded | null>(null);
  const [shiftOptions, setShiftOptions] = useState<ShiftOption[]>(() => buildShiftOptions([], isGerman));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Personal "do not work with" list: the server only offers it to one person (allowed: false for everybody else).
  const [avoid, setAvoid] = useState<{ allowed: boolean; selected: number[]; options: Array<{ id: number; name: string }> }>({ allowed: false, selected: [], options: [] });
  const [avoidSaving, setAvoidSaving] = useState(false);
  const dirty = values !== saved;
  const check = useWishCheck(values, Boolean(data) && dirty);

  const refreshShiftOptions = useCallback(async () => {
    try {
      const response = await api.get("/shift-config/definitions");
      setShiftOptions(buildShiftOptions(response.data?.definitions || [], isGerman));
    } catch {
      // Keep the known shifts if the configuration cannot be refreshed.
    }
  }, [isGerman]);

  const load = useCallback(async () => {
    setLoadError(null);
    api.get("/shift-config/personal-avoid-colleagues")
      .then(({ data: list }) => setAvoid(list?.allowed === true ? { allowed: true, selected: list.selected || [], options: list.options || [] } : { allowed: false, selected: [], options: [] }))
      .catch(() => setAvoid({ allowed: false, selected: [], options: [] }));
    try {
      const { data: result } = await api.get("/shift-config/employee-preferences");
      const stored = readWishes(result?.preferences);
      setValues(stored);
      setSaved(stored);
      setData({
        rules: { ...DEFAULT_RULES, ...(result?.rules || {}) },
        specialRule: result?.specialRule || null,
        conflicts: result?.conflicts || [],
        progress: result?.quotaProgress || [],
        colleagues: result?.colleagueOptions || [],
        blockedDaysEnabled: result?.blockedDaysEnabled === true,
        colleaguesEnabled: result?.preferredColleaguesEnabled === true,
      });
    } catch (error: any) {
      setLoadError(error?.response?.data?.error || error.message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void refreshShiftOptions(); }, [refreshShiftOptions]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void refreshShiftOptions(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refreshShiftOptions]);

  const change = (next: WishValues) => { setValues(next); setMessage(null); };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const { data: result } = await api.put("/shift-config/employee-preferences", { ...toPayload(values), preferred_days: [] });
      const stored = readWishes(result?.preferences || values);
      setValues(stored);
      setSaved(stored);
      setData((current) => (current ? { ...current, conflicts: result?.conflicts || [] } : current));
      setMessage({ ok: true, text: t("Wünsche gespeichert.", "Preferences saved.") });
    } catch (error: any) {
      setMessage({ ok: false, text: error?.response?.data?.error || t("Speichern fehlgeschlagen.", "Saving failed.") });
    } finally {
      setSaving(false);
    }
  };

  const saveAvoid = async (selected: number[]) => {
    const previous = avoid.selected;
    setAvoid((current) => ({ ...current, selected }));
    setAvoidSaving(true);
    try {
      const response = await api.put("/shift-config/personal-avoid-colleagues", { colleagues: selected });
      setAvoid((current) => ({ ...current, selected: Array.isArray(response.data?.selected) ? response.data.selected : selected }));
      setMessage({ ok: true, text: t("Auswahl gespeichert.", "Selection saved.") });
    } catch (error: any) {
      setAvoid((current) => ({ ...current, selected: previous }));
      setMessage({ ok: false, text: error?.response?.data?.error || t("Speichern fehlgeschlagen.", "Saving failed.") });
    } finally {
      setAvoidSaving(false);
    }
  };

  // Without the stored wishes nothing may be edited: saving an empty form would overwrite them.
  if (loadError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-foreground">
        <AlertTriangle className="h-5 w-5 text-red-500" />{t("Die Wünsche konnten nicht geladen werden:", "The wishes could not be loaded:")} {loadError}
        <Button size="sm" variant="outline" onClick={() => void load()}><RotateCcw />{t("Erneut versuchen", "Try again")}</Button>
      </div>
    );
  }
  if (!data) return <div role="status" aria-label={t("Wünsche werden geladen", "Loading wishes")} className="flex h-32 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary" /></div>;

  return (
    <div className="min-w-0 space-y-4">
      <WishEditor
        value={values}
        onChange={change}
        rules={data.rules}
        specialRule={data.specialRule}
        shiftOptions={shiftOptions}
        colleagueOptions={data.colleagues}
        blockedDaysEnabled={data.blockedDaysEnabled}
        colleaguesEnabled={data.colleaguesEnabled}
        conflicts={dirty && check ? check.conflicts : data.conflicts}
        progress={dirty ? [] : data.progress}
        isGerman={isGerman}
      >
        {/* Vacation wishes are saved on their own, independent of the save button below. */}
        <VacationWishes />
        {avoid.allowed && (
          <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="text-base font-semibold text-foreground">{t("Nicht planen mit", "Do not plan together with")}</h2>
            <p className="mb-3 text-sm leading-6 text-muted-foreground">
              {t("Mit diesen Kollegen möchtest du weder in der Nachtschicht noch am Wochenende arbeiten. An allen anderen Tagen ist es egal. Die Auswahl wird sofort gespeichert und bei der Planung fest beachtet.",
                "You do not want to work with these colleagues on night shifts or weekends. Other days do not matter. The selection is saved immediately and always respected by the planning.")}
            </p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {avoid.selected.length === 0 && <span className="text-sm text-muted-foreground">{t("Noch niemand ausgewählt", "Nobody selected yet")}</span>}
              {avoid.selected.map((id) => (
                <button key={id} type="button" disabled={avoidSaving} title={t("Entfernen", "Remove")} onClick={() => void saveAvoid(avoid.selected.filter((entry) => entry !== id))}
                  className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-sm text-foreground hover:bg-red-500/20 disabled:opacity-50">
                  {avoid.options.find((option) => option.id === id)?.name || `#${id}`} <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
            <SearchableSelect
              value=""
              onChange={(raw) => {
                const id = Number.parseInt(raw, 10);
                if (Number.isInteger(id) && !avoid.selected.includes(id)) void saveAvoid([...avoid.selected, id]);
              }}
              disabled={avoidSaving}
              emptyLabel={t("Kollegen hinzufügen …", "Add colleague …")}
              searchPlaceholder={t("Kollegen suchen…", "Search colleagues…")}
              noResultsLabel={t("Keine Treffer", "No matches")}
              options={avoid.options.filter((option) => !avoid.selected.includes(option.id)).map((option) => ({ value: String(option.id), label: option.name }))}
            />
          </section>
        )}
      </WishEditor>

      <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-border bg-[var(--card)] p-3 shadow-lg">
        <div role="status" className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm text-foreground">
          {message ? (message.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />) : null}
          {message?.text || check?.error || (dirty ? t("Du hast ungespeicherte Änderungen.", "You have unsaved changes.") : t("Alle Änderungen sind gespeichert.", "All changes are saved."))}
        </div>
        <Button variant="outline" onClick={() => change(saved)} disabled={!dirty || saving}><RotateCcw />{t("Verwerfen", "Discard")}</Button>
        <Button onClick={() => void save()} disabled={!dirty || saving}><Save />{saving ? t("Wird gespeichert…", "Saving…") : t("Wünsche speichern", "Save preferences")}</Button>
      </div>
    </div>
  );
}
