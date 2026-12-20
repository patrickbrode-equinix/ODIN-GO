import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createDisplayClient, TvLoginError, type DisplayDataResponse, type DisplayProfileConfig, type DisplayIdentity, type TvShiftGroup, type TvTopBar } from "../../api/operationsDisplayClient";
import { activeZoneItems, collectZones, computeZoneAreas, resolveLayout, type TvLayoutNode, type TvZoneNode } from "../operations/tvLayout";
import { formatCountdown, formatShiftWindow, getShiftCountdown } from "../operations/shiftCountdown";
import { AnimatePresence, motion } from "framer-motion";
import { AnimatedNumber } from "../widgets/MotionWidgets";
import { FieldHelp } from "../ui/FieldHelp";


/* ———————————————————————————————— */
/* ODIN OPERATIONS – TV MONITOR                      */
/* Standalone, always-on page. No nav, no scrollbars, */
/* one central TV password (entered once, then a      */
/* persistent HttpOnly session cookie). Never an admin/employee login. Polls its own     */
/* pre-filtered, pre-paginated data endpoint and never */
/* reloads visibly — content simply refreshes in place.*/
/* Look: same visual language as the Statistik tab.  */
/* ———————————————————————————————— */

type SlideCategory =
  | "shift_overview" | "operational_performance" | "workforce_performance"
  | "shift_handover" | "escalations" | "continuous_improvement" | "weekly_actions"
  | "shift_early" | "shift_late" | "shift_night";

/** Einzel-Schichtfolien: jede Schichtart als eigene Folie. */
const SINGLE_SHIFT_SLIDES = ["shift_early", "shift_late", "shift_night"] as const;
type SingleShiftSlide = (typeof SINGLE_SHIFT_SLIDES)[number];
const isSingleShiftSlide = (category: string): category is SingleShiftSlide =>
  (SINGLE_SHIFT_SLIDES as readonly string[]).includes(category);

interface VirtualSlide {
  category: SlideCategory;
  durationSeconds: number;
  pageIndex: number;
  pageCount: number;
  isEmpty: boolean;
}

const RECONNECT_BACKOFF_STEPS_MS = [2000, 5000, 10000, 20000, 30000, 60000];

// Palette shared with the Statistik tab (EmployeeStatistics.tsx).
const PALETTE = {
  early: "#e6b445",
  late: "#4a86e8",
  night: "#8b6bd6",
  good: "#3fbf79",
  warn: "#e0a43a",
  bad: "#ef6a6a",
  neutral: "#64748b",
};

const CATEGORY_META: Record<SlideCategory, { title: string; color: string }> = {
  shift_overview: { title: "Schichtübersicht", color: PALETTE.late },
  operational_performance: { title: "Operative Performance", color: PALETTE.good },
  workforce_performance: { title: "Workforce Performance", color: PALETTE.night },
  shift_handover: { title: "Schichtübergabe", color: PALETTE.early },
  escalations: { title: "Eskalationen", color: PALETTE.bad },
  continuous_improvement: { title: "Verbesserungsideen", color: "#22c3d6" },
  weekly_actions: { title: "Weekly Actions", color: PALETTE.warn },
  shift_early: { title: "Schicht Früh", color: PALETTE.early },
  shift_late: { title: "Schicht Spät", color: PALETTE.late },
  shift_night: { title: "Schicht Nacht", color: PALETTE.night },
};

const KPI_TONE: Record<string, { label: string; color: string }> = {
  good: { label: "Gut", color: PALETTE.good },
  warning: { label: "Warnung", color: PALETTE.warn },
  critical: { label: "Kritisch", color: PALETTE.bad },
  no_data: { label: "Keine Daten", color: PALETTE.neutral },
  not_evaluated: { label: "Nicht bewertet", color: PALETTE.neutral },
};

export default function OperationsTvDisplay() {
  // "checking" while the session status is loaded, "locked" shows the password prompt, "ok" shows the dashboard.
  const [auth, setAuth] = useState<"checking" | "locked" | "ok" | "disabled">("checking");
  const [display, setDisplay] = useState<DisplayIdentity | null>(null);
  const [profile, setProfile] = useState<DisplayProfileConfig | null>(null);
  const [data, setData] = useState<DisplayDataResponse | null>(null);
  const [lastDataAt, setLastDataAt] = useState<Date | null>(null);
  const [now, setNow] = useState(new Date());
  const failureCountRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const client = useMemo(() => createDisplayClient(), []);

  // Gültige Sitzung (Cookie) vorhanden? Dann direkt das Dashboard, sonst Passwortabfrage.
  useEffect(() => {
    let cancelled = false;
    client.getSession()
      .then((status) => {
        if (cancelled) return;
        if (!status.enabled) setAuth("disabled");
        else setAuth(status.authenticated ? "ok" : "locked");
      })
      .catch(() => { if (!cancelled) setAuth("locked"); });
    return () => { cancelled = true; };
  }, [client]);

  // Stale-Prüfung alle 15 s. Die sichtbare Uhr tickt in den Leisten selbst, damit nicht die ganze Seite jede Sekunde neu rendert.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  // Sitzung abgelaufen oder widerrufen (z. B. nach Passwortänderung): zurück zur Passwortabfrage.
  const expireSession = useCallback(() => {
    setAuth("locked");
    setProfile(null);
    setDisplay(null);
    setData(null);
    setLastDataAt(null);
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const res = await client.getConfig();
      setDisplay(res.display);
      // Only a real change replaces the profile, so the layout is applied without restarting the rotation.
      setProfile((prev) => (JSON.stringify(prev) === JSON.stringify(res.profile) ? prev : res.profile));
    } catch (err: any) {
      if (err?.response?.status === 401) { expireSession(); return; }
    }
  }, [client, expireSession]);

  const loadData = useCallback(async () => {
    try {
      const res = await client.getData();
      setData(res);
      setLastDataAt(new Date());
      failureCountRef.current = 0;
    } catch (err: any) {
      if (err?.response?.status === 401) {
        expireSession();
        return;
      }
      // Never crash into a blank screen: keep the last good data visible, marked stale,
      // and back off the retry interval instead of hammering the server.
      const step = Math.min(failureCountRef.current, RECONNECT_BACKOFF_STEPS_MS.length - 1);
      failureCountRef.current += 1;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => { void loadData(); }, RECONNECT_BACKOFF_STEPS_MS[step]);
    }
  }, [client, expireSession]);

  const loggedIn = auth === "ok";

  useEffect(() => {
    if (!loggedIn) return;
    void loadConfig();
  }, [loggedIn, loadConfig]);

  // Saved layout/settings reach the TV within about 10 seconds, without a reload.
  useEffect(() => {
    if (!loggedIn) return;
    const id = setInterval(() => { void loadConfig(); }, 10_000);
    return () => clearInterval(id);
  }, [loggedIn, loadConfig]);

  useEffect(() => {
    if (!loggedIn || !profile) return;
    void loadData();
    const intervalMs = Math.max(10, profile.refreshIntervalSeconds || 60) * 1000;
    const id = setInterval(() => { void loadData(); }, intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.refreshIntervalSeconds, loadData]);

  useEffect(() => () => { if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current); }, []);

  if (auth === "checking") return <TvMessageScreen title="Verbinde…" subtitle="ODIN Operations TV Display" spinner />;
  if (auth === "disabled") return <TvMessageScreen title="TV-Modus deaktiviert" subtitle="Der TV-Modus ist im ODIN-Administrationsbereich derzeit ausgeschaltet." />;
  if (auth === "locked") return <TvLoginScreen client={client} onSuccess={() => setAuth("ok")} />;
  if (!display || !profile) return <TvMessageScreen title="Verbinde…" subtitle="ODIN Operations TV Display" spinner />;

  const staleThresholdMs = Math.max(30, (profile.refreshIntervalSeconds || 60) * 3) * 1000;
  const isStale = !lastDataAt || now.getTime() - lastDataAt.getTime() > staleThresholdMs;

  return (
    <SlideRotationStage
      profile={profile}
      data={data}
      display={display}
      lastDataAt={lastDataAt}
      isStale={isStale}
    />
  );
}

