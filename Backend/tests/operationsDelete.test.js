import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";

import db from "../db.js";
import {
  deleteKpiValue, listKpiValuesForPeriod, getKpiHistory, publishDraftValue, copyPreviousPeriodAsDraft,
} from "../services/operationsKpi.js";
import { hardDeleteOperationsRecord } from "../services/operationsAdminDelete.js";

/* ------------------------------------------------------------ */
/* In-memory stand-in for the tables touched by the delete logic. */
/* Same approach as tvAccess.test.js: match on the SQL prefix.     */
/* ------------------------------------------------------------ */
function installFakeDb() {
  const state = {
    values: [],       // ops_kpi_values rows (camelCase, as the services alias them)
    idKeys: [],       // ops_improvement_ideas
    ideaLinks: [],    // ops_idea_employees
    audit: [],        // ops_audit_log inserts
    queries: [],      // every SQL text seen (normalized)
    nextId: 100,
  };
  const original = db.query;
  const originalConnect = db.connect;

  const liveValues = () => state.values.filter((v) => !v.deletedAt);

  db.query = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, " ").trim();
    state.queries.push(q);

    if (q.startsWith("INSERT INTO ops_audit_log")) {
      state.audit.push({ domain: params[0], entityId: params[1], action: params[2], oldValue: params[4], newValue: params[5] });
      return { rows: [], rowCount: 1 };
    }

    // ---- KPI values ----
    if (q.includes("FROM ops_kpi_values WHERE id = $1 AND deleted_at IS NULL")) {
      const row = liveValues().find((v) => v.id === params[0]);
      return { rows: row ? [{ ...row }] : [] };
    }
    if (q.startsWith("DELETE FROM ops_kpi_values WHERE id = $1 AND status = 'draft'")) {
      state.values = state.values.filter((v) => !(v.id === params[0] && v.status === "draft"));
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE ops_kpi_values SET deleted_at = NOW() WHERE id = $1")) {
      const row = state.values.find((v) => v.id === params[0]);
      if (row) row.deletedAt = new Date();
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (q.includes("FROM ops_kpi_values WHERE period_type = $1")) {
      const [periodType, start, end] = params;
      return {
        rows: liveValues().filter((v) => v.periodType === periodType && v.periodStart >= start && v.periodStart <= end),
      };
    }
    if (q.includes("FROM ops_kpi_values") && q.includes("status='draft' AND deleted_at IS NULL")) {
      const [kpiId, periodType, periodStart] = params;
      return { rows: liveValues().filter((v) => v.kpiId === kpiId && v.periodType === periodType && v.periodStart === periodStart && v.status === "draft") };
    }
    if (q.includes("SELECT id FROM ops_kpi_values") && q.includes("status='published' AND superseded_at IS NULL AND deleted_at IS NULL")) {
      const [kpiId, periodType, periodStart] = params;
      const row = liveValues().find((v) => v.kpiId === kpiId && v.periodType === periodType && v.periodStart === periodStart && v.status === "published" && !v.supersededAt);
      return { rows: row ? [{ id: row.id }] : [] };
    }
    if (q.startsWith("UPDATE ops_kpi_values SET superseded_at = NOW() WHERE id = $1")) {
      const row = state.values.find((v) => v.id === params[0]);
      if (row) row.supersededAt = new Date();
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE ops_kpi_values SET status = 'published'")) {
      const row = state.values.find((v) => v.id === params[1]);
      Object.assign(row, { status: "published", publishedAt: new Date(), supersedesId: params[0] });
      return { rows: [{ ...row }] };
    }
    if (q.includes("FROM ops_kpi_values") && q.includes("status = 'published' AND deleted_at IS NULL") && q.includes("period_start >= $3")) {
      const [kpiId, periodType, start, end] = params;
      return { rows: liveValues().filter((v) => v.kpiId === kpiId && v.periodType === periodType && v.status === "published" && v.periodStart >= start && v.periodStart <= end) };
    }

    // ---- Admin records ----
    if (q.startsWith("SELECT * FROM ops_improvement_ideas WHERE id = $1")) {
      return { rows: state.idKeys.filter((r) => r.id === params[0]).map((r) => ({ ...r })) };
    }
    if (q.startsWith("SELECT user_id FROM ops_idea_employees WHERE idea_id = $1")) {
      return { rows: state.ideaLinks.filter((l) => l.idea_id === params[0]).map((l) => ({ user_id: l.user_id })) };
    }
    if (q.startsWith("DELETE FROM ops_improvement_ideas WHERE id = $1")) {
      const before = state.idKeys.length;
      state.idKeys = state.idKeys.filter((r) => r.id !== params[0]);
      state.ideaLinks = state.ideaLinks.filter((l) => l.idea_id !== params[0]); // ON DELETE CASCADE
      const removed = before - state.idKeys.length;
      return { rows: removed ? [{ id: params[0] }] : [], rowCount: removed };
    }

    return { rows: [], rowCount: 0 };
  };

  // publishDraftValue opens a client from the pool; route its queries through the fake.
  db.connect = async () => ({
    query: (...args) => db.query(...args),
    release() {},
  });

  return {
    state,
    seedValue(row) {
      const value = { id: state.nextId++, kpiId: 1, periodType: "month", periodStart: "2026-11-01", periodEnd: "2026-11-30",
        value: 10, numerator: null, denominator: null, comment: null, status: "draft", dataSource: "manual",
        supersedesId: null, supersededAt: null, enteredBy: "tester", publishedAt: null, deletedAt: null, ...row };
      state.values.push(value);
      return value;
    },
    restore() {
      db.query = original;
      db.connect = originalConnect;
    },
  };
}

