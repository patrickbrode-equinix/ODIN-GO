import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import db from "../db.js";
import { hasValidPeriod, pageOf } from "../lib/logQuery.js";
import { requireLogAccess } from "../routes/settingsAudit.js";
import { queryOperationsAuditLog } from "../services/operationsAudit.js";
import { queryAuditLog } from "../services/settingsAudit.js";
import { buildShiftHistoryQuery, queryShiftHistory } from "../services/shiftHistory.js";

describe("period and page of the change logs", () => {
  it("accepts open and complete periods and refuses unreadable dates", () => {
    assert.equal(hasValidPeriod({}), true);
    assert.equal(hasValidPeriod({ start: "", end: "" }), true);
    assert.equal(hasValidPeriod({ start: "2026-12-01T00:00:00.000Z", end: "2026-12-25" }), true);
    assert.equal(hasValidPeriod({ start: "gestern" }), false);
    assert.equal(hasValidPeriod({ end: ["2026-12-01", "x"] }), false);
  });

  it("keeps page size and start within safe borders", () => {
    assert.deepEqual(pageOf({}), { limit: 100, offset: 0 });
    assert.deepEqual(pageOf({ limit: "250", offset: "500" }), { limit: 250, offset: 500 });
    assert.deepEqual(pageOf({ limit: "99999", offset: "-3" }), { limit: 1000, offset: 0 });
    assert.deepEqual(pageOf({ limit: "abc", offset: "abc" }, { fallback: 200 }), { limit: 200, offset: 0 });
  });
});

describe("shift history", () => {
  it("still answers the history of one person in one month", () => {
    const { sql, params } = buildShiftHistoryQuery({ year: "2027", month: "2", employee_name: "Anna Muster", limit: "50" });
    assert.match(sql, /WHERE date >= \$1 AND date < \$2 AND employee_name = \$3 ORDER BY created_at DESC, id DESC LIMIT \$4 OFFSET \$5$/);
    // February has no 31st: the month ends before the first day of the next month.
    assert.deepEqual(params, ["2027-02-01", "2027-03-01", "Anna Muster", 50, 0]);
  });

  it("ends December with the next year", () => {
    assert.deepEqual(buildShiftHistoryQuery({ year: 2026, month: 12 }).params.slice(0, 2), ["2026-12-01", "2027-01-01"]);
  });

  it("filters by kind and moment of the change and reads page by page", () => {
    const { sql, params } = buildShiftHistoryQuery({
      source: "MANUAL_SHIFT_CHANGE", start: "2026-12-01T00:00:00Z", end: "2026-12-25T23:59:59Z", limit: "500", offset: "500",
    });
    assert.match(sql, /WHERE source = \$1 AND created_at >= \$2 AND created_at <= \$3 ORDER BY/);
    assert.deepEqual(params, ["MANUAL_SHIFT_CHANGE", "2026-12-01T00:00:00Z", "2026-12-25T23:59:59Z", 500, 500]);
  });

  it("reads everything without a filter, at most 500 entries at once", () => {
    const { sql, params } = buildShiftHistoryQuery({ limit: "9999" });
    assert.equal(sql, "SELECT * FROM shift_change_log ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2");
    assert.deepEqual(params, [500, 0]);
  });
});

describe("log queries sent to the database", () => {
  const original = db.query;
  let sent;

  beforeEach(() => {
    sent = [];
    db.query = async (sql, params = []) => {
      sent.push({ sql: String(sql).replace(/\s+/g, " ").trim(), params });
      return { rows: [{ id: 1 }] };
    };
  });
  afterEach(() => { db.query = original; });

  it("sorts all three logs the same way, newest first and without gaps between pages", async () => {
    await queryAuditLog({ start: "2026-12-01", end: "2026-12-25", limit: "1000", offset: "1000" });
    await queryOperationsAuditLog({ start: "2026-12-01", end: "2026-12-25", limit: "1000", offset: "1000" });
    await queryShiftHistory({ start: "2026-12-01", end: "2026-12-25", limit: "500", offset: "500" });
    assert.equal(sent.length, 3);
    for (const { sql, params } of sent) {
      assert.match(sql, /created_at >= \$1 AND created_at <= \$2 ORDER BY created_at DESC, id DESC LIMIT \$3 OFFSET \$4$/);
      assert.deepEqual(params.slice(0, 2), ["2026-12-01", "2026-12-25"]);
    }
  });

  it("does not send unreadable page numbers to the database", async () => {
    await queryAuditLog({ limit: "viele", offset: "x" });
    assert.deepEqual(sent[0].params, [100, 0]);
  });
});

describe("who may read the settings log", () => {
  async function ask(user) {
    let allowed = false;
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await requireLogAccess({ user }, res, () => { allowed = true; });
    return { allowed, status: res.statusCode };
  }
  const person = (accessPolicy) => ({ approved: true, is_root: false, accessPolicy });

  it("allows the settings right, the log right and the unlocked admin", async () => {
    assert.equal((await ask(person({ admin_settings: "view" }))).allowed, true);
    assert.equal((await ask(person({ protokoll: "view" }))).allowed, true);
    assert.equal((await ask({ is_root: true })).allowed, true);
  });

  it("refuses everybody else", async () => {
    assert.deepEqual(await ask(person({ shiftplan: "view", operations: "view" })), { allowed: false, status: 403 });
    assert.deepEqual(await ask(person({ protokoll: "none" })), { allowed: false, status: 403 });
    assert.deepEqual(await ask(undefined), { allowed: false, status: 401 });
  });
});
