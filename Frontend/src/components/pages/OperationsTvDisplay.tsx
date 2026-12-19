import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { createDisplayClient, type DisplayDataResponse, type DisplayProfileConfig, type DisplayIdentity } from "../../api/operationsDisplayClient";

/* ———————————————————————————————— */
/* ODIN OPERATIONS – TV MONITOR                      */
/* Standalone, always-on page. No nav, no scrollbars, */
/* no user input required. Token-authenticated only   */
/* (never an admin/employee login). Polls its own     */
/* pre-filtered, pre-paginated data endpoint and never */
/* reloads visibly — content simply refreshes in place.*/
/* ———————————————————————————————— */

type SlideCategory =
  | "shift_overview" | "operational_performance" | "workforce_performance"
  | "shift_handover" | "escalations" | "continuous_improvement" | "weekly_actions";

interface VirtualSlide {
  category: SlideCategory;
  durationSeconds: number;
  pageIndex: number;
  pageCount: number;
  isEmpty: boolean;
}

const RECONNECT_BACKOFF_STEPS_MS = [2000, 5000, 10000, 20000, 30000, 60000];

export default function OperationsTvDisplay() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";

  const [display, setDisplay] = useState<DisplayIdentity | null>(null);
  const [profile, setProfile] = useState<DisplayProfileConfig | null>(null);
  const [data, setData] = useState<DisplayDataResponse | null>(null);
  const [lastDataAt, setLastDataAt] = useState<Date | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const failureCountRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const client = useMemo(() => (token ? createDisplayClient(token) : null), [token]);

  // Local clock, always running regardless of data connectivity.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadConfig = useCallback(async () => {
    if (!client) return;
    try {
      const res = await client.getConfig();
      setDisplay(res.display);
      setProfile(res.profile);
      setConnectionError(null);
    } catch (err: any) {
      setConnectionError(err?.response?.status === 401 ? "ACCESS_REVOKED" : "CONFIG_FAILED");
    }
  }, [client]);

  const loadData = useCallback(async () => {
    if (!client) return;
    try {
      const res = await client.getData();
      setData(res);
      setLastDataAt(new Date());
      setConnectionError(null);
      failureCountRef.current = 0;
    } catch (err: any) {
      if (err?.response?.status === 401) {
        setConnectionError("ACCESS_REVOKED");
        return;
      }
      // Never crash into a blank screen: keep the last good data visible, marked stale,
      // and back off the retry interval instead of hammering the server.
      setConnectionError("DATA_FETCH_FAILED");
      const step = Math.min(failureCountRef.current, RECONNECT_BACKOFF_STEPS_MS.length - 1);
      failureCountRef.current += 1;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => { void loadData(); }, RECONNECT_BACKOFF_STEPS_MS[step]);
    }
  }, [client]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!profile) return;
    void loadData();
    const intervalMs = Math.max(10, profile.refreshIntervalSeconds || 60) * 1000;
    const id = setInterval(() => { void loadData(); }, intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.refreshIntervalSeconds, loadData]);

  useEffect(() => () => { if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current); }, []);

  if (!token) return <TvMessageScreen title="Kein Zugriffstoken" subtitle="Dieser Link enthält kein gültiges Display-Token." />;
  if (connectionError === "ACCESS_REVOKED") return <TvMessageScreen title="Zugriff widerrufen" subtitle="Dieses Display wurde deaktiviert. Bitte beim Administrator ein neues Zugriffs-Token anfordern." />;
  if (!display || !profile) return <TvMessageScreen title="Verbinde…" subtitle="ODIN Operations TV Display" spinner />;

  const staleThresholdMs = Math.max(30, (profile.refreshIntervalSeconds || 60) * 3) * 1000;
  const isStale = !lastDataAt || now.getTime() - lastDataAt.getTime() > staleThresholdMs;

  return (
    <SlideRotationStage
      profile={profile}
      data={data}
      display={display}
      now={now}
      lastDataAt={lastDataAt}
      isStale={isStale}
    />
  );
}

/* ———————————————————————————————— */
/* SLIDE ROTATION ENGINE + MEETING MODE               */
/* ———————————————————————————————— */

