import { cents, emptyStore, isCalendarDate, isMoneyAmount, type Entry, type Goal, type Person, type Project, type Settlement, type Store } from './model.ts';

// Read-only projection of the actual published v6 ledger. Never write this projection
// back: the source has fields (FX, recurring rules and allocations) absent from Store.
type Pair = { Pao: number; Tim: number };
type LegacyTransaction = { id: string; type: string; amount: number; datetime: string; category?: string; note?: string; payment?: string; projectId?: string | null; shares?: Pair; paid?: Pair; split?: Pair; owner?: string; payer?: string; direction?: string; allocations?: { user: string; amount: number; pocketId: string }[]; settlementAllocations?: { project: string; amount: number }[]; from?: string; to?: string; fx?: unknown; needsReview?: boolean };
export type PublishedLedger = { schemaVersion?: number; settings: { primaryUser?: string }; categories: { expense: string[]; income: string[] }; projects: { id: string; name: string; budget?: number; budgetTotal?: number; currency?: string; exchangeRateToTHB?: number; status?: string }[]; pockets: { id: string; name: string; goal: number; openingBalance: number; owner?: string }[]; transactions: LegacyTransaction[]; recurring?: unknown[] };

function pair(value: Pair | undefined, amount: number): value is Pair {
  return !!value && Number.isFinite(value.Pao) && Number.isFinite(value.Tim) && value.Pao >= 0 && value.Tim >= 0 && cents(value.Pao) + cents(value.Tim) === cents(amount);
}
function person(value: string): Person { return value === 'Tim' ? 'tim' : 'pao'; }
function dateOf(value: string) {
  const dt = new Date(value);
  if (!Number.isFinite(dt.getTime())) throw new Error('วันที่ในข้อมูลเดิมไม่ถูกต้อง');
  const result = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
  if (!isCalendarDate(result)) throw new Error('วันที่ในข้อมูลเดิมไม่ถูกต้อง');
  return result;
}

export function projectPublishedLedger(source: PublishedLedger): Store {
  if (!source || !Array.isArray(source.transactions) || !Array.isArray(source.projects) || !Array.isArray(source.pockets) || !source.categories || !Array.isArray(source.categories.expense) || !Array.isArray(source.categories.income)) throw new Error('รูปแบบข้อมูลเว็บเดิมไม่ถูกต้อง');
  if (source.settings?.primaryUser && source.settings.primaryUser !== 'Pao') throw new Error('หน้าใหม่ยังไม่รองรับผู้ใช้หลักที่ไม่ใช่เปา');
  const store = emptyStore();
  const categoryId = (type: 'expense' | 'income', name: string) => `legacy:${type}:${name}`;
  store.categories = (['expense','income'] as const).flatMap(type => source.categories[type].map(name => ({ id: categoryId(type,name), name, icon:'grid', type, hidden:false })));
  store.projects = source.projects.map(p => {
    const rate = (p.currency ?? 'THB') === 'THB' ? 1 : Number(p.exchangeRateToTHB);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error(`โปรเจกต์ ${p.name} ไม่มีอัตราแลกเปลี่ยนที่ถูกต้อง`);
    const total = p.budgetTotal ?? p.budget ?? 0;
    if (!Number.isFinite(total) || total < 0 || !Number.isSafeInteger(Math.round(total * rate * 100))) throw new Error(`งบโปรเจกต์ ${p.name} ไม่ถูกต้อง`);
    return {id:p.id,name:p.name,budget:Math.round(total * rate * 100)/100,icon:'plane',archived:p.status === 'Archived'};
  });
  store.goals = source.pockets.map(p => ({id:p.id,name:p.name,target:p.goal,opening:p.openingBalance,icon:'target'}));
  for (const tx of source.transactions) {
    if (!tx.id || !isMoneyAmount(tx.amount) || tx.needsReview) throw new Error(`รายการ ${tx.id || 'ไม่ระบุ'} ต้องตรวจสอบก่อนแสดงในหน้าใหม่`);
    const date = dateOf(tx.datetime);
    if (tx.type === 'settlement') {
      if (!['Pao','Tim'].includes(tx.from ?? '') || !['Pao','Tim'].includes(tx.to ?? '') || tx.from === tx.to) throw new Error(`รายการโอน ${tx.id} ไม่ถูกต้อง`);
      if (tx.settlementAllocations) {
        if (!tx.settlementAllocations.length || tx.settlementAllocations.some(a=>!isMoneyAmount(a.amount) || typeof a.project !== 'string') || tx.settlementAllocations.reduce((n,a)=>n+cents(a.amount),0)!==cents(tx.amount)) throw new Error(`การจัดสรรโอน ${tx.id} ไม่ถูกต้อง`);
        tx.settlementAllocations.forEach((a,i)=>store.settlements.push({id:`${tx.id}:${i}`,transferId:tx.id,from:person(tx.from!),amount:a.amount,date,project:a.project}));
      } else store.settlements.push({id:tx.id,from:person(tx.from!),amount:tx.amount,date,project:tx.projectId || ''});
      continue;
    }
    if (tx.type === 'saving') {
      if (!Array.isArray(tx.allocations) || !['in','out'].includes(tx.direction ?? '') || tx.allocations.reduce((sum,a)=>sum+cents(a.amount),0)!==cents(tx.amount)) throw new Error(`รายการออม ${tx.id} ต้องตรวจสอบ`);
      tx.allocations.forEach((a,i)=>{ if (!['Pao','Tim'].includes(a.user) || !store.goals.some(g=>g.id===a.pocketId)) throw new Error(`รายการออม ${tx.id} ไม่พบเป้าหมาย`); store.deposits.push({id:`${tx.id}:${i}`,goalId:a.pocketId,amount:tx.direction==='out'?-a.amount:a.amount,date,person:person(a.user)}); });
      continue;
    }
    if (tx.type !== 'income' && tx.type !== 'expense') throw new Error(`รายการ ${tx.id} มีประเภทที่ไม่รองรับ`);
    const shares = tx.shares ?? tx.split;
    if (!pair(shares, tx.amount)) throw new Error(`รายการ ${tx.id} ไม่มีส่วนแบ่งที่ถูกต้อง`);
    const paid = tx.type === 'expense' ? tx.paid : undefined;
    if (tx.type === 'expense' && !pair(paid, tx.amount)) throw new Error(`รายการ ${tx.id} ไม่มีผู้จ่ายที่ถูกต้อง`);
    const category = tx.category || 'อื่น ๆ';
    const id = categoryId(tx.type,category);
    if (!store.categories.some(c=>c.id===id)) store.categories.push({id,name:category,icon:'grid',type:tx.type,hidden:false});
    const primary = tx.type === 'income' ? shares.Pao > 0 ? 'pao' : 'tim' : paid!.Pao > 0 ? 'pao' : 'tim';
    store.entries.push({id:tx.id,type:tx.type,amount:tx.amount,title:tx.note || category,category:id,date,account:tx.payment || '',note:tx.note || '',person:primary,shared:tx.type === 'income' ? shares.Pao>0 && shares.Tim>0 : shares.Pao>0 && shares.Tim>0 || paid!.Pao>0 && paid!.Tim>0 || cents(paid!.Pao)!==cents(shares.Pao),paoShare:shares.Pao,paidPao:paid?.Pao,project:tx.projectId || ''});
  }
  return store;
}

