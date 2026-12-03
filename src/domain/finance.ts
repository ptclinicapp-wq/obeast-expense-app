import type {
  AppData,
  Currency,
  BudgetRecord,
  CategoryRecord,
  ProjectRecord,
  SavingsPocketRecord,
  TransactionRecord,
} from "@/types/models";
import { transactionMonthKey } from "./dates.ts";

export const formatMoney = (value: number, currency: Currency = "THB") =>
  new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(Number.isFinite(value) ? value : 0);

export function transactionsInCurrency(transactions: TransactionRecord[], currency: Currency) {
  return transactions.filter((item) => (item.currency ?? "THB") === currency);
}

export function defaultExpenseProject(data: Pick<AppData, "appSettings" | "projects">) {
  const id = data.appSettings.find((item) => item.key === "defaultProjectId")?.value;
  return data.projects.find((item) => item.id === id && item.status !== "Archived" && item.status !== "Completed");
}

export function expenseShares(transaction: TransactionRecord) {
  const { split, owner, amount } = transaction;
  if (split && Number.isFinite(split.paoShare) && Number.isFinite(split.timShare) &&
      split.paoShare >= 0 && split.timShare >= 0 &&
      Math.abs(split.paoShare + split.timShare - amount) <= 0.01) {
    // Assign the remaining fraction to Tim so displayed shares add up to the bill.
    const totalCents = Math.round(amount * 100);
    const paoCents = Math.min(totalCents, Math.round((split.paoShare + Number.EPSILON) * 100));
    return { Pao: paoCents / 100, Tim: (totalCents - paoCents) / 100 };
  }
  if (owner === "Pao") return { Pao: amount, Tim: 0 };
  if (owner === "Tim") return { Pao: 0, Tim: amount };
  return null;
}

export function calculateCoupleBalance(transactions: TransactionRecord[]) {
  let timOwesPaoCents = 0;
  let paoOwesTimCents = 0;
  for (const transaction of transactions) {
    if (transaction.type !== "expense") continue;
    const shares = expenseShares(transaction);
    if (!shares) continue;
    if (transaction.payer === "Pao") timOwesPaoCents += Math.round(shares.Tim * 100);
    if (transaction.payer === "Tim") paoOwesTimCents += Math.round(shares.Pao * 100);
  }
  return {
    timOwesPao: timOwesPaoCents / 100,
    paoOwesTim: paoOwesTimCents / 100,
    net: (timOwesPaoCents - paoOwesTimCents) / 100,
  };
}

export function summarizeMonth(transactions: TransactionRecord[]) {
  const summary = transactions.reduce(
    (total, transaction) => {
      if (transaction.type === "income") total.income += transaction.amount;
      if (transaction.type === "expense") total.expense += transaction.amount;
      if (transaction.type === "saving") total.saving += transaction.amount;
      return total;
    },
    { income: 0, expense: 0, saving: 0 },
  );

  return {
    ...summary,
    available: summary.income - summary.expense - summary.saving,
    savingsRate: summary.income > 0 ? summary.saving / summary.income : 0,
  };
}

export function monthTransactions(transactions: TransactionRecord[], month: string) {
  return transactions
    .filter((transaction) => transactionMonthKey(transaction.datetime) === month)
    .sort((a, b) => b.datetime.localeCompare(a.datetime));
}

export function categoryById(categories: CategoryRecord[], id?: string | null) {
  return categories.find((category) => category.id === id);
}

export function projectById(projects: ProjectRecord[], id?: string | null) {
  return projects.find((project) => project.id === id);
}

export function pocketById(pockets: SavingsPocketRecord[], id?: string | null) {
  return pockets.find((pocket) => pocket.id === id);
}

export function paymentName(data: AppData, id?: string | null) {
  return data.paymentMethods.find((method) => method.id === id)?.name ?? "";
}

export function categoryName(data: AppData, id?: string | null) {
  return data.categories.find((category) => category.id === id)?.name ?? "";
}

export function categoryIcon(data: AppData, id?: string | null) {
  return data.categories.find((category) => category.id === id)?.icon ?? "🧾";
}

export function projectName(data: AppData, id?: string | null) {
  return data.projects.find((project) => project.id === id)?.name ?? "";
}

export function projectIcon(data: AppData, id?: string | null) {
  return data.projects.find((project) => project.id === id)?.icon ?? "▣";
}

export function pocketBalance(
  pocket: SavingsPocketRecord,
  transactions: TransactionRecord[],
) {
  return (
    pocket.openingBalance +
    transactions
      .filter(
        (transaction) =>
          transaction.type === "saving" &&
          transaction.savingsPocketId === pocket.id && (transaction.currency ?? "THB") === "THB",
      )
      .reduce((sum, transaction) => sum + transaction.amount, 0)
  );
}

