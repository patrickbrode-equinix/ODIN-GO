import { useEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { useHelpMode } from "../../utils/helpMode";

/**
 * Small "?" button next to a field or a button. Click opens a short explanation,
 * click outside or Escape closes it. Only visible while the help mode of the header is on,
 * so the pages stay calm for everybody who already knows them.
 */
export function FieldHelp(props: { text: string; label?: string }) {
  return useHelpMode() ? <HelpButton {...props} /> : null;
}

function HelpButton({ text, label = "Hilfe anzeigen" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"is-center" | "is-left" | "is-right">("is-center");
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="field-help">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        title={label}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          // Near the edge of the window the text opens to the inside.
          const x = event.currentTarget.getBoundingClientRect().left;
          setSide(x < 160 ? "is-left" : x > window.innerWidth - 170 ? "is-right" : "is-center");
          setOpen((value) => !value);
        }}
      >
        <HelpCircle aria-hidden="true" />
      </button>
      {open && <span role="tooltip" className={side}>{text}</span>}
    </span>
  );
}
