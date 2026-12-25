import { ClipboardList } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { say } from "../operations/opsModel";
import HandoverPage from "../handover/HandoverPage";
import { momentWord } from "../handover/HandoverKit";
import { TEAMS, TEAM_WORDS, type TeamHandover } from "../handover/handoverModel";

export default function TeamHandovers() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const t = (de: string, en: string) => (isGerman ? de : en);
  return (
    <HandoverPage<TeamHandover> kind="team" address="/team-handovers" isGerman={isGerman} icon={ClipboardList}
      words={{
        title: t("Andere Teams", "Other teams"), text: t("Welche Tickets haben wir an ein anderes Team abgegeben, und wie ist der Stand?", "Which tickets did we hand to another team, and where do they stand?"),
        add: t("Ticket abgeben", "Hand over a ticket"), empty: t("Kein offenes Ticket liegt bei einem anderen Team", "No open ticket is with another team"),
        emptyText: t("Gibst du ein Ticket ab? Trag es hier ein, damit alle den Stand kennen.", "Handing a ticket over? Enter it here so everybody knows where it stands."),
        all: t("Alle Teams", "All teams"), choice: t("Zuständiges Team", "Responsible team"),
      }}
      choices={TEAMS.map((id) => ({ id, label: say(isGerman, TEAM_WORDS[id]) }))} choiceOf={(entry) => entry.team} dateOf={(entry) => entry.createdAt}
      titleOf={(entry) => [entry.ticketNumber, entry.customerName].filter(Boolean).join(" · ")}
      timeOf={(entry) => `${t("Abgegeben", "Handed over")} ${momentWord(entry.createdAt, isGerman)}`}
      groups={(entries, view) => TEAMS.map((id) => ({ id, title: say(isGerman, view === "open" ? TEAM_WORDS[id].at : TEAM_WORDS[id]), entries: entries.filter((entry) => entry.team === id) })).filter((group) => group.entries.length > 0)} />
  );
}
