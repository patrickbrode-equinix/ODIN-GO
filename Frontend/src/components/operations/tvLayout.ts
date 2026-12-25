/* ================================================ */
/* TV layout model (shared by TV display and editor) */
/*                                                   */
/* A layout is a tree:                               */
/*  - zone:  a screen area with its own slide list.  */
/*           One item = permanent, several = rotate. */
/*  - split: two children side by side (row) or      */
/*           stacked (column), with a share (ratio).  */
/* Without a stored layout the TV shows one full-     */
/* screen zone built from the classic slide list.     */
/* ================================================ */

export type TvCategory =
  | "daily_briefing" | "shift_overview" | "operational_performance" | "workforce_performance"
  | "shift_handover" | "escalations" | "continuous_improvement" | "weekly_actions" | "meeting"
  | "shift_early" | "shift_late" | "shift_night";

/** pinned = "dauerhaft anzeigen": sind in einer Zone Einträge angeheftet, rotiert die Zone nur noch über diese. */
export interface TvZoneItem { category: TvCategory; durationSeconds: number; pinned?: boolean }
export interface TvZoneNode { kind: "zone"; id: string; items: TvZoneItem[] }
export interface TvSplitNode { kind: "split"; id: string; direction: "row" | "column"; ratio: number; first: TvLayoutNode; second: TvLayoutNode }
export type TvLayoutNode = TvZoneNode | TvSplitNode;

export const TV_CATEGORY_LABELS: Record<TvCategory, { de: string; en: string; defaultDuration: number }> = {
  daily_briefing: { de: "Heute auf einen Blick", en: "Today at a glance", defaultDuration: 30 },
  shift_overview: { de: "Wer arbeitet heute?", en: "Who works today?", defaultDuration: 20 },
  operational_performance: { de: "Kennzahlen Betrieb", en: "Operations figures", defaultDuration: 25 },
  workforce_performance: { de: "Kennzahlen Personal", en: "People figures", defaultDuration: 25 },
  shift_handover: { de: "Hinweise und Übergabe", en: "Notes and handover", defaultDuration: 30 },
  escalations: { de: "Probleme", en: "Problems", defaultDuration: 30 },
  continuous_improvement: { de: "Ideen", en: "Ideas", defaultDuration: 25 },
  weekly_actions: { de: "Aufgaben", en: "Tasks", defaultDuration: 20 },
  meeting: { de: "Meeting-Themen", en: "Meeting topics", defaultDuration: 30 },
  shift_early: { de: "Nur Frühschicht", en: "Early shift only", defaultDuration: 20 },
  shift_late: { de: "Nur Spätschicht", en: "Late shift only", defaultDuration: 20 },
  shift_night: { de: "Nur Nachtschicht", en: "Night shift only", defaultDuration: 20 },
};

/** Alle wählbaren Kategorien (Editor). */
export const TV_CATEGORY_ORDER: TvCategory[] = [
  "daily_briefing", "shift_overview", "escalations", "shift_handover",
  "operational_performance", "workforce_performance", "weekly_actions", "continuous_improvement", "meeting",
  "shift_early", "shift_late", "shift_night",
];

/** Die klassische Vollbild-Rotation enthält die Einzel-Schichtfolien nicht; sie müssen bewusst ausgewählt werden. */
export const TV_DEFAULT_ROTATION: TvCategory[] = [
  "daily_briefing", "shift_overview", "escalations", "shift_handover",
  "operational_performance", "workforce_performance", "weekly_actions", "continuous_improvement",
];