/* ———————————————————————————————— */
/* SLIDE ROTATION ENGINE + MEETING MODE               */
/* ———————————————————————————————— */

function buildSlidesFromItems(items: Array<{ category: string; durationSeconds: number }>, emptyBehavior: string, data: DisplayDataResponse | null): VirtualSlide[] {
  const slides: VirtualSlide[] = [];
  for (const item of items) {
    const category = item.category as SlideCategory;
    if (!CATEGORY_META[category]) continue;
    const pages = pagesForCategory(category, data);
    if (pages.length === 0) {
      if (emptyBehavior === "show_message") {
        slides.push({ category, durationSeconds: item.durationSeconds, pageIndex: 0, pageCount: 1, isEmpty: true });
      }
      continue; // 'skip': the category contributes no slide at all
    }
    pages.forEach((_, pageIndex) => {
      slides.push({ category, durationSeconds: item.durationSeconds, pageIndex, pageCount: pages.length, isEmpty: false });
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
    case "shift_early":
    case "shift_late":
    case "shift_night": {
      // Eine Folie pro Schichtart; ohne geplante Schicht des Typs entfällt sie (bzw. Leerhinweis).
      const slot = data.shiftOverview.singleShifts?.[category];
      return slot ? [[slot]] : [];
    }
    default: return [];
  }
}

/* ———————————————————————————————— */
/* LAYOUT ENGINE: zones and splits, own rotation per zone */
/* Each zone rotates its own slide list on its own timer. */
/* A zone with one slide is permanent. Smaller zones are  */
/* rendered at a proportional scale, so the same layout    */
/* reads the same on a quarter or on the full screen.      */
/* ———————————————————————————————— */

type ZoneStep = { dir: 1 | -1; n: number };

function ZoneView({ zone, area, data, profile, paused, step }: {
  zone: TvZoneNode; area: number; data: DisplayDataResponse | null; profile: DisplayProfileConfig;
  paused: boolean; step: ZoneStep;
}) {
  const activeItems = useMemo(() => activeZoneItems(zone), [zone]);
  const slides = useMemo(() => buildSlidesFromItems(activeItems, profile.emptySlideBehavior, data), [activeItems, profile.emptySlideBehavior, data]);
  const [index, setIndex] = useState(0);
  const safeIndex = slides.length ? index % slides.length : 0;
  const current = slides[safeIndex] || null;
  const durationSec = current ? Math.max(3, current.durationSeconds) : 0;

  // Own timer per zone. Only the slide, its duration and the pause state restart it,
  // so the periodic config refresh does not push the rotation back.
  useEffect(() => {
    if (paused || slides.length <= 1 || !durationSec) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % slides.length), durationSec * 1000);
    return () => clearTimeout(timer);
  }, [safeIndex, durationSec, paused, slides.length]);

  // Manual step from the meeting-mode controls (applies to every zone).
  const handledStep = useRef(step.n);
  useEffect(() => {
    if (step.n === handledStep.current) return;
    handledStep.current = step.n;
    setIndex((i) => (slides.length ? (i + step.dir + slides.length) % slides.length : 0));
  }, [step, slides.length]);

  // Proportional scale: a half-screen zone shows the same layout at ~70 %, a quarter at ~50 %.
  const scale = Math.min(1, Math.max(0.45, Math.sqrt(area)));
  const color = current ? CATEGORY_META[current.category].color : PALETTE.neutral;

  return (
    <div className="tv-glass relative h-full w-full min-h-0 min-w-0 overflow-hidden rounded-3xl border border-white/10">
      <div className="absolute left-0 top-0 p-8" style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        {slides.length === 0 ? (
          <TvNeutralMessage text={zone.items.length === 0 ? "Keine Inhalte in dieser Zone" : "Aktuell keine Einträge."} />
        ) : current ? (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={safeIndex}
              className="h-full"
              initial={{ opacity: 0, x: 140 * step.dir, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -140 * step.dir, scale: 0.98 }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            >
              <SlideContent slide={current} profile={profile} data={data} />
            </motion.div>
          </AnimatePresence>
        ) : null}
      </div>
      {current && !paused && slides.length > 1 && (
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px] bg-white/5">
          <div key={safeIndex} className="tv-progress h-full" style={{ animationDuration: `${durationSec}s`, background: `linear-gradient(90deg, transparent, ${color})`, boxShadow: `0 0 16px ${color}` }} />
        </div>
      )}
    </div>
  );
}

