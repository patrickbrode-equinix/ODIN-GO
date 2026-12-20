import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";

import db from "../db.js";
import operationsDisplayRoutes from "../routes/operationsDisplay.js";
import { parseCookies, buildTvSessionCookie, buildClearTvSessionCookie, TV_SESSION_COOKIE } from "../lib/tvSessionCookie.js";
import { createTvLoginLimiter, LIMITS } from "../lib/tvLoginLimiter.js";
import {
  validateNewTvPassword, setTvPassword, updateTvSettings, TV_DEFAULT_PASSWORD,
} from "../services/operationsTvAccess.js";

/* ------------------------------------------------------------ */
/* In-memory stand-in for the three tables this feature touches. */
/* Matches the SQL the service emits; anything else returns no rows. */
/* ------------------------------------------------------------ */
function installFakeDb() {
  const state = {
    settings: null,          // { passwordHash, isDefaultPassword, enabled, refreshIntervalSeconds, profileId, passwordChangedAt }
    sessions: new Map(),     // tokenHash -> expiresAt (ms)
    profiles: [{ id: 7, name: "Schichtbetrieb", slide_config: [], refresh_interval_seconds: 60 }],
  };
  const original = db.query;
  db.query = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, " ").trim();
    if (q.startsWith("SELECT enabled, refresh_interval_seconds")) {
      if (!state.settings) return { rows: [] };
      const s = state.settings;
      return { rows: [{ enabled: s.enabled, refreshIntervalSeconds: s.refreshIntervalSeconds, profileId: s.profileId, isDefaultPassword: s.isDefaultPassword, passwordChangedAt: s.passwordChangedAt }] };
    }
    if (q.startsWith("INSERT INTO ops_tv_settings")) {
      state.settings = { passwordHash: params[0], isDefaultPassword: true, enabled: true, refreshIntervalSeconds: null, profileId: null, passwordChangedAt: null };
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("SELECT password_hash AS")) return { rows: [{ passwordHash: state.settings.passwordHash }] };
    if (q.startsWith("UPDATE ops_tv_settings SET password_hash")) {
      Object.assign(state.settings, { passwordHash: params[0], isDefaultPassword: false, passwordChangedAt: new Date() });
      return { rows: [] };
    }
    if (q.startsWith("UPDATE ops_tv_settings SET enabled")) {
      const s = state.settings;
      if (params[0] !== null) s.enabled = params[0];
      if (params[1]) s.refreshIntervalSeconds = params[2];
      if (params[3]) s.profileId = params[4];
      return { rows: [] };
    }
    if (q.startsWith("DELETE FROM ops_tv_sessions WHERE expires_at")) return { rows: [] };
    if (q.startsWith("INSERT INTO ops_tv_sessions")) {
      state.sessions.set(params[0], Date.now() + 30 * 24 * 3600 * 1000);
      return { rows: [] };
    }
    if (q.startsWith("SELECT s.id FROM ops_tv_sessions")) {
      const exp = state.sessions.get(params[0]);
      const ok = exp !== undefined && exp > Date.now() && state.settings?.enabled === true;
      return { rows: ok ? [{ id: 1 }] : [] };
    }
    if (q.startsWith("UPDATE ops_tv_sessions SET last_seen_at")) return { rows: [] };
    if (q.startsWith("DELETE FROM ops_tv_sessions WHERE token_hash")) {
      state.sessions.delete(params[0]);
      return { rows: [], rowCount: 1 };
    }
    if (q === "DELETE FROM ops_tv_sessions") {
      const n = state.sessions.size;
      state.sessions.clear();
      return { rows: [], rowCount: n };
    }
    if (q.startsWith("SELECT COUNT(*)::int AS n FROM ops_tv_sessions")) return { rows: [{ n: state.sessions.size }] };
    if (q.startsWith("SELECT * FROM ops_display_profiles WHERE id")) {
      return { rows: state.profiles.filter((p) => p.id === params[0]) };
    }
    if (q.startsWith("SELECT * FROM ops_display_profiles ORDER BY id")) return { rows: state.profiles.slice(0, 1) };
    if (q.startsWith("INSERT INTO ops_audit_log")) return { rows: [] };
    return { rows: [], rowCount: 0 };
  };
  return { state, restore: () => { db.query = original; } };
}

