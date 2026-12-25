/* ================================================ */
/* Runs real routers against a stand-in database      */
/* Every statement is recorded, so a test can say       */
/* what was written and, just as important, what not.   */
/* Nothing here opens a database connection.            */
/* ================================================ */

import { createServer } from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import db from '../../db.js';

/** A normal colleague without any administration rights. */
export const PERSON = Object.freeze({ id: 7, login_name: 'anna.muster', email: 'anna.muster@example.test', first_name: 'Anna', last_name: 'Muster', user_group: 'Employee', is_root: false });
export const ADMIN = Object.freeze({ id: 1, login_name: 'verwaltung', email: 'verwaltung@example.test', first_name: 'Test', last_name: 'Verwaltung', user_group: 'Admin', is_root: true });

const signed = (payload) => jwt.sign(payload, config.JWT_SECRET);
const HEADERS = {
  person: () => ({ 'x-shiftplanner-identity': signed({ scope: 'shiftplanner_identity', userId: PERSON.id, displayName: 'Anna Muster' }) }),
  admin: () => ({ 'x-shiftplanner-admin': signed({ scope: 'shiftplanner_admin' }) }),
  nobody: () => ({}),
};

const toResult = (answer) => (Array.isArray(answer) ? { rows: answer, rowCount: answer.length } : answer || { rows: [], rowCount: 0 });

/** Values of "column = $n" in an UPDATE, so a test can read what a column was set to. */
export function assignedColumns({ sql, params }) {
  const end = sql.search(/ WHERE /i);
  return Object.fromEntries([...sql.slice(0, end < 0 ? undefined : end).matchAll(/(\w+)\s*=\s*\$(\d+)/g)].map(([, column, index]) => [column, params[Number(index) - 1]]));
}

/**
 * routes: { '/api/path': router }; answer(sql, params) returns rows (or { rows, rowCount }) for everything except the sign-in.
 * call(method, path, { as: 'person' | 'admin' | 'nobody', body, headers }) -> { status, body }
 */
export async function startApi(routes, answer) {
  const original = { query: db.query, connect: db.connect };
  const statements = [];
  const query = async (text, params = []) => {
    const sql = String(text).replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT id, login_name, email, user_group')) return toResult([Number(params[0]) === PERSON.id ? PERSON : ADMIN]);
    if (sql.startsWith('UPDATE users SET last_seen_at')) return toResult();
    statements.push({ sql, params });
    return toResult(await answer(sql, params));
  };
  db.query = query;
  db.connect = async () => ({ query, release() {} });

  const app = express();
  app.use(express.json());
  for (const [path, router] of Object.entries(routes)) app.use(path, router);
  const server = createServer(app);
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    statements,
    /** Recorded statements that contain the text. */
    sent: (part) => statements.filter(({ sql }) => sql.includes(part)),
    async call(method, path, { as = 'person', body, headers = {} } = {}) {
      statements.length = 0;
      const response = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', 'x-shiftplanner-key': config.SHIFTPLANNER_API_KEY, ...HEADERS[as](), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    async close() {
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      Object.assign(db, original);
    },
  };
}
