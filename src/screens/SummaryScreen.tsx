import { useState } from "react";
import { ProjectCategories } from "@/components/ProjectCategories";
import { Link } from "react-router-dom";
import { useAppData } from "@/db/hooks";
import { formatDate, monthKey } from "@/domain/dates";
import {
  calculateCoupleBalance, categoryName, expenseShares, formatMoney, monthTransactions,
  pocketBalance, responsibilityByCategory, summarizeMonth, transactionsInCurrency,
} from "@/domain/finance";
import type { Currency, Person } from "@/types/models";

const people = ["Pao", "Tim"] as const;
const names = { Pao: "เปา", Tim: "ติม" };

function settlement(net: number, currency: Currency) {
  if (!net) return "หักกันแล้วพอดี";
  const direction = net > 0 ? "ติมต้องคืนเปา" : "เปาต้องคืนติม";
  return direction + " " + formatMoney(Math.abs(net), currency);
}

export function SummaryScreen() {
  const data = useAppData();
  const [mode, setMode] = useState<"month" | "project">("month");
  const [month, setMonth] = useState(() => monthKey());
  const [projectId, setProjectId] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const monthly = mode === "month";
  const project = data.projects.find((item) => item.id === projectId) ?? data.projects[0];
  const currency = monthly ? "THB" : project?.currency ?? "THB";
  const money = (amount: number) => formatMoney(amount, currency);
  const baht = transactionsInCurrency(data.transactions, "THB");
  const transactions = monthly ? monthTransactions(baht, month)
    : transactionsInCurrency(data.transactions, currency).filter((item) => project && item.projectId === project.id);
  const bills = transactions.filter((item) => item.type === "expense")
    .sort((a, b) => b.datetime.localeCompare(a.datetime))
    .map((item) => ({ item, shares: expenseShares(item) }));
  const incomplete = bills.filter(({ item, shares }) => !item.payer || !shares).length;
  const visible = person ? bills.filter(({ item, shares }) => item.payer === person || (shares?.[person] ?? 0) > 0) : bills;
  const balance = calculateCoupleBalance(transactions);
  const categories = responsibilityByCategory(transactions, data.categories);
  const summary = summarizeMonth(transactions);
  const scope = monthly ? new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" })
    .format(new Date(month + "-01T12:00:00")) : project?.name;
  const metrics = [
    ["รายรับ", summary.income], ["รายจ่าย", summary.expense],
    ["เงินเก็บ", summary.saving], ["เหลือใช้", summary.available],
  ] as const;

  return <section className="view active summary-page">
    <header className="head"><h1>สรุปค่าใช้จ่าย</h1></header>
    <div className="summary-tools">
      <div className="summary-switch" role="group" aria-label="มุมมองสรุป">
        <button type="button" aria-pressed={monthly} onClick={() => { setMode("month"); setPerson(null); }}>รายเดือน</button>
        <button type="button" aria-pressed={!monthly} onClick={() => { setMode("project"); setPerson(null); }}>รายโปรเจกต์</button>
      </div>
      {monthly ? <label>เดือนที่แสดง<input type="month" className="input" value={month}
        onChange={(event) => { setMonth(event.target.value || monthKey()); setPerson(null); }} /></label>
        : project && <label>เลือกโปรเจกต์<select className="input" value={project.id}
          onChange={(event) => { setProjectId(event.target.value); setPerson(null); }}>
          {data.projects.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.currency ?? "THB"})</option>)}
        </select></label>}
    </div>
    {!monthly && !project ? <div className="card"><p>ยังไม่มีโปรเจกต์ให้สรุป</p><Link to="/projects">ไปสร้างโปรเจกต์</Link></div> :
      <div className="grid">
        <section className="card summary-result" aria-live="polite">
          <div>{scope} · {monthly ? "เงินบาท" : "ตั้งแต่เริ่มโปรเจกต์ · " + currency}</div>
          <h2>{!bills.length ? (monthly ? "เดือนนี้ยังไม่มีรายจ่าย" : "โปรเจกต์นี้ยังไม่มีรายจ่าย")
            : incomplete === bills.length ? "ยังคำนวณยอดคืนไม่ได้" : settlement(balance.net, currency)}</h2>
          {bills.length > incomplete && <p>เปาออกแทนติม {money(balance.timOwesPao)} · ติมออกแทนเปา {money(balance.paoOwesTim)}</p>}
          {incomplete > 0 && <p>ข้อมูลไม่ครบ {incomplete} บิล · ยอดคืนคิดเฉพาะบิลที่ระบุคนจ่ายและส่วนแบ่งครบ</p>}
        </section>
        {!monthly && <section className="card"><ProjectCategories key={project?.id} categories={categories} currency={currency} /></section>}
        <section className="card">
          <h2>แต่ละคนจ่ายอะไรบ้าง</h2>
          <div className="summary-people">
            {people.map((who) => <button type="button" key={who} aria-pressed={person === who}
              onClick={() => setPerson(person === who ? null : who)}>
              <strong>{names[who]}</strong>
              <span>จ่ายไปแล้ว <b>{money(bills.reduce((sum, { item }) => sum + (item.payer === who ? item.amount : 0), 0))}</b></span>
              <span>ส่วนที่รับผิดชอบ <b>{money(who === "Pao" ? categories.pao : categories.tim)}</b></span>
            </button>)}
          </div>
          <div className="summary-ledger-head"><h3>{person ? "บิลของ" + names[person] : "บิลทั้งหมด"} · {visible.length} บิล</h3>
            {person && <button className="soft" type="button" onClick={() => setPerson(null)}>ดูทุกบิล</button>}
          </div>
          {visible.map(({ item, shares }) => <article key={item.id} className="summary-bill">
            <div><strong>{item.note || categoryName(data, item.categoryId) || "รายจ่าย"}</strong><b>{money(item.amount)}</b></div>
            <small>{formatDate(item.datetime)} · {item.payer ? names[item.payer] + "จ่ายเต็ม" : "ยังไม่ระบุคนจ่าย"}</small>
            <p>{shares ? "ส่วนของเปา " + money(shares.Pao) + " · ส่วนของติม " + money(shares.Tim) : "ยังไม่ระบุส่วนแบ่ง"}</p>
          </article>)}
          {!visible.length && <p className="muted">ไม่มีบิลในรายการนี้</p>}
        </section>
        {monthly && <details className="card"><summary>รายจ่ายตามหมวด · {money(categories.total)}</summary>
          {categories.rows.map((row) => <div className="summary-bill" key={row.categoryId}>
            <div><strong>{row.category?.name ?? "ไม่ระบุหมวด"}</strong><b>{money(row.amount)}</b></div>
            <p>เปา {money(row.pao)} · ติม {money(row.tim)}{row.unassigned > 0 && " · ยังไม่ระบุ " + money(row.unassigned)}</p>
          </div>)}
          {!categories.rows.length && <p>ยังไม่มีรายจ่าย</p>}
        </details>}
        {monthly && <>
          <section className="card"><h2>ภาพรวมเดือน{scope}</h2><div className="summary-metrics">
            {metrics.map(([label, amount]) => <div key={label}><span>{label}</span><b>{money(amount)}</b></div>)}
          </div></section>
          <details className="card"><summary>ยอดสะสมทุกเดือน · เงินบาท</summary>
            <h3>ยอดคืนจากบิลที่ข้อมูลครบ</h3><p>{settlement(calculateCoupleBalance(baht).net, "THB")}</p>
            <h3>กระเป๋าเงินเก็บสะสม</h3>
            {data.savingsPockets.map((pocket) => <div className="summary-bill" key={pocket.id}>
              <div><strong>{pocket.icon} {pocket.name}</strong><b>{money(pocketBalance(pocket, baht))}</b></div>
              <small>เป้าหมาย {money(pocket.targetAmount)}</small>
            </div>)}
            {!data.savingsPockets.length && <p>ยังไม่มีกระเป๋าเงินเก็บ</p>}
          </details>
        </>}
      </div>}
  </section>;
}
