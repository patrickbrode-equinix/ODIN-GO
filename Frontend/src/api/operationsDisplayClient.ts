import type { TvLayoutNode } from "../components/operations/tvLayout";
/* ———————————————————————————————— */
/* ODIN OPERATIONS – TV DISPLAY API CLIENT            */
/* Deliberately its own axios instance: a TV is never */
/* an admin/employee session, so it must never pick up */
/* sessionStorage auth tokens or the main client's     */
/* 401-driven sign-out side effects.                   */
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
  id: number;
  name: string;
  location: string | null;
}

export interface DisplayConfigResponse {
  ok: boolean;
  display: DisplayIdentity;
  profile: DisplayProfileConfig;
}

export interface DisplayDataResponse {
  ok: boolean;
  generatedAt: string;
  kpis: { operational: unknown[]; workforce: unknown[] };
  shiftOverview: { asOf: string; counts: Record<string, number>; pages: unknown[][]; total: number };
  handovers: { pages: unknown[][]; total: number };
  escalations: { pages: unknown[][]; total: number };
  ideas: { pages: unknown[][]; total: number };
  weeklyActions: { pages: unknown[][]; total: number };
}

export function createDisplayClient(token: string) {
  const client = axios.create({
    baseURL: normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
    headers: { "Content-Type": "application/json", "x-odin-display-token": token },
    timeout: 15000,
  });
  return {
    getConfig: () => client.get<DisplayConfigResponse>("/operations/display/config").then((r) => r.data),
    getData: () => client.get<DisplayDataResponse>("/operations/display/data").then((r) => r.data),
  };
}
