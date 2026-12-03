import { formatDate } from "@/domain/dates";
import { formatMoney, type responsibilityByCategory } from "@/domain/finance";
import type { Currency } from "@/types/models";

interface Props {
  categories: ReturnType<typeof responsibilityByCategory>;
  currency: Currency;
}

export function ProjectCategories({ categories, currency }: Props) {
  const money = (amount: number) => formatMoney(amount, currency);
  return <>
    <h3>รายจ่ายตามหมวด · {money(categories.total)}</h3>
    {categories.rows.map((row) => <details className="summary-bill project-category" key={row.categoryId}>
      <summary>
        {row.category?.name ?? "ไม่ระบุหมวด"} · {row.bills.length} บิล · {money(row.amount)}
        <small>ส่วนของเปา {money(row.pao)} · ส่วนของติม {money(row.tim)}
          {row.unassigned > 0 && " · ยังไม่ระบุส่วนแบ่ง " + money(row.unassigned)}
        </small>
      </summary>
      {[...row.bills].sort((a, b) => b.datetime.localeCompare(a.datetime)).map((bill) =>
        <div className="detail-row" key={bill.id}>
          <span>{bill.note || row.category?.name || "รายจ่าย"}<small>{formatDate(bill.datetime)}</small></span>
          <b>{money(bill.amount)}</b>
        </div>)}
    </details>)}
    {!categories.rows.length && <p className="muted">ยังไม่มีรายจ่ายในโปรเจกต์นี้</p>}
  </>;
}
