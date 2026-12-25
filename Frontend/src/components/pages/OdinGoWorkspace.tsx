import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { mayOpen } from "../shell/commandIndex";
import "../../styles/nav.css";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  Cloud,
  Droplets,
  Expand,
  FileText,
  FolderKanban,
  Gauge,
  HeartPulse,
  HelpCircle,
  House,
  Menu,
  Search,
  Lightbulb,
  ListChecks,
  LockKeyhole,
  MapPin,
  Minimize2,
  Moon,
  RefreshCw,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TrendingDown,
  TrendingUp,
  Vote,
  Wallet,
  Wind,
  X,
  MessagesSquare,
  UsersRound,
} from "lucide-react";
import { api } from "../../api/api";
import { fetchEqixHistory, fetchEqixQuote, type MarketHistory, type MarketQuote } from "../../api/market";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { useTheme } from "../ThemeProvider";
import { PageGuard } from "../../router/PageGuard";
import HeaderWorldClock from "../HeaderWorldClock";
import { isPanelVisible } from "../../hooks/usePanelVisible";
import { AnimatedWeatherIcon, weatherBackdropClass } from "../widgets/AnimatedWeatherIcon";
import { AnimatedNumber, Sparkline } from "../widgets/MotionWidgets";
import { OpsSkeleton } from "../operations/OpsKit";
import { setHelpMode, useHelpMode } from "../../utils/helpMode";
import { searchForNextPage, visibleLogAreas } from "../logs/logAreas";

const CommandSearch = lazy(() => import("../shell/CommandSearch"));
const Shiftplan = lazy(() => import("./Shiftplan"));
const ShiftplanDrafts = lazy(() => import("./ShiftplanDrafts"));
const PayrollPage = lazy(() => import("./PayrollPage"));
const Weekplan = lazy(() => import("./Weekplan"));
const TagesplanungPage = lazy(() => import("./TagesplanungPage"));
const UserPreferencesPage = lazy(() => import("./UserPreferencesPage"));
const AdminSettings = lazy(() => import("./AdminSettings"));
const ShiftplanControlCenter = lazy(() => import("./ShiftplanControlCenter"));
const Users = lazy(() => import("./Users"));
const ProjectsPage = lazy(() => import("./ProjectsPage"));
const JarvisNotifications = lazy(() => import("./JarvisNotifications"));
const FeedbackPage = lazy(() => import("./FeedbackPage"));
const ShiftHandover = lazy(() => import("./ShiftHandover"));
const TeamHandovers = lazy(() => import("./TeamHandovers"));
const PollsPanel = lazy(() => import("../PollsPanel").then((module) => ({ default: module.PollsPanel })));
const EqixHistoryPanel = lazy(() => import("../EqixHistoryPanel"));
const OperationsAdmin = lazy(() => import("./OperationsAdmin"));
const StartPage = lazy(() => import("./StartPage"));
const OperationsDashboard = lazy(() => import("./OperationsDashboard"));
const OdinSettings = lazy(() => import("./OdinSettings"));
const TeamLoadPage = lazy(() => import("./TeamLoadPage"));
const LogsPage = lazy(() => import("./LogsPage"));

type Staffing = { early: number; late: number; night: number };
type WorkspaceTab = { id: string; label: { de: string; en: string }; path: string; icon: LucideIcon; group: "primary" | "support" | "admin"; admin?: boolean; aliases?: string[] };
type WeatherHour = {
  time: string;
  temperature: number | null;
  apparentTemperature: number | null;
  weatherCode: number | null;
  precipitationProbability: number | null;
  windSpeed: number | null;
};
type WeatherDay = {
  date: string;
  weatherCode: number | null;
  temperatureMax: number | null;
  temperatureMin: number | null;
  precipitationProbability: number | null;
  windSpeedMax: number | null;
  sunrise?: string | null;
  sunset?: string | null;
};
type WeatherSnapshot = {
  available: boolean;
  location?: { city?: string; region?: string; country?: string; source?: "ip" | "fallback" };
  timezone?: string;
  current?: {
    temperature: number | null;
    apparentTemperature: number | null;
    weatherCode: number | null;
    windSpeed: number | null;
    isDay: boolean;
    asOf?: string | null;
  } | null;
  hourly?: WeatherHour[];
  daily?: WeatherDay[];
  stale?: boolean;
};

/**
 * The web version (browser, outside the Jarvis extension) is for supervisors and leads. Its navigation has three
 * top-level menus: Schichtplan and Operations (the same areas as in the extension) and a separate Einstellungen menu.
 * Personal areas (shift wishes, payroll, feedback) stay in the extension. The data is the same, so changes made on the
 * web are visible in the extension at once.
 */
const WEB_ALLOWED_TAB_IDS = new Set([
  "start",
  "shiftplan", "week", "day", "drafts",
  "overview", "operational", "workforce", "handover", "meeting", "team-handovers", "projects", "ideas", "escalations", "weekly-actions", "notifications", "polls",
  "settings", "admin", "generator", "users", "team-load", "operations-admin", "logs",
]);

/* Shared tab definitions: the extension and the web navigation use the same objects, so both stay identical. */
const SHIFTPLAN_CORE_TABS: WorkspaceTab[] = [
  { id: "shiftplan", label: { de: "Dienstplan", en: "Shift Plan" }, path: "/shiftplan", icon: CalendarDays, group: "primary" },
  { id: "week", label: { de: "Wochenplan", en: "Weekly Plan" }, path: "/week", icon: CalendarRange, group: "primary" },
  { id: "day", label: { de: "Tagesplan", en: "Daily Plan" }, path: "/day", icon: CalendarClock, group: "primary" },
];

const DRAFTS_TAB: WorkspaceTab = { id: "drafts", label: { de: "Entwürfe", en: "Drafts" }, path: "/drafts", icon: FileText, group: "support" };