function buildVirtualSlides(profile: DisplayProfileConfig, data: DisplayDataResponse | null): VirtualSlide[] {
  const sorted = [...profile.slideConfig].filter((s) => s.enabled).sort((a, b) => a.order - b.order);
  const slides: VirtualSlide[] = [];
  for (const slide of sorted) {
    const category = slide.category as SlideCategory;
    const pages = pagesForCategory(category, data);
    if (pages.length === 0) {
      if (profile.emptySlideBehavior === "show_message") {
        slides.push({ category, durationSeconds: slide.durationSeconds, pageIndex: 0, pageCount: 1, isEmpty: true });
      }
      continue; // 'skip': the category contributes no slide at all
    }
    pages.forEach((_, pageIndex) => {
      slides.push({ category, durationSeconds: slide.durationSeconds, pageIndex, pageCount: pages.length, isEmpty: false });
    });
  }
  return slides;
}

function pagesForCategory(category: SlideCategory, data: DisplayDataResponse | null): unknown[][] {
  if (!data) return [];
  switch (category) {
    case "shift_overview": return data.shiftOverview.pages;
    case "operational_performance": return data.kpis.operational.length ? [data.kpis.operational] : [];
    case "workforce_performance": return data.kpis.workforce.length ? [data.kpis.workforce] : [];
    case "shift_handover": return data.handovers.pages;
    case "escalations": return data.escalations.pages;
    case "continuous_improvement": return data.ideas.pages;
    case "weekly_actions": return data.weeklyActions.pages;
    default: return [];
  }
}

function SlideRotationStage({ profile, data, display, now, lastDataAt, isStale }: {
  profile: DisplayProfileConfig; data: DisplayDataResponse | null; display: DisplayIdentity;
  now: Date; lastDataAt: Date | null; isStale: boolean;
}) {
  const slides = useMemo(() => buildVirtualSlides(profile, data), [profile, data]);
  const [index, setIndex] = useState(0);
  const [meetingMode, setMeetingMode] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The playlist can change size between data refreshes (e.g. an escalation resolved and its
  // extra page disappeared) — clamp instead of crashing on a now-invalid index.
  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [slides.length, index]);

  useEffect(() => {
    if (meetingMode || slides.length === 0) return;
    const current = slides[index];
    if (!current) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % slides.length), Math.max(3, current.durationSeconds) * 1000);
    return () => clearTimeout(timer);
  }, [index, slides, meetingMode]);

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      revealControls();
      if (e.key === " ") setMeetingMode((m) => !m);
      else if (e.key === "ArrowRight") { setMeetingMode(true); setIndex((i) => (slides.length ? (i + 1) % slides.length : 0)); }
      else if (e.key === "ArrowLeft") { setMeetingMode(true); setIndex((i) => (slides.length ? (i - 1 + slides.length) % slides.length : 0)); }
      else if (e.key === "Escape") setMeetingMode(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousemove", revealControls);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousemove", revealControls); };
  }, [revealControls, slides.length]);

  useEffect(() => () => { if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current); }, []);

  const showStatusBar = profile.showClock || profile.showLastUpdated;
  const current = slides[index] || null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05070d] text-white select-none" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
      <div className="flex h-full flex-col">
        <div className="flex-1 min-h-0 p-10">
          {slides.length === 0 ? (
            <TvEmptyState />
          ) : current ? (
            <SlideContent slide={current} profile={profile} data={data} />
          ) : null}
        </div>
        {showStatusBar && (
          <StatusBar display={display} now={now} lastDataAt={lastDataAt} isStale={isStale} profile={profile}
            slideCount={slides.length} currentIndex={index} meetingMode={meetingMode} />
        )}
      </div>
      {showControls && slides.length > 0 && (
        <MeetingModeControls
          meetingMode={meetingMode}
          onTogglePause={() => setMeetingMode((m) => !m)}
          onPrev={() => { setMeetingMode(true); setIndex((i) => (i - 1 + slides.length) % slides.length); }}
          onNext={() => { setMeetingMode(true); setIndex((i) => (i + 1) % slides.length); }}
          onResumeAuto={() => setMeetingMode(false)}
        />
      )}
    </div>
  );
}

