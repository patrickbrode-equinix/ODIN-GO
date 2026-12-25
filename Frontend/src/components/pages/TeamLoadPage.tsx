import { HeartPulse } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { OpsButton, OpsIntro } from "../operations/OpsKit";
import { useOpsNavigate } from "../operations/useOpsData";
import WellbeingStatistics from "./WellbeingStatistics";

/** How evenly nights, weekends and long working stretches are spread. */
export default function TeamLoadPage() {
  const de = useLanguage().language === "de";
  const go = useOpsNavigate();
  return (
    <div className="ops-page">
      <OpsIntro icon={HeartPulse} area="admin" title={de ? "Team-Belastung" : "Team workload"} text={de ? "Wer hat besonders viele Nächte, Wochenenden oder lange Arbeitsphasen?" : "Who has an unusual number of nights, weekends or long working stretches?"}
        action={<OpsButton onClick={() => go("shiftplan")}>{de ? "Dienstplan öffnen" : "Open shift plan"}</OpsButton>} />
      <section className="ops-card ops-card-pad ops-stack">
        <h2 className="ops-h2">{de ? "Was bedeuten die Punkte?" : "What do the points mean?"}</h2>
        <p style={{ margin: 0 }}>{de
          ? "0 Punkte heißt: alles im Rahmen. Punkte gibt es erst über den Grenzwerten, die weiter unten stehen: 10 für jede weitere Nacht, 5 für jeden weiteren Wochenendtag und 5 für jeden weiteren Arbeitstag am Stück. Gerechnet wird je Monat, bei Quartal und Jahr wird zusammengezählt."
          : "0 points means: everything is within range. Points only arise above the limits listed below: 10 for every further night, 5 for every further weekend day and 5 for every further working day in a row. Each month is counted on its own, quarter and year add them up."}</p>
        <h2 className="ops-h2">{de ? "Was kannst du tun?" : "What can you do?"}</h2>
        <p style={{ margin: 0 }}>{de
          ? "Sieh dir die Personen ganz oben an. Tausche im Dienstplan oder im nächsten Entwurf eine Nacht oder ein Wochenende mit jemandem ohne Punkte, oder plane nach einer langen Arbeitsphase einen freien Tag ein. Die Punkte bewerten nur den Plan, nicht die Leistung."
          : "Look at the people at the top. In the shift plan or the next draft, swap a night or a weekend with somebody without points, or plan a free day after a long working stretch. The points rate the plan, not the performance."}</p>
      </section>
      <WellbeingStatistics embedded />
    </div>
  );
}
