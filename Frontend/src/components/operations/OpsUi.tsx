import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export { FieldHelp } from "../ui/FieldHelp";

/* ———————————————————————————————————————————— */
/* Shared visual primitives for the Operations    */
/* screens. Purely presentational: no data, no   */
/* behaviour. Styling follows the Statistik tab   */
/* (glass cards, rounded-2xl, tabular numbers).   */
/* ———————————————————————————————————————————— */

/** Primary call to action (create / save). */
export const OPS_BTN_PRIMARY =
  "inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-900/30 ring-1 ring-white/10 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";

/** Positive confirmation (save / publish). */
export const OPS_BTN_SUCCESS =
  "inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-900/30 ring-1 ring-white/10 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";

/** Secondary action (cancel, copy, draft). */
export const OPS_BTN_SECONDARY =
  "inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:border-white/20 hover:bg-white/[0.08] hover:text-foreground active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";

/** Icon-only destructive action. */
export const OPS_BTN_ICON_DANGER =
  "grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-muted-foreground transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50";

export const OPS_INPUT =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

export const OPS_SELECT =
  "rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-foreground transition focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

/** Segmented tab / filter pill. */
export function opsTabClass(active: boolean): string {
  return `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
    active
      ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/30"
      : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
  }`;
}

/** Container for a group of segmented tabs. */
export const OPS_SEGMENT_GROUP =
  "flex flex-wrap gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1 backdrop-blur-sm";

/** Hover treatment for list rows. */
export const OPS_ROW =
  "group relative flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.035]";

/** Small status chip with coloured dot. */
export function OpsChip({ tone, children, className = "" }: { tone: "good" | "warning" | "critical" | "info" | "neutral"; children: ReactNode; className?: string }) {
  const toneClass = {
    good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    warning: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    critical: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    info: "border-blue-500/30 bg-blue-500/10 text-blue-300",
    neutral: "border-white/10 bg-white/[0.04] text-muted-foreground",
  }[tone];
  const dot = {
    good: "bg-emerald-400",
    warning: "bg-amber-400",
    critical: "bg-rose-400",
    info: "bg-blue-400",
    neutral: "bg-slate-400",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${toneClass} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Empty state with icon and one sentence. */
export function OpsEmptyState({ icon: Icon, message }: { icon: LucideIcon; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

/** Section label used above lists and groups. */
export const OPS_SECTION_LABEL = "mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";

/** Glass card surface used for lists and forms. Plain div on purpose: EnterpriseCard sets its
 * background/border inline, which would override these classes. */
export const OPS_CARD =
  "flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-white/[0.015] shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)]";