function LayoutNodeView({ node, areas, data, profile, paused, step }: {
  node: TvLayoutNode; areas: Record<string, number>; data: DisplayDataResponse | null; profile: DisplayProfileConfig;
  paused: boolean; step: ZoneStep;
}) {
  if (node.kind === "zone") {
    return <ZoneView zone={node} area={areas[node.id] ?? 1} data={data} profile={profile} paused={paused} step={step} />;
  }
  const horizontal = node.direction === "row";
  return (
    <div className={`flex h-full w-full min-h-0 min-w-0 ${horizontal ? "flex-row" : "flex-col"}`} style={{ gap: 16 }}>
      <div className="min-h-0 min-w-0" style={{ flex: `${node.ratio} 1 0%` }}>
        <LayoutNodeView node={node.first} areas={areas} data={data} profile={profile} paused={paused} step={step} />
      </div>
      <div className="min-h-0 min-w-0" style={{ flex: `${1 - node.ratio} 1 0%` }}>
        <LayoutNodeView node={node.second} areas={areas} data={data} profile={profile} paused={paused} step={step} />
      </div>
    </div>
  );
}

function SlideRotationStage({ profile, data, display, lastDataAt, isStale }: {
  profile: DisplayProfileConfig; data: DisplayDataResponse | null; display: DisplayIdentity;
  lastDataAt: Date | null; isStale: boolean;
}) {
  const [meetingMode, setMeetingMode] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [step, setStep] = useState<ZoneStep>({ dir: 1, n: 0 });
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const layout = useMemo(
    () => resolveLayout(profile.layoutConfig as TvLayoutNode | null | undefined, profile.slideConfig),
    [profile.layoutConfig, profile.slideConfig],
  );
  const areas = useMemo(() => computeZoneAreas(layout), [layout]);
  const totalSlides = useMemo(
    () => collectZones(layout).reduce((sum, zone) => sum + buildSlidesFromItems(activeZoneItems(zone), profile.emptySlideBehavior, data).length, 0),
    [layout, profile.emptySlideBehavior, data],
  );

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
  }, []);

  useEffect(() => {
    function go(dir: 1 | -1) {
      setMeetingMode(true);
      setStep((s) => ({ dir, n: s.n + 1 }));
    }
    function onKey(e: KeyboardEvent) {
      revealControls();
      if (e.key === " ") setMeetingMode((m) => !m);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") setMeetingMode(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousemove", revealControls);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousemove", revealControls); };
  }, [revealControls]);

  useEffect(() => () => { if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current); }, []);

  // Bildschirmschoner: "always" = Testmodus (Logo läuft dauerhaft), "when_empty" = nur ohne Slides.
  const screensaverActive = profile.screensaverMode === "always"
    || (profile.screensaverMode === "when_empty" && totalSlides === 0);
  if (screensaverActive) return <ScreensaverLogo />;

  const showStatusBar = profile.showClock || profile.showLastUpdated;
  const go = (dir: 1 | -1) => { setMeetingMode(true); setStep((s) => ({ dir, n: s.n + 1 })); };

  return (
    <div className="fixed inset-0 overflow-hidden text-white select-none" style={{ fontFamily: "Inter, system-ui, sans-serif", background: BACKDROP }}>
      <style>{TV_KEYFRAMES}</style>
      {/* Slowly drifting colour aurora behind the content: the "alive" feel without distraction. */}
      <div className="tv-aurora" style={{ background: "radial-gradient(40% 35% at 25% 30%, rgba(91,141,239,0.26), transparent 70%), radial-gradient(35% 30% at 75% 70%, rgba(139,107,214,0.24), transparent 70%), radial-gradient(30% 25% at 60% 20%, rgba(63,191,121,0.12), transparent 70%)" }} />
      <div className="tv-grid" />
      <div className="relative flex h-full flex-col">
        {data?.topBar && <TopBarStrip topBar={data.topBar as TvTopBar} timeZone={data.shiftOverview.timeZone || "Europe/Berlin"} />}
        <div className="min-h-0 flex-1 px-10 pt-8 pb-6">
          <LayoutNodeView node={layout} areas={areas} data={data} profile={profile} paused={meetingMode} step={step} />
        </div>
        {showStatusBar && (
          <StatusBar display={display} lastDataAt={lastDataAt} isStale={isStale} profile={profile}
            slideCount={0} currentIndex={0} meetingMode={meetingMode} />
        )}
      </div>
      {showControls && (
        <MeetingModeControls
          meetingMode={meetingMode}
          onTogglePause={() => setMeetingMode((m) => !m)}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
          onResumeAuto={() => setMeetingMode(false)}
        />
      )}
    </div>
  );
}

const BACKDROP = "radial-gradient(1100px 620px at 8% -12%, rgba(91,141,239,0.16), transparent 60%), radial-gradient(900px 520px at 108% 112%, rgba(139,107,214,0.14), transparent 60%), #070b14";

