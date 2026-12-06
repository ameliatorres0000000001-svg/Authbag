import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { SCHEMA_PROBES } from '../src/shared/schemaProbes.ts';

test('every probe names a real migration file', () => {
  const files = readdirSync(new URL('../migrations/', import.meta.url)).map((f) => f.replace(/\.sql$/, ''));
  for (const p of SCHEMA_PROBES) assert.ok(files.includes(p.migration), p.migration);
});
test('probes are read-only selects', () => {
  for (const p of SCHEMA_PROBES) assert.match(p.sql, /^SELECT /);
});
