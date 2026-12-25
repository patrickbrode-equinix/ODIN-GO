/* ================================================ */
/* Small building blocks of the wish editor         */
/* ================================================ */

import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { choiceOf, withChoice, WEEKDAY_ORDER, dayName, type ShiftChoice, type ShiftOption, type ShiftWish, type WishConflict } from "./wishModel";

export function WishSection({ number, title, description, active, isGerman, children }: {
  number: number; title: string; description: string; active: boolean; isGerman: boolean; children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-sm font-semibold text-foreground">{number}</span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-7 text-foreground">{title}</h2>
            <p className="text-sm leading-6 text-muted-foreground">{description}</p>
          </div>
        </div>
        <ActiveBadge active={active} isGerman={isGerman} />
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

export function ActiveBadge({ active, isGerman }: { active: boolean; isGerman: boolean }) {
  return (
    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${active ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-border bg-secondary text-muted-foreground"}`}>
      {active ? (isGerman ? "aktiv" : "active") : (isGerman ? "keine Angabe" : "not set")}
    </span>
  );
}

export function Group({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {hint ? <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{hint}</p> : null}
      <div className="mt-2">{children}</div>
    </div>
  );
}

const TONES = {
  neutral: "border-primary bg-primary/10 text-foreground",
  good: "border-emerald-500/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
  bad: "border-red-500/60 bg-red-500/15 text-red-800 dark:text-red-200",
} as const;
export type Tone = keyof typeof TONES;

export function ChoiceButton({ selected, onClick, children, tone = "neutral", label, disabled }: {
  selected: boolean; onClick: () => void; children: ReactNode; tone?: Tone; label?: string; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 ${selected ? TONES[tone] : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

/** Three-way choice per shift: preferred, neutral or excluded. */
export function ShiftChoices<T extends ShiftWish>({ wish, options, onChange, isGerman, context }: {
  wish: T; options: ShiftOption[]; onChange: (next: T) => void; isGerman: boolean; context: string;
}) {
  const choices: Array<[ShiftChoice, string, Tone]> = isGerman
    ? [["preferred", "Bevorzugt", "good"], ["neutral", "Neutral", "neutral"], ["unwanted", "Nicht", "bad"]]
    : [["preferred", "Preferred", "good"], ["neutral", "Neutral", "neutral"], ["unwanted", "Not", "bad"]];
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-2">
      {options.map((option) => (
        <div key={option.code} role="group" aria-label={`${context}: ${option.code}`} className="min-w-0 rounded-lg border border-border bg-background/60 p-3">
          <div className="mb-2 text-sm text-foreground"><strong className="font-semibold">{option.code}</strong>{option.name !== option.code ? ` – ${option.name}` : ""}</div>
          <div className="grid grid-cols-3 gap-1.5 [&>button]:px-1">
            {choices.map(([choice, label, tone]) => (
              <ChoiceButton key={choice} tone={tone} label={`${option.code} ${label}`} selected={choiceOf(wish, option.code) === choice} onClick={() => onChange(withChoice(wish, option.code, choice))}>{label}</ChoiceButton>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function WeekdayChoices({ days, onChange, isGerman }: { days: number[]; onChange: (days: number[]) => void; isGerman: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {WEEKDAY_ORDER.map((day) => (
        <ChoiceButton key={day} tone="bad" selected={days.includes(day)} onClick={() => onChange(days.includes(day) ? days.filter((entry) => entry !== day) : [...days, day])}>{dayName(day, isGerman)}</ChoiceButton>
      ))}
    </div>
  );
}

export function Notes({ entries }: { entries: WishConflict[] }) {
  if (entries.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {entries.map((entry, index) => (
        <li key={index} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm leading-5 text-foreground ${entry.level === "conflict" ? "border-amber-500/50 bg-amber-500/10" : "border-border bg-secondary/60"}`}>
          {entry.level === "conflict" ? <AlertTriangle aria-label="Konflikt" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" /> : <Info aria-label="Hinweis" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 break-words">{entry.message}</span>
        </li>
      ))}
    </ul>
  );
}