let idCounter = 0;
export function newNodeId(prefix = "n"): string {
  idCounter += 1;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Builds the classic single full-screen rotation from the slide list of a profile. */
export function layoutFromSlideConfig(slideConfig: Array<{ category: string; enabled: boolean; order: number; durationSeconds: number }> | undefined | null): TvZoneNode {
  const rows = Array.isArray(slideConfig) && slideConfig.length ? slideConfig : TV_DEFAULT_ROTATION.map((category, order) => ({
    category, enabled: true, order, durationSeconds: TV_CATEGORY_LABELS[category].defaultDuration,
  }));
  const items = [...rows]
    .sort((a, b) => a.order - b.order)
    .filter((row) => row.enabled && (TV_CATEGORY_ORDER as string[]).includes(row.category))
    .map((row) => ({ category: row.category as TvCategory, durationSeconds: row.durationSeconds || 20 }));
  return { kind: "zone", id: "full", items };
}

/** The layout the TV and the editor work with: stored layout, or the classic full-screen rotation. */
export function resolveLayout(layoutConfig: TvLayoutNode | null | undefined, slideConfig: Parameters<typeof layoutFromSlideConfig>[0]): TvLayoutNode {
  return layoutConfig && typeof layoutConfig === "object" && (layoutConfig.kind === "zone" || layoutConfig.kind === "split")
    ? layoutConfig
    : layoutFromSlideConfig(slideConfig);
}

/** The entries a zone actually rotates: its pinned entries if there are any, otherwise all of them. */
export function activeZoneItems(zone: TvZoneNode): TvZoneItem[] {
  const pinned = zone.items.filter((item) => item.pinned);
  return pinned.length ? pinned : zone.items;
}

export function collectZones(node: TvLayoutNode): TvZoneNode[] {
  return node.kind === "zone" ? [node] : [...collectZones(node.first), ...collectZones(node.second)];
}

/** Share of the screen each zone occupies (0..1), keyed by zone id. */
export function computeZoneAreas(node: TvLayoutNode, area = 1, out: Record<string, number> = {}): Record<string, number> {
  if (node.kind === "zone") {
    out[node.id] = area;
    return out;
  }
  computeZoneAreas(node.first, area * node.ratio, out);
  computeZoneAreas(node.second, area * (1 - node.ratio), out);
  return out;
}

export function findZone(node: TvLayoutNode, zoneId: string): TvZoneNode | null {
  if (node.kind === "zone") return node.id === zoneId ? node : null;
  return findZone(node.first, zoneId) || findZone(node.second, zoneId);
}

/** The split that directly contains the zone, and which side the zone is on. */
export function findParentSplit(node: TvLayoutNode, zoneId: string): { split: TvSplitNode; side: "first" | "second" } | null {
  if (node.kind === "zone") return null;
  if (node.first.kind === "zone" && node.first.id === zoneId) return { split: node, side: "first" };
  if (node.second.kind === "zone" && node.second.id === zoneId) return { split: node, side: "second" };
  return findParentSplit(node.first, zoneId) || findParentSplit(node.second, zoneId);
}

/** Replaces a zone by a split: the zone keeps its items on one side, the other side is a new empty zone. */
export function splitZone(node: TvLayoutNode, zoneId: string, direction: "row" | "column"): TvLayoutNode {
  if (node.kind === "zone") {
    if (node.id !== zoneId) return node;
    const keep: TvZoneNode = { ...node };
    const fresh: TvZoneNode = { kind: "zone", id: newNodeId("z"), items: [] };
    return { kind: "split", id: newNodeId("s"), direction, ratio: 0.5, first: keep, second: fresh };
  }
  return { ...node, first: splitZone(node.first, zoneId, direction), second: splitZone(node.second, zoneId, direction) };
}

/** Removes a zone; its sibling takes over the place of the parent split. The last zone cannot be removed. */
export function removeZone(node: TvLayoutNode, zoneId: string): TvLayoutNode {
  if (node.kind === "zone") return node;
  if (node.first.kind === "zone" && node.first.id === zoneId) return node.second;
  if (node.second.kind === "zone" && node.second.id === zoneId) return node.first;
  return { ...node, first: removeZone(node.first, zoneId), second: removeZone(node.second, zoneId) };
}

export function updateZone(node: TvLayoutNode, zoneId: string, update: (zone: TvZoneNode) => TvZoneNode): TvLayoutNode {
  if (node.kind === "zone") return node.id === zoneId ? update(node) : node;
  return { ...node, first: updateZone(node.first, zoneId, update), second: updateZone(node.second, zoneId, update) };
}

export function setSplitRatio(node: TvLayoutNode, splitId: string, ratio: number): TvLayoutNode {
  if (node.kind === "zone") return node;
  if (node.id === splitId) return { ...node, ratio };
  return { ...node, first: setSplitRatio(node.first, splitId, ratio), second: setSplitRatio(node.second, splitId, ratio) };
}

/**
 * A topic somebody has marked for the TV has to appear without a visit to the TV settings. If no area shows the
 * meeting yet, the largest area that is not pinned gets the slide.
 */
export function withMeetingSlide(layout: TvLayoutNode): TvLayoutNode {
  const zones = collectZones(layout);
  if (zones.some((zone) => zone.items.some((item) => item.category === "meeting"))) return layout;
  const areas = computeZoneAreas(layout);
  const [target] = zones.filter((zone) => !zone.items.some((item) => item.pinned)).sort((a, b) => areas[b.id] - areas[a.id]);
  if (!target) return layout;
  return updateZone(layout, target.id, (zone) => ({ ...zone, items: [...zone.items, { category: "meeting", durationSeconds: TV_CATEGORY_LABELS.meeting.defaultDuration }] }));
}

export function countItems(node: TvLayoutNode): number {
  return collectZones(node).reduce((sum, zone) => sum + zone.items.length, 0);
}

/* ———————————————————————————————— */
/* Presets                                            */
/* ———————————————————————————————— */

const item = (category: TvCategory, durationSeconds = TV_CATEGORY_LABELS[category].defaultDuration): TvZoneItem => ({ category, durationSeconds });

export const TV_LAYOUT_PRESETS: Array<{ id: string; de: string; en: string; build: () => TvLayoutNode }> = [
  {
    id: "full",
    de: "Tägliche Präsentation",
    en: "Daily presentation",
    build: () => ({ kind: "zone", id: newNodeId("z"), items: TV_DEFAULT_ROTATION.map((c) => item(c)) }),
  },
  {
    id: "half-two",
    de: "Team groß, zwei kleine Felder",
    en: "Large team area, two small ones",
    build: () => ({
      kind: "split", id: newNodeId("s"), direction: "row", ratio: 0.5,
      first: { kind: "zone", id: newNodeId("z"), items: [item("shift_overview", 60)] },
      second: {
        kind: "split", id: newNodeId("s"), direction: "column", ratio: 0.5,
        first: { kind: "zone", id: newNodeId("z"), items: [item("escalations", 15), item("shift_handover", 15)] },
        second: { kind: "zone", id: newNodeId("z"), items: [item("operational_performance", 20), item("workforce_performance", 20)] },
      },
    }),
  },
  {
    id: "quad",
    de: "Vier gleiche Felder",
    en: "Four equal areas",
    build: () => ({
      kind: "split", id: newNodeId("s"), direction: "row", ratio: 0.5,
      first: {
        kind: "split", id: newNodeId("s"), direction: "column", ratio: 0.5,
        first: { kind: "zone", id: newNodeId("z"), items: [item("operational_performance", 60)] },
        second: { kind: "zone", id: newNodeId("z"), items: [item("workforce_performance", 60)] },
      },
      second: {
        kind: "split", id: newNodeId("s"), direction: "column", ratio: 0.5,
        first: { kind: "zone", id: newNodeId("z"), items: [item("escalations", 15), item("shift_handover", 15)] },
        second: { kind: "zone", id: newNodeId("z"), items: [item("weekly_actions", 15), item("continuous_improvement", 15)] },
      },
    }),
  },
];