function startServer() {
  const app = express();
  app.use(express.json());
  app.use("/api/operations/display", operationsDisplayRoutes);
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function call(server, method, path, { body, cookie, headers = {} } = {}) {
  const { port } = server.address();
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, method, path,
      headers: {
        ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
    }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, json: data ? JSON.parse(data) : null }));
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/* ------------------------------------------------------------ */
/* Pure helpers                                                  */
/* ------------------------------------------------------------ */
describe("TV cookie helpers", () => {
  it("parses cookies and ignores malformed parts", () => {
    const parsed = parseCookies("a=1; odin_tv_session=abc%2Bdef; broken; a=2");
    assert.equal(parsed.a, "1");
    assert.equal(parsed.odin_tv_session, "abc+def");
    assert.equal(parseCookies(undefined).odin_tv_session, undefined);
  });

  it("session cookie is HttpOnly, Secure, SameSite=Strict and scoped to the TV API path", () => {
    const cookie = buildTvSessionCookie("raw-token");
    assert.match(cookie, new RegExp(`^${TV_SESSION_COOKIE}=raw-token;`));
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api/operations/display", "Max-Age=2592000"]) {
      assert.ok(cookie.includes(attr), `missing ${attr}`);
    }
  });

  it("clear cookie expires immediately with the same attributes", () => {
    const cookie = buildClearTvSessionCookie();
    assert.ok(cookie.includes("Max-Age=0"));
    assert.ok(cookie.includes("HttpOnly") && cookie.includes("Secure") && cookie.includes("SameSite=Strict"));
  });
});

describe("TV login rate limit", () => {
  it("locks an IP after repeated failures and releases it after the lock period", () => {
    let t = 1_000_000;
    const limiter = createTvLoginLimiter({ now: () => t });
    assert.equal(limiter.check("1.2.3.4"), null);
    for (let i = 0; i < LIMITS.perIpMaxFailures; i++) limiter.recordFailure("1.2.3.4");
    assert.ok(limiter.check("1.2.3.4") > 0, "IP should be locked");
    assert.equal(limiter.check("5.6.7.8"), null, "other IPs stay unaffected by a per-IP lock");
    t += LIMITS.lockMs + 1;
    assert.equal(limiter.check("1.2.3.4"), null);
  });

  it("a successful login clears the IP's failure count", () => {
    let t = 0;
    const limiter = createTvLoginLimiter({ now: () => t });
    for (let i = 0; i < LIMITS.perIpMaxFailures - 1; i++) limiter.recordFailure("ip");
    limiter.recordSuccess("ip");
    limiter.recordFailure("ip");
    assert.equal(limiter.check("ip"), null);
  });

  it("applies a global lock after many failures across different IPs", () => {
    let t = 0;
    const limiter = createTvLoginLimiter({ now: () => t });
    for (let i = 0; i < LIMITS.globalMaxFailures; i++) limiter.recordFailure(`ip-${i}`);
    assert.ok(limiter.check("brand-new-ip") > 0);
  });
});

describe("TV password rules", () => {
  it("rejects too-short passwords, the default password and non-strings", () => {
    assert.equal(validateNewTvPassword("short"), "PASSWORD_TOO_SHORT");
    assert.equal(validateNewTvPassword(TV_DEFAULT_PASSWORD), "PASSWORD_TOO_SHORT");
    assert.equal(validateNewTvPassword("root-root-root"), null);
    assert.equal(validateNewTvPassword(undefined), "PASSWORD_REQUIRED");
    assert.equal(validateNewTvPassword("x".repeat(201)), "PASSWORD_TOO_LONG");
  });
});