const OPERATIONS_TABS: WorkspaceTab[] = [
  { id: "overview", label: { de: "Heute", en: "Today" }, path: "/operations/overview", icon: Gauge, group: "primary" },
  { id: "operational", label: { de: "Kennzahlen", en: "Key figures" }, path: "/operations/kennzahlen", aliases: ["/operations/operational", "/operations/workforce"], icon: BarChart3, group: "primary" },
  { id: "handover", label: { de: "Übergabe", en: "Handover" }, path: "/handover", icon: ArrowRightLeft, group: "primary" },
  { id: "meeting", label: { de: "Meeting", en: "Meeting" }, path: "/operations/meeting", icon: MessagesSquare, group: "primary" },
  { id: "escalations", label: { de: "Probleme", en: "Problems" }, path: "/operations/escalations", icon: AlertTriangle, group: "primary" },
  { id: "weekly-actions", label: { de: "Aufgaben", en: "Tasks" }, path: "/operations/weekly-actions", icon: ListChecks, group: "primary" },
  { id: "ideas", label: { de: "Ideen", en: "Ideas" }, path: "/operations/ideas", icon: Lightbulb, group: "primary" },
  { id: "projects", label: { de: "Projekte", en: "Projects" }, path: "/projects", icon: FolderKanban, group: "primary" },
  { id: "team-handovers", label: { de: "Andere Teams", en: "Other teams" }, path: "/team-handovers", icon: ClipboardList, group: "primary" },
  { id: "notifications", label: { de: "Mitteilungen", en: "Notifications" }, path: "/notifications", icon: Bell, group: "primary" },
  { id: "polls", label: { de: "Umfragen", en: "Surveys" }, path: "/polls", icon: Vote, group: "primary" },
];

const ADMIN_TABS: WorkspaceTab[] = [
  { id: "users", label: { de: "Mitarbeitende", en: "People" }, path: "/users", icon: UsersRound, group: "admin", admin: true },
  { id: "generator", label: { de: "Plan erstellen", en: "Create plan" }, path: "/generator", icon: Sparkles, group: "admin", admin: true },
  { id: "settings", label: { de: "Einstellungen", en: "Settings" }, path: "/einstellungen", aliases: ["/admin-settings"], icon: Settings, group: "admin", admin: true },
  { id: "team-load", label: { de: "Team-Belastung", en: "Team workload" }, path: "/team-load", icon: HeartPulse, group: "admin", admin: true },
  { id: "operations-admin", label: { de: "Operations verwalten", en: "Manage Operations" }, path: "/operations-admin", icon: Gauge, group: "admin", admin: true },
  { id: "logs", label: { de: "Logs", en: "Logs" }, path: "/logs", icon: ScrollText, group: "admin", admin: true },
];

/** Set to true as soon as the start page is finished: it becomes the first entry and the entry point. */
const START_READY: boolean = true;
const HOME = START_READY ? "start" : "shiftplan";
const START_TAB: WorkspaceTab = { id: "start", label: { de: "Start", en: "Start" }, path: "/start", icon: House, group: "primary" };
/* Feedback has no menu entry, the search finds it. */
const FEEDBACK_TAB: WorkspaceTab = { id: "feedback", label: { de: "Feedback geben", en: "Give feedback" }, path: "/feedback", icon: MessagesSquare, group: "support" };
/* The most important pages on a phone; the first four that the person may open are shown. */
const PHONE_TAB_IDS = ["start", "shiftplan", "preferences", "overview", "handover", "day"];

