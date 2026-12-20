import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";

import db from "../db.js";
import operationsAdminRoutes from "../routes/operationsAdmin.js";

const PERMANENT_PATH = "/api/operations/admin/kpi-definitions/:id/permanent";

/* ------------------------------------------------------------ */
/* In-memory stand-in for ops_kpi_definitions, ops_kpi_values    */
/* and ops_audit_log. Matches the SQL prefixes the service emits. */
/* BEGIN/ROLLBACK restore a snapshot, like a real transaction.    */
/* ------------------------------------------------------------ */
function installFakeDb(seed) {
  const state = {
    definitions: seed.definitions.map((d) => ({ ...d })),
    values: seed.values.map((v) => ({ ...v })),
    audit: [],
    queries: [],
  };
  let snapshot = null;
  const clone = () => JSON.parse(JSON.stringify({ definitions: state.definitions, values: state.values, audit: state.audit }));

  const run = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, " ").trim();
    state.queries.push(q);

    if (q === "BEGIN") { snapshot = clone(); return { rows: [] }; }
    if (q === "COMMIT") { snapshot = null; return { rows: [] }; }
    if (q === "ROLLBACK") {
      if (snapshot) Object.assign(state, JSON.parse(JSON.stringify(snapshot)));
      snapshot = null;
      return { rows: [] };
    }

    if (q.startsWith("SELECT") && q.includes("FROM ops_kpi_definitions WHERE id = $1")) {
      const row = state.definitions.find((d) => d.id === params[0]);
      return { rows: row ? [{ ...row }] : [] };
    }
    if (q.startsWith("SELECT COUNT(*)::int") && q.includes("FROM ops_kpi_values WHERE kpi_id = $1")) {
      const all = state.values.filter((v) => v.kpiId === params[0]);
      const live = all.filter((v) => !v.deletedAt);
      return { rows: [{ valueCount: all.length, liveValueCount: live.length }] };
    }
    if (q.startsWith("INSERT INTO ops_audit_log")) {
      state.audit.push({
        domain: params[0], entityId: params[1], action: params[2], actor: params[3],
        oldValue: params[4] === null ? null : JSON.parse(params[4]),
        newValue: params[5],
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("DELETE FROM ops_kpi_definitions WHERE id = $1")) {
      const before = state.definitions.length;
      state.definitions = state.definitions.filter((d) => d.id !== params[0]);
      // ON DELETE CASCADE on ops_kpi_values.kpi_id
      state.values = state.values.filter((v) => v.kpiId !== params[0]);
      return { rows: [], rowCount: before - state.definitions.length };
    }
    return { rows: [], rowCount: 0 };
  };

  const original = { query: db.query, connect: db.connect };
  db.query = (sql, params) => run(sql, params);
  db.connect = async () => ({ query: (sql, params) => run(sql, params), release() {} });

  return {
    state,
    restore: () => { db.query = original.query; db.connect = original.connect; },
  };
}

function kpiDefinition(id, key = "kpi_" + id) {
  return { id, key, name: `KPI ${id}`, active: true, archivedAt: null };
}

/* The real route handler stack from the admin router, mounted without the
 * router-level auth middleware (requireAuth / requirePageAccess), which is
 * out of scope for these tests. */
function permanentDeleteHandlers() {
  const layer = operationsAdminRoutes.stack.find((l) => l.route?.path === "/kpi-definitions/:id/permanent");
  assert.ok(layer, "permanent delete route must be registered");
  return layer.route.stack.map((s) => s.handle);
}

function startServer() {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { displayName: "Test Admin" }; next(); });
  app.delete(PERMANENT_PATH, ...permanentDeleteHandlers());
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function call(server, method, path) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, json: data ? JSON.parse(data) : null }));
    });
    req.on("error", reject);
    req.end();
  });
}

const SEED = {
  definitions: [kpiDefinition(1), kpiDefinition(2)],
  values: [
    { id: 10, kpiId: 1, deletedAt: null, status: "published" },
    { id: 11, kpiId: 1, deletedAt: null, status: "draft" },
    { id: 12, kpiId: 1, deletedAt: new Date("2026-01-01"), status: "published" },
    { id: 20, kpiId: 2, deletedAt: null, status: "published" },
  ],
};