/* ------------------------------------------------------------ */
/* End-to-end over HTTP with the real router                     */
/* ------------------------------------------------------------ */
describe("TV access over HTTP", () => {
  let fake;
  let server;
  let rootCookie;

  before(async () => {
    fake = installFakeDb();
    server = await startServer();
  });

  after(async () => {
    await new Promise((r) => server.close(r));
    fake.restore();
  });

  it("GET /session reports unauthenticated without cookie, no 'Kein Zugriffstoken' style gate", async () => {
    const res = await call(server, "GET", "/api/operations/display/session");
    assert.equal(res.status, 200);
    assert.equal(res.json.authenticated, false);
    assert.equal(res.json.enabled, true);
  });

  it("data and config are locked without a session", async () => {
    for (const path of ["/api/operations/display/config", "/api/operations/display/data"]) {
      const res = await call(server, "GET", path);
      assert.equal(res.status, 401);
      assert.equal(res.json.error, "TV_LOGIN_REQUIRED");
    }
  });

  it("old display tokens are no longer accepted, neither as header nor as query parameter", async () => {
    const header = await call(server, "GET", "/api/operations/display/config", { headers: { "x-odin-display-token": "any-old-token" } });
    assert.equal(header.status, 401);
    const query = await call(server, "GET", "/api/operations/display/config?token=any-old-token");
    assert.equal(query.status, 401);
  });

  it("a wrong password is rejected with a clear error and no cookie", async () => {
    const res = await call(server, "POST", "/api/operations/display/login", { body: { password: "falsch" } });
    assert.equal(res.status, 401);
    assert.equal(res.json.error, "TV_PASSWORD_INVALID");
    assert.equal(res.headers["set-cookie"], undefined);
  });

  it("the initial password 'root' opens a session with a hardened cookie", async () => {
    const res = await call(server, "POST", "/api/operations/display/login", { body: { password: "root" } });
    assert.equal(res.status, 200);
    const setCookie = String(res.headers["set-cookie"]);
    assert.ok(setCookie.includes("HttpOnly") && setCookie.includes("Secure") && setCookie.includes("SameSite=Strict"));
    rootCookie = setCookie.split(";")[0];
    assert.ok(rootCookie.startsWith(`${TV_SESSION_COOKIE}=`));
  });

  it("with the session cookie, config and data are served", async () => {
    const config = await call(server, "GET", "/api/operations/display/config", { cookie: rootCookie });
    assert.equal(config.status, 200);
    assert.equal(config.json.profile.name, "Schichtbetrieb", "central TV profile is the first profile");
    const data = await call(server, "GET", "/api/operations/display/data", { cookie: rootCookie });
    assert.equal(data.status, 200);
    assert.ok(data.json.kpis);
  });

  it("the session survives a reconnect (session check works again with the same cookie)", async () => {
    const res = await call(server, "GET", "/api/operations/display/session", { cookie: rootCookie });
    assert.equal(res.json.authenticated, true);
  });

  it("changing the password revokes all existing TV sessions", async () => {
    const revoked = await setTvPassword("neues-tv-passwort", "test-admin");
    assert.equal(revoked, 1);
    const config = await call(server, "GET", "/api/operations/display/config", { cookie: rootCookie });
    assert.equal(config.status, 401);
  });

  it("the old default password no longer works, the new one does", async () => {
    const oldPw = await call(server, "POST", "/api/operations/display/login", { body: { password: "root" } });
    assert.equal(oldPw.status, 401);
    const newPw = await call(server, "POST", "/api/operations/display/login", { body: { password: "neues-tv-passwort" } });
    assert.equal(newPw.status, 200);
  });

  it("logout clears the cookie and revokes the session", async () => {
    const login = await call(server, "POST", "/api/operations/display/login", { body: { password: "neues-tv-passwort" } });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const out = await call(server, "POST", "/api/operations/display/logout", { cookie });
    assert.equal(out.status, 200);
    assert.ok(String(out.headers["set-cookie"]).includes("Max-Age=0"));
    const config = await call(server, "GET", "/api/operations/display/config", { cookie });
    assert.equal(config.status, 401);
  });

  it("disabling the TV blocks login and ends existing sessions", async () => {
    const login = await call(server, "POST", "/api/operations/display/login", { body: { password: "neues-tv-passwort" } });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    await updateTvSettings({ enabled: false }, "test-admin");
    const status = await call(server, "GET", "/api/operations/display/session", { cookie });
    assert.equal(status.json.authenticated, false);
    assert.equal(status.json.enabled, false);
    const blocked = await call(server, "POST", "/api/operations/display/login", { body: { password: "neues-tv-passwort" } });
    assert.equal(blocked.status, 503);
    assert.equal(blocked.json.error, "TV_DISABLED");
    await updateTvSettings({ enabled: true }, "test-admin");
  });

  it("repeated wrong passwords from one IP lock further attempts with 429 (runs last: shared limiter)", async () => {
    for (let i = 0; i < LIMITS.perIpMaxFailures; i++) {
      const res = await call(server, "POST", "/api/operations/display/login", { body: { password: "falsch" } });
      assert.equal(res.status, 401);
    }
    const locked = await call(server, "POST", "/api/operations/display/login", { body: { password: "neues-tv-passwort" } });
    assert.equal(locked.status, 429);
    assert.equal(locked.json.error, "TV_LOGIN_LOCKED");
    assert.ok(Number(locked.headers["retry-after"]) > 0);
  });
});
