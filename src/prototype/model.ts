export type Person = 'pao' | 'tim';
export type Entry = { id: string; type: 'expense' | 'income'; amount: number; title: string; category: string; date: string; account: string; note: string; person: Person; shared: boolean; paoShare: number; project: string; paidPao?: number };
export type Settlement = { id: string; from: Person; amount: number; date: string; project: string; transferId?: string };
export type Category = { id: string; name: string; icon: string; type: 'expense' | 'income'; hidden: boolean };
export type Goal = { id: string; name: string; target: number; opening: number; icon: string; archived?: boolean };
export type Deposit = { id: string; goalId: string; amount: number; date: string; person?: Person };
export type Project = { id: string; name: string; budget: number; icon: string; archived?: boolean };
export type Store = { version: 1; entries: Entry[]; settlements: Settlement[]; categories: Category[]; goals: Goal[]; deposits: Deposit[]; projects: Project[] };
export const names = { pao: 'เปา', tim: 'ติม' };
export const money = (amount: number) => new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 }).format(amount);
export const cents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const monthName = (month: string) => new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00+07:00`));
export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function isMoneyAmount(value: number) {
  return Number.isFinite(value) && value > 0 && value <= 999999999 && Math.abs(value * 100 - cents(value)) < 0.00001;
}
export function shares(amount: number, mode: 'half' | 'percent' | 'amount', custom = 50) {
  if (!isMoneyAmount(amount) || (mode !== 'half' && (!Number.isFinite(custom) || custom < 0 ||
    (mode === 'percent' ? custom > 100 : custom > amount || Math.abs(custom * 100 - cents(custom)) >= 0.00001)))) {
    throw new Error('สัดส่วนรวมต้องเท่ากับยอดรายการ');
  }
  const total = cents(amount);
  const pao = mode === 'half' ? Math.floor(total / 2) : mode === 'percent' ? Math.round(total * custom / 100) : cents(custom);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(pao) || pao < 0 || pao > total) throw new Error('สัดส่วนรวมต้องเท่ากับยอดรายการ');
  return { pao: pao / 100, tim: (total - pao) / 100 };
}
export function debt(entries: Entry[], settlements: Settlement[], project = 'all') {
  let gross = 0, paid = 0;
  for (const entry of entries) {
    if (entry.type !== 'expense' || !entry.shared || (project !== 'all' && entry.project !== project)) continue;
    gross += (entry.paidPao === undefined ? entry.person === 'pao' ? cents(entry.amount) : 0 : cents(entry.paidPao)) - cents(entry.paoShare);
  }
  for (const item of settlements) {
    if (project !== 'all' && item.project !== project) continue;
    paid += item.from === 'tim' ? cents(item.amount) : -cents(item.amount);
  }
  return { gross: gross / 100, settled: paid / 100, net: (gross - paid) / 100 };
}
export function personalSummary(store: Store, month: string) {
  const entries = store.entries.filter(e => e.date.startsWith(month));
  const income = entries.filter(e => e.type === 'income').reduce((sum, e) => sum + (e.shared ? cents(e.paoShare) : e.person === 'pao' ? cents(e.amount) : 0), 0);
  const expense = entries.filter(e => e.type === 'expense').reduce((sum, e) => sum + (e.shared ? cents(e.paoShare) : e.person === 'pao' ? cents(e.amount) : 0), 0);
  const saving = store.deposits.filter(d => d.date.startsWith(month) && (d.person ?? 'pao') === 'pao').reduce((sum, d) => sum + cents(d.amount), 0);
  return { income: income / 100, expense: expense / 100, saving: saving / 100, available: (income - expense - saving) / 100 };
}

// Every payment is attached to actual scopes, so project and overall balances reconcile.
// A payment made from the overall view can have several allocations under one transfer ID.
export function recordPayment(store: Store, amount: number, date: string, project: string, transferId: string): Store {
  if (!isMoneyAmount(amount) || !isCalendarDate(date) || !transferId ||
    store.settlements.some(s => (s.transferId ?? s.id) === transferId)) throw new Error('ข้อมูลการโอนไม่ถูกต้อง');
  const net = cents(debt(store.entries, store.settlements, project).net);
  if (!net || cents(amount) > Math.abs(net)) throw new Error('ยอดโอนต้องไม่เกินยอดค้างในขอบเขตที่เลือก');
  const direction = Math.sign(net);
  const scopes = project === 'all'
    ? [...new Set(['', ...store.projects.map(p => p.id), ...store.entries.map(e => e.project), ...store.settlements.map(s => s.project)])]
    : [project];
  let remaining = cents(amount);
  const allocations: Settlement[] = [];
  for (const scope of scopes) {
    const balance = cents(debt(store.entries, store.settlements, scope).net);
    if (Math.sign(balance) !== direction || remaining === 0) continue;
    const paid = Math.min(remaining, Math.abs(balance));
    allocations.push({ id: `${transferId}-${allocations.length}`, transferId, from: net > 0 ? 'tim' : 'pao', amount: paid / 100, date, project: scope });
    remaining -= paid;
  }
  if (remaining !== 0) throw new Error('ไม่สามารถจัดสรรยอดโอนให้โปรเจกต์ได้');
  return { ...store, settlements: [...store.settlements, ...allocations] };
}

export function paymentHistory(settlements: Settlement[]) {
  const groups = new Map<string, { id: string; from: Person; amount: number; date: string; allocations: Settlement[] }>();
  for (const item of settlements) {
    const id = item.transferId ?? item.id;
    const row = groups.get(id) ?? { id, from: item.from, amount: 0, date: item.date, allocations: [] };
    row.amount = (cents(row.amount) + cents(item.amount)) / 100;
    row.allocations.push(item);
    groups.set(id, row);
  }
  return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function cancelPayment(store: Store, transferId: string): Store {
  return { ...store, settlements: store.settlements.filter(s => (s.transferId ?? s.id) !== transferId) };
}

export function filterEntries(store: Store, filters: { month: string; person: string; project: string; type: string; query: string }) {
  const query = filters.query.trim().toLocaleLowerCase();
  return store.entries.filter(e =>
    (filters.month === 'all' || e.date.startsWith(filters.month)) &&
    (filters.person === 'all' || (filters.person === 'shared' ? e.shared : e.person === filters.person)) &&
    (filters.project === 'all' || e.project === filters.project) &&
    (filters.type === 'all' || e.type === filters.type) &&
    (!query || `${e.title} ${e.note} ${store.categories.find(c => c.id === e.category)?.name ?? ''}`.toLocaleLowerCase().includes(query))
  ).sort((a, b) => b.date.localeCompare(a.date));
}
export function seed(): Store {
  const month = today().slice(0, 7);
  const d = (day: number) => `${month}-${String(Math.min(day, Number(today().slice(-2)))).padStart(2, '0')}`;
  const entry = (id: string, title: string, amount: number, category: string, shared = false, person: Person = 'pao', project = '', day = 3): Entry => ({ id, title, amount, category, shared, person, project, type: 'expense', paoShare: shared ? amount / 2 : person === 'pao' ? amount : 0, date: d(day), account: 'kbank', note: '' });
  return {
    version: 1,
    entries: [
      { ...entry('salary', 'เงินเดือนธันวาคม', 70000, 'salary', false, 'pao', '', 1), type: 'income' },
      entry('rent', 'ค่าเช่าคอนโด', 12000, 'home', false, 'pao', '', 1),
      entry('dinner', 'ชาบูมื้อเย็นกับติม', 1280, 'food', true),
      entry('coffee', 'กาแฟก่อนเริ่มงาน', 85, 'coffee'),
      entry('groceries', 'ซื้อของเข้าบ้าน', 960, 'shopping', true, 'tim', '', 2),
      entry('train', 'เติมเงินบัตร BTS', 500, 'transport', false, 'pao', '', 2),
      entry('lunch', 'ข้าวกลางวัน', 75, 'food', false, 'pao', '', 2),
      entry('internet', 'ค่าอินเทอร์เน็ตบ้าน', 700, 'bills', true, 'pao', '', 1),
      entry('flight', 'ตั๋วเครื่องบินไปญี่ปุ่น', 18000, 'travel', true, 'pao', 'japan', 1),
      entry('hotel', 'ที่พักโอซาก้า 3 คืน', 9600, 'home', true, 'tim', 'japan', 1),
    ],
    settlements: [{ id: 'settle-demo', from: 'tim', amount: 1000, date: d(2), project: 'japan' }],
    categories: [
      ['food','อาหาร','food'],['coffee','กาแฟ / เครื่องดื่ม','coffee'],['transport','เดินทาง','train'],['shopping','ช้อปปิ้ง','bag'],['home','บ้าน / ที่พัก','home'],['bills','บิล / ค่าสาธารณูปโภค','receipt'],['travel','ท่องเที่ยว','plane'],['health','สุขภาพ','heart'],['other','อื่น ๆ','grid'],['salary','เงินเดือน','wallet'],['extra','รายได้เสริม','sparkles'],['refund','เงินคืน','refresh'],
    ].map(([id, name, icon]) => ({ id, name, icon, type: ['salary','extra','refund'].includes(id) ? 'income' : 'expense', hidden: false })),
    goals: [{ id: 'japan-goal', name: 'เที่ยวญี่ปุ่นด้วยกัน', target: 80000, opening: 32000, icon: 'plane' }, { id: 'emergency', name: 'เงินสำรองอุ่นใจ', target: 150000, opening: 62000, icon: 'heart' }],
    deposits: [{ id: 'deposit-demo', goalId: 'japan-goal', amount: 4000, date: d(1) }],
    projects: [{ id: 'japan', name: 'ทริปญี่ปุ่น', budget: 60000, icon: 'plane' }],
  };
}

// A new ledger gets useful categories, but never example financial records.
export function emptyStore(): Store {
  const defaults = seed();
  return { version: 1, entries: [], settlements: [], categories: defaults.categories, goals: [], deposits: [], projects: [] };
}
