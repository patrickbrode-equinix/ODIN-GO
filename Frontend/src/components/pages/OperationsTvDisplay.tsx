import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize, Pause, Play } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { createDisplayClient, TvLoginError, type DisplayDataResponse, type DisplayProfileConfig, type DisplayIdentity } from "../../api/operationsDisplayClient";
import { activeZoneItems, collectZones, computeZoneAreas, resolveLayout, withMeetingSlide, TV_CATEGORY_LABELS, type TvCategory, type TvLayoutNode, type TvZoneNode } from "../operations/tvLayout";
import { TvEmpty, TvSlide } from "../operations/tv/TvSlides";
import { TV_SLIDES, kpiPages, type TvKpi } from "../operations/tv/tvModel";
import { useNow } from "../operations/tv/useNow";
import "../../styles/tv.css";

/* ------------------------------------------------------------------ */
/* ODIN GO on the TV                                                    */
/* Standalone, always-on page for the daily meeting and the hallway.    */
/* One central TV password (entered once, then an HttpOnly session      */
/* cookie), never an employee login. Polls its own pre-filtered data    */
/* and never reloads visibly. Slides: components/operations/tv.         */
/* ------------------------------------------------------------------ */

interface VirtualSlide { category: TvCategory; durationSeconds: number; pageIndex: number; pageCount: number; isEmpty: boolean }

const RECONNECT_BACKOFF_STEPS_MS = [2000, 5000, 10000, 20000, 30000, 60000];

export default function OperationsTvDisplay() {
  // "checking" while the session status is loaded, "locked" shows the password prompt, "ok" shows the dashboard.
  const [auth, setAuth] = useState<"checking" | "locked" | "ok" | "disabled">("checking");
  const [display, setDisplay] = useState<DisplayIdentity | null>(null);
  const [profile, setProfile] = useState<DisplayProfileConfig | null>(null);
  const [data, setData] = useState<DisplayDataResponse | null>(null);
  const [lastDataAt, setLastDataAt] = useState<Date | null>(null);
  const now = useNow(15_000);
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

  if (auth === "checking") return <TvMessageScreen title="Verbindung wird aufgebaut" subtitle="Einen Moment bitte." spinner />;
  if (auth === "disabled") return <TvMessageScreen title="Der TV-Bildschirm ist ausgeschaltet" subtitle="Einschalten: in ODIN GO unter Admin, Operations verwalten, TV-Bildschirm einrichten." />;
  if (auth === "locked") return <TvLoginScreen client={client} onSuccess={() => setAuth("ok")} />;
  if (!display || !profile) return <TvMessageScreen title="Verbindung wird aufgebaut" subtitle="Einen Moment bitte." spinner />;

  const staleThresholdMs = Math.max(30, (profile.refreshIntervalSeconds || 60) * 3) * 1000;
  const isStale = !lastDataAt || now - lastDataAt.getTime() > staleThresholdMs;

  return (
    <Stage
      profile={profile}
      data={data}
      display={display}
      lastDataAt={lastDataAt}
      isStale={isStale}
    />
  );
}

/* ----------------------------- slides ------------------------------- */

function pageCountOf(category: TvCategory, data: DisplayDataResponse, profile: DisplayProfileConfig): number {
  switch (category) {
    // The briefing always has something to say, even "everything is fine".
    case "daily_briefing": return 1;
    case "shift_overview": return data.shiftOverview.groups.length ? 1 : 0;
    case "operational_performance": return kpiPages(data.kpis.operational as TvKpi[], profile.maxKpisPerSlide).length;
    case "workforce_performance": return kpiPages(data.kpis.workforce as TvKpi[], profile.maxKpisPerSlide).length;
    case "shift_handover": return data.handovers.pages.length;
    case "escalations": return data.escalations.pages.length;
    case "continuous_improvement": return data.ideas.pages.length;
    case "weekly_actions": return data.weeklyActions.pages.length;
    case "meeting": return data.meeting?.pages.length ?? 0;
    default: return data.shiftOverview.singleShifts?.[category] ? 1 : 0;
  }
}

