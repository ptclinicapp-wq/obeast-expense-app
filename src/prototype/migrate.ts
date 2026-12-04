import type { AppData } from '../types/models.ts';
import { cents, emptyStore, isCalendarDate, isMoneyAmount, type Store } from './model.ts';

// Produces a copy only. The IndexedDB source is never modified.
export function mapLegacy(data: AppData): { store: Store; excludedYen: number } {
  const store = emptyStore();
  const categories = data.categories.filter(c => c.type === 'expense' || c.type === 'income');
  store.categories = [...store.categories.filter(c => !categories.some(old => old.id === c.id)), ...categories.map(c => ({ id: c.id, name: c.name, icon: 'grid', type: c.type as 'expense' | 'income', hidden: c.archived }))];
  store.projects = data.projects.filter(p => (p.currency ?? 'THB') === 'THB').map(p => ({ id: p.id, name: p.name, budget: p.budget, icon: 'plane' }));
  store.goals = data.savingsPockets.map(p => ({ id: p.id, name: p.name, target: p.targetAmount, opening: p.openingBalance, icon: 'target' }));
  const errors: string[] = [];
  let excludedYen = 0;
  for (const t of data.transactions) {
    if ((t.currency ?? 'THB') === 'JPY') { excludedYen++; continue; }
    const dt = new Date(t.datetime);
    const date = Number.isFinite(dt.getTime()) ? new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt) : '';
    if (!isMoneyAmount(t.amount) || !isCalendarDate(date)) { errors.push(`${t.id}: จำนวนเงินหรือวันที่ไม่ถูกต้อง`); continue; }
    if (t.projectId && !store.projects.some(p => p.id === t.projectId)) { errors.push(`${t.id}: โปรเจกต์ไม่พบหรือเป็นสกุลเยน`); continue; }
    if (t.type === 'saving') {
      if (!t.savingsPocketId || !store.goals.some(g => g.id === t.savingsPocketId) || t.owner !== 'Pao') { errors.push(`${t.id}: เป้าหมายหรือเจ้าของเงินออมไม่ชัดเจน`); continue; }
      store.deposits.push({ id: t.id, goalId: t.savingsPocketId, amount: t.amount, date });
      continue;
    }
    if (t.type !== 'expense' && t.type !== 'income') { errors.push(`${t.id}: ประเภทรายการไม่รองรับ`); continue; }
    const category = t.categoryId ? store.categories.find(c => c.id === t.categoryId && c.type === t.type) : undefined;
    if (t.categoryId && !category) { errors.push(`${t.id}: ไม่พบหมวดหมู่`); continue; }
    let paoShare = t.owner === 'Pao' ? t.amount : 0;
    if (t.type === 'income' && t.owner === 'Both') { errors.push(`${t.id}: เจ้าของรายรับไม่ชัดเจน`); continue; }
    if (t.type === 'expense' && t.split) {
      if (!Number.isFinite(t.split.paoShare) || !Number.isFinite(t.split.timShare) || t.split.paoShare < 0 || t.split.timShare < 0 || cents(t.split.paoShare) + cents(t.split.timShare) !== cents(t.amount)) { errors.push(`${t.id}: ส่วนแบ่งไม่ตรงยอด`); continue; }
      paoShare = cents(t.split.paoShare) / 100;
    } else if (t.type === 'expense' && t.owner === 'Both') { errors.push(`${t.id}: ไม่มีส่วนแบ่งของทั้งสองคน`); continue; }
    const payer = t.type === 'expense' ? t.payer : t.owner;
    if (payer !== 'Pao' && payer !== 'Tim') { errors.push(`${t.id}: ไม่ระบุคนจ่ายหรือเจ้าของ`); continue; }
    const shared = t.type === 'expense' && (t.owner === 'Both' || (payer === 'Pao' ? paoShare !== t.amount : paoShare !== 0));
    const method = data.paymentMethods.find(p => p.id === t.paymentMethodId);
    store.entries.push({ id: t.id, type: t.type, amount: t.amount, title: t.note || category?.name || 'รายการเดิม', note: t.note, category: category?.id || (t.type === 'expense' ? 'other' : 'extra'), date, person: payer === 'Pao' ? 'pao' : 'tim', shared, paoShare, project: t.projectId || '', account: method?.name || 'ไม่ระบุ' });
  }
  for (const g of store.goals) if (!Number.isFinite(g.target) || g.target <= 0 || !Number.isFinite(g.opening) || g.opening < 0) errors.push(`${g.id}: ยอดเป้าหมายหรือยอดตั้งต้นไม่ถูกต้อง`);
  if (errors.length) throw new Error(`ยังนำเข้าไม่ได้ (${errors.length} รายการ): ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? ' …' : ''} กรุณาตรวจข้อมูลในแอปเดิมก่อน`);
  return { store, excludedYen };
}