function useWide(query: string) {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setWide(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return wide;
}

type NavGroupId = "shiftplan" | "operations" | "admin" | "settings";
type NavGroup = { id: NavGroupId; label: { de: string; en: string }; icon: LucideIcon; items: WorkspaceTab[]; legacyPaths?: string[]; pinRight?: boolean };

/* Extension navigation: three top-level groups, the second row shows the items of the active group. */
const EXTENSION_NAV_GROUPS: NavGroup[] = [
  {
    id: "shiftplan", label: { de: "Schichtplan", en: "Shift Plan" }, icon: CalendarDays,
    items: [
      ...SHIFTPLAN_CORE_TABS,
      { id: "payroll", label: { de: "Abrechnung", en: "Payroll" }, path: "/payroll", icon: Wallet, group: "support" },
      { id: "preferences", label: { de: "Schichtwünsche", en: "Shift wishes" }, path: "/preferences", icon: SlidersHorizontal, group: "support" },
      DRAFTS_TAB,
    ],
  },
  {
    id: "operations", label: { de: "Operations", en: "Operations" }, icon: Gauge,
    legacyPaths: ["/operations"],
    items: OPERATIONS_TABS,
  },
  {
    id: "admin", label: { de: "Admin", en: "Admin" }, icon: LockKeyhole,
    legacyPaths: ["/logs"],
    items: ADMIN_TABS,
  },
];

/* Web navigation (supervisors and leads): Schichtplan and Operations, plus a separate Einstellungen menu on the right.
 * Admin pages keep their own PageGuard checks; the web login itself is the admin password. */
const WEB_NAV_GROUPS: NavGroup[] = [
  {
    id: "shiftplan", label: { de: "Schichtplan", en: "Shift Plan" }, icon: CalendarDays,
    items: [...SHIFTPLAN_CORE_TABS, DRAFTS_TAB],
  },
  {
    id: "operations", label: { de: "Operations", en: "Operations" }, icon: Gauge,
    legacyPaths: ["/operations"],
    items: OPERATIONS_TABS,
  },
  {
    id: "settings", label: { de: "Admin", en: "Admin" }, icon: LockKeyhole, pinRight: true,
    items: ADMIN_TABS,
  },
];

function navPathMatches(activePath: string, path: string) {
  return activePath === path || activePath.startsWith(`${path}/`);
}

const tabMatches = (activePath: string, tab: WorkspaceTab) => [tab.path, ...(tab.aliases ?? [])].some((path) => navPathMatches(activePath, path));

const TAB_HELP: Record<string, { de: string; en: string }> = {
  start: { de: "Dein Einstieg: das Wichtigste von heute und der schnelle Weg zu allen Seiten.", en: "Your entry point: the most important things today and the quick way to all pages." },
  shiftplan: { de: "Monatsansicht des Dienstplans. Hier siehst du alle Schichten, die Schichtzeiten, Warnungen, Feiertage und den Stand des letzten Excel-Uploads.", en: "Monthly shift-plan view. See all shifts, shift times, warnings, holidays, and the most recent Excel upload." },
  week: { de: "Wochenansicht für die operative Planung. Du kannst die Besetzung pro Tag prüfen, Rollen sehen und berechtigte Änderungen direkt für die Woche durchführen.", en: "Weekly operational planning view. Review daily coverage, see roles, and make authorised changes for the week." },
  day: { de: "Tagesansicht für den laufenden Betrieb. Sie zeigt die aktuelle Früh-, Spät- und Nachtschicht sowie deren Status und Besetzung.", en: "Daily operations view. It shows the current early, late, and night shifts along with their status and staffing." },
  overview: { de: "Der Tag auf einen Blick: was gerade Aufmerksamkeit braucht, wer im Dienst ist und wie die wichtigsten Kennzahlen stehen.", en: "The day at a glance: what needs attention, who is on duty and how the key figures stand." },
  operational: { de: "Alle Kennzahlen mit Ziel und Bewertung. Grün heißt: Ziel erreicht. Ein Klick auf eine Kennzahl erklärt sie und zeigt den Verlauf.", en: "All key figures with target and rating. Green means: target reached. A click explains the figure and shows its history." },
  meeting: { de: "Notizen aus euren Meetings: welches Thema, wer hat was gesagt und was ist seitdem passiert. Einzelne Themen könnt ihr auf dem TV zeigen.", en: "Notes of your meetings: which topic, who said what and what has happened since. Single topics can be shown on the TV." },
  escalations: { de: "Offene Probleme, um die sich jemand kümmern muss. Das Wichtigste steht oben.", en: "Open problems that somebody has to take care of. The most important one is at the top." },
  "weekly-actions": { de: "Aufgaben mit Zuständigen und Termin. Überfällige Aufgaben stehen oben.", en: "Tasks with owners and due dates. Overdue tasks are at the top." },
  ideas: { de: "Verbesserungsideen aus dem Team. Jede Person kann eine Idee eintragen.", en: "Improvement ideas from the team. Everybody can add an idea." },
  "team-handovers": { de: "Tickets und Arbeiten, die von anderen Teams übernommen oder an sie übergeben wurden.", en: "Tickets and work taken over from or handed to other teams." },
  users: { de: "Hier legst du Personen an, änderst Rollen und Wünsche und bestimmst, wer mitgeplant wird.", en: "Add people, change roles and wishes and decide who is planned." },
  generator: { de: "Hier erstellst du einen neuen Schichtplan, prüfst ihn und aktivierst ihn.", en: "Create a new shift plan, review it and activate it." },
  settings: { de: "Regeln für den Schichtplan: Besetzung, Grenzen, Schichten, Sonderregeln und Sicherheit.", en: "Rules of the shift plan: staffing, limits, shifts, special rules and security." },
  handover: { de: "Schichtübergaben für wichtige Informationen zwischen Teams und Schichten. Einträge können nach Erstellungsdatum eingesehen und verwaltet werden.", en: "Shift handovers for important information between teams and shifts. Entries can be reviewed and managed by creation date." },
  projects: { de: "Übersicht laufender Projekte, Zuständigkeiten und Fortschritte. Nutze diesen Bereich für Projektinformationen außerhalb der täglichen Schichtplanung.", en: "Overview of ongoing projects, responsibilities, and progress. Use this area for project information outside daily shift planning." },
  notifications: { de: "Erstelle und verwalte Benachrichtigungen für Mitarbeiter. Empfänger, Wiederholung und Status werden hier gepflegt.", en: "Create and manage employee notifications. Recipients, recurrence, and status are maintained here." },
  feedback: { de: "Melde Bugs oder Verbesserungsvorschläge, bei Bedarf mit Screenshot. Der Bearbeitungsstatus wird von der Administration nachverfolgt.", en: "Report bugs or improvement ideas, optionally with a screenshot. Administration tracks the processing status." },
  polls: { de: "Erstelle und beantworte Umfragen. Die Ansicht zeigt außerdem die Beteiligung aller berechtigten Mitarbeiter.", en: "Create and answer surveys. The view also shows participation among all eligible employees." },
  drafts: { de: "Hier entsteht der nächste Schichtplan. Alle können Schichten ändern, die Statistik zeigt, wie fair sie verteilt sind. Gültig wird der Plan erst, wenn er aktiviert ist.", en: "The next shift plan is prepared here. Everybody can change shifts and the statistics show how fairly they are spread. The plan becomes valid once it is activated." },
  payroll: { de: "Deine persönliche Gehaltsabrechnung als Näherung: Brutto, Abzüge und Netto, live aus deinem Dienstplan. Die Daten sind nur für dich lesbar (verschlüsselt).", en: "Your personal pay estimate: gross, deductions and net, live from your shift plan. The data is only readable by you (encrypted)." },
  preferences: { de: "Persönliche Einstellungen und Schichtpräferenzen. Harte Ausschlüsse und nicht verfügbare Tage werden bei der Planung berücksichtigt.", en: "Personal settings and shift preferences. Hard exclusions and unavailable days are respected during planning." },
  "team-load": { de: "Zeigt, wer besonders viele Nächte, Wochenenden oder lange Arbeitsphasen hat, und was du für einen Ausgleich tun kannst.", en: "Shows who has an unusual number of nights, weekends or long working stretches, and what you can do to balance it." },
  logs: { de: "Hier steht, wer wann was geändert hat: Einstellungen, von Hand geänderte Schichten und Operations. Die Seite ist nur zum Nachlesen.", en: "Who changed what and when: settings, shifts changed by hand and Operations. This page is for reading only." },
  "operations-admin": { de: "Hier trägst du Kennzahlen ein, verteilst Aufgaben und richtest den TV-Bildschirm ein.", en: "Enter key figures, assign tasks and set up the TV screen here." },
};

/** Placeholder in the shape of a page, so nothing jumps when the page arrives. */
function PageLoader() {
  return <div className="ops-page" aria-busy="true"><OpsSkeleton rows={1} /><OpsSkeleton rows={6} /></div>;
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function WeatherIcon({ code, isDay, className = "h-5 w-5", detailed = false }: { code?: number | null; isDay: boolean; className?: string; detailed?: boolean }) {
  return <AnimatedWeatherIcon code={code} isDay={isDay} className={className} detailed={detailed} />;
}

function formatDegree(value: number | null) {
  return value === null ? "–" : `${Math.round(value)}°`;
}

function formatUsd(value: number | null) {
  return value === null ? "–" : new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function formatCount(value: number | null) {
  return value === null ? "–" : String(Math.round(value));
}

function weatherDescription(code?: number | null) {
  if (code === 0) return "Klar";
  if (code === 1) return "Überwiegend klar";
  if (code === 2) return "Leicht bewölkt";
  if (code === 3) return "Bewölkt";
  if ([45, 48].includes(Number(code))) return "Nebel";
  if ([51, 53, 55, 56, 57].includes(Number(code))) return "Nieselregen";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(Number(code))) return "Regen";
  if ([71, 73, 75, 77, 85, 86].includes(Number(code))) return "Schnee";
  if ([95, 96, 99].includes(Number(code))) return "Gewitter";
  return "Wetterlage";
}

function degree(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}°` : "–";
}

function percent(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}%` : "–";
}

function forecastDayLabel(date: string, index: number, language: "de" | "en") {
  if (index === 0) return language === "de" ? "Heute" : "Today";
  if (index === 1) return language === "de" ? "Morgen" : "Tomorrow";
  return new Date(`${date}T12:00:00`).toLocaleDateString(language === "de" ? "de-DE" : "en-US", { weekday: "short" });
}

function TemperatureRange({ day, days }: { day: WeatherDay; days: WeatherDay[] }) {
  const mins = days.map((entry) => entry.temperatureMin).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const maxs = days.map((entry) => entry.temperatureMax).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!mins.length || !maxs.length || typeof day.temperatureMin !== "number" || typeof day.temperatureMax !== "number") {
    return <span className="odin-day-track h-1 w-12 rounded-full bg-slate-800" />;
  }
  const low = Math.min(...mins);
  const high = Math.max(...maxs);
  const span = high - low || 1;
  const left = ((day.temperatureMin - low) / span) * 100;
  const width = Math.max(8, ((day.temperatureMax - day.temperatureMin) / span) * 100);
  return (
    <span className="odin-day-track relative h-1 w-12 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
      <span
        className="odin-day-bar absolute inset-y-0 rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-orange-400"
        style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
      />
    </span>
  );
}