function buildSlides(items: Array<{ category: string; durationSeconds: number }>, profile: DisplayProfileConfig, data: DisplayDataResponse | null): VirtualSlide[] {
  if (!data) return [];
  return items.flatMap((item): VirtualSlide[] => {
    const category = item.category as TvCategory;
    if (!TV_CATEGORY_LABELS[category]) return [];
    const pageCount = pageCountOf(category, data, profile);
    const slide = { category, durationSeconds: Math.max(3, item.durationSeconds || TV_CATEGORY_LABELS[category].defaultDuration) };
    // "skip": a category without entries contributes no slide at all.
    if (pageCount === 0) return profile.emptySlideBehavior === "show_message" ? [{ ...slide, pageIndex: 0, pageCount: 1, isEmpty: true }] : [];
    return Array.from({ length: pageCount }, (_, pageIndex) => ({ ...slide, pageIndex, pageCount, isEmpty: false }));
  });
}

/* ------------------------------------------------------------------ */
/* Zones and splits: every zone rotates its own slides on its own       */
/* timer; a zone with one slide is permanent.                           */
/* ------------------------------------------------------------------ */

type ZoneStep = { dir: 1 | -1; n: number };
interface ZoneProps { data: DisplayDataResponse | null; profile: DisplayProfileConfig; paused: boolean; step: ZoneStep }

function ZoneView({ zone, area, data, profile, paused, step }: ZoneProps & { zone: TvZoneNode; area: number }) {
  const slides = useMemo(() => buildSlides(activeZoneItems(zone), profile, data), [zone, profile, data]);
  const [index, setIndex] = useState(0);
  const reduceMotion = useReducedMotion();
  const safeIndex = slides.length ? index % slides.length : 0;
  const current = slides[safeIndex];
  const seconds = current?.durationSeconds ?? 0;

  // Only the slide, its duration and the pause state restart the timer, so new data does not push the rotation back.
  useEffect(() => {
    if (paused || slides.length <= 1 || !seconds) return undefined;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % slides.length), seconds * 1000);
    return () => clearTimeout(timer);
  }, [safeIndex, seconds, paused, slides.length]);

  const handledStep = useRef(step.n);
  useEffect(() => {
    if (step.n === handledStep.current) return;
    handledStep.current = step.n;
    setIndex((i) => (slides.length ? ((i % slides.length) + step.dir + slides.length) % slides.length : 0));
  }, [step, slides.length]);

  // Text shrinks slower than the area, so small zones stay readable from a distance.
  const scale = Math.min(1, Math.max(0.5, Math.sqrt(area)));
  const shift = reduceMotion ? 0 : 36 * step.dir;

  return (
    <div className="tvx-zone" style={{ fontSize: `${scale}em` }} data-full={area === 1 || undefined}>
      <div className="tvx-stage">
        {!data ? <TvEmpty text="Daten werden geladen." /> : !current ? (
          <TvEmpty text={zone.items.length === 0 ? "Für dieses Feld ist noch nichts ausgewählt." : "Zurzeit gibt es hier nichts zu melden."} />
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={`${current.category}-${current.pageIndex}`} className="tvx-motion"
              initial={{ opacity: 0, x: shift }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -shift / 2, transition: { duration: 0.25 } }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}>
              <TvSlide category={current.category} page={current.pageIndex} pageCount={current.pageCount} isEmpty={current.isEmpty} data={data} profile={profile} />
            </motion.div>
          </AnimatePresence>
        )}
      </div>
      {slides.length > 1 ? <Chapters slides={slides} index={safeIndex} paused={paused} onSelect={setIndex} /> : null}
    </div>
  );
}

/** Where are we, what comes next? One field per topic; the current one fills up. */
function Chapters({ slides, index, paused, onSelect }: { slides: VirtualSlide[]; index: number; paused: boolean; onSelect: (index: number) => void }) {
  return (
    <nav className="tvx-chapters" aria-label="Themen">
      {slides.map((slide, i) => (
        <button key={`${slide.category}-${slide.pageIndex}`} type="button" tabIndex={-1} onClick={() => onSelect(i)} aria-current={i === index || undefined} className={i < index ? "is-done" : ""}>
          <span><i key={i === index ? "on" : "off"} style={i === index && !paused ? { animationDuration: `${slide.durationSeconds}s` } : undefined} data-run={(i === index && !paused) || undefined} /></span>
          <b>{TV_SLIDES[slide.category].chapter}{slide.pageCount > 1 ? ` ${slide.pageIndex + 1}` : ""}</b>
        </button>
      ))}
    </nav>
  );
}

