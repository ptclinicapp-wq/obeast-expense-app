import { useState } from "react";
import { useAppData } from "@/db/hooks";
import { monthKey } from "@/domain/dates";
import {
  calculateCoupleBalance,
  formatMoney,
  transactionsInCurrency,
  monthTransactions,
  pocketBalance,
  projectSpending,
  responsibilityByCategory,
  summarizeMonth,
} from "@/domain/finance";
import type { Currency } from "@/types/models";

const percent = (amount: number, total: number) =>
  `${(total > 0 ? (amount / total) * 100 : 0).toFixed(1)}%`;

export function SummaryScreen() {
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const data = useAppData();
  const bahtTransactions = transactionsInCurrency(data.transactions, "THB");
  const month = monthKey();
  const transactions = monthTransactions(bahtTransactions, month);
  const summary = summarizeMonth(transactions);
  const selectedProject = data.projects.find((project) => project.id === selectedProjectId);
  const currency: Currency = selectedProject?.currency ?? "THB";
  const responsibilityTransactions = selectedProject
    ? transactionsInCurrency(data.transactions, currency).filter(
        (transaction) => transaction.projectId === selectedProject.id,
      )
    : transactions;
  const responsibility = responsibilityByCategory(responsibilityTransactions, data.categories);
  const money = (amount: number) => formatMoney(amount, currency);
  const projectRows = data.projects
    .map((project) => ({
      project,
      amount: projectSpending(project.id, transactions),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const maxProject = Math.max(1, ...projectRows.map((row) => row.amount));
  const balance = calculateCoupleBalance(bahtTransactions);

  return (
    <section className="view active">
      <div className="head">
        <div>
          <h1>สรุปเดือนนี้</h1>
          <p>แยกเงินที่ใช้ เงินที่เก็บ และ Project ออกจากกัน</p>
        </div>
      </div>

      <p className="muted">รายรับ รายจ่าย และเงินเก็บด้านล่างเป็นยอดเงินบาทของเดือนนี้</p>
      <div className="grid metrics">
        <div className="card">
          <div className="label">รายรับ</div>
          <div className="value income">{formatMoney(summary.income)}</div>
        </div>
        <div className="card">
          <div className="label">รายจ่าย</div>
          <div className="value expense">{formatMoney(summary.expense)}</div>
        </div>
        <div className="card">
          <div className="label">เงินเก็บ</div>
          <div className="value saving">{formatMoney(summary.saving)}</div>
        </div>
        <div className="card">
          <div className="label">เหลือใช้</div>
          <div className="value">{formatMoney(summary.available)}</div>
        </div>
      </div>

      <div className="card responsibility-card">
        <div className="sect responsibility-heading">
          <div>
            <h2>ใครรับผิดชอบค่าใช้จ่ายเท่าไหร่</h2>
            <p className="muted">แยกตามหมวด • เปอร์เซ็นต์เทียบกับรายจ่ายทั้งหมดในมุมมองนี้</p>
          </div>
          <label className="responsibility-filter">
            <span>ดูยอดของ</span>
            <select className="input" value={selectedProject?.id ?? ""} onChange={(event) => setSelectedProjectId(event.target.value)}>
              <option value="">ภาพรวมเดือนนี้ (บาท)</option>
              {data.projects.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name} ({project.currency ?? "THB"})
                </option>
              ))}
            </select>
          </label>
        </div>
        {selectedProject && <p className="muted responsibility-period">ยอดสะสมตั้งแต่เริ่มโปรเจกต์ • {selectedProject.name}</p>}
        <div className="responsibility-totals">
          <div><span>รายจ่ายทั้งหมด</span><strong>{money(responsibility.total)}</strong><small>{responsibility.total > 0 ? "100%" : "0%"} ของมุมมองนี้</small></div>
          <div><span>เปารับผิดชอบ</span><strong>{money(responsibility.pao)}</strong><small>{percent(responsibility.pao, responsibility.total)} ของทั้งหมด</small></div>
          <div><span>ติมรับผิดชอบ</span><strong>{money(responsibility.tim)}</strong><small>{percent(responsibility.tim, responsibility.total)} ของทั้งหมด</small></div>
          {responsibility.unassigned > 0 && <div><span>ยังไม่ระบุผู้รับผิดชอบ</span><strong>{money(responsibility.unassigned)}</strong><small>{percent(responsibility.unassigned, responsibility.total)} ของทั้งหมด</small></div>}
        </div>
        {responsibility.rows.length ? (
          <div className="responsibility-list">
            {responsibility.rows.map((row) => (
              <div className="responsibility-row" key={row.categoryId}>
                <div className="responsibility-row-title">
                  <b>{row.category ? `${row.category.icon} ${row.category.name}` : "ไม่ระบุหมวด"}</b>
                  <span>{money(row.amount)} <small>({percent(row.amount, responsibility.total)})</small></span>
                </div>
                <div className="responsibility-bar" aria-hidden="true">
                  <span className="pao" style={{ width: percent(row.pao, responsibility.total) }} />
                  <span className="tim" style={{ width: percent(row.tim, responsibility.total) }} />
                  {row.unassigned > 0 && <span className="unassigned" style={{ width: percent(row.unassigned, responsibility.total) }} />}
                </div>
                <div className="responsibility-shares">
                  <span><i className="pao" />เปา {money(row.pao)} <small>({percent(row.pao, responsibility.total)})</small></span>
                  <span><i className="tim" />ติม {money(row.tim)} <small>({percent(row.tim, responsibility.total)})</small></span>
                  {row.unassigned > 0 && <span><i className="unassigned" />ยังไม่ระบุ {money(row.unassigned)} <small>({percent(row.unassigned, responsibility.total)})</small></span>}
                </div>
              </div>
            ))}
          </div>
        ) : <p className="muted responsibility-empty">ยังไม่มีรายจ่ายในมุมมองนี้</p>}
      </div>

      <div className="grid homegrid">
        <div className="grid">
          <div className="card">
            <div className="sect">
              <h3>Project Spend เดือนนี้ (บาท)</h3>
            </div>
            {projectRows.length ? (
              projectRows.map(({ project, amount }) => (
                <div className="chartrow" key={project.id}>
                  <span>
                    {project.icon} {project.name}
                  </span>
                  <div className="bar">
                    <div style={{ width: `${(amount / maxProject) * 100}%` }} />
                  </div>
                  <b>{formatMoney(amount)}</b>
                </div>
              ))
            ) : (
              <span className="muted">เดือนนี้ยังไม่มี Project spend</span>
            )}
          </div>
        </div>

        <div className="grid">
          <div className="card">
            <div className="sect">
              <h3>Savings Pockets</h3>
              <span className="status">
                Savings rate {(summary.savingsRate * 100).toFixed(1)}%
              </span>
            </div>
            {data.savingsPockets.map((pocket) => {
              const balanceAmount = pocketBalance(pocket, data.transactions);
              const progress = pocket.targetAmount
                ? Math.min(100, (balanceAmount / pocket.targetAmount) * 100)
                : 0;
              return (
                <div className="detail-row" key={pocket.id}>
                  <div className="detail-head">
                    <div>
                      <b>
                        {pocket.icon} {pocket.name}
                      </b>
                      <small className="muted">
                        เป้าหมาย {formatMoney(pocket.targetAmount)}
                      </small>
                    </div>
                    <b>{formatMoney(balanceAmount)}</b>
                  </div>
                  <div className="progress saving-progress">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="sect">
              <h3>ยอดค้างกันสะสม (บาท)</h3>
            </div>
            <div>
              {balance.net === 0
                ? "ไม่มีใครค้างใคร"
                : balance.net > 0
                  ? `ติมค้างเปา ${formatMoney(balance.net)}`
                  : `เปาค้างติม ${formatMoney(Math.abs(balance.net))}`}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
