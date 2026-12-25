import type { TvLayoutNode } from "../components/operations/tvLayout";
/* ———————————————————————————————— */
/* ODIN OPERATIONS – TV DISPLAY API CLIENT            */
/* Deliberately its own axios instance: a TV is never */
/* an ODIN user/admin session. Authentication is the   */
/* central TV password; the resulting session lives in */
/* an HttpOnly cookie that the browser sends by itself. */
/* No token in URLs, headers or local storage.          */
/* ———————————————————————————————— */

import axios from "axios";
import { normalizeApiBaseUrl } from "./api";

export type NameDisplayMode = "full" | "first_last_initial" | "initials" | "hidden";

export interface DisplayProfileConfig {
  slideConfig: Array<{ category: string; enabled: boolean; order: number; durationSeconds: number }>;
  refreshIntervalSeconds: number;
  maxEntriesPerSlide: number;
  maxKpisPerSlide: number;
  maxNamesPerSlide: number;
  nameDisplayMode: NameDisplayMode;
  showClock: boolean;
  showLastUpdated: boolean;
  showCompletedEntries: boolean;
  showHistoricalInfo: boolean;
  emptySlideBehavior: "skip" | "show_message";
  /** Bildschirmschoner: off = aus, when_empty = nur wenn keine Slides, always = dauerhaft (Testmodus). */
  screensaverMode?: "off" | "when_empty" | "always";
  /** TV-Layout (Zonen/Teilungen). null = klassische Vollbild-Rotation aus slideConfig. */
  layoutConfig?: TvLayoutNode | null;
  statusBarConfig: Record<string, unknown>;
}

export interface DisplayIdentity {
  id: number | null;
  name: string;
  location: string | null;
}

export interface DisplayConfigResponse {
  ok: boolean;
  display: DisplayIdentity;
  profile: DisplayProfileConfig;
}

/** Eine Schicht-Gruppe (Früh / Spät / Nacht) mit allen Mitarbeitenden. */
export interface TvShiftGroupMember {
  employeeName: string;
  shiftCode: string;
  shiftName: string;
  status: "active" | "upcoming";
  roles: string[];
}

export interface TvShiftGroup {
  shiftType: string;
  label: string;
  colorHex: string | null;
  status: "active" | "upcoming";
  targetKind: "end" | "start";
  targetAt: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  members: TvShiftGroupMember[];
}

/** Persistente Oberleiste, Einstellungen im Display-Profil (statusBarConfig). */
export interface TvStatusBarConfig {
  enabled: boolean;
  showClock: boolean;
  showWeather: boolean;
  showStock: boolean;
}

export interface TvTopBar {
  config: TvStatusBarConfig;
  weather: {
    available: boolean;
    location: { city?: string | null } | null;
    current: { temperature: number | null; weatherCode: number | null; isDay: boolean } | null;
  } | null;
  stock: {
    symbol: string;
    available: boolean;
    currency: string | null;
    price: number | null;
    changePercent: number | null;
  } | null;
}

/** A topic of the meeting that somebody has put on the screen, with its latest contributions. */
export interface TvMeetingTopic {
  id: number; title: string; meetingDate: string; more: number;
  entries: Array<{ kind: "statement" | "update"; speaker: string; body: string; createdAt: string }>;
}

export interface DisplayDataResponse {
  ok: boolean;
  generatedAt: string;
  topBar: TvTopBar | null;
  kpis: { operational: unknown[]; workforce: unknown[] };
  shiftOverview: {
    asOf: string; timeZone?: string; counts: Record<string, number>; groups: TvShiftGroup[]; pages: unknown[][]; total: number;
    /** Einzel-Schichtfolien: laufende/kommende Schicht des Typs, sonst die nächste (isNext). null = nichts geplant. */
    singleShifts?: Partial<Record<"shift_early" | "shift_late" | "shift_night", { group: TvShiftGroup; isNext: boolean } | null>>;
  };
  handovers: { pages: unknown[][]; total: number };
  escalations: { pages: unknown[][]; total: number };
  ideas: { pages: unknown[][]; total: number };
  weeklyActions: { pages: unknown[][]; total: number };
  /** Missing on an older server. */
  meeting?: { pages: TvMeetingTopic[][]; total: number };
}

export interface TvSessionStatus {
  ok: boolean;
  enabled: boolean;
  authenticated: boolean;
}

/** Fehler der Anmeldung mit einem Code, den die Oberfläche verständlich darstellt. */
export class TvLoginError extends Error {
  constructor(public code: "TV_PASSWORD_INVALID" | "TV_LOCKED" | "TV_DISABLED" | "NETWORK" | "UNKNOWN", public retryAfterSeconds?: number) {
    super(code);
  }
}

export function createDisplayClient() {
  const client = axios.create({
    baseURL: normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
    headers: { "Content-Type": "application/json" },
    withCredentials: true,
    timeout: 15000,
  });
  return {
    getSession: () => client.get<TvSessionStatus>("/operations/display/session").then((r) => r.data),
    login: async (password: string) => {
      try {
        await client.post("/operations/display/login", { password });
      } catch (err: any) {
        const status = err?.response?.status;
        const body = err?.response?.data;
        if (status === 401) throw new TvLoginError("TV_PASSWORD_INVALID");
        if (status === 429) throw new TvLoginError("TV_LOCKED", Number(body?.retryAfterSeconds) || undefined);
        if (status === 503) throw new TvLoginError("TV_DISABLED");
        if (!err?.response) throw new TvLoginError("NETWORK");
        throw new TvLoginError("UNKNOWN");
      }
    },
    logout: () => client.post("/operations/display/logout").then((r) => r.data),
    getConfig: () => client.get<DisplayConfigResponse>("/operations/display/config").then((r) => r.data),
    getData: () => client.get<DisplayDataResponse>("/operations/display/data").then((r) => r.data),
  };
}
