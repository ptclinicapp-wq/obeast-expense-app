import assert from 'node:assert/strict';
import test from 'node:test';
import { mapLegacy } from '../src/prototype/migrate.ts';
import { debt, personalSummary } from '../src/prototype/model.ts';
import type { AppData, TransactionRecord } from '../src/types/models.ts';

const tx = (overrides: Partial<TransactionRecord> = {}): TransactionRecord => ({ id: 'bill', type: 'expense', amount: 1000, datetime: '2026-12-04T12:00:00', note: 'อาหาร', owner: 'Both', payer: 'Pao', split: { mode: 'half', paoShare: 500, timShare: 500 }, recurringGenerated: false, createdAt: '', updatedAt: '', ...overrides });
const data = (): AppData => ({ transactions: [], categories: [], paymentMethods: [], budgets: [], savingsPockets: [], projects: [], recurringRules: [], recurringOccurrences: [], appSettings: [] });

test('legacy migration keeps identifiers, shares, source and yen separate', () => {
  const source = data();
  source.transactions = [tx(), tx({ id: 'yen', currency: 'JPY' })];
  const before = structuredClone(source);
  const { store, excludedYen } = mapLegacy(source);
  assert.deepEqual(source, before);
  assert.equal(excludedYen, 1);
  assert.equal(store.entries[0].id, 'bill');
  assert.equal(debt(store.entries, store.settlements).net, 500);
  assert.equal(personalSummary(store, '2026-12').expense, 500);
});

test('ambiguous source entries fail instead of silently inventing shares', () => {
  const source = data();
  source.transactions = [tx({ split: null })];
  assert.throws(() => mapLegacy(source), /ส่วนแบ่ง/);
  source.transactions = [tx({ payer: null })];
  assert.throws(() => mapLegacy(source), /คนจ่าย/);
});
