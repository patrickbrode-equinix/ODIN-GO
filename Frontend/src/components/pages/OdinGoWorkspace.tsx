import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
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
  HelpCircle,
  Lightbulb,
  ListChecks,
  LockKeyhole,
  MapPin,
  Minimize2,
  Moon,
  RefreshCw,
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
} from "lucide-react";
import { api } from "../../api/api";
import { fetchEqixHistory, fetchEqixQuote, type MarketHistory, type MarketQuote } from "../../api/market";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { FlagIcon } from "../FlagIcon";
import { useTheme } from "../ThemeProvider";
import { PageGuard } from "../../router/PageGuard";
import HeaderWorldClock from "../HeaderWorldClock";
import { isPanelVisible } from "../../hooks/usePanelVisible";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { AnimatedWeatherIcon, weatherBackdropClass } from "../widgets/AnimatedWeatherIcon";
import { AnimatedNumber, Sparkline } from "../widgets/MotionWidgets";
import { FieldHelp } from "../ui/FieldHelp";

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
const OperationsDashboard = lazy(() => import("./OperationsDashboard"));
const OdinSettings = lazy(() => import("./OdinSettings"));

type Staffing = { early: number; late: number; night: number };
type WorkspaceTab = { id: string; label: { de: string; en: string }; path: string; icon: LucideIcon; group: "primary" | "support" | "admin"; admin?: boolean };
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
  "shiftplan", "week", "day", "drafts",
  "overview", "operational", "workforce", "handover", "team-handovers", "projects", "ideas", "escalations", "weekly-actions", "notifications", "polls",
  "settings", "admin", "generator", "users", "operations-admin",
]);

/* Shared tab definitions: the extension and the web navigation use the same objects, so both stay identical. */
const SHIFTPLAN_CORE_TABS: WorkspaceTab[] = [
  { id: "shiftplan", label: { de: "Dienstplan", en: "Shift Plan" }, path: "/shiftplan", icon: CalendarDays, group: "primary" },
  { id: "week", label: { de: "Wochenplan", en: "Weekly Plan" }, path: "/week", icon: CalendarRange, group: "primary" },
  { id: "day", label: { de: "Tagesplan", en: "Daily Plan" }, path: "/day", icon: CalendarClock, group: "primary" },
];

const DRAFTS_TAB: WorkspaceTab = { id: "drafts", label: { de: "Entwürfe", en: "Drafts" }, path: "/drafts", icon: FileText, group: "support" };