const TV_KEYFRAMES = `
@keyframes tvSlideIn { from { opacity: 0; transform: translateY(26px) scale(0.98); filter: blur(8px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes tvProgress { from { width: 0%; } to { width: 100%; } }
@keyframes tvPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(1.35); } }
@keyframes tvAurora { 0% { transform: translate3d(-4%, -3%, 0) scale(1); } 50% { transform: translate3d(3%, 2%, 0) scale(1.08); } 100% { transform: translate3d(-4%, -3%, 0) scale(1); } }
@keyframes tvRing { from { stroke-dashoffset: var(--ring-len); } to { stroke-dashoffset: var(--ring-off); } }
@keyframes tvShimmer { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
@keyframes tvGridDrift { from { background-position: 0 0; } to { background-position: 64px 64px; } }
@keyframes tvBorderSweep { 0% { background-position: 0% 50%; } 100% { background-position: 300% 50%; } }
@keyframes tvGlowBreath { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
.tv-slide-in { animation: tvSlideIn 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.tv-progress { width: 0%; animation-name: tvProgress; animation-timing-function: linear; animation-fill-mode: forwards; }
.tv-live-dot { animation: tvPulse 2s ease-in-out infinite; }
.tv-aurora { position: absolute; inset: -20%; pointer-events: none; opacity: 0.9; }
.tv-grid { position: absolute; inset: 0; pointer-events: none; opacity: 0.05; background-image: linear-gradient(rgba(255,255,255,0.9) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.9) 1px, transparent 1px); background-size: 64px 64px; mask-image: radial-gradient(ellipse at center, black 30%, transparent 75%); -webkit-mask-image: radial-gradient(ellipse at center, black 30%, transparent 75%); }
.tv-ring { animation: tvRing 1.2s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.tv-gradient-text { -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.tv-glass { background: linear-gradient(145deg, rgba(255,255,255,0.10), rgba(255,255,255,0.03)), #0d1424; box-shadow: inset 0 1px 0 rgba(255,255,255,0.12), 0 24px 60px -28px rgba(0,0,0,0.8); }
.tv-accent-border { position: relative; }
.tv-accent-border::before { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1.5px; background: linear-gradient(120deg, transparent 0%, var(--accent, #5b8def) 35%, transparent 70%); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none; }
.tv-glow { opacity: 0.8; }
`;

/** Gradient text in the category/status colour: a bright, premium headline without clutter. */
function gradientTextStyle(color: string): CSSProperties {
  return { backgroundImage: `linear-gradient(100deg, #ffffff 0%, ${color} 45%, #ffffff 90%)` };
}

