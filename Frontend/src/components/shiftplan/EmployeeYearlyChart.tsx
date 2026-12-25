
import { useEffect, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { fetchShiftHours, type ShiftHoursEmployee } from "../../api/shiftHours";
import type { EmployeeMonthlyStats } from "./shiftplan.hours";

interface StatsProps {
    employeeName: string;
    year: number;
    stats?: ShiftHoursEmployee | null;
    loading?: boolean;
    monthStats?: EmployeeMonthlyStats | null;
    monthLabel?: string;
}

export function EmployeeYearlyStats({ employeeName, year, stats, loading = false, monthStats = null, monthLabel }: StatsProps) {
    const { language } = useLanguage();
    const isGerman = language === "de";
    const [resolvedStats, setResolvedStats] = useState<ShiftHoursEmployee | null>(stats ?? null);
    const [fetching, setFetching] = useState(false);

    useEffect(() => {
        if (typeof stats !== "undefined") {
            setResolvedStats(stats);
            return;
        }

        let cancelled = false;
        setFetching(true);
        fetchShiftHours(year)
            .then((response) => {
                if (cancelled) return;
                const match = (response.employees || []).find((entry) => String(entry.employee_name || "").trim() === employeeName) || null;
                setResolvedStats(match);
            })
            .catch((error) => {
                if (cancelled) return;
                console.error(error);
                setResolvedStats(null);
            })
            .finally(() => {
                if (!cancelled) setFetching(false);
            });

        return () => {
            cancelled = true;
        };
    }, [employeeName, stats, year]);

    if (loading || fetching) {
        return <div className="person-hours"><p>{isGerman ? "Stunden werden geladen …" : "Loading hours …"}</p></div>;
    }

    const hours = (value: number, sign = false) => `${sign && value > 0 ? "+" : ""}${value.toLocaleString(isGerman ? "de-DE" : "en-GB", { maximumFractionDigits: 1 })} ${isGerman ? "Std." : "h"}`;
    const plain = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
    const completion = Math.max(0, Math.min(100, Number(resolvedStats?.completion_rate || 0)));
    const difference = Number(resolvedStats?.annual_diff_hours || 0);
    const counts = monthStats ? [
        { key: "early", label: isGerman ? "Früh" : "Early", value: monthStats.earlyCount },
        { key: "late", label: isGerman ? "Spät" : "Late", value: monthStats.lateCount },
        { key: "night", label: isGerman ? "Nacht" : "Night", value: monthStats.nightCount },
        { key: "", label: isGerman ? "am Wochenende" : "at the weekend", value: monthStats.weekendCount },
        { key: "", label: isGerman ? "an Feiertagen" : "on holidays", value: monthStats.holidayCount },
    ] : [];

    return (
        <div className="person-hours">
            <h3>{employeeName}</h3>
            {monthStats ? (
                <section>
                    <h4>{monthLabel || String(year)}</h4>
                    <dl>
                        <div><dt>{isGerman ? "Geplant" : "Planned"}</dt><dd>{hours(monthStats.ist)}</dd></div>
                        <div><dt>{isGerman ? "Soll" : "Target"}</dt><dd>{hours(monthStats.soll)}</dd></div>
                        <div><dt>{isGerman ? "Unterschied" : "Difference"}</dt><dd>{hours(monthStats.diff, true)}</dd></div>
                    </dl>
                    <ul>{counts.map((entry) => <li key={entry.label}>{entry.key ? <i className={`sh-${entry.key}`} aria-hidden="true" /> : null}<b>{entry.value}</b> {entry.label}</li>)}</ul>
                </section>
            ) : null}
            <section>
                <h4>{isGerman ? `Ganzes Jahr ${year}` : `Whole year ${year}`}</h4>
                {resolvedStats ? (
                    <>
                        <div className="person-hours-bar" role="img" aria-label={`${Math.round(completion)} %`}><span style={{ width: `${completion}%` }} /></div>
                        <p>{isGerman
                            ? `${plain(resolvedStats.actual_hours)} von ${plain(resolvedStats.annual_target_hours)} Stunden sind bisher geplant (${Math.round(completion)} %). ${difference >= 0 ? `Das sind ${plain(difference)} Stunden mehr als nötig.` : `Es fehlen noch ${plain(-difference)} Stunden.`}`
                            : `${hours(resolvedStats.actual_hours)} of ${hours(resolvedStats.annual_target_hours)} are planned so far (${Math.round(completion)} %). ${difference >= 0 ? `That is ${hours(difference)} more than needed.` : `${hours(-difference)} are still missing.`}`}</p>
                    </>
                ) : <p>{isGerman ? "Für dieses Jahr gibt es noch keine Sollstunden." : "There are no target hours for this year yet."}</p>}
            </section>
        </div>
    );
}
