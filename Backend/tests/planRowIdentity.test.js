import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmployeeAliasKeys } from '../lib/employeeNameResolution.js';

test('Excel name with a second given name shares an alias with the ODIN user name', () => {
  const excel = buildEmployeeAliasKeys('Alkozai, Mohammad Mehdi');
  assert.ok(excel.includes('mohammad alkozai'), 'user row name is an alias of the Excel row');
});
