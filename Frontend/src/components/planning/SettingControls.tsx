import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

/* Shared inputs of the planning settings. Every setting shows its meaning next to the input. */

export const FIELD = "rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-60";

export function Panel({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {description ? <p className="mt-0.5 text-sm leading-6 text-muted-foreground">{description}</p> : null}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function SettingRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-background/60 p-3">
      <div className="min-w-0 flex-1 basis-56">
        <div className="text-sm font-medium text-foreground">{label}</div>
        {hint ? <div className="text-[13px] leading-5 text-muted-foreground">{hint}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function NumberField({ value, onChange, min = 0, max, step = 1, label, placeholder, disabled }: {
  value: number | null; onChange: (value: number | null) => void; min?: number; max?: number; step?: number; label: string; placeholder?: string; disabled?: boolean;
}) {
  return (
    <input type="number" aria-label={label} min={min} max={max} step={step} value={value ?? ""} placeholder={placeholder} disabled={disabled}
      onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))} className={`${FIELD} w-24`} />
  );
}

export function BindingSelect({ value, onChange, label, isGerman, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; isGerman: boolean; disabled?: boolean }) {
  return (
    <select aria-label={`${label}: ${isGerman ? "Verbindlichkeit" : "binding"}`} value={value ? "yes" : "no"} disabled={disabled} onChange={(event) => onChange(event.target.value === "yes")} className={FIELD}>
      <option value="no">{isGerman ? "bevorzugt" : "preferred"}</option>
      <option value="yes">{isGerman ? "verbindlich" : "binding"}</option>
    </select>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background/60 p-3">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
      <span className="min-w-0"><span className="block text-sm font-medium text-foreground">{label}</span>{hint ? <span className="block text-[13px] leading-5 text-muted-foreground">{hint}</span> : null}</span>
    </label>
  );
}

export interface StatusMessage { ok: boolean; text: string }
export function StatusLine({ message, fallback = "" }: { message: StatusMessage | null; fallback?: string }) {
  return (
    <div role="status" className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm text-foreground">
      {message ? (message.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />) : null}
      <span className="min-w-0 break-words">{message?.text || fallback}</span>
    </div>
  );
}

export const errorText = (error: any, fallback: string): string => error?.response?.data?.error || error?.response?.data?.message || fallback;