const OPERATIONS_TABS: WorkspaceTab[] = [
  { id: "overview", label: { de: "Übersicht", en: "Overview" }, path: "/operations/overview", icon: Gauge, group: "primary" },
  { id: "operational", label: { de: "Operative Performance", en: "Operational Performance" }, path: "/operations/operational", icon: ClipboardList, group: "primary" },
  { id: "workforce", label: { de: "Workforce", en: "Workforce" }, path: "/operations/workforce", icon: Activity, group: "primary" },
  { id: "handover", label: { de: "Schichtübergabe", en: "Shift Handover" }, path: "/handover", icon: ArrowRightLeft, group: "primary" },
  { id: "team-handovers", label: { de: "Fremdteam-Tickets", en: "Other Team Tickets" }, path: "/team-handovers", icon: ClipboardList, group: "primary" },
  { id: "projects", label: { de: "Projekte", en: "Projects" }, path: "/projects", icon: FolderKanban, group: "primary" },
  { id: "ideas", label: { de: "Ideen", en: "Ideas" }, path: "/operations/ideas", icon: Lightbulb, group: "primary" },
  { id: "escalations", label: { de: "Eskalationen", en: "Escalations" }, path: "/operations/escalations", icon: AlertTriangle, group: "primary" },
  { id: "weekly-actions", label: { de: "Weekly Actions", en: "Weekly Actions" }, path: "/operations/weekly-actions", icon: ListChecks, group: "primary" },
  { id: "notifications", label: { de: "Notifications", en: "Notifications" }, path: "/notifications", icon: Bell, group: "primary" },
  { id: "polls", label: { de: "Umfragen", en: "Surveys" }, path: "/polls", icon: Vote, group: "primary" },
];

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
    legacyPaths: ["/admin-settings", "/operations-admin"],
    items: [
      { id: "users", label: { de: "Benutzerverwaltung", en: "User Management" }, path: "/users", icon: LockKeyhole, group: "admin", admin: true },
      { id: "generator", label: { de: "Generator", en: "Generator" }, path: "/generator", icon: Sparkles, group: "admin", admin: true },
      { id: "settings", label: { de: "Einstellungen", en: "Settings" }, path: "/einstellungen", icon: Settings, group: "admin", admin: true },
    ],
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
    id: "settings", label: { de: "Einstellungen", en: "Settings" }, icon: Settings, pinRight: true,
    items: [
      { id: "settings", label: { de: "Alle Einstellungen", en: "All settings" }, path: "/einstellungen", icon: Settings, group: "admin", admin: true },
      { id: "admin", label: { de: "Admin-Einstellungen", en: "Admin Settings" }, path: "/admin-settings", icon: LockKeyhole, group: "admin", admin: true },
      { id: "generator", label: { de: "Generator", en: "Generator" }, path: "/generator", icon: Sparkles, group: "admin", admin: true },
      { id: "users", label: { de: "Benutzerverwaltung", en: "User Management" }, path: "/users", icon: LockKeyhole, group: "admin", admin: true },
      { id: "operations-admin", label: { de: "Operations-Verwaltung", en: "Operations Admin" }, path: "/operations-admin", icon: Gauge, group: "admin", admin: true },
    ],
  },
];

function navPathMatches(activePath: string, path: string) {
  return activePath === path || activePath.startsWith(`${path}/`);
}

