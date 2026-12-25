/* Where does this draft stand on its way to the valid shift plan? The same four steps on both planning pages. */
import { Check } from "lucide-react";

const STEPS: Array<{ id: string; de: string; en: string }> = [
  { id: "draft", de: "Entwurf", en: "Draft" },
  { id: "in_review", de: "In Prüfung", en: "In review" },
  { id: "approved", de: "Freigegeben", en: "Approved" },
  { id: "activated", de: "Gültiger Plan", en: "Valid plan" },
];

export function DraftProgress({ status, isGerman }: { status: string; isGerman: boolean }) {
  const now = STEPS.findIndex((step) => step.id === status);
  if (now < 0) return null;
  return (
    <ol className="draft-progress" aria-label={isGerman ? "Stand des Entwurfs" : "Status of the draft"}>
      {STEPS.map((step, index) => (
        <li key={step.id} data-state={index < now || status === "activated" ? "done" : index === now ? "now" : "next"} aria-current={index === now ? "step" : undefined}>
          <i aria-hidden="true">{index < now || status === "activated" ? <Check /> : null}</i><span>{isGerman ? step.de : step.en}</span>
        </li>
      ))}
    </ol>
  );
}