describe("permanent KPI definition delete", () => {
  let server;
  let fake;

  before(async () => {
    fake = installFakeDb(SEED);
    server = await startServer();
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fake.restore();
  });

  it("refuses without a confirmed value count and deletes nothing", async () => {
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/1/permanent");
    assert.equal(res.status, 409);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.valueCount, 3);
    assert.equal(res.json.liveValueCount, 2);
    assert.match(res.json.error, /Bestätigung|Anzahl/);
    assert.ok(fake.state.definitions.some((d) => d.id === 1), "definition must still exist");
    assert.equal(fake.state.values.filter((v) => v.kpiId === 1).length, 3, "values must still exist");
    assert.equal(fake.state.audit.length, 0, "no audit entry for a refused delete");
  });

  it("refuses when the confirmed count does not match", async () => {
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/1/permanent?confirmValueCount=2");
    assert.equal(res.status, 409);
    assert.equal(res.json.valueCount, 3);
    assert.ok(fake.state.definitions.some((d) => d.id === 1));
    assert.equal(fake.state.audit.length, 0);
  });

  it("refuses a non-numeric confirmation", async () => {
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/1/permanent?confirmValueCount=abc");
    assert.equal(res.status, 409);
    assert.ok(fake.state.definitions.some((d) => d.id === 1));
  });

  it("writes the audit entry before the delete, then deletes definition and values when the count matches", async () => {
    fake.state.queries.length = 0;
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/1/permanent?confirmValueCount=3");
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.deleted.key, "kpi_1");
    assert.equal(res.json.valueCount, 3);
    assert.equal(res.json.liveValueCount, 2);

    assert.equal(fake.state.definitions.some((d) => d.id === 1), false, "definition removed");
    assert.equal(fake.state.values.filter((v) => v.kpiId === 1).length, 0, "values cascaded");
    assert.equal(fake.state.definitions.some((d) => d.id === 2), true, "other KPIs untouched");
    assert.equal(fake.state.values.filter((v) => v.kpiId === 2).length, 1, "other KPI values untouched");

    const auditIdx = fake.state.queries.findIndex((q) => q.startsWith("INSERT INTO ops_audit_log"));
    const deleteIdx = fake.state.queries.findIndex((q) => q.startsWith("DELETE FROM ops_kpi_definitions"));
    assert.ok(auditIdx >= 0 && deleteIdx > auditIdx, "audit insert must precede the delete");
    assert.equal(fake.state.queries[0], "BEGIN");
    assert.equal(fake.state.queries.at(-1), "COMMIT");
  });

  it("audit entry carries the definition snapshot and the value count", () => {
    const entry = fake.state.audit.find((a) => a.domain === "kpi_definition");
    assert.ok(entry, "audit entry written");
    assert.equal(entry.action, "delete");
    assert.equal(entry.entityId, 1);
    assert.equal(entry.actor, "Test Admin");
    assert.equal(entry.newValue, null);
    assert.equal(entry.oldValue.definition.key, "kpi_1");
    assert.equal(entry.oldValue.valueCount, 3);
    assert.equal(entry.oldValue.liveValueCount, 2);
  });

  it("unknown id returns 404 and nothing is audited", async () => {
    const before = fake.state.audit.length;
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/999/permanent?confirmValueCount=0");
    assert.equal(res.status, 404);
    assert.equal(res.json.ok, false);
    assert.equal(fake.state.audit.length, before);
  });

  it("non-numeric id returns 404", async () => {
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/abc/permanent?confirmValueCount=0");
    assert.equal(res.status, 404);
  });

  it("a KPI with one value needs exactly 1 as confirmation", async () => {
    const res = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/2/permanent?confirmValueCount=0");
    assert.equal(res.status, 409, "KPI 2 has one value, so 0 must be refused");
    const ok = await call(server, "DELETE", "/api/operations/admin/kpi-definitions/2/permanent?confirmValueCount=1");
    assert.equal(ok.status, 200);
    assert.equal(fake.state.definitions.length, 0);
  });
});