export default function OdinGoWorkspace() {
  const { user, isWebSession, canAccess } = useAuth();
  const webBlocked = (tabId: string, element: JSX.Element) => (
    isWebSession && !WEB_ALLOWED_TAB_IDS.has(tabId) ? <Navigate to={`../shiftplan${location.search}`} replace /> : element
  );
  const { language, languages, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [staffing, setStaffing] = useState<Staffing | null>(null);
  const [market, setMarket] = useState<MarketQuote | null>(null);
  const [marketHistory, setMarketHistory] = useState<MarketHistory | null>(null);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [headerRefreshing, setHeaderRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const [marketHistoryLoading, setMarketHistoryLoading] = useState(false);
  const [marketHistoryError, setMarketHistoryError] = useState("");
  const [languagePending, setLanguagePending] = useState(false);
  const weatherPanelRef = useRef<HTMLDivElement>(null);
  const marketPanelRef = useRef<HTMLDivElement>(null);
  const previousPriceRef = useRef<number | null>(null);
  const [priceFlash, setPriceFlash] = useState<{ direction: "up" | "down"; key: number } | null>(null);

  const sendBridgeMessage = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    if (window.parent !== window) window.parent.postMessage({ type, ...payload }, "*");
  }, []);

  const loadStaffing = useCallback(async () => {
    try {
      const { data } = await api.get("/odin-go/overview", { params: { date: localDateKey(new Date()) } });
      const next = data?.staffing || data;
      setStaffing({ early: Number(next?.early || 0), late: Number(next?.late || 0), night: Number(next?.night || 0) });
    } catch {
      // Keep the last valid values visible during a short network interruption.
    }
  }, []);

  const loadMarketAndWeather = useCallback(async () => {
    const [marketResult, weatherResult] = await Promise.allSettled([
      fetchEqixQuote(),
      api.get<WeatherSnapshot>("/odin-go/weather"),
    ]);
    if (marketResult.status === "fulfilled") setMarket(marketResult.value);
    if (weatherResult.status === "fulfilled") setWeather(weatherResult.value.data);
  }, []);

  const loadMarketHistory = useCallback(async () => {
    setMarketHistoryLoading(true);
    setMarketHistoryError("");
    try {
      const history = await fetchEqixHistory();
      setMarketHistory(history);
      if (!history.available || history.points.length < 2) setMarketHistoryError("Der 12-Monats-Verlauf ist momentan nicht verfügbar.");
    } catch {
      setMarketHistoryError("Der 12-Monats-Verlauf konnte nicht geladen werden.");
    } finally {
      setMarketHistoryLoading(false);
    }
  }, []);

  const refreshHeader = useCallback(async () => {
    setHeaderRefreshing(true);
    await Promise.allSettled([loadStaffing(), loadMarketAndWeather()]);
    setHeaderRefreshing(false);
  }, [loadMarketAndWeather, loadStaffing]);

  useEffect(() => {
    void refreshHeader();
    // The 12-month history only feeds the small header chart: it loads after the workspace is usable, not in competition with it.
    const historyTimer = window.setTimeout(() => { void loadMarketHistory(); }, 2500);
    // Polling pauses while the extension panel is closed and catches up when it opens.
    const staffingTimer = window.setInterval(() => { if (isPanelVisible()) void loadStaffing(); }, 60_000);
    const externalTimer = window.setInterval(() => { if (isPanelVisible()) void loadMarketAndWeather(); }, 5 * 60_000);
    const refreshOnShow = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.type !== "ODIN_GO_PANEL_VISIBLE" || event.data.visible === false) return;
      void loadStaffing();
      void loadMarketAndWeather();
    };
    window.addEventListener("message", refreshOnShow);
    return () => {
      window.removeEventListener("message", refreshOnShow);
      window.clearTimeout(historyTimer);
      window.clearInterval(staffingTimer);
      window.clearInterval(externalTimer);
    };
  }, [loadMarketAndWeather, loadMarketHistory, loadStaffing, refreshHeader]);

  useEffect(() => {
    const price = market?.available && typeof market.price === "number" && Number.isFinite(market.price) ? market.price : null;
    const previous = previousPriceRef.current;
    previousPriceRef.current = price;
    if (price === null || previous === null || price === previous) return;
    setPriceFlash({ direction: price > previous ? "up" : "down", key: Date.now() });
  }, [market]);

  useEffect(() => {
    if (!weatherOpen) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (!weatherPanelRef.current?.contains(event.target as Node)) setWeatherOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setWeatherOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [weatherOpen]);

  useEffect(() => {
    if (!marketOpen) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (!marketPanelRef.current?.contains(event.target as Node)) setMarketOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMarketOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [marketOpen]);

  useEffect(() => {
    sendBridgeMessage("ODIN_GO_ACTIVE_PATH", { path: `${location.pathname}${location.search}` });
  }, [location.pathname, location.search, sendBridgeMessage]);

  useEffect(() => {
    // The extension owns the window size and reports it after a (re)load; without
    // this the button shows "enlarge" while the window is already enlarged.
    if (window.parent === window) return undefined;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.type !== "ODIN_GO_EXPAND_STATE") return;
      setExpanded(event.data.expanded === true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    // Tell the extension that the React application (not just the iframe
    // document) finished loading. This prevents browser error pages from
    // being mistaken for a healthy ODIN GO instance.
    sendBridgeMessage("ODIN_GO_APP_READY");
  }, [sendBridgeMessage]);

  const openTab = (tab: WorkspaceTab) => {
    setSheetOpen(false);
    navigate(`/odin-go${tab.path}${searchForNextPage(location.search)}`);
  };

  const toggleExpanded = () => {
    const next = !expanded;
    setExpanded(next);
    sendBridgeMessage("ODIN_GO_TOGGLE_EXPAND", { expanded: next });
  };

  const activePath = location.pathname.replace(/^\/odin-go/, "") || `/${HOME}`;
  // Without any right for a log the entry is hidden; the other admin pages ask for the password.
  const showsLogs = visibleLogAreas(canAccess).length > 0;
  const navGroups = (isWebSession ? WEB_NAV_GROUPS : EXTENSION_NAV_GROUPS).map((group) => (
    group.items === ADMIN_TABS && !showsLogs ? { ...group, items: ADMIN_TABS.filter((tab) => tab.id !== "logs") } : group
  ));
  const activeNavGroup = navGroups.find((group) =>
    group.items.some((item) => tabMatches(activePath, item)) || (group.legacyPaths ?? []).some((path) => navPathMatches(activePath, path))
  ) ?? navGroups[0];
  const onStart = navPathMatches(activePath, START_TAB.path);
  const isGerman = language === "de";
  const roomForInfos = useWide("(min-width: 1920px)");
  const roomForCrew = useWide("(min-width: 1100px)");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMenuOpen(false);
        setSheetOpen(false);
        setSearchOpen(true);
      } else if (event.key === "Escape") { setMenuOpen(false); setSheetOpen(false); }
    };
    const onPointer = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, []);
  // Every page starts at its top.
  useLayoutEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; }, [activePath]);
  const openTabs = [...(START_READY ? [START_TAB] : []), ...navGroups.flatMap((group) => group.items), ...(isWebSession ? [] : [FEEDBACK_TAB])]
    .filter((tab) => mayOpen(tab.id, canAccess));
  const searchPages = openTabs.map((tab) => ({ id: tab.id, label: tab.label, path: tab.path, help: TAB_HELP[tab.id] }));
  const searchIcons = Object.fromEntries(openTabs.map((tab) => [tab.id, tab.icon]));
  const phoneTabs = PHONE_TAB_IDS.flatMap((id) => openTabs.filter((tab) => tab.id === id)).slice(0, 4);
  const usesFixedWorkspaceHeight = activePath === "/week" || activePath === "/day";
  const upcomingHours = (weather?.hourly || [])
    .filter((entry) => new Date(entry.time).getTime() >= Date.now() - 30 * 60 * 1000)
    .slice(0, 6);
  const forecastDays = (weather?.daily || []).slice(0, 7);
  const toggleMarket = () => {
    const next = !marketOpen;
    setMarketOpen(next);
    if (next) {
      setWeatherOpen(false);
      setClockOpen(false);
      if (!marketHistory && !marketHistoryLoading) void loadMarketHistory();
    }
  };

  const helpMode = useHelpMode();
  const activeTab = onStart ? START_TAB : activeNavGroup.items.find((tab) => tabMatches(activePath, tab));
  const activeHelp = activeTab ? TAB_HELP[activeTab.id] : undefined;
  // On a phone the pages scroll sideways: keep the open one visible.
  const pagesRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const bar = pagesRef.current;
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar && current && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2;
  }, [activeTab, language]);

  const renderWorkspaceTab = (tab: WorkspaceTab) => {
    const active = tab === activeTab;
    const Icon = tab.icon;
    const label = tab.label[language] || tab.label.de;
    return (
      <button key={tab.id} type="button" onClick={() => openTab(tab)} aria-current={active ? "page" : undefined} title={tab.admin ? `${label} · ${language === "de" ? "Geschützter Adminbereich" : "Protected admin area"}` : undefined}>
        <Icon aria-hidden="true" /><span>{label}</span>
      </button>
    );
  };

  const crew = (
    <div className="app-crew" role="group" aria-label={language === "de" ? "Heute im Dienst" : "On duty today"} title={language === "de" ? "So viele Personen sind heute im Dienst" : "Number of people on duty today"}>
          {([
            { key: "early", label: language === "de" ? "Früh" : "Early", value: staffing?.early },
            { key: "late", label: language === "de" ? "Spät" : "Late", value: staffing?.late },
            { key: "night", label: language === "de" ? "Nacht" : "Night", value: staffing?.night },
          ] as const).map((entry) => (
            <span key={entry.key}><i className={`sh-${entry.key}`} aria-hidden="true" /><em>{entry.label}</em><b><AnimatedNumber value={entry.value ?? null} format={formatCount} /></b></span>
          ))}
        </div>
  );
  const infos = (
    <>
        <div ref={marketPanelRef} className="relative">
          <button
            type="button"
            aria-expanded={marketOpen}
            aria-haspopup="dialog"
            onClick={toggleMarket}
            className={`odin-chip flex h-11 min-w-32 items-center gap-2 rounded-lg border px-2.5 text-left transition ${marketOpen ? "border-blue-400 ring-2 ring-blue-500/20" : "border-slate-700 hover:border-slate-500"}`}
            title={market?.asOf ? `EQIX · Stand ${new Date(market.asOf).toLocaleString("de-DE")}` : "Equinix Aktienkurs"}
          >
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-wider text-slate-400">
                <span className={`odin-live-dot ${market?.stale ? "bg-amber-400" : Number(market?.changePercent) >= 0 ? "bg-emerald-400" : "bg-red-400"}`} />
                EQIX
                {typeof market?.changePercent === "number" && Number.isFinite(market.changePercent) ? (
                  <span className={`flex items-center gap-0.5 ${market.changePercent >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {market.changePercent >= 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
                    {market.changePercent >= 0 ? "+" : ""}{market.changePercent.toFixed(2)}%
                  </span>
                ) : null}
              </div>
              <div className="relative -mx-1 mt-0.5 whitespace-nowrap rounded px-1 text-[12px] font-bold tabular-nums text-slate-100">
                {priceFlash ? <span key={priceFlash.key} aria-hidden="true" className={`absolute inset-0 rounded ${priceFlash.direction === "up" ? "odin-flash-up" : "odin-flash-down"}`} /> : null}
                <span className="relative">$<AnimatedNumber value={market?.available ? market.price : null} format={formatUsd} initialRatio={0.94} duration={1.2} /></span>
              </div>
            </div>
            <Sparkline
              values={(marketHistory?.points || []).slice(-60).map((point) => point.price)}
              positive={Number(marketHistory?.changePercent ?? market?.changePercent ?? 0) >= 0}
              className="hidden h-7 w-16 lg:block"
            />
            <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${marketOpen ? "rotate-180" : ""}`} />
          </button>

          {marketOpen ? (
            <Suspense fallback={<section role="dialog" aria-label="EQIX Aktienkurs der letzten 12 Monate" className="absolute right-0 top-[52px] z-50 flex h-80 w-[min(560px,calc(100vw-24px))] items-center justify-center rounded-xl border border-slate-600 bg-slate-950 text-sm text-slate-400 shadow-2xl"><RefreshCw className="mr-2 h-4 w-4 animate-spin" />Kursansicht wird geladen...</section>}>
              <EqixHistoryPanel market={market} history={marketHistory} loading={marketHistoryLoading} error={marketHistoryError} />
            </Suspense>
          ) : null}
        </div>

        <div ref={weatherPanelRef} className="relative">
          <button
            type="button"
            aria-expanded={weatherOpen}
            aria-haspopup="dialog"
            onClick={() => { setMarketOpen(false); setClockOpen(false); setWeatherOpen((open) => !open); }}
            className={`odin-chip flex h-11 min-w-32 items-center gap-2 rounded-lg border px-2.5 text-left transition ${weatherOpen ? "border-blue-400 ring-2 ring-blue-500/20" : "border-slate-700 hover:border-slate-500"}`}
            title={weather?.current ? `Gefühlt ${degree(weather.current.apparentTemperature)} · Wind ${degree(weather.current.windSpeed).replace("°", " km/h")}` : "Wetter wird geladen"}
          >
            {weather?.current ? <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} className="h-8 w-8" /> : <Cloud className="h-5 w-5 text-slate-500" />}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="whitespace-nowrap text-[13px] font-bold tabular-nums text-slate-100">{weather?.current ? <><AnimatedNumber value={weather.current.temperature} format={formatDegree} />C</> : "Wetter –"}</div>
              <div className="flex max-w-24 items-center gap-1 truncate text-[9px] text-slate-400"><MapPin className="h-2.5 w-2.5 shrink-0" />{weather?.location?.city || (language === "de" ? "Standort" : "Location")}</div>
            </div>
            <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${weatherOpen ? "rotate-180" : ""}`} />
          </button>

          {weatherOpen ? (
            <section role="dialog" aria-label="Wettervorhersage" className="absolute right-0 top-[52px] z-50 w-[min(520px,calc(100vw-24px))] animate-[odin-weather-panel-in_180ms_ease-out] overflow-hidden rounded-xl border border-slate-600 bg-slate-950 shadow-2xl shadow-black/60">
              <div className={`${weatherBackdropClass(weather?.current?.weatherCode, weather?.current?.isDay ?? true)} border-b border-slate-700 px-5 py-4`}>
                <div className="relative flex items-start justify-between gap-4">
                  <div className="odin-stagger">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-300"><MapPin className="h-3 w-3" />{weather?.location?.city || (language === "de" ? "Standort" : "Location")}</div>
                    <div className="mt-2 text-4xl font-semibold tabular-nums tracking-tight text-white"><AnimatedNumber value={weather?.current?.temperature ?? null} format={formatDegree} duration={1.1} />C</div>
                    <div className="mt-1 text-sm font-medium text-slate-100">{weatherDescription(weather?.current?.weatherCode)}</div>
                    <div className="mt-2 flex gap-3 text-[11px] text-slate-300">
                      <span>Gefühlt {degree(weather?.current?.apparentTemperature)}C</span>
                      <span className="flex items-center gap-1"><Wind className="h-3 w-3" />{degree(weather?.current?.windSpeed).replace("°", " km/h")}</span>
                    </div>
                  </div>
                  <WeatherIcon code={weather?.current?.weatherCode} isDay={weather?.current?.isDay ?? true} className="h-24 w-24 -my-2 drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)]" detailed />
                </div>
              </div>

              <div className="border-b border-slate-800 px-4 py-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{language === "de" ? "Heute · nächste Stunden" : "Today · next hours"}</div>
                {upcomingHours.length ? (
                  <div className="odin-stagger grid grid-cols-6 gap-1.5">
                    {upcomingHours.map((hour) => (
                      <div key={hour.time} className="rounded-lg border border-slate-800 bg-slate-900/70 px-1.5 py-2 text-center transition hover:-translate-y-0.5 hover:border-slate-600">
                        <div className="text-[9px] font-semibold text-slate-400">{new Date(hour.time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</div>
                        <div className="my-1 flex justify-center"><WeatherIcon code={hour.weatherCode} isDay={(() => { const h = new Date(hour.time).getHours(); return h >= 6 && h < 21; })()} className="h-7 w-7" /></div>
                        <div className="text-xs font-bold tabular-nums text-slate-100">{degree(hour.temperature)}C</div>
                        <div className="mt-1 flex items-center justify-center gap-0.5 text-[9px] text-blue-300"><Droplets className="h-2.5 w-2.5" />{percent(hour.precipitationProbability)}</div>
                      </div>
                    ))}
                  </div>
                ) : <div className="text-xs text-slate-500">Stundenprognose wird geladen.</div>}
              </div>

              <div className="px-4 py-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{language === "de" ? "Die nächsten Tage" : "Next days"}</div>
                <div className="odin-stagger space-y-1">
                  {forecastDays.map((day, index) => (
                    <div key={day.date} className="grid grid-cols-[64px_28px_1fr_110px_48px] items-center gap-2 rounded-md px-2 py-1.5 text-xs transition hover:bg-slate-900">
                      <span className="font-semibold text-slate-200">{forecastDayLabel(day.date, index, language)}</span>
                      <WeatherIcon code={day.weatherCode} isDay={true} className="h-6 w-6" />
                      <span className="truncate text-[10px] text-slate-400">{weatherDescription(day.weatherCode)}</span>
                      <span className="flex items-center justify-end gap-1.5 whitespace-nowrap font-bold tabular-nums text-slate-100">
                        <span className="text-slate-500">{degree(day.temperatureMin)}</span>
                        <TemperatureRange day={day} days={forecastDays} />
                        {degree(day.temperatureMax)}
                      </span>
                      <span className="flex items-center justify-end gap-1 text-[10px] text-blue-300"><Droplets className="h-3 w-3" />{percent(day.precipitationProbability)}</span>
                    </div>
                  ))}
                </div>
                {weather?.stale ? <div className="mt-2 text-[10px] text-amber-300">Zuletzt gespeicherte Wetterdaten. Aktualisierung läuft.</div> : null}
                <div className="mt-2 border-t border-slate-800 pt-2 text-right text-[9px] text-slate-600">Prognose: Open-Meteo</div>
              </div>
            </section>
          ) : null}
        </div>

        <div><HeaderWorldClock
          open={clockOpen}
          onOpenChange={setClockOpen}
          onBeforeOpen={() => { setMarketOpen(false); setWeatherOpen(false); }}
        /></div>
    </>
  );
  const languageSwitch = (
        <div className="app-lang" role="group" aria-label={language === "de" ? "Sprache auswählen" : "Choose language"}>
          {languages.map((option) => (
            <button
              key={option.code}
              type="button"
              disabled={languagePending}
              aria-pressed={language === option.code}
              onClick={async () => {
                if (language === option.code) return;
                setLanguagePending(true);
                try { await setLanguage(option.code); } finally { setLanguagePending(false); }
              }}
              title={option.nativeLabel}
              aria-label={option.nativeLabel}
            >
              {option.shortLabel}
            </button>
          ))}
        </div>
  );

  return (
    <div className="odin-go-workspace-shell flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="app-head nv-head">
        <div className="app-brand">
          <img src="/odin-assets/odin-go-hero.webp" alt="ODIN GO" />
          <div><b>ODIN GO</b></div>
        </div>

        <nav className="nv-areas" aria-label={isGerman ? "Bereiche" : "Areas"}>
          {START_READY ? <button type="button" onClick={() => openTab(START_TAB)} aria-current={onStart ? "page" : undefined}><House aria-hidden="true" /><span>Start</span></button> : null}
          {navGroups.map((group) => {
            const Icon = group.icon;
            return (
              <button key={group.id} type="button" onClick={() => openTab(group.items[0])} aria-current={!onStart && group.id === activeNavGroup.id ? "true" : undefined}>
                <Icon aria-hidden="true" /><span>{group.label[language] || group.label.de}</span>
              </button>
            );
          })}
        </nav>

        <button type="button" className="nv-find" onClick={() => setSearchOpen(true)} aria-haspopup="dialog" aria-label={isGerman ? "Suche: Was möchtest du tun?" : "Search: What would you like to do?"}>
          <Search aria-hidden="true" /><span className="is-long">{isGerman ? "Was möchtest du tun?" : "What would you like to do?"}</span><span className="is-short">{isGerman ? "Suchen" : "Search"}</span><kbd>{isGerman ? "Strg K" : "Ctrl K"}</kbd>
        </button>

        {roomForCrew ? crew : null}
        {roomForInfos ? <div className="nv-infos">{infos}</div> : null}

        <div className="nv-tools">
          <button type="button" className="nv-wide" aria-pressed={helpMode} onClick={() => setHelpMode(!helpMode)} title={isGerman ? "Erklärungen ein- oder ausblenden" : "Show or hide explanations"}><HelpCircle aria-hidden="true" />{isGerman ? "Hilfe" : "Help"}</button>
          <div ref={menuRef} className="nv-menu">
            <button type="button" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={() => setMenuOpen((open) => !open)} title={isGerman ? "Wetter, Uhrzeit, Kurs, Sprache und Aussehen" : "Weather, time, share price, language and look"}><Menu aria-hidden="true" />{isGerman ? "Menü" : "Menu"}</button>
            {menuOpen ? (
              <section className="nv-panel" aria-label={isGerman ? "Menü" : "Menu"}>
                {user.isAdmin ? <div><span className="app-admin">Admin</span></div> : null}
                {roomForCrew ? null : <><h2>{isGerman ? "Heute im Dienst" : "On duty today"}</h2>{crew}</>}
                {roomForInfos ? null : <><h2>{isGerman ? "Kurs, Wetter und Uhrzeit" : "Share price, weather and time"}</h2><div className="nv-infos">{infos}</div></>}
                <h2>{isGerman ? "Sprache und Ansicht" : "Language and view"}</h2>
                {languageSwitch}
                <div className="nv-acts">
                  <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}{theme === "light" ? (isGerman ? "Dunkles Aussehen" : "Dark look") : (isGerman ? "Helles Aussehen" : "Light look")}</button>
                  <button type="button" aria-pressed={helpMode} onClick={() => setHelpMode(!helpMode)}><HelpCircle aria-hidden="true" />{helpMode ? (isGerman ? "Erklärungen ausblenden" : "Hide explanations") : (isGerman ? "Erklärungen einblenden" : "Show explanations")}</button>
                  <button type="button" onClick={() => void refreshHeader()}><RefreshCw className={headerRefreshing ? "animate-spin" : ""} aria-hidden="true" />{isGerman ? "Infos neu laden" : "Reload information"}</button>
                  {isWebSession ? null : <button type="button" onClick={toggleExpanded}>{expanded ? <Minimize2 aria-hidden="true" /> : <Expand aria-hidden="true" />}{expanded ? (isGerman ? "Fenster verkleinern" : "Make window smaller") : (isGerman ? "Fenster vergrößern" : "Enlarge window")}</button>}
                </div>
              </section>
            ) : null}
          </div>
          {/* Closing only makes sense inside the Jarvis extension overlay. */}
          {isWebSession ? null : <button type="button" onClick={() => sendBridgeMessage("ODIN_GO_CLOSE")} title={isGerman ? "ODIN GO schließen" : "Close ODIN GO"} aria-label={isGerman ? "ODIN GO schließen" : "Close ODIN GO"}><X aria-hidden="true" /></button>}
        </div>
      </header>

      {onStart ? null : <nav className="app-nav nv-pages" aria-label={isGerman ? "Seiten" : "Pages"}>
        <div ref={pagesRef} className="app-nav-pages">{activeNavGroup.items.map(renderWorkspaceTab)}</div>
      </nav>}

      <main ref={mainRef} className={`odin-go-workspace-main min-h-0 min-w-0 flex-1 bg-slate-950 ${usesFixedWorkspaceHeight ? "overflow-hidden" : "overflow-y-auto"}`}>
        {helpMode && activeHelp && !usesFixedWorkspaceHeight ? <div className="app-help"><HelpCircle aria-hidden="true" /><p><b>{activeTab?.label[language] || activeTab?.label.de}:</b> {activeHelp[language] || activeHelp.de} {language === "de" ? "Die kleinen Fragezeichen erklären einzelne Felder." : "The small question marks explain single fields."}</p></div> : null}
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route index element={<Navigate to={`${HOME}${location.search}`} replace />} />
            <Route path="shiftplan" element={<PageGuard pageKey="shiftplan"><Shiftplan /></PageGuard>} />
            <Route path="drafts" element={<PageGuard pageKey="shiftplan_drafts"><ShiftplanDrafts /></PageGuard>} />
            <Route path="week" element={<PageGuard pageKey="shiftplan"><div className="h-full min-h-0 overflow-hidden"><Weekplan /></div></PageGuard>} />
            <Route path="day" element={<PageGuard pageKey="shiftplan"><div className="h-full min-h-0 overflow-hidden"><TagesplanungPage /></div></PageGuard>} />
            <Route path="operations" element={<PageGuard pageKey="operations"><OperationsDashboard /></PageGuard>} />
            <Route path="start" element={<StartPage />} />
            <Route path="operations/overview" element={<PageGuard pageKey="operations"><OperationsDashboard view="overview" /></PageGuard>} />
            <Route path="operations/shift-overview" element={<PageGuard pageKey="operations"><OperationsDashboard view="shift-overview" /></PageGuard>} />
            <Route path="operations/kennzahlen" element={<PageGuard pageKey="operations"><OperationsDashboard view="kpis" /></PageGuard>} />
            <Route path="operations/operational" element={<PageGuard pageKey="operations"><OperationsDashboard view="operational" /></PageGuard>} />
            <Route path="operations/workforce" element={<PageGuard pageKey="operations"><OperationsDashboard view="workforce" /></PageGuard>} />
            <Route path="operations/meeting" element={<PageGuard pageKey="operations"><OperationsDashboard view="meeting" /></PageGuard>} />
            <Route path="operations/escalations" element={<PageGuard pageKey="operations"><OperationsDashboard view="escalations" /></PageGuard>} />
            <Route path="operations/ideas" element={<PageGuard pageKey="operations"><OperationsDashboard view="ideas" /></PageGuard>} />
            <Route path="operations/weekly-actions" element={<PageGuard pageKey="operations"><OperationsDashboard view="weekly-actions" /></PageGuard>} />
            <Route path="operations/notizen" element={<PageGuard pageKey="operations"><OperationsDashboard view="notes" /></PageGuard>} />
            <Route path="einstellungen" element={<OdinSettings />} />
            <Route path="handover" element={webBlocked("handover", <ShiftHandover />)} />
            <Route path="team-handovers" element={webBlocked("team-handovers", <TeamHandovers />)} />
            <Route path="preferences" element={isWebSession ? <Navigate to={`../shiftplan${location.search}`} replace /> : <PageGuard pageKey="settings"><UserPreferencesPage /></PageGuard>} />
            <Route path="payroll" element={isWebSession ? <Navigate to={`../shiftplan${location.search}`} replace /> : <PageGuard pageKey="settings"><PayrollPage /></PageGuard>} />
            <Route path="admin-settings" element={webBlocked("admin", <PageGuard pageKey="admin_settings" min="write"><AdminSettings /></PageGuard>)} />
            <Route path="generator" element={<PageGuard pageKey="shiftplan_control" min="write"><ShiftplanControlCenter /></PageGuard>} />
            <Route path="users" element={<PageGuard pageKey="user_management" min="write"><Users /></PageGuard>} />
            <Route path="operations-admin" element={webBlocked("operations-admin", <PageGuard pageKey="operations_admin" min="write"><OperationsAdmin /></PageGuard>)} />
            <Route path="team-load" element={webBlocked("team-load", <PageGuard pageKey="admin_settings"><TeamLoadPage /></PageGuard>)} />
            <Route path="logs" element={webBlocked("logs", <PageGuard pageKey="admin_settings" anyOf={[{ pageKey: "protokoll" }, { pageKey: "operations_admin", min: "write" }]}><LogsPage /></PageGuard>)} />
            <Route path="projects" element={<ProjectsPage />} />
             <Route path="notifications" element={<JarvisNotifications />} />
             <Route path="feedback" element={webBlocked("feedback", <FeedbackPage />)} />
             <Route path="polls" element={<PollsPanel />} />
            <Route path="*" element={<Navigate to={`shiftplan${location.search}`} replace />} />
          </Routes>
        </Suspense>
      </main>

      <nav className="nv-bottom" aria-label={isGerman ? "Wichtigste Seiten" : "Main pages"}>
        {phoneTabs.map(renderWorkspaceTab)}
        <button type="button" aria-expanded={sheetOpen} aria-haspopup="dialog" onClick={() => setSheetOpen(true)}><Menu aria-hidden="true" /><span>{isGerman ? "Mehr" : "More"}</span></button>
      </nav>
      {sheetOpen ? (
        <div className="nv-layer is-sheet" onMouseDown={(event) => { if (event.target === event.currentTarget) setSheetOpen(false); }}>
          <div className="nv-sheet" role="dialog" aria-modal="true" aria-label={isGerman ? "Alle Seiten" : "All pages"}>
            <header><h2>{isGerman ? "Alle Seiten" : "All pages"}</h2><button type="button" autoFocus className="ops-icon-btn" onClick={() => setSheetOpen(false)} title={isGerman ? "Schließen" : "Close"} aria-label={isGerman ? "Schließen" : "Close"}><X aria-hidden="true" /></button></header>
            {navGroups.map((group) => <section key={group.id}><h3>{group.label[language] || group.label.de}</h3><div>{group.items.map(renderWorkspaceTab)}</div></section>)}
          </div>
        </div>
      ) : null}
      {searchOpen ? <Suspense fallback={null}><CommandSearch pages={searchPages} icons={searchIcons} language={language} onClose={() => setSearchOpen(false)} onOpen={(path) => { setSearchOpen(false); navigate(`/odin-go${path}${searchForNextPage(location.search)}`); }} /></Suspense> : null}
    </div>
  );
}
