/* ------------------------------------------------ */
/* Shift book: the handovers the teams enter on the   */
/* page "Übergabe" (table shift_handovers).           */
/* The Operations overview and the TV read them here, */
/* so an entry made once is visible everywhere.       */
/* ------------------------------------------------ */

import db from "../db.js";

export const SHIFT_BOOK_DAYS = 7;

/** Open entries of the last days, newest first. */
export async function listOpenShiftBookEntries({ limit = 60 } = {}) {
  const { rows } = await db.query(
    `SELECT id, handover_at AS "handoverAt", handover_direction AS direction, category,
            ticket_number AS "ticketNumber", customer_name AS "customerName", notes, status,
            created_by_name AS "createdByName"
       FROM shift_handovers
      WHERE COALESCE(status, 'open') = 'open'
        AND handover_at > NOW() - make_interval(days => $1)
      ORDER BY handover_at DESC
      LIMIT $2`,
    [SHIFT_BOOK_DAYS, limit]
  );
  return rows;
}

/**
 * What the TV may show of a shift book entry: kind, direction, ticket number and time.
 * Notes and customer names are written for colleagues, not for a screen everybody passes.
 */
export function shiftBookEntryForTv(entry) {
  return {
    id: `book-${entry.id}`,
    source: "shift_book",
    category: entry.category,
    direction: entry.direction,
    ticketNumber: entry.ticketNumber || null,
    handoverAt: entry.handoverAt,
    priority: "normal",
    status: "open",
  };
}