describe("KPI value deletion", () => {
  let fake;
  before(() => { fake = installFakeDb(); });
  after(() => { fake.restore(); });

  it("hard-deletes a draft and audits it", async () => {
    const draft = fake.seedValue({ status: "draft", value: 5 });
    const result = await deleteKpiValue(draft.id, "Tester");
    assert.equal(result.mode, "hard");
    assert.equal(fake.state.values.some((v) => v.id === draft.id), false, "draft row must be gone");
    const audit = fake.state.audit.at(-1);
    assert.equal(audit.domain, "kpi_value");
    assert.equal(audit.action, "delete");
    assert.equal(audit.entityId, draft.id);
  });

  it("soft-deletes a published value: row kept with deleted_at, never removed", async () => {
    const published = fake.seedValue({ status: "published", value: 42, publishedAt: new Date() });
    fake.state.queries.length = 0;
    const result = await deleteKpiValue(published.id, "Tester");
    assert.equal(result.mode, "soft");
    const kept = fake.state.values.find((v) => v.id === published.id);
    assert.ok(kept, "published row must still exist for supersedes_id chains");
    assert.ok(kept.deletedAt instanceof Date);
    assert.ok(!fake.state.queries.some((q) => q.startsWith("DELETE FROM ops_kpi_values")), "no hard delete for published values");
    const audit = fake.state.audit.at(-1);
    assert.equal(audit.action, "delete");
    assert.equal(audit.entityId, published.id);
  });

  it("returns null for an unknown or already deleted id", async () => {
    assert.equal(await deleteKpiValue(999999, "Tester"), null);
    const gone = fake.seedValue({ status: "published", deletedAt: new Date() });
    assert.equal(await deleteKpiValue(gone.id, "Tester"), null);
  });

  it("keeps the supersedes chain intact when a superseded value is deleted", async () => {
    const older = fake.seedValue({ status: "published", value: 1, publishedAt: new Date("2026-01-01"), supersededAt: new Date("2026-02-01") });
    const correction = fake.seedValue({ status: "published", value: 2, publishedAt: new Date("2026-02-01"), supersedesId: older.id });
    await deleteKpiValue(older.id, "Tester");
    const chained = fake.state.values.find((v) => v.id === correction.id);
    assert.equal(chained.supersedesId, older.id, "correction still points at the (soft-deleted) predecessor");
    assert.ok(fake.state.values.find((v) => v.id === older.id), "predecessor row not hard-deleted");
  });

  it("publishing after a deleted current value does not link to the deleted row", async () => {
    const period = { kpiId: 77, periodType: "month", periodStart: "2026-10-01" };
    const old = fake.seedValue({ ...period, periodEnd: "2026-10-31", status: "published", publishedAt: new Date() });
    await deleteKpiValue(old.id, "Tester");
    fake.seedValue({ ...period, periodEnd: "2026-10-31", status: "draft", value: 9 });
    const published = await publishDraftValue(period, "Tester");
    assert.equal(published.supersedesId, null, "deleted row must not become a supersedes target");
  });

  it("every KPI value read path excludes deleted rows", async () => {
    fake.state.queries.length = 0;
    await listKpiValuesForPeriod({ periodType: "month", start: "2026-11-01", end: "2026-11-30" });
    await getKpiHistory({ kpiId: 1, periodType: "month", start: "2026-01-01", end: "2026-12-31" });
    await copyPreviousPeriodAsDraft({ kpiId: 1, periodType: "month", periodStart: "2026-12-01", periodEnd: "2026-12-31", fromPeriodStart: "2026-11-01" }, "Tester");
    await publishDraftValue({ kpiId: 1, periodType: "month", periodStart: "2026-12-01" }, "Tester");
    const kpiSelects = fake.state.queries.filter((q) => /^SELECT .*FROM ops_kpi_values/.test(q));
    assert.ok(kpiSelects.length >= 4, "expected the read paths to run");
    for (const q of kpiSelects) {
      assert.match(q, /deleted_at IS NULL/, `read path without deleted_at filter: ${q.slice(0, 120)}`);
    }
  });

  it("entry-screen list returns live drafts and current published values only", async () => {
    const list = await listKpiValuesForPeriod({ periodType: "month", start: "2026-11-01", end: "2026-11-30" });
    assert.ok(list.every((v) => !v.deletedAt && (v.status === "draft" || !v.supersededAt)));
  });
});