const TAB_HELP: Record<string, { de: string; en: string }> = {
  shiftplan: { de: "Monatsansicht des Dienstplans. Hier siehst du alle Schichten, die Schichtzeiten, Warnungen, Feiertage und den Stand des letzten Excel-Uploads.", en: "Monthly shift-plan view. See all shifts, shift times, warnings, holidays, and the most recent Excel upload." },
  week: { de: "Wochenansicht für die operative Planung. Du kannst die Besetzung pro Tag prüfen, Rollen sehen und berechtigte Änderungen direkt für die Woche durchführen.", en: "Weekly operational planning view. Review daily coverage, see roles, and make authorised changes for the week." },
  day: { de: "Tagesansicht für den laufenden Betrieb. Sie zeigt die aktuelle Früh-, Spät- und Nachtschicht sowie deren Status und Besetzung.", en: "Daily operations view. It shows the current early, late, and night shifts along with their status and staffing." },
  operations: { de: "KPIs, Schichtübergabe, Eskalationen, Verbesserungsideen und Weekly Actions auf einen Blick. Nur Leseansicht, Details öffnen sich beim Antippen.", en: "KPIs, shift handover, escalations, improvement ideas and weekly actions at a glance. Read-only, tap for details." },
  handover: { de: "Schichtübergaben für wichtige Informationen zwischen Teams und Schichten. Einträge können nach Erstellungsdatum eingesehen und verwaltet werden.", en: "Shift handovers for important information between teams and shifts. Entries can be reviewed and managed by creation date." },
  projects: { de: "Übersicht laufender Projekte, Zuständigkeiten und Fortschritte. Nutze diesen Bereich für Projektinformationen außerhalb der täglichen Schichtplanung.", en: "Overview of ongoing projects, responsibilities, and progress. Use this area for project information outside daily shift planning." },
  notifications: { de: "Erstelle und verwalte Benachrichtigungen für Mitarbeiter. Empfänger, Wiederholung und Status werden hier gepflegt.", en: "Create and manage employee notifications. Recipients, recurrence, and status are maintained here." },
  feedback: { de: "Melde Bugs oder Verbesserungsvorschläge, bei Bedarf mit Screenshot. Der Bearbeitungsstatus wird von der Administration nachverfolgt.", en: "Report bugs or improvement ideas, optionally with a screenshot. Administration tracks the processing status." },
  polls: { de: "Erstelle und beantworte Umfragen. Die Ansicht zeigt außerdem die Beteiligung aller berechtigten Mitarbeiter.", en: "Create and answer surveys. The view also shows participation among all eligible employees." },
  drafts: { de: "Prüfe erzeugte Planentwürfe vor der Übernahme. Sichtbar sind Wochentage, Schichtzeiten, Soll-/Ist-Stunden, Kommentare und Freigaben.", en: "Review generated schedule drafts before activation. Weekdays, shift times, target/actual hours, comments, and approvals are shown." },
  payroll: { de: "Deine persönliche Gehaltsabrechnung als Näherung: Brutto, Abzüge und Netto, live aus deinem Dienstplan. Die Daten sind nur für dich lesbar (verschlüsselt).", en: "Your personal pay estimate: gross, deductions and net, live from your shift plan. The data is only readable by you (encrypted)." },
  preferences: { de: "Persönliche Einstellungen und Schichtpräferenzen. Harte Ausschlüsse und nicht verfügbare Tage werden bei der Planung berücksichtigt.", en: "Personal settings and shift preferences. Hard exclusions and unavailable days are respected during planning." },
  admin: { de: "Zentrale Administration für Schichtregeln, Sicherheit, Wellbeing, Systemoptionen und Protokolle.", en: "Central administration for shift rules, security, wellbeing, system options, and audit logs." },
  generator: { de: "Erstelle, prüfe und übernimm Schichtplanentwürfe. Der Generator berücksichtigt Arbeitszeit, harte Ausschlüsse und die hinterlegten Planungsregeln.", en: "Create, review, and activate schedule drafts. The generator considers working hours, hard exclusions, and configured planning rules." },
  users: { de: "Verwalte Mitarbeiter, Zugriffe, Namen und E-Mail-Adressen. Hier werden auch Einstellungen ausgewählter Mitarbeiter gepflegt.", en: "Manage employees, access, names, and email addresses. Settings for selected employees are maintained here as well." },
  "operations-admin": { de: "Zentrale Verwaltung von KPIs, Schichtübergabe, Eskalationen, Verbesserungsideen, Weekly Actions und der TV-Anzeige.", en: "Central management of KPIs, shift handover, escalations, improvement ideas, weekly actions, and the TV display." },
};