function MeetingModeControls({ meetingMode, onTogglePause, onPrev, onNext, onResumeAuto }: {
  meetingMode: boolean; onTogglePause: () => void; onPrev: () => void; onNext: () => void; onResumeAuto: () => void;
}) {
  return (
    <div className="fixed bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-[#0b1222]/85 p-2 shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-xl">
      <button type="button" onClick={onPrev} className="rounded-full px-4 py-2 text-sm font-medium text-white/80 hover:bg-white/10">‹ Zurück</button>
      <button type="button" onClick={onTogglePause} className="rounded-full bg-white/10 px-5 py-2 text-sm font-semibold text-white hover:bg-white/15">
        {meetingMode ? "▶ Fortsetzen (manuell)" : "⏸ Pausieren"}
      </button>
      <button type="button" onClick={onNext} className="rounded-full px-4 py-2 text-sm font-medium text-white/80 hover:bg-white/10">Weiter ›</button>
      {meetingMode && <button type="button" onClick={onResumeAuto} className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25">Auto fortsetzen</button>}
    </div>
  );
}

function StatusBar({ display, lastDataAt, isStale, profile, slideCount, currentIndex, meetingMode }: {
  display: DisplayIdentity; lastDataAt: Date | null; isStale: boolean; profile: DisplayProfileConfig;
  slideCount: number; currentIndex: number; meetingMode: boolean;
}) {
  const now = useClockDate();
  const liveColor = isStale ? PALETTE.warn : PALETTE.good;
  return (
    <div className="flex items-center justify-between border-t border-white/10 bg-black/60 px-12 py-3">
      <div className="flex min-w-0 items-center gap-4">
        <img src="/odin-assets/odin-go-hero.png" alt="ODIN GO" draggable={false} className="h-7 w-auto opacity-90" />
        <span className="h-6 w-px bg-white/10" />
        <span className="truncate text-base font-semibold text-white/90">{display.name}</span>
        {display.location && <span className="truncate text-sm text-white/50">{display.location}</span>}
        {meetingMode && <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-0.5 text-xs font-semibold uppercase tracking-[0.12em] text-amber-300">Meeting Mode</span>}
      </div>
      <div className="flex items-center gap-6">
        {slideCount > 0 && (
          <div className="flex items-center gap-1.5">
            {Array.from({ length: slideCount }).map((_, i) => (
              <span key={i} className="h-1.5 rounded-full transition-all" style={{ width: i === currentIndex ? 18 : 6, background: i === currentIndex ? "#ffffff" : "rgba(255,255,255,0.25)" }} />
            ))}
          </div>
        )}
        {profile.showLastUpdated && (
          <span className="flex items-center gap-2 text-sm">
            <span className="tv-live-dot h-2 w-2 rounded-full" style={{ background: liveColor }} />
            <span style={{ color: isStale ? PALETTE.warn : "rgba(255,255,255,0.6)" }}>
              {isStale ? "Daten veraltet · " : "Aktualisiert "}
              {lastDataAt ? lastDataAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "–"}
            </span>
          </span>
        )}
        {profile.showClock && <span className="text-2xl font-bold tabular-nums tracking-tight text-white">{now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
      </div>
    </div>
  );
}

/* ———————————————————————————————— */
/* SLIDE CONTENT PER CATEGORY                         */
/* ———————————————————————————————— */

function SlideContent({ slide, profile, data }: { slide: VirtualSlide; profile: DisplayProfileConfig; data: DisplayDataResponse | null }) {
  const meta = CATEGORY_META[slide.category];
  return (
    <div className="flex h-full flex-col">
      <div className="mb-8 flex items-end justify-between gap-6">
        <div className="flex items-center gap-6">
          <span className="tv-glow h-20 w-2.5 rounded-full" style={{ background: meta.color, boxShadow: `0 0 32px ${meta.color}, 0 0 8px ${meta.color}` }} />
          <div>
            <div className="text-sm font-semibold uppercase tracking-[0.3em] text-white/45">ODIN Operations</div>
            <h1 className="tv-gradient-text text-7xl font-bold leading-tight tracking-tight" style={gradientTextStyle(meta.color)}>{meta.title}</h1>
          </div>
        </div>
        {slide.pageCount > 1 && (
          <span className="rounded-full border border-white/15 bg-white/[0.06] px-5 py-2 text-lg font-semibold tabular-nums text-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            Seite {slide.pageIndex + 1} / {slide.pageCount}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {slide.isEmpty ? <TvNeutralMessage text="Aktuell keine Einträge." /> : <SlideBody slide={slide} data={data} profile={profile} />}
      </div>
    </div>
  );
}

function SlideBody({ slide, data, profile }: { slide: VirtualSlide; data: DisplayDataResponse | null; profile: DisplayProfileConfig }) {
  void profile;
  if (!data) return null;
  const color = CATEGORY_META[slide.category].color;
  if (slide.category === "shift_overview") {
    // Alle Schichten gleichzeitig: ein Block pro Schicht, keine Seitenwechsel.
    const groups = data.shiftOverview.groups ?? [];
    const timeZone = data.shiftOverview.timeZone || "Europe/Berlin";
    return (
      <div className="flex h-full flex-col gap-6">
        <ShiftSummaryStrip groups={groups} />
        <div className="grid min-h-0 flex-1 gap-6" style={{ gridTemplateColumns: `repeat(${Math.max(1, groups.length)}, minmax(0, 1fr))` }}>
          {groups.map((group, i) => (
            <ShiftPillar key={group.shiftType} group={group} index={i} timeZone={timeZone} />
          ))}
        </div>
      </div>
    );
  }
  if (isSingleShiftSlide(slide.category)) {
    const slot = data.shiftOverview.singleShifts?.[slide.category];
    const timeZone = data.shiftOverview.timeZone || "Europe/Berlin";
    if (!slot) return null;
    return (
      <div className="flex h-full flex-col">
        <ShiftPillar group={slot.group} index={0} timeZone={timeZone} isNext={slot.isNext} />
      </div>
    );
  }
  if (slide.category === "operational_performance" || slide.category === "workforce_performance") {
    const kpis = (slide.category === "operational_performance" ? data.kpis.operational : data.kpis.workforce) as any[];
    return (
      <div className="grid grid-cols-3 gap-6">
        {kpis.map((entry, i) => <KpiTile key={i} entry={entry} />)}
      </div>
    );
  }
  if (slide.category === "shift_handover") {
    const page = (data.handovers.pages[slide.pageIndex] || []) as any[];
    return <EntryList color={color} items={page.map((h) => ({ title: h.title, subtitle: h.nextAction, priority: h.priority, meta: `${h.category || ""} · ${h.status}` }))} />;
  }
  if (slide.category === "escalations") {
    const page = (data.escalations.pages[slide.pageIndex] || []) as any[];
    return <EntryList color={color} items={page.map((e) => ({
      title: e.title, subtitle: e.supportNeeded, priority: e.priority,
      meta: e.nextUpdateDue ? `Nächstes Update: ${new Date(e.nextUpdateDue).toLocaleString("de-DE")}` : e.status,
      overdue: e.nextUpdateDue ? new Date(e.nextUpdateDue).getTime() < Date.now() : false,
    }))} />;
  }
  if (slide.category === "continuous_improvement") {
    const page = (data.ideas.pages[slide.pageIndex] || []) as any[];
    return <EntryList color={color} items={page.map((i) => ({ title: i.title, subtitle: null, meta: String(i.status).replace(/_/g, " ") }))} />;
  }
  if (slide.category === "weekly_actions") {
    const page = (data.weeklyActions.pages[slide.pageIndex] || []) as any[];
    return <EntryList color={color} items={page.map((a) => ({
      title: a.title, subtitle: null, priority: a.priority,
      meta: `Fällig ${a.dueDate ? new Date(a.dueDate).toLocaleDateString("de-DE") : "–"} · ${a.status}`,
    }))} />;
  }
  return null;
}

/** Initials for the avatar circle: first letter of first and last name. */
function initialsOf(name: string): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "–";
  const first = parts[0][0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] || "" : "";
  return (first + last).toUpperCase();
}

/* ———————————————————————————————— */
/* SCHICHTÜBERSICHT: Früh / Spät / Nacht gleichzeitig        */
/* Jede Schicht ist ein eigener Block mit allen Mitarbeitenden. */
/* Pro Schicht läuft genau eine Uhr mit Fortschrittsring.     */
/* ———————————————————————————————— */

/** The current time as a Date, updated once per second inside the calling component only. */
function useClockDate(): Date {
  return new Date(useNowMs(1000));
}

/** Re-renders only the subscriber once per tick; the countdown stays exact without re-rendering the whole screen. */
function useNowMs(intervalMs: number): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return nowMs;
}

const PHASE_STYLE = {
  active: { label: "Im Dienst", color: PALETTE.good },
  upcoming: { label: "Gleich", color: PALETTE.warn },
  ended: { label: "Beendet", color: PALETTE.neutral },
} as const;

const SHIFT_TYPE_COLOR: Record<string, string> = {
  early: PALETTE.early,
  late: PALETTE.late,
  night: PALETTE.night,
  special: "#22c3d6",
};

function ShiftSummaryStrip({ groups }: { groups: TvShiftGroup[] }) {
  const members = groups.flatMap((g) => g.members);
  const onDuty = members.filter((m) => m.status === "active").length;
  const upcoming = members.filter((m) => m.status === "upcoming").length;
  return (
    <div className="flex items-center gap-5">
      <SummaryChip label="Im Dienst" value={onDuty} color={PHASE_STYLE.active.color} />
      <SummaryChip label="Gleich" value={upcoming} color={PHASE_STYLE.upcoming.color} />
      <SummaryChip label="Schichten" value={groups.length} color={PALETTE.late} />
    </div>
  );
}

function SummaryChip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="tv-glass flex items-baseline gap-4 rounded-2xl border border-white/10 px-6 py-3" style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 0 36px -12px ${color}` }}>
      <span className="text-5xl font-bold tabular-nums leading-none" style={{ color }}>{value}</span>
      <span className="text-base font-semibold uppercase tracking-[0.16em] text-white/60">{label}</span>
    </div>
  );
}

const SHIFT_RING_RADIUS = 96;
const SHIFT_RING_CIRCUMFERENCE = 2 * Math.PI * SHIFT_RING_RADIUS;

/**
 * One block per shift (Früh, Spät, Nacht). The countdown exists once per shift:
 *  - running shift: "Restzeit bis Schichtende"
 *  - upcoming shift: "noch bis Schichtbeginn"
 *  - finished: "Beendet", no countdown.
 * The ring is the shift's progress; it only moves while the shift runs.
 */
function ShiftPillar({ group, index, timeZone, isNext = false }: {
  group: TvShiftGroup; index: number; timeZone: string; isNext?: boolean;
}) {
  const nowMs = useNowMs(1000);
  const color = group.colorHex || SHIFT_TYPE_COLOR[group.shiftType] || PALETTE.late;
  const countdown = group.windowStart && group.windowEnd ? getShiftCountdown(group.windowStart, group.windowEnd, nowMs) : null;
  const phase = countdown?.phase ?? "ended";
  // Nächste Schicht (heute beendet, Beginn morgen): die Uhr zählt bis zum Beginn, das Etikett sagt das.
  const phaseStyle = isNext && phase === "upcoming"
    ? { label: "Nächster Beginn", color: PHASE_STYLE.upcoming.color }
    : PHASE_STYLE[phase];
  const progress = phase === "active" ? Math.min(1, Math.max(0, countdown?.progress ?? 0)) : 0;
  const ringOffset = SHIFT_RING_CIRCUMFERENCE * (1 - progress);
  const win = group.windowStart && group.windowEnd ? formatShiftWindow(group.windowStart, group.windowEnd, timeZone) : null;
  const dense = group.members.length > 10;

  return (
    <motion.div
      className="relative flex min-h-0 flex-col overflow-hidden rounded-[2rem] border border-white/10 p-7"
      style={{
        background: `linear-gradient(160deg, ${color}33 0%, rgba(10,16,28,0.4) 55%, rgba(7,11,20,0.7) 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.14), 0 30px 80px -30px ${color}, 0 0 0 1px ${color}22`,
      }}
      initial={{ opacity: 0, y: 40, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: index * 0.14, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <span className="tv-glow pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full" style={{ background: `radial-gradient(circle, ${color}66 0%, transparent 70%)` }} />

      <div className="relative flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-bold uppercase tracking-[0.3em] text-white/50">Schicht</div>
          <h2 className="tv-gradient-text mt-1 truncate text-5xl font-bold leading-tight tracking-tight" style={gradientTextStyle(color)}>{group.label}</h2>
          {win && (
            <div className="mt-2 text-lg tabular-nums text-white/60">
              {win.from} – {win.to}{win.crossesMidnight ? " (Folgetag)" : ""}
            </div>
          )}
        </div>
        <span className="shrink-0 rounded-full px-4 py-1.5 text-sm font-bold uppercase tracking-[0.14em]"
          style={{ color: phaseStyle.color, background: `${phaseStyle.color}22`, border: `1px solid ${phaseStyle.color}88` }}>
          {phaseStyle.label}
        </span>
      </div>

      <div className="relative mt-6 flex items-center gap-7">
        <div className="relative grid h-[220px] w-[220px] shrink-0 place-items-center">
          <svg viewBox="0 0 220 220" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle cx="110" cy="110" r={SHIFT_RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" />
            <motion.circle
              cx="110" cy="110" r={SHIFT_RING_RADIUS} fill="none" stroke={phaseStyle.color} strokeWidth="12" strokeLinecap="round"
              strokeDasharray={SHIFT_RING_CIRCUMFERENCE}
              animate={{ strokeDashoffset: phase === "ended" ? SHIFT_RING_CIRCUMFERENCE : ringOffset }}
              initial={false}
              transition={{ duration: 1, ease: "linear" }}
            />
          </svg>
          <div className="text-center">
            {phase === "ended" ? (
              <div className="text-3xl font-bold text-white/40">–</div>
            ) : (
              <>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/55">
                  {phase === "active" ? "Restzeit bis Schichtende" : "noch bis Schichtbeginn"}
                </div>
                <div className="mt-1 text-4xl font-bold tabular-nums tracking-tight text-white" style={{ textShadow: `0 0 24px ${color}aa` }}>
                  <span className="tabular-nums">{formatCountdown(countdown?.remainingMs ?? 0)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-6xl font-bold tabular-nums leading-none" style={{ color }}>{group.members.length}</div>
          <div className="text-sm uppercase tracking-[0.18em] text-white/50">Mitarbeitende</div>
          {phase === "active" && <div className="pt-2 text-lg tabular-nums text-white/60">{Math.round(progress * 100)} % absolviert</div>}
        </div>
      </div>

      <div className={`relative mt-6 grid min-h-0 flex-1 grid-cols-2 content-start overflow-hidden ${dense ? "gap-1.5" : "gap-2.5"}`}>
        {group.members.map((member, i) => {
          const role = member.roles[0];
          return (
            <motion.div
              key={`${member.employeeName}-${member.shiftCode}-${i}`}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 + index * 0.14 + i * 0.05, duration: 0.5 }}
              className={`flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-3 ${dense ? "py-1.5" : "py-2.5"}`}
            >
              <span className={`grid shrink-0 place-items-center rounded-full font-bold ${dense ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm"}`}
                style={{ background: `${color}33`, border: `2px solid ${color}aa` }}>
                {initialsOf(member.employeeName)}
              </span>
              <span className={`min-w-0 flex-1 truncate font-semibold ${dense ? "text-base" : "text-lg"}`}>{member.employeeName || "—"}</span>
              {role && <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-[0.08em] text-indigo-200">{role}</span>}
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}

/* ———————————————————————————————— */
/* OBERLEISTE: Uhrzeit, Wetter, EQIX-Kurs (persistent)       */
/* ———————————————————————————————— */

const WEATHER_LABELS: Array<{ max: number; label: string; icon: string }> = [
  { max: 0, label: "Klar", icon: "☀" },
  { max: 2, label: "Heiter", icon: "⛅" },
  { max: 3, label: "Bedeckt", icon: "☁" },
  { max: 49, label: "Nebel", icon: "🌫" },
  { max: 67, label: "Regen", icon: "🌧" },
  { max: 77, label: "Schnee", icon: "❄" },
  { max: 82, label: "Schauer", icon: "🌦" },
  { max: 99, label: "Gewitter", icon: "⛈" },
];

function weatherDescription(code: number | null): { label: string; icon: string } {
  if (code === null || !Number.isFinite(code)) return { label: "–", icon: "·" };
  return WEATHER_LABELS.find((entry) => code <= entry.max) ?? { label: "–", icon: "·" };
}

function TopBarStrip({ topBar, timeZone }: { topBar: TvTopBar; timeZone: string }) {
  const now = useClockDate();
  const { config, weather, stock } = topBar;
  const weatherInfo = weatherDescription(weather?.current?.weatherCode ?? null);
  const temperature = weather?.available && weather.current?.temperature != null ? `${Math.round(weather.current.temperature)} °C` : "–";
  const change = stock?.available ? stock.changePercent : null;
  const changeColor = change == null ? "rgba(255,255,255,0.5)" : change >= 0 ? PALETTE.good : PALETTE.bad;
  const timeText = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone });
  const dateText = now.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", timeZone });

  return (
    <div className="tv-glass mx-10 mt-6 flex items-center justify-between gap-8 rounded-2xl border border-white/10 px-7 py-3"
      style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 18px 48px -26px rgba(0,0,0,0.8)" }}>
      <div className="flex min-w-0 items-center gap-5">
        {config.showClock && (
          <>
            <span className="text-4xl font-bold tabular-nums tracking-tight">{timeText}</span>
            <span className="truncate text-sm font-semibold uppercase tracking-[0.18em] text-white/50">{dateText}</span>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-8">
        {config.showWeather && (
          <div className="flex items-center gap-3">
            <span className="text-3xl leading-none" aria-hidden="true">{weatherInfo.icon}</span>
            <div className="leading-tight">
              <div className="text-xl font-bold tabular-nums">{temperature}</div>
              <div className="text-xs uppercase tracking-[0.14em] text-white/50">
                {weatherInfo.label}{weather?.location?.city ? ` · ${weather.location.city}` : ""}
              </div>
            </div>
          </div>
        )}
        {config.showStock && (
          <div className="flex items-center gap-3 border-l border-white/10 pl-8">
            <div className="leading-tight">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-white/50">{stock?.symbol || "EQIX"}</div>
              <div className="text-xl font-bold tabular-nums">
                {stock?.available && stock.price != null
                  ? `${stock.price.toFixed(2)} ${stock.currency ?? ""}`.trim()
                  : "–"}
              </div>
            </div>
            {change != null && (
              <span className="rounded-full px-3 py-1 text-sm font-bold tabular-nums" style={{ color: changeColor, background: `${changeColor}22`, border: `1px solid ${changeColor}66` }}>
                {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(2)} %
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function priorityTone(priority?: string): { label: string; color: string } {
  if (priority === "critical") return { label: "Kritisch", color: PALETTE.bad };
  if (priority === "high") return { label: "Hoch", color: PALETTE.warn };
  return { label: "Normal", color: PALETTE.neutral };
}

function EntryList({ items, color }: { items: Array<{ title: string; subtitle?: string | null; meta?: string; priority?: string; overdue?: boolean }>; color: string }) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => {
        const tone = item.priority ? priorityTone(item.priority) : null;
        const accent = item.overdue ? PALETTE.bad : tone?.color ?? color;
        return (
          <div key={i} className="relative flex items-center justify-between gap-5 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.015] py-4 pl-7 pr-6">
            <span className="absolute left-0 top-0 h-full w-1" style={{ background: accent }} />
            <div className="min-w-0">
              <div className="truncate text-2xl font-semibold">{item.title}</div>
              {item.subtitle && <div className="mt-1 truncate text-lg text-white/55">{item.subtitle}</div>}
              {item.meta && <div className="mt-1 text-sm text-white/40">{item.meta}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {item.overdue && <span className="rounded-full border px-3 py-1 text-sm font-semibold" style={{ color: PALETTE.bad, borderColor: `${PALETTE.bad}66`, background: `${PALETTE.bad}1a` }}>Überfällig</span>}
              {tone && <span className="rounded-full border px-3 py-1 text-sm font-semibold" style={{ color: tone.color, borderColor: `${tone.color}66`, background: `${tone.color}1a` }}>{tone.label}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const RING_RADIUS = 40;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** How full the status ring is: good = full, warning = 2/3, critical = 1/3, no data = empty. */
function ringFill(status: string): number {
  if (status === "good") return 1;
  if (status === "warning") return 0.66;
  if (status === "critical") return 0.33;
  return 0;
}

function KpiTile({ entry }: { entry: any }) {
  const kpi = entry.kpi || {};
  const value = entry.currentPeriod?.value;
  const tone = KPI_TONE[entry.status] || KPI_TONE.not_evaluated;
  const hasValue = value !== null && value !== undefined;
  return (
    <div className="tv-glass tv-accent-border relative overflow-hidden rounded-3xl border border-white/10 p-8" style={{ ["--accent" as string]: tone.color } as CSSProperties}>
      <div className="tv-glow pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full opacity-40" style={{ background: `radial-gradient(circle, ${tone.color}66 0%, transparent 70%)` }} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 truncate text-lg font-semibold uppercase tracking-[0.16em] text-white/65">{kpi.shortLabel || kpi.name}</div>
        <span className="shrink-0 rounded-full px-4 py-1.5 text-sm font-bold uppercase tracking-[0.12em]" style={{ color: tone.color, background: `${tone.color}26`, boxShadow: `inset 0 0 0 1px ${tone.color}77` }}>{tone.label}</span>
      </div>
      <div className="mt-6 flex items-center gap-8">
        <svg viewBox="0 0 100 100" className="h-36 w-36 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
          <motion.circle cx="50" cy="50" r={RING_RADIUS} fill="none" stroke={tone.color} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={RING_LENGTH} initial={{ strokeDashoffset: RING_LENGTH }}
            animate={{ strokeDashoffset: RING_LENGTH * (1 - ringFill(entry.status)) }}
            transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
            />
        </svg>
        <div className="min-w-0">
          <div className="tv-gradient-text text-8xl font-bold leading-none tabular-nums tracking-tight" style={gradientTextStyle(tone.color)}>
            {hasValue ? <AnimatedNumber value={Number(value)} format={(v) => (v == null ? "–" : `${v.toLocaleString("de-DE", { maximumFractionDigits: 1 })}${kpi.unit === "percent" ? "%" : ""}`)} /> : "–"}
          </div>
        </div>
      </div>
      <div className="mt-7 h-px w-full bg-gradient-to-r from-transparent via-white/20 to-transparent" />
      <div className="mt-3 flex items-center justify-between text-base text-white/55">
        <span>{kpi.targetValue != null ? `Ziel ${kpi.targetValue}${kpi.unit === "percent" ? "%" : ""}` : ""}</span>
        {entry.stale && <span className="font-semibold" style={{ color: PALETTE.warn }}>veraltet</span>}
      </div>
    </div>
  );
}

/* ———————————————————————————————— */
/* EMPTY / ERROR / LOADING SCREENS                    */
/* ———————————————————————————————— */

function TvNeutralMessage({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-10 py-8 text-center text-2xl text-white/45">{text}</div>
    </div>
  );
}

/* Minimal password prompt: no user name, no registration, no pairing. */
function TvLoginScreen({ client, onSuccess }: { client: ReturnType<typeof createDisplayClient>; onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await client.login(password);
      setPassword("");
      onSuccess();
    } catch (err) {
      const code = err instanceof TvLoginError ? err.code : "UNKNOWN";
      if (code === "TV_PASSWORD_INVALID") setError("Das Passwort ist nicht korrekt.");
      else if (code === "TV_LOCKED") {
        const retryAfter = err instanceof TvLoginError && err.retryAfterSeconds ? err.retryAfterSeconds : 900;
        const minutes = Math.max(1, Math.ceil(retryAfter / 60));
        setError(`Zu viele Fehlversuche. Bitte in ${minutes} Minuten erneut versuchen.`);
      }
      else if (code === "TV_DISABLED") setError("Der TV-Modus ist derzeit deaktiviert.");
      else if (code === "NETWORK") setError("Keine Verbindung zum Server. Bitte erneut versuchen.");
      else setError("Anmeldung fehlgeschlagen. Bitte erneut versuchen.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden p-6 text-white" style={{ background: BACKDROP }}>
      <div className="tv-aurora" style={{ background: "radial-gradient(40% 35% at 30% 30%, rgba(91,141,239,0.28), transparent 70%), radial-gradient(35% 30% at 70% 70%, rgba(139,107,214,0.24), transparent 70%)" }} />
      <div className="tv-grid" />
      <form onSubmit={submit} className="tv-glass tv-accent-border relative w-full max-w-md rounded-3xl border border-white/10 p-10 shadow-2xl" style={{ ["--accent" as string]: "#5b8def" } as CSSProperties}>
        <div className="text-center">
          <img src="/odin-assets/odin-go-hero.png" alt="ODIN GO" draggable={false} className="mx-auto h-10 w-auto opacity-95" />
          <div className="mt-6 text-3xl font-bold tracking-tight">ODIN Operations</div>
          <div className="mt-1 text-sm font-semibold uppercase tracking-[0.25em] text-white/45">TV-Zugang</div>
        </div>
        <label htmlFor="tv-password" className="mt-10 block text-sm font-semibold uppercase tracking-[0.16em] text-white/55">Passwort<FieldHelp text={"Das TV-Passwort für den Zugang zur Anzeige. Du erhältst es von deinem Team-Admin."} /></label>
        <input
          id="tv-password"
          type="password"
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
          className="mt-3 w-full rounded-xl border border-white/15 bg-black/35 px-5 py-4 text-xl tracking-widest text-white outline-none transition focus:border-indigo-400 focus:shadow-[0_0_0_4px_rgba(129,140,248,0.25)]"
        />
        {error && <div role="alert" className="mt-4 rounded-lg border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-base text-rose-200">{error}</div>}
        <button
          type="submit"
          disabled={busy || !password}
          className="mt-8 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-4 text-lg font-semibold text-white shadow-[0_12px_32px_-12px_rgba(129,140,248,0.8)] transition hover:brightness-110 disabled:opacity-40"
        >
          {busy ? "Prüfe…" : "Anmelden"}
        </button>
        <FieldHelp text={"Startet die Anzeige, wenn das Passwort stimmt. Danach laufen die Kennzahlen automatisch auf dem Bildschirm."} />
      </form>
    </div>
  );
}

function TvMessageScreen({ title, subtitle, spinner }: { title: string; subtitle: string; spinner?: boolean }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center text-white" style={{ background: BACKDROP }}>
      <div className="text-center">
        {spinner && <div className="mx-auto mb-6 h-12 w-12 animate-spin rounded-full border-4 border-white/15 border-t-indigo-400" />}
        <div className="text-4xl font-bold tracking-tight">{title}</div>
        <div className="mt-3 text-lg text-white/50">{subtitle}</div>
      </div>
    </div>
  );
}

/* DVD-style bouncing logo. Position is written straight to the DOM from requestAnimationFrame
 * (no React state per frame), so it stays cheap on an always-on TV. */
function ScreensaverLogo() {
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    let x = 120;
    let y = 80;
    let vx = 1.4;
    let vy = 1.0;
    let hue = 0;
    let frame = 0;
    const tick = () => {
      const area = img.parentElement;
      if (area) {
        const maxX = Math.max(0, area.clientWidth - img.offsetWidth);
        const maxY = Math.max(0, area.clientHeight - img.offsetHeight);
        x += vx;
        y += vy;
        let bounced = false;
        if (x <= 0 || x >= maxX) { vx = -vx; x = Math.min(Math.max(x, 0), maxX); bounced = true; }
        if (y <= 0 || y >= maxY) { vy = -vy; y = Math.min(Math.max(y, 0), maxY); bounced = true; }
        if (bounced) {
          hue = (hue + 45) % 360; // colour shift on every bounce, like the classic screensaver
          img.style.filter = `hue-rotate(${hue}deg)`;
        }
        img.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden" style={{ background: BACKDROP }}>
      <img
        ref={imgRef}
        src="/odin-assets/odin-go-hero.png"
        alt="ODIN GO"
        draggable={false}
        className="absolute left-0 top-0 w-[min(28vw,520px)] select-none"
        style={{ willChange: "transform" }}
      />
    </div>
  );
}
