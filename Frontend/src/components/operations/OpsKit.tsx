import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X, type LucideIcon } from "lucide-react";
import type { Tone } from "./opsModel";

/* ------------------------------------------------------------------ */
/* Building blocks of the Operations pages. One look, one behaviour:   */
/* every page starts with a sentence, every field has a readable label */
/* and every form has exactly one main button.                         */
/* ------------------------------------------------------------------ */

/** Page start: what is this page for, and what can I do here? */
export function OpsIntro({ title, text, action, icon: Icon, area = "ops" }: {
  title: string; text: string; action?: ReactNode; icon?: LucideIcon; area?: "plan" | "ops" | "admin";
}) {
  return (
    <header className="ops-intro" data-area={area}>
      <div className="ops-intro-lead">
        {Icon ? <span className="ops-intro-icon"><Icon aria-hidden="true" /></span> : null}
        <div>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
      </div>
      {action ? <div className="ops-intro-action">{action}</div> : null}
    </header>
  );
}

export function OpsButton({ kind = "primary", icon: Icon, children, busy, className = "", ...props }: {
  kind?: "primary" | "plain" | "quiet" | "danger"; icon?: LucideIcon; busy?: boolean; children: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className={`ops-btn is-${kind} ${className}`}>
      {busy ? <span className="ops-spin" aria-hidden="true" /> : Icon ? <Icon aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function OpsPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`ops-pill tone-${tone}`}><i aria-hidden="true" />{children}</span>;
}

/** Filter or view switch with large targets. */
export function OpsSwitch<T extends string>({ value, options, onChange, label }: {
  value: T; options: Array<{ id: T; label: string; count?: number }>; onChange: (next: T) => void; label: string;
}) {
  return (
    <div className="ops-switch" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.label}{option.count !== undefined ? <b>{option.count}</b> : null}
        </button>
      ))}
    </div>
  );
}

export function OpsField({ label, hint, optional, children, wide }: { label: string; hint?: string; optional?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`ops-field ${wide ? "is-wide" : ""}`}>
      <span className="ops-field-label">{label}{optional ? <small>{optional}</small> : null}</span>
      {children}
      {hint ? <span className="ops-field-hint">{hint}</span> : null}
    </label>
  );
}

/** Rare settings stay out of sight until somebody needs them. */
export function OpsMore({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="ops-more">
      <summary><ChevronDown aria-hidden="true" />{label}</summary>
      <div>{children}</div>
    </details>
  );
}

export function OpsChoice({ selected, onSelect, title, text, icon: Icon }: { selected: boolean; onSelect: () => void; title: string; text?: string; icon?: LucideIcon }) {
  return (
    <button type="button" className="ops-choice" aria-pressed={selected} onClick={onSelect}>
      {Icon ? <Icon aria-hidden="true" /> : null}
      <span><b>{title}</b>{text ? <small>{text}</small> : null}</span>
      <i aria-hidden="true" />
    </button>
  );
}

export function OpsToggle({ checked, onChange, title, text }: { checked: boolean; onChange: (next: boolean) => void; title: string; text?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="ops-toggle" onClick={() => onChange(!checked)}>
      <span><b>{title}</b>{text ? <small>{text}</small> : null}</span>
      <i aria-hidden="true" />
    </button>
  );
}

export function OpsEmpty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="ops-empty">
      <span><Icon aria-hidden="true" /></span>
      <b>{title}</b>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}

/** Placeholder with the final height, so nothing jumps when the data arrives. */
export function OpsSkeleton({ rows = 3, tall = false }: { rows?: number; tall?: boolean }) {
  return <div className={`ops-skeleton ${tall ? "is-tall" : ""}`} aria-busy="true">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>;
}

export function OpsNotice({ tone, children, onRetry, retryLabel }: { tone: "good" | "critical" | "info" | "warning"; children: ReactNode; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className={`ops-notice tone-${tone}`} role={tone === "critical" ? "alert" : "status"}>
      <span>{children}</span>
      {onRetry ? <button type="button" onClick={onRetry}>{retryLabel}</button> : null}
    </div>
  );
}

/** Dialog above everything; Escape closes, focus moves in and comes back. */
export function OpsDialog({ title, text, onClose, children, footer, wide, closeLabel }: {
  title: string; text?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; closeLabel: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const target = ["[data-autofocus]", ".ops-dialog-body :is(input, textarea)", ".ops-dialog-body :is(select, button)"]
      .map((selector) => box.current?.querySelector<HTMLElement>(selector)).find(Boolean);
    (target || box.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); close.current(); return; }
      if (event.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>("button, input, select, textarea, summary, a[href]")].filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, []);
  return createPortal(
    <div className="ops-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className={`ops-dialog ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header>
          <div><h2 id={id}>{title}</h2>{text ? <p>{text}</p> : null}</div>
          <button type="button" className="ops-icon-btn" onClick={onClose} aria-label={closeLabel} title={closeLabel}><X /></button>
        </header>
        <div className="ops-dialog-body">{children}</div>
        {footer ? <footer>{footer}</footer> : null}
      </div>
    </div>,
    document.getElementById("root") ?? document.body,
  );
}

/** Small trend line without axes. The last point carries the meaning, so it is marked. */
export function OpsSpark({ values, tone, label }: { values: number[]; tone: Tone; label: string }) {
  if (values.length < 2) return <div className="ops-spark is-empty" aria-hidden="true" />;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((value, i) => [2 + (i / (values.length - 1)) * 116, 32 - ((value - min) / span) * 26] as const);
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const [x, y] = points[points.length - 1];
  return (
    <svg className={`ops-spark tone-${tone}`} viewBox="0 0 124 38" preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="area" d={`${line}L${x} 38L2 38Z`} />
      <path className="line" d={line} vectorEffect="non-scaling-stroke" />
      <path className="dot" d={`M${x} ${y}h.01`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