function PageLoader() {
  return <div className="flex min-h-64 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" /></div>;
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
  const { user, isWebSession } = useAuth();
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
  const [helpTabId, setHelpTabId] = useState<string | null>(null);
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
    const search = location.search;
    navigate(`/odin-go${tab.path}${search}`);
  };

  const toggleExpanded = () => {
    const next = !expanded;
    setExpanded(next);
    sendBridgeMessage("ODIN_GO_TOGGLE_EXPAND", { expanded: next });
  };

  const activePath = location.pathname.replace(/^\/odin-go/, "") || "/shiftplan";
  const navGroups = isWebSession ? WEB_NAV_GROUPS : EXTENSION_NAV_GROUPS;
  const activeNavGroup = navGroups.find((group) =>
    group.items.some((item) => navPathMatches(activePath, item.path)) || (group.legacyPaths ?? []).some((path) => navPathMatches(activePath, path))
  ) ?? navGroups[0];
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

  const renderWorkspaceTab = (tab: WorkspaceTab) => {
    const active = activePath === tab.path || activePath.startsWith(`${tab.path}/`);
    const Icon = tab.icon;
    const label = tab.label[language] || tab.label.de;
    // Enterprise tabs: one neutral style for every area, the active tab is marked by an underline.
    const buttonClass = isWebSession
      ? `rounded-lg border transition-colors duration-200 ${active ? "border-blue-500/50 bg-blue-600/20 font-semibold text-white" : "border-transparent text-slate-300 hover:border-white/10 hover:bg-white/5 hover:text-white"}`
      : active ? "liquid-tab is-active" : "liquid-tab";
    const help = TAB_HELP[tab.id];

    return (
      <div key={tab.id} className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => openTab(tab)}
          aria-current={active ? "page" : undefined}
          title={tab.admin ? `${label} · ${language === "de" ? "Geschützter Adminbereich" : "Protected admin area"}` : label}
          className={`group flex h-8 items-center gap-2 whitespace-nowrap px-3 text-[13px] font-medium ${buttonClass}`}
        >
          <Icon className="h-4 w-4 opacity-80" />
          <span>{label}</span>
        </button>
        {help ? (
          <Popover open={helpTabId === tab.id} onOpenChange={(open) => setHelpTabId(open ? tab.id : null)}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={language === "de" ? `Hilfe zu ${label}` : `Help for ${label}`}
                className="flex h-5 w-5 items-center justify-center rounded text-slate-500 transition hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60"
              >
                <HelpCircle className="h-3 w-3" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="bottom" align="start" className="z-[120] w-80 border-slate-600 bg-slate-950 p-3 text-slate-100 shadow-2xl shadow-black/60">
              <div className="text-xs font-bold text-sky-200">{label}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{help[language] || help.de}</p>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
    );
  };

  return (
    <div className="odin-go-workspace-shell flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="relative z-40 flex h-16 shrink-0 items-center gap-3 border-b border-white/10 bg-slate-900/90 px-5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-3">
          <div className="odin-go-logo-shell flex h-14 w-[88px] shrink-0 items-center justify-center overflow-hidden" aria-hidden="true">
            <img src="/odin-assets/odin-go-hero.png" alt="" className="h-14 w-auto max-w-none object-contain" />
          </div>
          <div className="min-w-0 border-l border-slate-700 pl-3">
            <div className="truncate text-sm font-semibold text-white">ODIN GO</div>
            <div className="truncate text-xs text-slate-400">{language === "de" ? "Zentraler Arbeitsbereich" : "Central Workspace"}</div>
          </div>
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-1.5" aria-label="Aktuelle Personalstärke">
          {([
            { key: "early", label: language === "de" ? "Früh" : "Early", value: staffing?.early, dot: "bg-orange-400", ring: "border-l-orange-500" },
            { key: "late", label: language === "de" ? "Spät" : "Late", value: staffing?.late, dot: "bg-yellow-300", ring: "border-l-yellow-400" },
            { key: "night", label: language === "de" ? "Nacht" : "Night", value: staffing?.night, dot: "bg-blue-400", ring: "border-l-blue-500" },
          ] as const).map((entry) => (
            <span key={entry.key} className="odin-chip flex h-11 min-w-[58px] flex-col justify-center rounded-md border border-slate-700 px-2.5 leading-tight">
              <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                <span className={`h-1.5 w-1.5 rounded-full ${entry.dot}`} />{entry.label}
              </span>
              <AnimatedNumber value={entry.value ?? null} format={formatCount} className="text-sm font-bold tabular-nums text-slate-100" />
            </span>
          ))}
        </div>

        <div ref={marketPanelRef} className="relative hidden md:block">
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

        <div ref={weatherPanelRef} className="relative hidden md:block">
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

        <HeaderWorldClock
          open={clockOpen}
          onOpenChange={setClockOpen}
          onBeforeOpen={() => { setMarketOpen(false); setWeatherOpen(false); }}
        />

        <div className="hidden max-w-40 truncate text-xs text-slate-300 2xl:block">{user.displayName}</div>
        {user.isAdmin ? <span className="hidden items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-[10px] font-bold text-blue-300 sm:inline-flex"><LockKeyhole className="h-3 w-3" />Admin</span> : null}
        <div className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-950 p-1" aria-label="Sprache auswählen">
          {languages.map((option) => (
            <button
              key={option.code}
              type="button"
              disabled={languagePending || language === option.code}
              onClick={async () => {
                if (language === option.code) return;
                setLanguagePending(true);
                try { await setLanguage(option.code); } finally { setLanguagePending(false); }
              }}
              className={`flex h-7 items-center gap-1 rounded px-1.5 text-[9px] font-bold transition ${language === option.code ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}
              title={option.nativeLabel}
              aria-label={option.nativeLabel}
            >
              <FlagIcon code={option.code} />
              <span>{option.shortLabel}</span>
            </button>
          ))}
        </div>
        <FieldHelp text={language === "de" ? "Wählt die Sprache der Oberfläche. Die Auswahl gilt sofort in der ganzen App." : "Chooses the interface language. The change applies immediately across the whole app."} />
        <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} className="rounded-md border border-slate-600 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700" title={theme === "light" ? "Dunkelmodus" : "Light mode"} aria-label={theme === "light" ? "Dunkelmodus" : "Light mode"}>
          {theme === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <FieldHelp text={language === "de" ? "Wechselt zwischen hellem und dunklem Design. Die Auswahl gilt für alle Bereiche der App." : "Switches between light and dark design. The choice applies to all areas of the app."} />
        <button type="button" onClick={() => void refreshHeader()} className="rounded-md border border-slate-600 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700" title="Headerdaten aktualisieren"><RefreshCw className={`h-4 w-4 ${headerRefreshing ? "animate-spin" : ""}`} /></button><FieldHelp text={language === "de" ? "Lädt die Daten in der Kopfzeile neu, zum Beispiel Wetter und Aktienkurs." : "Reloads the data in the header, for example weather and share price."} />
        {/* Window controls only make sense inside the Jarvis extension overlay. */}
        {!isWebSession && (
          <>
            <button type="button" onClick={toggleExpanded} className="rounded-md border border-slate-600 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700" title={expanded ? "Fenster verkleinern" : "Fenster vergrößern"}>{expanded ? <Minimize2 className="h-4 w-4" /> : <Expand className="h-4 w-4" />}</button><FieldHelp text={language === "de" ? "Vergrößert das ODIN-GO-Fenster oder verkleinert es wieder." : "Enlarges the ODIN GO window or makes it smaller again."} />
            <button type="button" onClick={() => sendBridgeMessage("ODIN_GO_CLOSE")} className="rounded-md border border-slate-600 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700" title="ODIN GO schließen"><X className="h-4 w-4" /></button>
            <FieldHelp text={language === "de" ? "Schließt das ODIN-GO-Fenster." : "Closes the ODIN GO window."} />
          </>
        )}
      </header>

      <nav className="liquid-tabbar shrink-0 border-b border-white/10" aria-label="ODIN GO Anwendungen">
        <div className={isWebSession ? "flex items-center gap-2 overflow-x-auto px-4 pb-1 pt-2" : "flex items-center gap-1.5 overflow-x-auto px-3 py-1.5"}>
          {navGroups.map((group) => {
            const active = group.id === activeNavGroup.id;
            const Icon = group.icon;
            const groupClass = isWebSession
              ? `flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13px] font-semibold transition-all duration-200 ${active ? "border-blue-400/60 bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-900/40 ring-1 ring-inset ring-white/15" : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/20 hover:bg-white/[0.08] hover:text-white"}`
              : `flex h-8 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-[13px] font-semibold ${active ? "liquid-tab is-active" : "liquid-tab"}`;
            return (
              <span key={group.id} className="contents">
                {group.pinRight ? <span aria-hidden="true" className="ml-auto h-6 w-px shrink-0 bg-slate-700" /> : null}
                <button
                  type="button"
                  onClick={() => openTab(group.items[0])}
                  aria-current={active ? "page" : undefined}
                  className={groupClass}
                >
                  <Icon className={isWebSession ? "h-4 w-4" : "h-4 w-4 opacity-80"} />
                  <span>{group.label[language] || group.label.de}</span>
                </button>
              </span>
            );
          })}
        </div>
        <div className={`flex items-center gap-1.5 overflow-x-auto border-t border-slate-800/60 px-3 py-1.5 ${isWebSession ? "bg-slate-900/50" : ""}`}>
          {activeNavGroup.items.map(renderWorkspaceTab)}
        </div>
      </nav>

      <main className={`odin-go-workspace-main min-h-0 min-w-0 flex-1 bg-slate-950 ${usesFixedWorkspaceHeight ? "overflow-hidden" : "overflow-y-auto"}`}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route index element={<Navigate to={`shiftplan${location.search}`} replace />} />
            <Route path="shiftplan" element={<PageGuard pageKey="shiftplan"><Shiftplan /></PageGuard>} />
            <Route path="drafts" element={<PageGuard pageKey="shiftplan_drafts"><ShiftplanDrafts /></PageGuard>} />
            <Route path="week" element={<PageGuard pageKey="shiftplan"><div className="h-full min-h-0 overflow-hidden"><Weekplan /></div></PageGuard>} />
            <Route path="day" element={<PageGuard pageKey="shiftplan"><div className="h-full min-h-0 overflow-hidden"><TagesplanungPage /></div></PageGuard>} />
            <Route path="operations" element={<PageGuard pageKey="operations"><OperationsDashboard /></PageGuard>} />
            <Route path="operations/overview" element={<PageGuard pageKey="operations"><OperationsDashboard view="overview" /></PageGuard>} />
            <Route path="operations/shift-overview" element={<PageGuard pageKey="operations"><OperationsDashboard view="shift-overview" /></PageGuard>} />
            <Route path="operations/operational" element={<PageGuard pageKey="operations"><OperationsDashboard view="operational" /></PageGuard>} />
            <Route path="operations/workforce" element={<PageGuard pageKey="operations"><OperationsDashboard view="workforce" /></PageGuard>} />
            <Route path="operations/escalations" element={<PageGuard pageKey="operations"><OperationsDashboard view="escalations" /></PageGuard>} />
            <Route path="operations/ideas" element={<PageGuard pageKey="operations"><OperationsDashboard view="ideas" /></PageGuard>} />
            <Route path="operations/weekly-actions" element={<PageGuard pageKey="operations"><OperationsDashboard view="weekly-actions" /></PageGuard>} />
            <Route path="einstellungen" element={<OdinSettings />} />
            <Route path="handover" element={webBlocked("handover", <ShiftHandover />)} />
            <Route path="team-handovers" element={webBlocked("team-handovers", <TeamHandovers />)} />
            <Route path="preferences" element={isWebSession ? <Navigate to={`../shiftplan${location.search}`} replace /> : <PageGuard pageKey="settings"><UserPreferencesPage /></PageGuard>} />
            <Route path="payroll" element={isWebSession ? <Navigate to={`../shiftplan${location.search}`} replace /> : <PageGuard pageKey="settings"><PayrollPage /></PageGuard>} />
            <Route path="admin-settings" element={webBlocked("admin", <PageGuard pageKey="admin_settings" min="write"><AdminSettings /></PageGuard>)} />
            <Route path="generator" element={<PageGuard pageKey="shiftplan_control" min="write"><ShiftplanControlCenter /></PageGuard>} />
            <Route path="users" element={<PageGuard pageKey="user_management" min="write"><Users /></PageGuard>} />
            <Route path="operations-admin" element={webBlocked("operations-admin", <PageGuard pageKey="operations_admin" min="write"><OperationsAdmin /></PageGuard>)} />
            <Route path="projects" element={<ProjectsPage />} />
             <Route path="notifications" element={<JarvisNotifications />} />
             <Route path="feedback" element={webBlocked("feedback", <FeedbackPage />)} />
             <Route path="polls" element={<PollsPanel />} />
            <Route path="*" element={<Navigate to={`shiftplan${location.search}`} replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
