import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelPayment, debt, emptyStore, filterEntries, isCalendarDate, paymentHistory, personalSummary, recordPayment, seed, shares, type Entry, type Store } from '../src/prototype/model.ts';

const empty = (): Store => ({ ...seed(), entries: [], settlements: [], deposits: [] });
const bill = (id: string, amount: number, project = '', person: 'pao' | 'tim' = 'pao', date = '2026-12-04'): Entry => ({
  id, amount, project, person, date, type: 'expense', shared: true, paoShare: shares(amount, 'half').pao,
  title: id, category: 'food', note: '', account: 'cash',
});

test('new ledger has categories but no example financial data', () => {
  const store = emptyStore();
  assert.ok(store.categories.length > 0);
  for (const records of [store.entries, store.settlements, store.goals, store.deposits, store.projects]) assert.equal(records.length, 0);
});

test('prototype splits odd cents exactly and rejects out-of-range shares before rounding', () => {
  assert.deepEqual(shares(0.01, 'half'), { pao: 0, tim: 0.01 });
  assert.deepEqual(shares(100.01, 'percent', 30), { pao: 30, tim: 70.01 });
  assert.deepEqual(shares(70, 'amount', 20), { pao: 20, tim: 50 });
  for (const custom of [-0.001, 100.001, Infinity, NaN]) assert.throws(() => shares(0.01, 'percent', custom));
  for (const custom of [-0.001, 70.001, 20.001]) assert.throws(() => shares(70, 'amount', custom));
  for (const amount of [0, -1, NaN, Infinity, 1.001]) assert.throws(() => shares(amount, 'half'));
});

test('prototype dates reject impossible calendar dates and accept leap days', () => {
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isCalendarDate('2026-12-04'), true);
  for (const date of ['2026-02-29', '2026-02-31', '2026-13-01', '', '2026-2-01']) assert.equal(isCalendarDate(date), false);
});

test('a trip payment updates both trip and overall debt without changing monthly spending', () => {
  const store = { ...empty(), entries: [bill('hotel', 1000, 'japan')] };
  const paid = recordPayment(store, 500, '2026-12-04', 'japan', 'transfer');
  assert.equal(debt(paid.entries, paid.settlements, 'japan').net, 0);
  assert.equal(debt(paid.entries, paid.settlements).net, 0);
  assert.deepEqual(personalSummary(paid, '2026-12'), personalSummary(store, '2026-12'));
  assert.deepEqual(cancelPayment(paid, 'transfer'), store);
  assert.equal(store.settlements.length, 0);
});

test('overall payments allocate to actual scopes and remain one cancellable transfer', () => {
  const store = { ...empty(), entries: [bill('japan-first', 1400, 'japan'), bill('general', 600), bill('reverse', 200, 'other', 'tim')] };
  const paid = recordPayment(store, 900, '2026-12-04', 'all', 'overall');
  assert.deepEqual(paid.settlements.map(s => [s.project, s.amount]), [['', 300], ['japan', 600]]);
  const scoped = ['', 'japan', 'other'].map(scope => debt(paid.entries, paid.settlements, scope).net);
  assert.deepEqual(scoped, [0, 100, -100]);
  assert.equal(scoped.reduce((a, b) => a + b, 0), debt(paid.entries, paid.settlements).net);
  assert.equal(paymentHistory(paid.settlements).length, 1);
  assert.equal(paymentHistory(paid.settlements)[0].amount, 900);
  assert.deepEqual(cancelPayment(paid, 'overall'), store);
});

test('reverse-direction and partial cent payments reduce debt with the correct payer', () => {
  const store = { ...empty(), entries: [bill('tim-paid', 100.02, 'japan', 'tim')] };
  const paid = recordPayment(store, 0.01, '2026-12-04', 'all', 'partial');
  assert.equal(paid.settlements[0].from, 'pao');
  assert.equal(paid.settlements[0].project, 'japan');
  assert.equal(debt(paid.entries, paid.settlements).net, -50);
});

test('invalid, duplicate and excess transfers cannot mutate the ledger', () => {
  const store = { ...empty(), entries: [bill('dinner', 100)] };
  for (const amount of [0, -1, 50.01, 0.001, NaN]) assert.throws(() => recordPayment(store, amount, '2026-12-04', '', 'bad'));
  assert.throws(() => recordPayment(store, 10, '2026-02-31', '', 'bad'));
  assert.throws(() => recordPayment(store, 10, '2026-12-04', 'missing', 'bad'));
  const paid = recordPayment(store, 10, '2026-12-04', '', 'one');
  assert.throws(() => recordPayment(paid, 10, '2026-12-04', '', 'one'));
  assert.equal(store.settlements.length, 0);
});

test('old payment rows without a transfer ID remain readable and cancellable', () => {
  const store = { ...empty(), settlements: [{ id: 'legacy', from: 'tim' as const, amount: 25, date: '2026-12-01', project: 'japan' }] };
  assert.equal(paymentHistory(store.settlements)[0].id, 'legacy');
  assert.equal(cancelPayment(store, 'legacy').settlements.length, 0);
});

test('project history includes previous months and combines person, type and category search', () => {
  const store = { ...empty(), entries: [bill('old hotel', 100, 'japan', 'pao', '2026-11-01'), bill('new dinner', 200, 'japan'), bill('elsewhere', 300)] };
  const filters = { month: 'all', project: 'japan', person: 'shared', type: 'expense', query: '  อาหาร  ' };
  assert.deepEqual(filterEntries(store, filters).map(e => e.id), ['new dinner', 'old hotel']);
  assert.deepEqual(filterEntries(store, { ...filters, month: '2026-11' }).map(e => e.id), ['old hotel']);
  assert.deepEqual(filterEntries(store, { ...filters, person: 'tim' }), []);
  assert.deepEqual(filterEntries(store, { ...filters, type: 'income' }), []);
  assert.equal(personalSummary(store, '2026-12').expense, 250);
});