describe("admin record hard delete (escalations, ideas, handovers, weekly actions)", () => {
  let fake;
  before(() => {
    fake = installFakeDb();
    fake.state.idKeys.push({ id: 5, title: "Idee", status: "new" });
    fake.state.ideaLinks.push({ idea_id: 5, user_id: 1 }, { idea_id: 5, user_id: 2 }, { idea_id: 6, user_id: 3 });
  });
  after(() => { fake.restore(); });

  it("deletes an idea, cascades its employee links and audits the snapshot", async () => {
    const removed = await hardDeleteOperationsRecord("idea", 5, "Tester");
    assert.equal(removed.id, 5);
    assert.deepEqual(removed.employeeIds, [1, 2]);
    assert.equal(fake.state.idKeys.length, 0);
    assert.equal(fake.state.ideaLinks.some((l) => l.idea_id === 5), false, "links cascade");
    assert.equal(fake.state.ideaLinks.some((l) => l.idea_id === 6), true, "other ideas untouched");
    const audit = fake.state.audit.at(-1);
    assert.equal(audit.domain, "idea");
    assert.equal(audit.action, "delete");
    assert.equal(audit.entityId, 5);
    assert.deepEqual(JSON.parse(audit.oldValue).employeeIds, [1, 2], "audit keeps the linked employees");
  });

  it("returns null and writes no audit for an unknown id", async () => {
    const before = fake.state.audit.length;
    assert.equal(await hardDeleteOperationsRecord("idea", 12345, "Tester"), null);
    assert.equal(fake.state.audit.length, before);
  });

  it("rejects an unknown record kind", async () => {
    await assert.rejects(() => hardDeleteOperationsRecord("kpi_definition", 1, "Tester"), /Unbekannter Typ/);
  });
});