function LayoutNodeView({ node, areas, ...rest }: ZoneProps & { node: TvLayoutNode; areas: Record<string, number> }) {
  if (node.kind === "zone") return <ZoneView zone={node} area={areas[node.id] ?? 1} {...rest} />;
  return (
    <div className={`tvx-split is-${node.direction}`}>
      <div style={{ flex: `${node.ratio} 1 0%` }}><LayoutNodeView node={node.first} areas={areas} {...rest} /></div>
      <div style={{ flex: `${1 - node.ratio} 1 0%` }}><LayoutNodeView node={node.second} areas={areas} {...rest} /></div>
    </div>
  );
}

function Stage({ profile, data, display, lastDataAt, isStale }: {
  profile: DisplayProfileConfig; data: DisplayDataResponse | null; display: DisplayIdentity; lastDataAt: Date | null; isStale: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [step, setStep] = useState<ZoneStep>({ dir: 1, n: 0 });
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasMeeting = Boolean(data?.meeting?.total);
  const layout = useMemo(() => {
    const stored = resolveLayout(profile.layoutConfig as TvLayoutNode | null | undefined, profile.slideConfig);
    return hasMeeting ? withMeetingSlide(stored) : stored;
  }, [profile.layoutConfig, profile.slideConfig, hasMeeting]);
  const areas = useMemo(() => computeZoneAreas(layout), [layout]);
  // The briefing alone does not count as content for the screensaver "only without data".
  const hasContent = useMemo(() => collectZones(layout).some((zone) => buildSlides(activeZoneItems(zone), profile, data).some((slide) => slide.category !== "daily_briefing"))
    || Boolean(data && [data.shiftOverview.groups, data.kpis.operational, data.kpis.workforce, data.escalations.pages, data.weeklyActions.pages].some((list) => list.length)), [layout, profile, data]);

  // By hand: the presentation waits on the chosen slide.
  const go = useCallback((dir: 1 | -1) => { setPaused(true); setStep((s) => ({ dir, n: s.n + 1 })); }, []);
  const resume = useCallback(() => { setStep((s) => ({ ...s, dir: 1 })); setPaused(false); }, []);

  useEffect(() => {
    const reveal = () => {
      setShowControls(true);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      controlsTimer.current = setTimeout(() => setShowControls(false), 4000);
    };
    const onKey = (e: KeyboardEvent) => {
      reveal();
      if (e.key === " ") { e.preventDefault(); setPaused((p) => !p); }
      else if (e.key === "ArrowRight" || e.key === "PageDown") go(1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1);
      else if (e.key === "Escape") resume();
      else if (e.key === "f" || e.key === "F") toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousemove", reveal);
    window.addEventListener("touchstart", reveal);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", reveal);
      window.removeEventListener("touchstart", reveal);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
    };
  }, [go, resume]);

  // "always" is the test mode, "when_empty" only runs without any content.
  if (profile.screensaverMode === "always" || (profile.screensaverMode === "when_empty" && data && !hasContent)) return <ScreensaverLogo />;

  return (
    <div className={`tvx dark ${showControls ? "" : "is-idle"}`}>
      <TopBar profile={profile} data={data} display={display} lastDataAt={lastDataAt} isStale={isStale} paused={paused} />
      <main><LayoutNodeView node={layout} areas={areas} data={data} profile={profile} paused={paused} step={step} /></main>
      <div className={`tvx-controls ${showControls ? "is-on" : ""}`} aria-hidden={!showControls}>
        <button type="button" onClick={() => go(-1)}><ChevronLeft aria-hidden="true" />Zurück</button>
        <button type="button" className="is-main" onClick={() => (paused ? resume() : setPaused(true))}>{paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}{paused ? "Weiterlaufen" : "Anhalten"}</button>
        <button type="button" onClick={() => go(1)}>Weiter<ChevronRight aria-hidden="true" /></button>
        <button type="button" onClick={toggleFullscreen}><Maximize aria-hidden="true" />Vollbild</button>
      </div>
    </div>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

/* ------------------- top bar: name, weather, share price, clock ------------------- */

const WEATHER: Array<[number, string, string]> = [
  [0, "Klar", "☀"], [2, "Heiter", "⛅"], [3, "Bedeckt", "☁"], [49, "Nebel", "🌫"], [67, "Regen", "🌧"], [77, "Schnee", "❄"], [82, "Schauer", "🌦"], [99, "Gewitter", "⛈"],
];

function TopBar({ profile, data, display, lastDataAt, isStale, paused }: {
  profile: DisplayProfileConfig; data: DisplayDataResponse | null; display: DisplayIdentity; lastDataAt: Date | null; isStale: boolean; paused: boolean;
}) {
  const now = new Date(useNow(1000));
  const timeZone = data?.shiftOverview.timeZone || "Europe/Berlin";
  const bar = data?.topBar;
  const weather = bar?.config.showWeather && bar.weather?.available ? bar.weather : null;
  const sky = WEATHER.find(([max]) => (weather?.current?.weatherCode ?? 100) <= max);
  const stock = bar?.config.showStock && bar.stock?.available && bar.stock.price != null ? bar.stock : null;
  const showClock = profile.showClock || Boolean(bar?.config.showClock);
  return (
    <header className="tvx-top">
      <div className="tvx-brand">
        <img src="/odin-assets/odin-go-hero.webp" alt="" draggable={false} />
        <b>{display.name}</b>
        {display.location ? <span>{display.location}</span> : null}
        {paused ? <em><Pause aria-hidden="true" />Angehalten</em> : null}
        {isStale && lastDataAt ? <em>Keine Verbindung, Stand {lastDataAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</em> : null}
      </div>
      <div className="tvx-info">
        {weather?.current?.temperature != null ? <span>{sky ? <i aria-hidden="true">{sky[2]}</i> : null}<b>{Math.round(weather.current.temperature)} °C</b>{[sky?.[1], weather.location?.city].filter(Boolean).join(", ")}</span> : null}
        {stock ? <span>{stock.symbol || "EQIX"}<b>{stock.price!.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {stock.currency ?? ""}</b>
          {stock.changePercent != null ? <strong className={stock.changePercent >= 0 ? "is-up" : "is-down"}>{stock.changePercent >= 0 ? "▲" : "▼"} {Math.abs(stock.changePercent).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %</strong> : null}</span> : null}
        {profile.showLastUpdated && lastDataAt && !isStale ? <span>Stand {lastDataAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</span> : null}
        {showClock ? <div className="tvx-clock"><span>{now.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone })}</span><b>{now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone })}</b></div> : null}
      </div>
    </header>
  );
}

/* ------------------------- sign-in and messages ------------------------- */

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
    <div className="tvx dark is-centered">
      <form onSubmit={submit} className="tvx-login">
        <img src="/odin-assets/odin-go-hero.webp" alt="" draggable={false} />
        <h1>TV-Bildschirm anmelden</h1>
        <p>Einmal das TV-Passwort eingeben. Danach läuft der Bildschirm von allein. Das Passwort bekommst du von deinem Team-Admin.</p>
        <label htmlFor="tv-password">TV-Passwort</label>
        <input id="tv-password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
        {error ? <div role="alert">{error}</div> : null}
        <button type="submit" disabled={busy || !password}>{busy ? "Wird geprüft" : "Bildschirm starten"}</button>
      </form>
    </div>
  );
}

function TvMessageScreen({ title, subtitle, spinner }: { title: string; subtitle: string; spinner?: boolean }) {
  return (
    <div className="tvx dark is-centered">
      <div className="tvx-message">{spinner ? <i aria-hidden="true" /> : null}<h1>{title}</h1><p>{subtitle}</p></div>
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
    <div className="tvx dark">
      <img
        ref={imgRef}
        src="/odin-assets/odin-go-hero.webp"
        alt="ODIN GO"
        draggable={false}
        className="absolute left-0 top-0 w-[min(28vw,520px)] select-none"
        style={{ willChange: "transform" }}
      />
    </div>
  );
}