export function projectSpending(
  projectId: string,
  transactions: TransactionRecord[],
) {
  return transactions
    .filter(
      (transaction) =>
        transaction.type === "expense" && transaction.projectId === projectId,
    )
    .reduce((sum, transaction) => sum + transaction.amount, 0);
}

export function projectSaving(
  projectId: string,
  pockets: SavingsPocketRecord[],
  transactions: TransactionRecord[],
) {
  return pockets
    .filter((pocket) => pocket.linkedProjectId === projectId)
    .reduce((sum, pocket) => sum + pocketBalance(pocket, transactions), 0);
}

export function spendingByCategory(
  transactions: TransactionRecord[],
  categories: CategoryRecord[],
) {
  const totals = new Map<string, number>();

  transactions
    .filter((transaction) => transaction.type === "expense")
    .forEach((transaction) => {
      const key = transaction.categoryId ?? "uncategorized";
      totals.set(key, (totals.get(key) ?? 0) + transaction.amount);
    });

  return [...totals.entries()]
    .map(([categoryId, amount]) => ({
      categoryId,
      category: categories.find((item) => item.id === categoryId),
      amount,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function responsibilityByCategory(
  transactions: TransactionRecord[],
  categories: CategoryRecord[],
) {
  const totals = new Map<string, { categoryId: string; amount: number; pao: number; tim: number; unassigned: number; bills: TransactionRecord[] }>();

  for (const transaction of transactions) {
    if (transaction.type !== "expense") continue;
    const categoryId = transaction.categoryId ?? "uncategorized";
    const row = totals.get(categoryId) ?? { categoryId, amount: 0, pao: 0, tim: 0, unassigned: 0, bills: [] };
    row.bills.push(transaction);
    row.amount += transaction.amount;

    const shares = expenseShares(transaction);
    if (shares) {
      row.pao += shares.Pao;
      row.tim += shares.Tim;
    } else {
      row.unassigned += transaction.amount;
    }
    totals.set(categoryId, row);
  }

  const rows = [...totals.values()]
    .map((row) => ({
      ...row,
      category: categories.find((category) => category.id === row.categoryId),
    }))
    .sort((a, b) => b.amount - a.amount || a.categoryId.localeCompare(b.categoryId));
  return {
    rows,
    total: rows.reduce((sum, row) => sum + row.amount, 0),
    pao: rows.reduce((sum, row) => sum + row.pao, 0),
    tim: rows.reduce((sum, row) => sum + row.tim, 0),
    unassigned: rows.reduce((sum, row) => sum + row.unassigned, 0),
  };
}

export function budgetRows(
  month: string,
  transactions: TransactionRecord[],
  budgets: BudgetRecord[],
  categories: CategoryRecord[],
) {
  const monthBudget = budgets.filter((budget) => budget.month === month);
  const expenseTransactions = transactions.filter(
    (transaction) => transaction.type === "expense",
  );
  const categoryIds = new Set([
    ...monthBudget
      .map((budget) => budget.categoryId)
      .filter((id): id is string => Boolean(id)),
    ...expenseTransactions
      .map((transaction) => transaction.categoryId)
      .filter((id): id is string => Boolean(id)),
  ]);

  return [...categoryIds]
    .map((categoryId) => {
      const budget = monthBudget.find((item) => item.categoryId === categoryId);
      const actual = expenseTransactions
        .filter((transaction) => transaction.categoryId === categoryId)
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      const limit = budget?.amount ?? 0;
      const remaining = Math.max(0, limit - actual);
      const over = limit > 0 ? Math.max(0, actual - limit) : 0;
      const progress = limit > 0 ? Math.min(100, (actual / limit) * 100) : 0;

      return {
        categoryId,
        category: categories.find((item) => item.id === categoryId),
        budget: limit,
        actual,
        remaining,
        over,
        progress,
      };
    })
    .sort((a, b) => b.over - a.over || b.actual - a.actual);
}

export function debtTransactions(transactions: TransactionRecord[]) {
  return transactions
    .filter((transaction) => transaction.type === "expense")
    .map((transaction) => ({
      transaction,
      timOwesPao:
        transaction.payer === "Pao" ? transaction.split?.timShare ?? 0 : 0,
      paoOwesTim:
        transaction.payer === "Tim" ? transaction.split?.paoShare ?? 0 : 0,
    }))
    .filter((row) => row.timOwesPao > 0 || row.paoOwesTim > 0)
    .sort((a, b) => b.transaction.datetime.localeCompare(a.transaction.datetime));
}
