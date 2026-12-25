import { ArrowRightLeft } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { BOOK_CATEGORY, say } from "../operations/opsModel";
import HandoverPage from "../handover/HandoverPage";
import { FromTo, momentWord } from "../handover/HandoverKit";
import { SHIFT_WORDS, TOPICS, dayKey, readingShift, splitForShift, type Handover } from "../handover/handoverModel";

export default function ShiftHandover() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const t = (de: string, en: string) => (isGerman ? de : en);
  return (
    <HandoverPage<Handover> kind="shift" address="/shift-handovers" isGerman={isGerman} icon={ArrowRightLeft}
      words={{
        title: t("Übergabe", "Handover"), text: t("Was muss die nächste Schicht wissen? Das Wichtigste steht oben.", "What does the next shift need to know? The most important comes first."),
        add: t("Übergabe schreiben", "Write a handover"), empty: t("Nichts offen", "Nothing open"),
        emptyText: t("Gibt es etwas, das die nächste Schicht wissen muss? Dann schreib es hier auf.", "Is there something the next shift should know? Write it down here."),
        all: t("Alle Themen", "All topics"), choice: t("Thema", "Topic"),
      }}
      choices={TOPICS.map((id) => ({ id, label: say(isGerman, BOOK_CATEGORY[id]) }))} choiceOf={(entry) => entry.category} dateOf={(entry) => entry.handoverAt}
      titleOf={(entry) => [say(isGerman, BOOK_CATEGORY[entry.category]), entry.ticketNumber, entry.customerName].filter(Boolean).join(" · ")}
      leadOf={(entry) => <FromTo direction={entry.direction} isGerman={isGerman} />} timeOf={(entry) => momentWord(entry.handoverAt, isGerman)}
      groups={(entries, view) => {
        if (view === "open") {
          const now = new Date();
          const shift = readingShift(now);
          const { mine, rest } = splitForShift(entries, now);
          return [
            { id: "now", shift, title: t(`Neu für die ${SHIFT_WORDS[shift].full.de}`, `New for the ${SHIFT_WORDS[shift].full.en}`), none: t("Für diese Schicht gibt es nichts Neues.", "There is nothing new for this shift."), entries: mine },
            ...(rest.length ? [{ id: "rest", title: t("Außerdem noch offen", "Also still open"), entries: rest }] : []),
          ];
        }
        const days = new Map<string, Handover[]>();
        for (const entry of entries) days.set(dayKey(entry.handoverAt), [...(days.get(dayKey(entry.handoverAt)) || []), entry]);
        return [...days].map(([day, list]) => ({ id: day || "none", entries: list, title: day ? new Date(`${day}T12:00:00`).toLocaleDateString(isGerman ? "de-DE" : "en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : t("Ohne Datum", "No date") }));
      }} />
  );
}
