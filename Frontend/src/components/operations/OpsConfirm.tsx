import { useCallback, useState, type ReactNode } from "react";
import { OpsButton, OpsDialog } from "./OpsKit";

/* Asks before something gets lost: same look as the rest of the app instead of the grey window of the browser.
   if (!(await ask({ title, text, yes }))) return;   and {question} somewhere in the page. */
export interface Question {
  title: string;
  /** What happens then, in one or two sentences. */
  text: string;
  /** The button says what it does, never only "OK". */
  yes: string;
  no?: string;
  danger?: boolean;
}

export function useQuestion(isGerman: boolean): { ask: (question: Question) => Promise<boolean>; question: ReactNode } {
  const [open, setOpen] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const ask = useCallback((next: Question) => new Promise<boolean>((resolve) => {
    setOpen({ ...next, answer: (yes) => { setOpen(null); resolve(yes); } });
  }), []);
  if (!open) return { ask, question: null };
  const no = open.no || (isGerman ? "Abbrechen" : "Cancel");
  return {
    ask,
    question: (
      // Escape closes the question only, not a window underneath it.
      <div style={{ display: "contents" }} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); open.answer(false); } }}>
        <OpsDialog title={open.title} closeLabel={no} onClose={() => open.answer(false)}
          footer={<><OpsButton kind="plain" data-autofocus="" onClick={() => open.answer(false)}>{no}</OpsButton><OpsButton className={open.danger ? "is-solid-danger" : ""} onClick={() => open.answer(true)}>{open.yes}</OpsButton></>}>
          <p className="ops-question">{open.text}</p>
        </OpsDialog>
      </div>
    ),
  };
}
