/* ================================================ */
/* Wishes of one employee in the user management     */
/* Same form, same checks and same storage as the    */
/* wish page of the employees. Every change is        */
/* written to the change log by the server.          */
/* ================================================ */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, Save, Trash2 } from "lucide-react";
import { api } from "../../api/api";
import { Button } from "../ui/button";
import { WishEditor } from "../wishes/WishEditor";
import { useWishCheck } from "../wishes/useWishCheck";
import { DEFAULT_RULES, EMPTY_WISHES, buildShiftOptions, readWishes, toPayload, type ShiftOption, type WishValues } from "../wishes/wishModel";

interface Props {
  userId: number;
  userName: string;
  colleagueOptions: Array<{ id: number; name: string }>;
  isGerman: boolean;
  readOnly?: boolean;
  onSaved: () => void;
}

export function UserPreferenceEditor({ userId, userName, colleagueOptions, isGerman, readOnly = false, onSaved }: Props) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [values, setValues] = useState<WishValues>(EMPTY_WISHES);
  const [saved, setSaved] = useState<WishValues>(EMPTY_WISHES);
  const [data, setData] = useState<any>(null);
  const [shiftOptions, setShiftOptions] = useState<ShiftOption[]>(() => buildShiftOptions([], isGerman));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = values !== saved;
  const check = useWishCheck(values, Boolean(data) && dirty, userId);

  const load = useCallback(async () => {
    try {
      const { data: result } = await api.get(`/admin/users/${userId}/preferences`);
      const stored = readWishes(result?.preferences);
      setValues(stored);
      setSaved(stored);
      setData(result);
    } catch (error: any) {
      setMessage({ ok: false, text: error?.response?.data?.message || (isGerman ? "Die Wünsche konnten nicht geladen werden." : "The wishes could not be loaded.") });
    }
  }, [userId, isGerman]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api.get("/shift-config/definitions").then(({ data: result }) => setShiftOptions(buildShiftOptions(result?.definitions || [], isGerman))).catch(() => undefined);
  }, [isGerman]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await load();
      setMessage({ ok: true, text: success });
      onSaved();
    } catch (error: any) {
      setMessage({ ok: false, text: error?.response?.data?.message || t("Speichern fehlgeschlagen.", "Saving failed.") });
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(() => api.put(`/admin/users/${userId}/preferences`, toPayload(values)), t("Wünsche gespeichert. Die Änderung steht im Änderungsprotokoll.", "Wishes saved. The change is in the change log."));
  const remove = () => {
    if (!window.confirm(t(`Alle Schichtwünsche von ${userName} löschen? Anmerkungen bleiben erhalten.`, `Delete all shift wishes of ${userName}? Notes are kept.`))) return;
    void run(() => api.delete(`/admin/users/${userId}/preferences`), t("Alle Wünsche gelöscht.", "All wishes deleted."));
  };

  return (
    // The table cell does not wrap its text; the form needs normal line breaks.
    <div className="mt-4 min-w-0 space-y-3 whitespace-normal rounded-xl border border-border bg-secondary/40 p-3 sm:p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{readOnly ? t("Alle Wünsche ansehen", "View all wishes") : t("Wünsche bearbeiten", "Edit wishes")}: {userName}</h3>
        <p className="text-[13px] text-muted-foreground">{t("Dieselben Angaben und Prüfungen wie auf der persönlichen Wunschseite.", "The same fields and checks as on the personal wish page.")}</p>
      </div>
      {data ? (
        <WishEditor
          admin
          readOnly={readOnly}
          value={values}
          onChange={(next) => { setValues(next); setMessage(null); }}
          rules={{ ...DEFAULT_RULES, ...(data.rules || {}) }}
          specialRule={data.specialRule || null}
          shiftOptions={shiftOptions}
          colleagueOptions={colleagueOptions}
          blockedDaysEnabled={data.blockedDaysEnabled !== false}
          colleaguesEnabled={data.preferredColleaguesEnabled === true}
          conflicts={dirty && check ? check.conflicts : data.conflicts || []}
          progress={dirty ? [] : data.quotaProgress || []}
          isGerman={isGerman}
        />
      ) : !message ? <p className="text-sm text-muted-foreground">{t("Wünsche werden geladen…", "Loading wishes…")}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <div role="status" className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm text-foreground">
          {message ? (message.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />) : null}
          {message?.text || check?.error || (dirty ? t("Ungespeicherte Änderungen", "Unsaved changes") : "")}
        </div>
        {!readOnly && data ? (
          <>
            <Button variant="outline" size="sm" onClick={remove} disabled={busy || !data.preferences}><Trash2 />{t("Alle Wünsche löschen", "Delete all wishes")}</Button>
            <Button variant="outline" size="sm" onClick={() => setValues(saved)} disabled={busy || !dirty}><RotateCcw />{t("Verwerfen", "Discard")}</Button>
            <Button size="sm" onClick={() => void save()} disabled={busy || !dirty}><Save />{busy ? t("Speichert…", "Saving…") : t("Wünsche speichern", "Save wishes")}</Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export default UserPreferenceEditor;