// The caller must compare its original serialized source with current storage before
// writing the returned whole ledger. Unsupported edits fail before any mutation.
export function updatePublishedEntry(source: PublishedLedger, entry: Entry): PublishedLedger {
  if (!isMoneyAmount(entry.amount) || !isCalendarDate(entry.date) || !entry.id) throw new Error('รายการไม่ถูกต้อง');
  const previous = source.transactions.find(t=>t.id===entry.id);
  if (previous && previous.type !== entry.type) throw new Error('ยังไม่รองรับการเปลี่ยนประเภทรายการเดิม');
  if (previous?.fx) throw new Error('กรุณาแก้รายการสกุลเงินต่างประเทศในเว็บเดิม เพื่อรักษาอัตราแลกเปลี่ยน');
  if (previous?.needsReview) throw new Error('กรุณาตรวจสอบรายการนี้ในเว็บเดิมก่อนแก้ไข');
  if (entry.paoShare < 0 || cents(entry.paoShare)>cents(entry.amount)) throw new Error('ส่วนแบ่งไม่ถูกต้อง');
  const prefix = `legacy:${entry.type}:`;
  const category = entry.category.startsWith(prefix) ? entry.category.slice(prefix.length) : entry.category;
  if (!category) throw new Error('ไม่พบหมวดหมู่');
  const sharePao = entry.shared ? cents(entry.paoShare) : entry.person === 'pao' ? cents(entry.amount) : 0;
  const paidPao = entry.paidPao === undefined ? entry.person === 'pao' ? cents(entry.amount) : 0 : cents(entry.paidPao);
  if (paidPao < 0 || paidPao > cents(entry.amount)) throw new Error('ยอดจ่ายไม่ถูกต้อง');
  const shares = {Pao:sharePao/100,Tim:(cents(entry.amount)-sharePao)/100};
  const paid = {Pao:paidPao/100,Tim:(cents(entry.amount)-paidPao)/100};
  const originalDate = previous ? dateOf(previous.datetime) : '';
  const datetime = previous && originalDate === entry.date ? previous.datetime : new Date(`${entry.date}T12:00:00+07:00`).toISOString();
  const tx: LegacyTransaction = {...previous,id:entry.id,type:entry.type,amount:entry.amount,datetime,category,note:entry.note || entry.title,payment:entry.account,projectId:entry.project || null,shares,owner:shares.Pao && shares.Tim?'Both':shares.Tim?'Tim':'Pao'};
  if (entry.type === 'expense') { tx.paid=paid; tx.split=shares; tx.payer=paid.Pao && paid.Tim?'Both':paid.Tim?'Tim':'Pao'; }
  return {...source,transactions:previous ? source.transactions.map(t=>t.id===entry.id?tx:t) : [...source.transactions,tx]};
}

