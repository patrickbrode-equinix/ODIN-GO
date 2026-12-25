/* ================================================ */
/* TV layout validation                              */
/* A layout is a tree of zones and splits:          */
/*  zone:  { kind:'zone', id, items:[{category,durationSeconds}] } */
/*  split: { kind:'split', id, direction:'row'|'column', ratio, first, second } */
/* Only well-formed trees are stored; anything else  */
/* is rejected so the TV never has to guess.        */
/* ================================================ */

import { TV_SLIDE_CATEGORIES } from './operationsConstants.js';

const MAX_DEPTH = 6;
const MAX_ZONES = 12;
const MAX_JSON_LENGTH = 20000;

/** Returns { ok: true, value } with a normalised layout (or null), or { ok: false, error }. */
export function validateTvLayout(raw) {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'layoutConfig muss ein Objekt sein' };
  if (JSON.stringify(raw).length > MAX_JSON_LENGTH) return { ok: false, error: 'layoutConfig ist zu groß' };

  let zoneCount = 0;
  const seenIds = new Set();
  const walk = (node, depth) => {
    if (depth > MAX_DEPTH) return { error: 'Zu tief verschachtelt' };
    if (!node || typeof node !== 'object') return { error: 'Ungültiger Zonen-Knoten' };
    const id = String(node.id || '').slice(0, 40);
    if (!id || seenIds.has(id)) return { error: 'Zonen-IDs müssen eindeutig sein' };
    seenIds.add(id);

    if (node.kind === 'zone') {
      zoneCount += 1;
      if (zoneCount > MAX_ZONES) return { error: `Maximal ${MAX_ZONES} Zonen` };
      if (!Array.isArray(node.items)) return { error: 'Zone ohne Slide-Liste' };
      const items = [];
      for (const item of node.items.slice(0, 20)) {
        if (!TV_SLIDE_CATEGORIES.includes(item?.category)) return { error: `Unbekannte Kategorie: ${item?.category}` };
        const duration = Math.round(Number(item.durationSeconds));
        if (!Number.isFinite(duration) || duration < 3 || duration > 3600) return { error: 'Anzeigedauer muss zwischen 3 und 3600 Sekunden liegen' };
        items.push({ category: item.category, durationSeconds: duration, ...(item.pinned === true ? { pinned: true } : {}) });
      }
      return { value: { kind: 'zone', id, items } };
    }

    if (node.kind === 'split') {
      if (node.direction !== 'row' && node.direction !== 'column') return { error: 'Ungültige Teilungsrichtung' };
      const ratio = Number(node.ratio);
      if (!Number.isFinite(ratio) || ratio < 0.1 || ratio > 0.9) return { error: 'Teilungsverhältnis muss zwischen 10 % und 90 % liegen' };
      const first = walk(node.first, depth + 1);
      if (first.error) return first;
      const second = walk(node.second, depth + 1);
      if (second.error) return second;
      return { value: { kind: 'split', id, direction: node.direction, ratio, first: first.value, second: second.value } };
    }
    return { error: 'Unbekannter Knotentyp' };
  };

  const result = walk(raw, 0);
  if (result.error) return { ok: false, error: result.error };
  return { ok: true, value: result.value };
}
