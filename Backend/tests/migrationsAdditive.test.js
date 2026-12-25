import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

/* The migrations of this extension may add things. Tables, columns and rows that exist must stay. */
const folder = new URL('../db/migrations/', import.meta.url);
const files = readdirSync(folder).filter((name) => /^12[1-6]_.*\.sql$/.test(name)).sort();
const read = (name) => readFileSync(new URL(name, folder), 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();
const statementsOf = (name) => read(name).split(';').map((statement) => statement.trim()).filter(Boolean);
const file = (number) => files.find((name) => name.startsWith(`${number}_`));

test('all six migrations are there, each number once', () => {
  assert.deepEqual(files.map((name) => name.slice(0, 3)), ['121', '122', '123', '124', '125', '126']);
});

for (const name of files) {
  test(`${name} only adds`, () => {
    for (const statement of statementsOf(name)) {
      assert.match(statement, /^(CREATE TABLE IF NOT EXISTS|CREATE INDEX IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN IF NOT EXISTS|INSERT INTO|UPDATE) /i, statement.slice(0, 80));
      // "ON DELETE CASCADE" only describes a new table.
      assert.doesNotMatch(statement.replace(/ON DELETE (CASCADE|SET NULL)/gi, ''), /\b(DROP|DELETE|TRUNCATE|RENAME|ALTER COLUMN)\b/i, statement.slice(0, 80));
      if (/^INSERT/i.test(statement)) assert.match(statement, /ON CONFLICT \(\w+\) DO NOTHING$/i, 'an existing row is never overwritten');
    }
  });
}

test('only the retirement of the short night changes stored rows', () => {
  assert.deepEqual(files.filter((name) => statementsOf(name).some((statement) => /^UPDATE/i.test(statement))), [file(124)]);
});

test('124 keeps the old values before it changes them', () => {
  const statements = statementsOf(file(124));
  const at = (pattern) => statements.findIndex((statement) => pattern.test(statement));
  const table = at(/^CREATE TABLE IF NOT EXISTS shiftplan_short_night_archive/i);
  const archive = at(/^INSERT INTO shiftplan_short_night_archive .* FROM employee_preferences WHERE night_model = 'SHORT'/i);
  const change = at(/^UPDATE employee_preferences/i);
  assert.ok(table >= 0 && table < archive && archive < change);
  assert.match(statements[archive], /SELECT user_id, night_model, max_nights_per_month/i);
  // Exactly the archived people are changed, and only the two archived columns.
  assert.match(statements[change], /WHERE night_model = 'SHORT'$/i);
  assert.deepEqual([...statements[change].matchAll(/(?:SET|,) (\w+) = /gi)].map((match) => match[1]).sort(), ['max_nights_per_month', 'night_model']);
});

test('124 only switches the short night off; plans and shift definitions stay', () => {
  const updates = statementsOf(file(124)).filter((statement) => /^UPDATE/i.test(statement));
  assert.deepEqual(updates.map((statement) => statement.split(' ')[1]), ['employee_preferences', 'shift_definitions', 'shift_rotation_rules']);
  assert.match(updates[1], /SET is_active = FALSE WHERE UPPER\(code\) = 'NK'/i);
  assert.doesNotMatch(read(file(124)), /\b(shifts|shiftplan_drafts)\b/i);
});