// Keep one legacy transfer row so old versions continue to calculate its full
// value once; additional allocation metadata is used only by the new version.
export function appendPublishedTransfer(source: PublishedLedger, transferId: string, allocations: Settlement[]): PublishedLedger {
  if (!transferId || source.transactions.some(t=>t.id===transferId) || !allocations.length) throw new Error('รหัสการโอนซ้ำหรือไม่มีการจัดสรร');
  const first=allocations[0];
  if (!isCalendarDate(first.date) || !['pao','tim'].includes(first.from) || allocations.some(a=>a.from!==first.from || a.date!==first.date || !isMoneyAmount(a.amount) || (a.transferId ?? transferId)!==transferId || (a.project && !source.projects.some(p=>p.id===a.project)))) throw new Error('ข้อมูลจัดสรรการโอนไม่ถูกต้อง');
  const amount=allocations.reduce((n,a)=>n+cents(a.amount),0)/100;
  if (!isMoneyAmount(amount)) throw new Error('ยอดโอนไม่ถูกต้อง');
  const tx: LegacyTransaction={id:transferId,type:'settlement',amount,datetime:new Date(`${first.date}T12:00:00+07:00`).toISOString(),from:first.from==='pao'?'Pao':'Tim',to:first.from==='pao'?'Tim':'Pao',settlementAllocations:allocations.map(a=>({project:a.project,amount:a.amount}))};
  return {...source,transactions:[...source.transactions,tx]};
}

export function removePublishedTransfer(source: PublishedLedger, transferId: string): PublishedLedger {
  const item=source.transactions.find(t=>t.id===transferId);
  if (!item || item.type!=='settlement') throw new Error('ไม่พบรายการโอน');
  return {...source,transactions:source.transactions.filter(t=>t.id!==transferId)};
}

export function appendPublishedSaving(source: PublishedLedger, input: {id:string; goalId:string; amount:number; date:string; person:Person; direction:'in'|'out'}): PublishedLedger {
  if (!input.id || source.transactions.some(t=>t.id===input.id) || !isMoneyAmount(input.amount) || !isCalendarDate(input.date) || !['pao','tim'].includes(input.person) || !['in','out'].includes(input.direction)) throw new Error('ข้อมูลรายการออมไม่ถูกต้อง');
  const pocket = source.pockets.find(p=>p.id===input.goalId);
  const owner = input.person==='pao'?'Pao':'Tim';
  if (!pocket || (pocket.owner ?? 'Pao')!==owner) throw new Error('ไม่พบเป้าหมายของเจ้าของเงิน');
  if (input.direction==='out') {
    const projected=projectPublishedLedger(source);
    const balance=cents(pocket.openingBalance)+projected.deposits.filter(d=>d.goalId===pocket.id).reduce((n,d)=>n+cents(d.amount),0);
    if (cents(input.amount)>balance) throw new Error('ยอดถอนเกินเงินออมที่มี');
  }
  const tx:LegacyTransaction={id:input.id,type:'saving',amount:input.amount,datetime:new Date(`${input.date}T12:00:00+07:00`).toISOString(),owner,direction:input.direction,allocations:[{user:owner,amount:input.amount,pocketId:pocket.id}]};
  return {...source,transactions:[...source.transactions,tx]};
}

export function updatePublishedProject(source: PublishedLedger, project: Project): PublishedLedger {
  const previous=source.projects.find(p=>p.id===project.id);
  if (!previous) throw new Error('ไม่พบโปรเจกต์เดิม');
  if (!project.name.trim() || !Number.isFinite(project.budget) || project.budget<0 || !Number.isSafeInteger(cents(project.budget))) throw new Error('ชื่อหรืองบโปรเจกต์ไม่ถูกต้อง');
  const currentBudget=projectPublishedLedger(source).projects.find(p=>p.id===project.id)?.budget;
  if (currentBudget===undefined) throw new Error('ไม่สามารถอ่านงบโปรเจกต์');
  if (cents(project.budget)!==cents(currentBudget)) throw new Error('กรุณาแก้งบในเว็บเดิม เพื่อรักษาสกุลเงินและงบรายคน');
  const updated={...previous,name:project.name.trim(),status:project.archived?'Archived':previous.status==='Archived'?'Active':previous.status};
  return {...source,projects:source.projects.map(p=>p.id===project.id?updated:p)};
}

export function updatePublishedGoal(source: PublishedLedger, goal: Goal): PublishedLedger {
  const previous=source.pockets.find(p=>p.id===goal.id);
  if (!previous) throw new Error('ไม่พบเป้าหมายเดิม');
  if (!goal.name.trim() || !isMoneyAmount(goal.target) || !Number.isFinite(goal.opening) || goal.opening<0) throw new Error('ข้อมูลเป้าหมายไม่ถูกต้อง');
  if (cents(goal.opening)!==cents(previous.openingBalance)) throw new Error('กรุณาแก้ยอดตั้งต้นในเว็บเดิม');
  if (goal.archived) throw new Error('เว็บเดิมยังไม่รองรับการเก็บเป้าหมายถาวร');
  const updated={...previous,name:goal.name.trim(),goal:goal.target};
  return {...source,pockets:source.pockets.map(p=>p.id===goal.id?updated:p)};
}
