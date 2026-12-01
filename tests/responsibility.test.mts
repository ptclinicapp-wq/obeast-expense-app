import assert from "node:assert/strict";
import test from "node:test";
import { calculateCoupleBalance, expenseShares, responsibilityByCategory } from "../src/domain/finance.ts";
import type { TransactionRecord } from "../src/types/models.ts";

const expense = (id: string, amount: number, overrides: Partial<TransactionRecord> = {}): TransactionRecord => ({
  id,
  type: "expense",
  amount,
  currency: "THB",
  datetime: "2026-11-15T12:00:00.000Z",
  categoryId: "food",
  paymentMethodId: null,
  note: "",
  projectId: null,
  savingsPocketId: null,
  payer: "Pao",
  owner: "Both",
  split: { mode: "half", paoShare: amount / 2, timShare: amount / 2 },
  recurringGenerated: false,
  createdAt: "2026-11-15T12:00:00.000Z",
  updatedAt: "2026-11-15T12:00:00.000Z",
  ...overrides,
});

test("groups responsibility by category independently of who paid", () => {
  const result = responsibilityByCategory([
    expense("half", 100, { payer: "Tim" }),
    expense("custom", 200, { split: { mode: "custom", paoShare: 150, timShare: 50 } }),
    expense("transport", 300, { categoryId: "transport", owner: "Tim", split: { mode: "none", paoShare: 0, timShare: 300 } }),
    expense("income", 500, { type: "income" }),
  ], []);

  assert.deepEqual({ total: result.total, pao: result.pao, tim: result.tim, unassigned: result.unassigned },
    { total: 600, pao: 200, tim: 400, unassigned: 0 });
  assert.deepEqual(result.rows.map(({ categoryId, amount, pao, tim }) => ({ categoryId, amount, pao, tim })), [
    { categoryId: "food", amount: 300, pao: 200, tim: 100 },
    { categoryId: "transport", amount: 300, pao: 0, tim: 300 },
  ]);
});

test("uses single owner for old records and leaves ambiguous shared expenses unassigned", () => {
  const result = responsibilityByCategory([
    expense("pao", 80, { owner: "Pao", split: null }),
    expense("both", 120, { owner: "Both", split: null, categoryId: null }),
  ], []);

  assert.deepEqual({ total: result.total, pao: result.pao, tim: result.tim, unassigned: result.unassigned },
    { total: 200, pao: 80, tim: 0, unassigned: 120 });
  assert.equal(result.rows.find((row) => row.categoryId === "uncategorized")?.unassigned, 120);
});

test("returns empty totals when there are no expenses", () => {
  assert.deepEqual(responsibilityByCategory([], []), {
    rows: [], total: 0, pao: 0, tim: 0, unassigned: 0,
  });
});

test("settles only known cross-person shares and supports old single-owner bills", () => {
  const records = [
    expense("custom", 600, { split: { mode: "custom", paoShare: 100, timShare: 500 } }),
    expense("personal", 150, { payer: "Tim", owner: "Pao", split: null }),
    expense("unknown payer", 400, { payer: null }),
    expense("unknown split", 800, { split: null }),
    expense("own bill", 500, { owner: "Pao", split: null }),
    expense("saving", 300, { type: "saving" }),
  ];
  assert.deepEqual(calculateCoupleBalance(records), { timOwesPao: 500, paoOwesTim: 150, net: 350 });
});

test("odd-cent bills reconcile to the displayed total and equal advances cancel", () => {
  const bill = expense("odd", 10.01);
  const shares = expenseShares(bill)!;
  assert.equal(Math.round(shares.Pao * 100) + Math.round(shares.Tim * 100), 1001);
  const offset = expense("offset", shares.Tim, { owner: "Pao", split: null, payer: "Tim" });
  assert.equal(calculateCoupleBalance([bill, offset]).net, 0);
});