function MeetingModeControls({ meetingMode, onTogglePause, onPrev, onNext, onResumeAuto }: {
  meetingMode: boolean; onTogglePause: () => void; onPrev: () => void; onNext: () => void; onResumeAuto: () => void;
}) {
  return (
    <div className="fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-black/70 px-5 py-3 backdrop-blur">
      <button type="button" onClick={onPrev} className="rounded-full border border-white/20 px-3 py-1.5 text-sm text-white/90 hover:bg-white/10">‹ Zurück</button>
      <button type="button" onClick={onTogglePause} className="rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold text-white hover:bg-white/10">
        {meetingMode ? "▶ Fortsetzen (manuell)" : "⏸ Pausieren"}
      </button>
      <button type="button" onClick={onNext} className="rounded-full border border-white/20 px-3 py-1.5 text-sm text-white/90 hover:bg-white/10">Weiter ›</button>
      {meetingMode && <button type="button" onClick={onResumeAuto} className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-300 hover:bg-emerald-500/30">Auto fortsetzen</button>}
    </div>
  );
}

function StatusBar({ display, now, lastDataAt, isStale, profile, slideCount, currentIndex, meetingMode }: {
  display: DisplayIdentity; now: Date; lastDataAt: Date | null; isStale: boolean; profile: DisplayProfileConfig;
  slideCount: number; currentIndex: number; meetingMode: boolean;
}) {
  return (
    <div className="flex items-center justify-between border-t border-white/10 bg-black/40 px-8 py-3 text-sm text-white/70">
      <div className="flex items-center gap-4">
        <span className="font-semibold text-white/90">{display.name}</span>
        {display.location && <span>{display.location}</span>}
        {meetingMode && <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-300">Meeting Mode</span>}
      </div>
      <div className="flex items-center gap-4">
        {slideCount > 0 && <span className="tabular-nums text-white/50">{currentIndex + 1} / {slideCount}</span>}
        {profile.showLastUpdated && (
          <span className={isStale ? "font-semibold text-amber-300" : "text-white/60"}>
            {isStale ? "Daten veraltet – letzte Aktualisierung " : "Aktualisiert "}
            {lastDataAt ? lastDataAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "–"}
          </span>
        )}
        {profile.showClock && <span className="tabular-nums font-semibold text-white">{now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
      </div>
    </div>
  );
}

/* ———————————————————————————————— */
/* SLIDE CONTENT PER CATEGORY                         */
/* ———————————————————————————————— */

const CATEGORY_TITLES: Record<SlideCategory, string> = {
  shift_overview: "Schichtübersicht",
  operational_performance: "Operative Performance",
  workforce_performance: "Workforce Performance",
  shift_handover: "Schichtübergabe",
  escalations: "Eskalationen",
  continuous_improvement: "Verbesserungsideen",
  weekly_actions: "Weekly Actions",
};

function SlideContent({ slide, profile, data }: { slide: VirtualSlide; profile: DisplayProfileConfig; data: DisplayDataResponse | null }) {
  const title = CATEGORY_TITLES[slide.category];
  return (
    <div className="flex h-full flex-col">
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
        {slide.pageCount > 1 && <span className="text-xl text-white/50 tabular-nums">Seite {slide.pageIndex + 1}/{slide.pageCount}</span>}
      </div>
      <div className="min-h-0 flex-1">
        {slide.isEmpty ? <TvNeutralMessage text="Aktuell keine Einträge." /> : <SlideBody slide={slide} data={data} profile={profile} />}
      </div>
    </div>
  );
}

function SlideBody({ slide, data, profile }: { slide: VirtualSlide; data: DisplayDataResponse | null; profile: DisplayProfileConfig }) {
  if (!data) return null;
  if (slide.category === "shift_overview") {
    const page = (data.shiftOverview.pages[slide.pageIndex] || []) as any[];
    return (
      <div className="grid grid-cols-2 gap-4">
        {page.map((entry, i) => (
          <div key={i} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-6 py-4">
            <div>
              <div className="text-2xl font-semibold">
                {entry.employeeName || "—"}
                {Array.isArray(entry.roles) && entry.roles.length > 0 && (
                  <span className="ml-2 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2 py-0.5 text-sm font-semibold uppercase text-indigo-300">{entry.roles.join(", ")}</span>
                )}
              </div>
              <div className="mt-1 text-lg text-white/60">{entry.shiftName} ({entry.shortName})</div>
            </div>
            <span className="rounded-xl px-3 py-1.5 text-xl font-bold" style={{ color: entry.colorHex, backgroundColor: `${entry.colorHex}22`, border: `2px solid ${entry.colorHex}66` }}>
              {entry.shiftCode}
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (slide.category === "operational_performance" || slide.category === "workforce_performance") {
    const kpis = (slide.category === "operational_performance" ? data.kpis.operational : data.kpis.workforce) as any[];
    return (
      <div className="grid grid-cols-3 gap-5">
        {kpis.map((entry, i) => <KpiTile key={i} entry={entry} />)}
      </div>
    );
  }
  if (slide.category === "shift_handover") {
    const page = (data.handovers.pages[slide.pageIndex] || []) as any[];
    return <EntryList items={page.map((h) => ({ title: h.title, subtitle: h.nextAction, priority: h.priority, meta: `${h.category || ""} · ${h.status}` }))} />;
  }
  if (slide.category === "escalations") {
    const page = (data.escalations.pages[slide.pageIndex] || []) as any[];
    return <EntryList items={page.map((e) => ({
      title: e.title, subtitle: e.supportNeeded, priority: e.priority,
      meta: e.nextUpdateDue ? `Nächstes Update: ${new Date(e.nextUpdateDue).toLocaleString("de-DE")}` : e.status,
      overdue: e.nextUpdateDue ? new Date(e.nextUpdateDue).getTime() < Date.now() : false,
    }))} />;
  }
  if (slide.category === "continuous_improvement") {
    const page = (data.ideas.pages[slide.pageIndex] || []) as any[];
    return <EntryList items={page.map((i) => ({ title: i.title, subtitle: null, meta: String(i.status).replace(/_/g, " ") }))} />;
  }
  if (slide.category === "weekly_actions") {
    const page = (data.weeklyActions.pages[slide.pageIndex] || []) as any[];
    return <EntryList items={page.map((a) => ({
      title: a.title, subtitle: null, priority: a.priority,
      meta: `Fällig ${a.dueDate ? new Date(a.dueDate).toLocaleDateString("de-DE") : "–"} · ${a.status}`,
    }))} />;
  }
  return null;
}

function priorityTone(priority?: string): { label: string; className: string } {
  if (priority === "critical") return { label: "Kritisch", className: "border-rose-400/40 bg-rose-500/15 text-rose-300" };
  if (priority === "high") return { label: "Hoch", className: "border-amber-400/40 bg-amber-500/15 text-amber-300" };
  return { label: "Normal", className: "border-white/20 bg-white/10 text-white/70" };
}

function EntryList({ items }: { items: Array<{ title: string; subtitle?: string | null; meta?: string; priority?: string; overdue?: boolean }> }) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => {
        const tone = item.priority ? priorityTone(item.priority) : null;
        return (
          <div key={i} className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 px-6 py-4">
            <div className="min-w-0">
              <div className="truncate text-2xl font-semibold">{item.title}</div>
              {item.subtitle && <div className="mt-1 truncate text-lg text-white/60">{item.subtitle}</div>}
              {item.meta && <div className="mt-1 text-base text-white/50">{item.meta}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {item.overdue && <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-sm font-semibold text-rose-300">Überfällig</span>}
              {tone && <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${tone.className}`}>{tone.label}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function KpiTile({ entry }: { entry: any }) {
  const kpi = entry.kpi || {};
  const value = entry.currentPeriod?.value;
  const statusMeta: Record<string, { label: string; className: string }> = {
    good: { label: "Gut", className: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300" },
    warning: { label: "Warnung", className: "border-amber-400/40 bg-amber-500/10 text-amber-300" },
    critical: { label: "Kritisch", className: "border-rose-400/40 bg-rose-500/10 text-rose-300" },
    no_data: { label: "Keine Daten", className: "border-white/20 bg-white/5 text-white/50" },
    not_evaluated: { label: "Nicht bewertet", className: "border-white/20 bg-white/5 text-white/50" },
  };
  const tone = statusMeta[entry.status] || statusMeta.not_evaluated;
  return (
    <div className={`rounded-2xl border p-5 ${tone.className}`}>
      <div className="text-lg font-medium text-white/80">{kpi.shortLabel || kpi.name}</div>
      <div className="mt-2 text-4xl font-bold tabular-nums text-white">
        {value === null || value === undefined ? "Keine Daten" : `${value}${kpi.unit === "percent" ? "%" : ""}`}
      </div>
      <div className="mt-2 flex items-center justify-between text-sm">
        <span className="font-semibold">{tone.label}</span>
        {entry.stale && <span className="text-white/50">veraltet</span>}
      </div>
    </div>
  );
}

/* ———————————————————————————————— */
/* EMPTY / ERROR / LOADING SCREENS                    */
/* ———————————————————————————————— */

function TvEmptyState() {
  return <TvNeutralMessage text="Für dieses Display ist aktuell kein Slide konfiguriert oder alle Kategorien sind leer." />;
}

function TvNeutralMessage({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center text-2xl text-white/40">{text}</div>;
}

function TvMessageScreen({ title, subtitle, spinner }: { title: string; subtitle: string; spinner?: boolean }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-[#05070d] text-white">
      <div className="text-center">
        {spinner && <div className="mx-auto mb-6 h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-white/80" />}
        <div className="text-3xl font-semibold">{title}</div>
        <div className="mt-2 text-lg text-white/50">{subtitle}</div>
      </div>
    </div>
  );
}
