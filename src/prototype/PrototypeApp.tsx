import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from './Icon';
import { cancelPayment, cents, debt, emptyStore, filterEntries, isCalendarDate, money, monthName, names, paymentHistory, personalSummary, recordPayment, shares, today, type Category, type Entry, type Goal, type Project, type Store } from './model';
import './prototype.css';
import { db } from '../db/db';
import { readPublishedSnapshot } from './publishedStorage';
import { projectPublishedLedger, type PublishedLedger } from './legacyProjection';
import { mapLegacy } from './migrate';
import type { AppData } from '../types/models';

type Page = 'overview' | 'history' | 'shared' | 'goals' | 'projects' | 'categories';
type Detail = { kind: 'income' | 'expense' | 'saving' | 'available' } | { kind: 'category'; id: string; personal?: boolean; categoryIds?: string[] } | { kind: 'goal' | 'project' | 'entry' | 'payment'; id: string };
type Confirmation = { kind: 'delete-entry'; entry: Entry } | { kind: 'cancel-payment'; transferId: string } | { kind: 'archive'; target: 'goal' | 'project'; id: string };
type Dialog = { kind: 'entry'; entry?: Entry; shared?: boolean; category?: string; project?: string } | { kind: 'settle' } | { kind: 'deposit'; goal: Goal } | { kind: 'goal'; goal?: Goal } | { kind: 'category'; category?: Category } | { kind: 'project'; project?: Project } | Confirmation | null;
const navigation: { page: Page; label: string; icon: string }[] = [
  { page: 'overview', label: 'ภาพรวม', icon: 'grid' }, { page: 'history', label: 'รายการย้อนหลัง', icon: 'history' }, { page: 'shared', label: 'กระเป๋าร่วม', icon: 'users' }, { page: 'goals', label: 'เป้าหมายออมเงิน', icon: 'target' }, { page: 'projects', label: 'โปรเจกต์', icon: 'plane' },
];
const STORAGE_KEY = 'krapao-rao-ux-prototype-v1';
function load(): Store | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return emptyStore();
    const value = JSON.parse(raw);
    if (value?.version === 1 && ['entries','settlements','categories','goals','deposits','projects'].every(k => Array.isArray(value[k]))) return value as Store;
  } catch { /* Do not replace data that could not be read. */ }
  return null;
}
const uid = () => crypto.randomUUID();
const shortDate = (date: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00+07:00`));
const debtText = (net: number) => net === 0 ? 'เคลียร์แล้ว ไม่มีใครค้างกัน' : `${net > 0 ? 'ติมต้องโอนให้เปา' : 'เปาต้องโอนให้ติม'} ${money(Math.abs(net))} บาท`;

function Progress({ value, label }: { value: number; label: string }) {
  return <div className="kr-progress" role="progressbar" aria-label={label} aria-valuenow={Math.round(Math.min(100, value))} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
function Empty({ title, text, action, onClick }: { title: string; text: string; action?: string; onClick?: () => void }) {
  return <div className="kr-empty"><span className="kr-icon-tile"><Icon name="leaf" size={28} /></span><h3>{title}</h3><p>{text}</p>{action && <button className="kr-button kr-primary" onClick={onClick}>{action}</button>}</div>;
}
function Modal({ title, subtitle, children, onClose, wide = false }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab') {
        const controls = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = old; document.removeEventListener('keydown', key); previous?.focus(); };
  }, []);
  return <div className="kr-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div ref={ref} className={`kr-modal ${wide ? 'kr-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="kr-dialog-title" tabIndex={-1}><div className="kr-modal-head"><div><h2 id="kr-dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="kr-icon-button" aria-label="ปิดหน้าต่าง" onClick={onClose}><Icon name="close" /></button></div>{children}</div></div>;
}

export default function PrototypeApp() {
  const publishedPreview = window.location.pathname.includes('/krapao-preview');
  const [fromFile, setFromFile] = useState(false);
  const [preview, setPreview] = useState(() => {
    if (!publishedPreview) return null;
    try {
      const snapshot = readPublishedSnapshot(localStorage);
      return snapshot ? { store: snapshot.projection, error: '' } : { store: null, error: 'ไม่พบข้อมูลแอปเดิมในเบราว์เซอร์นี้ กรุณาเปิดด้วย Safari เดียวกับที่ใช้แอปเดิม' };
    } catch (error) { return { store: null, error: error instanceof Error ? error.message : 'อ่านข้อมูลเดิมไม่ได้' }; }
  });
  const [initial] = useState(() => publishedPreview ? null : load());
  if (publishedPreview) {
    if (!preview?.store) return <main className="kr-empty"><h1>เปิดข้อมูลจากแอปเดิม</h1><p role="status">{preview?.error}</p><p>หากใช้แอปเดิมจากไอคอนบนหน้าจอ ให้เข้าแอปเดิม เลือก ตั้งค่า → สำรองข้อมูล แล้วเลือกไฟล์ JSON ที่นี่</p><label className="kr-button kr-primary">เลือกไฟล์สำรอง<input type="file" accept=".json,application/json" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} onChange={async e => {
      const input = e.currentTarget;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const source = JSON.parse(await file.text()) as PublishedLedger;
        setFromFile(true);
        setPreview({ store: projectPublishedLedger(source), error: '' });
      } catch (error) { setPreview({ store: null, error: error instanceof Error ? error.message : 'อ่านไฟล์สำรองไม่ได้' }); }
      input.value = '';
    }} /></label><p>ไฟล์ใช้แสดงข้อมูลชั่วคราว ไม่แก้ไขข้อมูลเดิม หากข้อมูลเปลี่ยนให้สำรองและเลือกไฟล์ใหม่</p></main>;
    return <Ledger initial={preview.store} readOnly fromFile={fromFile} />;
  }
  if (!initial) return <main className="kr-empty" role="alert"><h1>ไม่สามารถเปิดข้อมูลได้</h1><p>ข้อมูลที่บันทึกไว้อ่านไม่ได้หรือเบราว์เซอร์ไม่อนุญาตให้เข้าถึง ข้อมูลเดิมจะไม่ถูกเขียนทับ กรุณาตรวจสอบการตั้งค่าเบราว์เซอร์และสำรองข้อมูลก่อนดำเนินการต่อ</p></main>;
  return <Ledger initial={initial} />;
}

function Ledger({ initial, readOnly = false, fromFile = false }: { initial: Store; readOnly?: boolean; fromFile?: boolean }) {
  const [store, setStoreState] = useState<Store>(initial);
  const setStore: typeof setStoreState = update => { if (!readOnly) setStoreState(update); };
  const [page, setPage] = useState<Page>('overview');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [historyMonth, setHistoryMonth] = useState(today().slice(0, 7));
  const [dialog, setDialogState] = useState<Dialog>(null);
  const setDialog: typeof setDialogState = update => { if (!readOnly) setDialogState(update); else setToast('หน้าทดลองดูข้อมูลเท่านั้น กรุณาแก้ไขในแอปเดิม'); };
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailStack, setDetailStack] = useState<Detail[]>([]);
  const [showArchivedGoals, setShowArchivedGoals] = useState(false);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [toast, setToast] = useState('');
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState('all');
  const [project, setProject] = useState('all');
  const [historyType, setHistoryType] = useState('all');
  const [sharedProject, setSharedProject] = useState('all');
  const [categoryType, setCategoryType] = useState<'expense' | 'income'>('expense');
  const [storageError, setStorageError] = useState(false);
  const [legacy, setLegacy] = useState<{ data: AppData; mapped: ReturnType<typeof mapLegacy>; original: string | null } | null>(null);
  const [legacyError, setLegacyError] = useState('');
  useEffect(() => { document.title = 'กระเป๋าเรา · เรื่องเงินของเรา'; }, []);
  useEffect(() => {
    if (readOnly) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [store, readOnly]);
  useEffect(() => { if (toast) { const t = window.setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => { if (dialog) setToast(''); }, [dialog]);
  const notify = (message: string) => { setDialog(null); setToast(message); };
  async function inspectLegacy() {
    if (readOnly) return;
    setLegacyError('');
    try {
      if (!indexedDB.databases || !(await indexedDB.databases()).some(item => item.name === 'paoTimMoney')) throw new Error('ไม่พบฐานข้อมูลแอปเดิมในเบราว์เซอร์และที่อยู่นี้');
      const original = localStorage.getItem(STORAGE_KEY);
      if (JSON.stringify(store) !== JSON.stringify(emptyStore())) throw new Error('กระเป๋านี้มีข้อมูลหรือหมวดที่แก้ไขแล้ว จึงไม่สามารถนำเข้าทับได้');
      const data = await db.transaction('r', [db.transactions, db.categories, db.paymentMethods, db.budgets, db.savingsPockets, db.projects, db.recurringRules, db.recurringOccurrences, db.appSettings], async () => ({
        transactions: await db.transactions.toArray(), categories: await db.categories.toArray(), paymentMethods: await db.paymentMethods.toArray(), budgets: await db.budgets.toArray(), savingsPockets: await db.savingsPockets.toArray(), projects: await db.projects.toArray(), recurringRules: await db.recurringRules.toArray(), recurringOccurrences: await db.recurringOccurrences.toArray(), appSettings: await db.appSettings.toArray(),
      }));
      setLegacy({ data, mapped: mapLegacy(data), original });
    } catch (error) { setLegacyError(error instanceof Error ? error.message : 'ไม่สามารถอ่านฐานข้อมูลเดิมได้'); }
  }
  function importLegacy() {
    if (readOnly) return;
    if (!legacy) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) !== legacy.original) throw new Error('ข้อมูลกระเป๋าเปลี่ยนระหว่างตรวจ กรุณาโหลดหน้าใหม่ก่อน');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy.mapped.store));
      setStore(legacy.mapped.store); setLegacy(null); setToast('นำเข้าสำเนาข้อมูลบาทแล้ว ฐานเดิมยังอยู่');
    } catch (error) { setLegacyError(error instanceof Error ? error.message : 'บันทึกสำเนาไม่สำเร็จ'); }
  }
  function downloadLegacy() {
    if (!legacy) return;
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...legacy.data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'paoTimMoney-backup.json'; a.click(); URL.revokeObjectURL(url);
  }
  const navigate = (next: Page) => {
    setDetail(null); setDetailStack([]);
    if (next === 'history' && page === 'overview') {
      setHistoryMonth(month); setProject('all'); setPerson('all'); setHistoryType('all'); setQuery('');
    }
    setPage(next); window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const openDetail = (item: Detail) => { if (detail) setDetailStack(stack => [...stack, detail]); setDetail(item); window.scrollTo({top:0,behavior:'instant'}); };
  const backDetail = () => { setDetail(detailStack.at(-1) ?? null); setDetailStack(stack => stack.slice(0,-1)); window.scrollTo({top:0,behavior:'instant'}); };
  const category = (id: string) => store.categories.find(c => c.id === id);
  const projectName = (id: string) => store.projects.find(p => p.id === id)?.name || 'ทั่วไป';
  const monthEntries = store.entries.filter(e => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const summary = personalSummary(store, month);
  const balance = debt(store.entries, store.settlements);
  const scopedBalance = debt(store.entries, store.settlements, sharedProject);
  const balanceFor = (goal: Goal) => (cents(goal.opening) + store.deposits.filter(d => d.goalId === goal.id).reduce((s, d) => s + cents(d.amount), 0)) / 100;
  const monthOptions = Array.from(new Set([today().slice(0, 7), month, ...store.entries.map(e => e.date.slice(0, 7)), ...Array.from({ length: 12 }, (_, i) => { const date = new Date(`${today().slice(0, 7)}-15T12:00:00`); date.setMonth(date.getMonth() - i); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; })])).sort().reverse();
  const addEntry = (shared = false, cat?: string) => setDialog({ kind: 'entry', shared, category: cat });
  const showProjectHistory = (id: string) => { setProject(id); setHistoryMonth('all'); setPerson('all'); setHistoryType('all'); setQuery(''); navigate('history'); };
  const filtered = filterEntries(store, { month: historyMonth, person, project, type: historyType, query });

  function DetailView({ item }: { item: Detail }) {
    const goal = item.kind === 'goal' ? store.goals.find(g => g.id === item.id) : undefined;
    const selectedProject = item.kind === 'project' ? store.projects.find(p => p.id === item.id) : undefined;
    const selectedCategory = item.kind === 'category' ? store.categories.find(c => c.id === item.id) : undefined;
    const selectedEntry = item.kind === 'entry' ? store.entries.find(e => e.id === item.id) : undefined;
    const selectedPayment = item.kind === 'payment' ? paymentHistory(store.settlements).find(p => p.id === item.id) : undefined;
    const deposits = store.deposits.filter(d => item.kind === 'goal' ? d.goalId === item.id : d.date.startsWith(month)).sort((a,b) => b.date.localeCompare(a.date));
    const entries = store.entries.filter(e => {
      if (item.kind === 'project') return e.project === item.id;
      if (item.kind === 'goal' || item.kind === 'saving' || item.kind === 'entry' || item.kind === 'payment') return false;
      if (!e.date.startsWith(month)) return false;
      if (item.kind === 'income') return e.type === 'income' && e.person === 'pao';
      if (item.kind === 'category') return (item.categoryIds ? item.categoryIds.includes(e.category) : e.category === item.id) && (item.personal ? e.type === 'expense' && (e.shared ? cents(e.paoShare) > 0 : e.person === 'pao') : e.type === selectedCategory?.type);
      return e.type === 'expense' && (e.shared ? cents(e.paoShare) > 0 : e.person === 'pao');
    }).sort((a,b) => b.date.localeCompare(a.date));
    const title = item.kind === 'goal' ? goal?.name : item.kind === 'project' ? selectedProject?.name : item.kind === 'category' ? selectedCategory?.name || (item.categoryIds ? 'หมวดอื่น ๆ' : undefined) : item.kind === 'entry' ? selectedEntry?.title : item.kind === 'payment' ? 'รายละเอียดการโอน' : item.kind === 'income' ? 'รายรับของเปา' : item.kind === 'expense' ? 'รายจ่ายของเปา' : item.kind === 'saving' ? 'เงินออมเดือนนี้' : 'เงินเหลือใช้';
    return <section className="kr-card kr-detail-page"><button className="kr-link kr-back" onClick={backDetail}>‹ ย้อนกลับ</button><h1>{title || 'รายละเอียด'}</h1><p className="kr-muted">{item.kind === 'project' || item.kind === 'goal' ? 'ข้อมูลสะสมทุกเดือน' : item.kind === 'entry' || item.kind === 'payment' ? '' : monthName(month)}</p>
      {item.kind === 'available' && <div className="kr-calculation"><div><span>รายรับของเปา</span><strong>฿{money(summary.income)}</strong></div><div><span>รายจ่ายส่วนของเปา</span><strong>−฿{money(summary.expense)}</strong></div><div><span>เงินออมที่เติม</span><strong>−฿{money(summary.saving)}</strong></div><div className="kr-calculation-total"><span>เงินเหลือใช้</span><strong>฿{money(summary.available)}</strong></div></div>}
      {goal && <div className="kr-info"><span>ยอดตั้งต้น ฿{money(goal.opening)} + เงินเติม ฿{money(balanceFor(goal)-goal.opening)} = ฿{money(balanceFor(goal))} / เป้า ฿{money(goal.target)}</span></div>}
      {selectedProject && <div className="kr-info"><span>งบ ฿{money(selectedProject.budget)} · ใช้ไป ฿{money(store.entries.filter(e=>e.type==='expense'&&e.project===selectedProject.id).reduce((s,e)=>s+cents(e.amount),0)/100)} · {debtText(debt(store.entries,store.settlements,selectedProject.id).net)}</span></div>}
      {selectedEntry && <><div className="kr-calculation"><div><span>ยอดเต็ม</span><strong>฿{money(selectedEntry.amount)}</strong></div><div><span>วันที่</span><strong>{selectedEntry.date}</strong></div><div><span>หมวดหมู่</span><strong>{category(selectedEntry.category)?.name || 'หมวดหมู่เดิม'}</strong></div><div><span>{selectedEntry.shared ? 'ผู้จ่าย' : 'เจ้าของ'}</span><strong>{names[selectedEntry.person]}</strong></div><div><span>โปรเจกต์</span><strong>{projectName(selectedEntry.project)}</strong></div>{selectedEntry.shared && <><div><span>ส่วนของเปา</span><strong>฿{money(selectedEntry.paoShare)}</strong></div><div><span>ส่วนของติม</span><strong>฿{money((cents(selectedEntry.amount)-cents(selectedEntry.paoShare))/100)}</strong></div></>}<div><span>บัญชี</span><strong>{selectedEntry.account}</strong></div>{selectedEntry.note && <div><span>หมายเหตุ</span><strong>{selectedEntry.note}</strong></div>}</div><button className="kr-button kr-primary kr-space-top" onClick={() => setDialog({kind:'entry',entry:selectedEntry})}>แก้ไขรายการ</button></>}
      {selectedPayment && <><div className="kr-info">{names[selectedPayment.from]} โอนให้ {names[selectedPayment.from === 'pao' ? 'tim' : 'pao']} ฿{money(selectedPayment.amount)} · {selectedPayment.date}</div><h3 className="kr-space-top">ยอดจัดสรร</h3><div className="kr-calculation">{selectedPayment.allocations.map(a=><div key={a.id}><span>{projectName(a.project)}</span><strong>฿{money(a.amount)}</strong></div>)}</div><button className="kr-button kr-danger kr-space-top" onClick={() => setDialog({kind:'cancel-payment',transferId:selectedPayment.id})}>ยกเลิกการโอนทั้งครั้ง</button></>}
      {(item.kind === 'saving' || item.kind === 'goal') ? <><h3 className="kr-space-top">ประวัติเติมเงิน</h3>{deposits.length ? deposits.map(d=><button className="kr-transaction" key={d.id} onClick={() => {if(item.kind!=='goal') openDetail({kind:'goal',id:d.goalId});}}><span className="kr-icon-tile"><Icon name="target"/></span><span className="kr-tx-text"><strong>{store.goals.find(g=>g.id===d.goalId)?.name || 'เป้าหมายเดิม'}</strong><span>{shortDate(d.date)}</span></span><strong>฿{money(d.amount)}</strong></button>) : <p className="kr-muted">ยังไม่มีรายการเติมเงินในช่วงนี้</p>}</> : item.kind !== 'entry' && item.kind !== 'payment' && <><h3 className="kr-space-top">รายการที่เกี่ยวข้อง</h3>{entries.length ? <div className="kr-transactions">{entries.map(e => <button className="kr-transaction" key={e.id} onClick={() => openDetail({kind:'entry',id:e.id})}><span className="kr-icon-tile"><Icon name={category(e.category)?.icon || 'wallet'}/></span><span className="kr-tx-text"><strong>{e.title}</strong><span>{shortDate(e.date)} · {category(e.category)?.name || 'หมวดหมู่เดิม'}</span></span><span className="kr-tx-value"><strong>฿{money(item.kind === 'project' || (item.kind === 'category' && !item.personal) || e.type === 'income' ? e.amount : e.shared ? e.paoShare : e.amount)}</strong><span>{item.kind === 'project' || (item.kind === 'category' && !item.personal) ? 'ยอดเต็ม' : e.shared ? 'ส่วนของเปา' : ''}</span></span></button>)}</div> : <p className="kr-muted">ยังไม่มีรายการในช่วงนี้</p>}</>}
      {goal && <div className="kr-detail-actions"><button className="kr-button kr-secondary" onClick={() => setDialog({kind:'goal',goal})}>แก้ไขเป้าหมาย</button>{!goal.archived && <button className="kr-button kr-primary" onClick={() => setDialog({kind:'deposit',goal})}>เติมเงิน</button>}<button className="kr-button kr-secondary" onClick={() => goal.archived ? setStore(s=>({...s,goals:s.goals.map(g=>g.id===goal.id?{...g,archived:false}:g)})) : setDialog({kind:'archive',target:'goal',id:goal.id})}>{goal.archived ? 'คืนกลับ' : 'เก็บถาวร'}</button></div>}
      {selectedProject && <div className="kr-detail-actions"><button className="kr-button kr-secondary" onClick={() => setDialog({kind:'project',project:selectedProject})}>แก้ไขโปรเจกต์</button>{!selectedProject.archived && <button className="kr-button kr-primary" onClick={() => setDialog({kind:'entry',project:selectedProject.id})}>เพิ่มรายการ</button>}<button className="kr-button kr-secondary" onClick={() => {showProjectHistory(selectedProject.id);}}>ดูประวัติทั้งหมด</button><button className="kr-button kr-secondary" onClick={() => {setSharedProject(selectedProject.id);navigate('shared');}}>ดูกระเป๋าร่วม</button><button className="kr-button kr-secondary" onClick={() => selectedProject.archived ? setStore(s=>({...s,projects:s.projects.map(p=>p.id===selectedProject.id?{...p,archived:false}:p)})) : setDialog({kind:'archive',target:'project',id:selectedProject.id})}>{selectedProject.archived ? 'คืนกลับ' : 'เก็บถาวร'}</button></div>}
      {selectedCategory && <button className="kr-button kr-secondary kr-space-top" onClick={() => setDialog({kind:'category',category:selectedCategory})}>จัดการหมวดหมู่</button>}
    </section>;
  }

  function TransactionList({ entries, compact = false }: { entries: Entry[]; compact?: boolean }) {
    return <div className="kr-transactions">{entries.map(entry => {
      const cat = category(entry.category);
      return <button className="kr-transaction" key={entry.id} onClick={() => openDetail({kind:'entry',id:entry.id})} aria-label={`ดูรายละเอียด ${entry.title} ${money(entry.amount)} บาท`}><span className={`kr-icon-tile kr-cat-${cat?.icon}`}><Icon name={cat?.icon || 'wallet'} size={21} /></span><span className="kr-tx-text"><strong>{entry.title}</strong><span>{shortDate(entry.date)} · {cat?.name || 'หมวดหมู่เดิม'}{!compact && ` · ${entry.account === 'cash' ? 'เงินสด' : entry.account === 'credit' ? 'บัตรเครดิต' : entry.account === 'kbank' ? 'กสิกรไทย' : entry.account}`}</span></span><span className="kr-tx-value"><strong className={entry.type === 'income' ? 'kr-green' : ''}>{entry.type === 'income' ? '+' : '−'}{money(entry.amount)}<small> ฿</small></strong><span>{entry.shared ? <span className="kr-tag"><Icon name="users" size={12} />{names[entry.person]}จ่าย · หารร่วม</span> : entry.type === 'income' ? 'รายรับ' : `ส่วนตัว · ${names[entry.person]}`}</span></span></button>;
    })}</div>;
  }

  function GoalCard({ goal, compact = false }: { goal: Goal; compact?: boolean }) {
    const amount = balanceFor(goal), percent = Math.min(100, Math.round(amount / goal.target * 100));
    return <button type="button" className={`kr-goal-card kr-click-card ${compact ? 'kr-goal-compact' : ''}`} onClick={() => openDetail({kind:'goal',id:goal.id})} aria-label={`ดูรายละเอียด ${goal.name}`}>
      <div className="kr-goal-visual"><span className="kr-orbit kr-orbit-one"/><span className="kr-orbit kr-orbit-two"/><span className="kr-goal-illustration"><Icon name={goal.icon} size={compact ? 38 : 58} /></span><span className="kr-visual-star">✧</span><span className="kr-visual-dot"/></div>
      <div className="kr-goal-body"><div className="kr-section-head"><h3>{goal.name}</h3><span className="kr-percentage">{percent}%</span></div><p className="kr-goal-amount"><strong>฿{money(amount)}</strong><span> / {money(goal.target)} บาท</span></p><Progress value={percent} label={`ความคืบหน้า ${goal.name}`} /><div className="kr-goal-bottom"><span>{amount >= goal.target ? 'ถึงเป้าหมายแล้ว เก่งมาก!' : `อีก ${money(goal.target - amount)} บาท ก็ถึงฝัน`}</span><span className="kr-link">ดูรายละเอียด ›</span></div></div>
    </button>;
  }

  function Overview() {
    const totals = store.categories.filter(c => c.type === 'expense').map(c => ({ ...c, amount: monthEntries.filter(e => e.type === 'expense' && e.category === c.id).reduce((s, e) => s + (e.shared ? cents(e.paoShare) : e.person === 'pao' ? cents(e.amount) : 0), 0) / 100 })).filter(c => c.amount > 0).sort((a,b) => b.amount-a.amount);
    const colors = ['#729381', '#b6c7a1', '#e3b58c', '#a4babe', '#d7c8ae'];
    const top = totals.slice(0,4), other = totals.slice(4).reduce((s, c) => s + c.amount, 0);
    const chart = other > 0 ? [...top, { id: 'rest', name: 'หมวดอื่น ๆ', icon: 'grid', amount: other }] : top;
    let offset = 0;
    return <>
      <div className="kr-welcome"><div><p className="kr-eyebrow"><span/> เรื่องเงิน ค่อย ๆ ดูแลไปด้วยกัน</p><h1>สวัสดี เปา <span className="kr-wave">☀</span></h1><p>กระเป๋าพร้อมแล้ว วันนี้มีอะไรให้จดบ้าง?</p></div><label className="kr-month"><Icon name="calendar" size={18}/><select aria-label="เดือนภาพรวม" value={month} onChange={e => setMonth(e.target.value)}>{monthOptions.map(m => <option key={m} value={m}>{monthName(m)}</option>)}</select><Icon name="down" size={16}/></label></div>
      <div className="kr-overview-grid"><div className="kr-left-column">
        <section className="kr-balance-card"><div className="kr-balance-top"><span><Icon name="wallet" size={18}/> กระเป๋าของเปา</span><span className="kr-white-pill">{monthName(month)}</span></div><p>เงินเหลือใช้เดือนนี้</p><div className="kr-balance-value"><span>฿</span>{money(summary.available)}<small>บาท</small></div><p className="kr-balance-note">รายรับ − ส่วนที่เปารับผิดชอบ − เงินออมเดือนนี้</p><button className="kr-balance-detail" onClick={() => openDetail({kind:'available'})}>ดูรายละเอียดเงินเหลือใช้ ›</button><div className="kr-balance-divider"/><div className="kr-balance-footer"><span><Icon name="check" size={15}/> ดูแลวันนี้ เพื่อวันดี ๆ ข้างหน้า</span><Icon name="leaf" size={26}/></div><div className="kr-balance-decoration"/></section>
        <div className="kr-metrics"><button className="kr-metric kr-metric-button" onClick={() => openDetail({kind:'income'})}><span className="kr-icon-tile kr-income-tile"><Icon name="income"/></span><p>รายรับของเปา</p><strong className="kr-green">+฿{money(summary.income)}</strong><small>ดูรายละเอียด ›</small></button><button className="kr-metric kr-metric-button" onClick={() => openDetail({kind:'expense'})}><span className="kr-icon-tile kr-expense-tile"><Icon name="expense"/></span><p>รายจ่ายของเปา</p><strong>−฿{money(summary.expense)}</strong><small>ดูรายละเอียด ›</small></button><button className="kr-metric kr-metric-button" onClick={() => openDetail({kind:'saving'})}><span className="kr-icon-tile kr-saving-tile"><Icon name="target"/></span><p>ออมเพิ่มเดือนนี้</p><strong>฿{money(summary.saving)}</strong><small>ดูรายละเอียด ›</small></button></div>
        <section className="kr-card kr-recent"><div className="kr-section-head"><div><h2>รายการล่าสุด</h2><p>ทุกการใช้จ่าย มีที่มาที่ไป</p></div><button className="kr-link" onClick={() => navigate('history')}>ดูทั้งหมด <Icon name="chevron" size={15}/></button></div>{monthEntries.length ? <TransactionList entries={monthEntries.slice(0,5)} compact/> : <Empty title="เดือนนี้ยังว่างอยู่" text="เริ่มจากกาแฟแก้วแรก หรือรายรับของเดือนก็ได้" action="เพิ่มรายการแรก" onClick={() => addEntry()}/>}</section>
      </div><div className="kr-right-column">
        <section className="kr-card kr-shared-card"><div className="kr-section-head"><h2><Icon name="users"/> กระเป๋าร่วม</h2><span className="kr-paired"><span className="kr-avatar kr-pao">ป</span><span className="kr-avatar kr-tim">ต</span></span></div><p>ค่าใช้จ่ายของเรา เคลียร์ง่าย ๆ</p><div className="kr-debt-summary"><span>{balance.net === 0 ? 'ยอดค้างรวม' : balance.net > 0 ? 'ติมต้องโอนให้เปา' : 'เปาต้องโอนให้ติม'}</span><strong>฿{money(Math.abs(balance.net))}<small>บาท</small></strong><span className="kr-small">ยอดสุทธิทุกเดือน · ทุกโปรเจกต์</span></div><button className="kr-button kr-primary kr-full" onClick={() => { setSharedProject('all'); setDialog({ kind: 'settle' }); }} disabled={balance.net === 0}><Icon name="check" size={17}/> {balance.net === 0 ? 'เคลียร์ครบแล้ว' : 'บันทึกการโอนชำระ'}</button><button className="kr-link kr-center" onClick={() => navigate('shared')}>ดูรายละเอียดการหาร <Icon name="chevron" size={15}/></button></section>
        <section className="kr-card kr-chart-card"><div className="kr-section-head"><h2>เงินไปไหนบ้าง?</h2><span className="kr-small">ส่วนของเปา</span></div>{summary.expense > 0 ? <><div className="kr-donut"><svg viewBox="0 0 160 160" aria-label={`รายจ่ายเดือนนี้ ${money(summary.expense)} บาท แยกตามหมวดหมู่`} role="img"><circle cx="80" cy="80" r="62" fill="none" stroke="#f1f3ef" strokeWidth="18"/>{chart.map((c,i) => { const length = c.amount / summary.expense * 389.56; const start = offset; offset += length; return <circle key={c.id} cx="80" cy="80" r="62" fill="none" stroke={colors[i]} strokeWidth="18" strokeDasharray={`${length} ${389.56-length}`} strokeDashoffset={-start} transform="rotate(-90 80 80)"/>; })}</svg><div><small>ใช้ไปทั้งหมด</small><strong>฿{money(summary.expense)}</strong></div></div><div className="kr-legend">{chart.map((c,i) => <button key={c.id} onClick={() => c.id === 'rest' ? openDetail({kind:'category',id:'rest',personal:true,categoryIds:totals.slice(4).map(x=>x.id)}) : openDetail({kind:'category',id:c.id,personal:true})}><span><i style={{ background: colors[i] }}/>{c.name}</span><strong>฿{money(c.amount)} ›</strong></button>)}</div></> : <Empty title="ยังไม่มีรายจ่าย" text="เมื่อจดรายการ จะเห็นสัดส่วนที่นี่"/>}</section>
      </div></div>
      <section className="kr-goals-section"><div className="kr-section-head"><div><h2>เก็บทีละนิด ใกล้ความฝันอีกหน่อย <Icon name="sparkles" size={19}/></h2><p>เป้าหมายเล็กใหญ่ เราไปถึงได้</p></div><button className="kr-link" onClick={() => navigate('goals')}>ดูเป้าหมายทั้งหมด <Icon name="chevron" size={15}/></button></div><div className="kr-goals-grid">{store.goals.filter(g=>!g.archived).slice(0,2).map(goal => <GoalCard key={goal.id} goal={goal} compact/>)}</div></section>
    </>;
  }

  function Shared() {
    const entries = store.entries.filter(e => e.shared && e.type === 'expense' && (sharedProject === 'all' || e.project === sharedProject)).sort((a,b) => b.date.localeCompare(a.date));
    const settlements = paymentHistory(store.settlements.filter(s => sharedProject === 'all' || s.project === sharedProject));
    const timOwes = entries.filter(e => e.person === 'pao').reduce((s,e) => s + cents(e.amount)-cents(e.paoShare),0)/100;
    const paoOwes = entries.filter(e => e.person === 'tim').reduce((s,e) => s + cents(e.paoShare),0)/100;
    return <><PageHeading title="กระเป๋าร่วม" text="หารให้ชัด แล้วใช้เวลาดี ๆ ด้วยกัน" action="เพิ่มรายการร่วม" icon="users" onClick={() => addEntry(true)}/><div className="kr-toolbar"><label>ขอบเขตยอดค้าง<select value={sharedProject} onChange={e => setSharedProject(e.target.value)} aria-label="ขอบเขตยอดค้าง"><option value="all">ทุกโปรเจกต์ + ทั่วไป</option><option value="">รายการทั่วไป</option>{store.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><span className="kr-small">รวมทุกเดือน · การชำระไม่ถูกนับเป็นรายจ่าย</span></div>
      <div className="kr-shared-layout"><section className="kr-card kr-settlement-card"><span className="kr-paired kr-paired-large"><span className="kr-avatar kr-pao">ป</span><span className="kr-avatar kr-tim">ต</span></span><p className="kr-eyebrow">ยอดค้างสุทธิ · {sharedProject === 'all' ? 'ทุกโปรเจกต์' : projectName(sharedProject)}</p><h2>{scopedBalance.net === 0 ? 'ไม่มีใครค้างกันแล้ว' : scopedBalance.net > 0 ? 'ติมต้องโอนให้เปา' : 'เปาต้องโอนให้ติม'}</h2><div className="kr-large-number">฿{money(Math.abs(scopedBalance.net))}<small> บาท</small></div><button className="kr-button kr-primary kr-full" disabled={scopedBalance.net === 0} onClick={() => setDialog({ kind: 'settle' })}><Icon name="check"/>{scopedBalance.net === 0 ? 'เคลียร์ครบแล้ว' : 'บันทึกการโอนชำระ'}</button><p className="kr-small">บันทึกได้ทั้งยอดเต็มและบางส่วน</p></section><section className="kr-card"><h2>ยอดนี้คิดอย่างไร?</h2><div className="kr-calculation"><div><span>เปาจ่ายแทนส่วนของติม</span><strong>+฿{money(timOwes)}</strong></div><div><span>ติมจ่ายแทนส่วนของเปา</span><strong>−฿{money(paoOwes)}</strong></div><div><span>ยอดโอนสุทธิที่ติมชำระให้เปาแล้ว</span><strong>{scopedBalance.settled < 0 ? '+' : '−'}฿{money(Math.abs(scopedBalance.settled))}</strong></div><div className="kr-calculation-total"><span>ยอดค้างสุทธิ</span><strong>{scopedBalance.net < 0 ? '−' : ''}฿{money(Math.abs(scopedBalance.net))}</strong></div></div><div className="kr-info"><Icon name="info" size={18}/><span>{debtText(scopedBalance.net)}<br/>หักยอดที่จ่ายแทนกันและยอดที่ชำระแล้ว</span></div></section></div>
      <section className="kr-card kr-space-top"><div className="kr-section-head"><h2>รายการที่หารกัน</h2><span className="kr-count">{entries.length} รายการ</span></div>{entries.length ? entries.map(e => <details className="kr-ledger" key={e.id}><summary><span className="kr-icon-tile"><Icon name={category(e.category)?.icon || 'wallet'}/></span><span><strong>{e.title}</strong><small>{shortDate(e.date)} · {projectName(e.project)} · {names[e.person]}จ่าย</small></span><span className="kr-ledger-amount">฿{money(e.amount)}<Icon name="down" size={16}/></span></summary><div className="kr-ledger-detail"><div><span>เปารับผิดชอบ</span><strong>฿{money(e.paoShare)}</strong></div><div><span>ติมรับผิดชอบ</span><strong>฿{money((cents(e.amount)-cents(e.paoShare))/100)}</strong></div><p>{e.person === 'pao' ? `ติมค้างเปา ${money((cents(e.amount)-cents(e.paoShare))/100)}` : `เปาค้างติม ${money(e.paoShare)}`} บาท จากรายการนี้</p><button className="kr-link" onClick={() => setDialog({ kind: 'entry', entry: e })}><Icon name="edit" size={15}/>แก้ไขรายการ</button></div></details>) : <Empty title="ยังไม่มีรายการร่วม" text="ใครจ่ายก่อน ก็จดไว้ แล้วเราช่วยคำนวณให้" action="เพิ่มรายการร่วม" onClick={() => addEntry(true)}/>}</section>
      <section className="kr-card kr-space-top"><div className="kr-section-head"><h2>ประวัติการโอนชำระ</h2><span className="kr-small">ไม่นับเป็นรายรับหรือรายจ่าย</span></div>{settlements.length ? settlements.map(s => <div className="kr-settlement-row kr-click-card" key={s.id} role="button" tabIndex={0} onClick={() => openDetail({kind:'payment',id:s.id})} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openDetail({kind:'payment',id:s.id});}}}><span className="kr-icon-tile kr-income-tile"><Icon name="check"/></span><div><strong>{names[s.from]}โอนให้{names[s.from === 'pao' ? 'tim' : 'pao']}</strong><small>{shortDate(s.date)} · {s.allocations.map(a => projectName(a.project)).join(" / ")}</small></div><strong>฿{money(s.amount)}</strong><button className="kr-icon-button kr-danger-text" aria-label={`ยกเลิกการโอน ${money(s.amount)} บาท วันที่ ${shortDate(s.date)}`} onClick={e => {e.stopPropagation();setDialog({ kind: "cancel-payment", transferId: s.id });}}><Icon name="refresh" size={17}/></button></div>) : <p className="kr-muted">ยังไม่มีการโอนชำระในขอบเขตนี้</p>}</section>
    </>;
  }

  function PageHeading({ title, text, action, icon = 'plus', onClick }: { title: string; text: string; action?: string; icon?: string; onClick?: () => void }) {
    return <div className="kr-page-heading"><div><p className="kr-eyebrow">กระเป๋าเรา / {title}</p><h1>{title}</h1><p>{text}</p></div>{action && <button className="kr-button kr-primary" onClick={onClick}><Icon name={icon} size={18}/>{action}</button>}</div>;
  }

  return <div className="kr-app">
    <aside className="kr-sidebar"><a href={window.location.pathname} className="kr-brand" aria-label="กระเป๋าเรา หน้าภาพรวม"><span className="kr-brand-mark"><Icon name="wallet" size={26}/><i/></span><span><strong>กระเป๋าเรา<span className="kr-brand-dot">.</span></strong><small>เรื่องเงินของเรา</small></span></a><p className="kr-nav-label">พื้นที่ของเรา</p><nav aria-label="เมนูหลัก">{navigation.map(n => <button key={n.page} className={page === n.page ? 'active' : ''} onClick={() => navigate(n.page)} aria-current={page === n.page ? 'page' : undefined}><Icon name={n.icon}/><span>{n.label}</span>{n.page === 'shared' && balance.net !== 0 && <span className="kr-nav-dot"/>}</button>)}</nav><div className="kr-sidebar-bottom"><div className="kr-sidebar-note"><Icon name="leaf" size={24}/><p>เงินเป็นเรื่องของตัวเลข<br/><strong>แต่ความสุขเป็นเรื่องของเรา</strong></p><small>ค่อย ๆ เก็บ ค่อย ๆ เติบโต</small></div><button className={`kr-settings-nav ${page === 'categories' ? 'active' : ''}`} onClick={() => navigate('categories')}><Icon name="settings"/>จัดการหมวดหมู่</button><div className="kr-sidebar-profile"><span className="kr-avatar kr-pao">ป</span><span><strong>เปา & ติม</strong><small>กระเป๋าเล็ก ๆ ของเราสองคน</small></span><Icon name="heart" size={17}/></div></div></aside>
    <div className="kr-main"><header className="kr-topbar"><div className="kr-topbar-breadcrumb"><span className="kr-mobile-brand"><Icon name="wallet"/> กระเป๋าเรา</span><span className="kr-desktop-breadcrumb">พื้นที่ของเรา <Icon name="chevron" size={13}/> <strong>{navigation.find(n => n.page === page)?.label || 'หมวดหมู่'}</strong></span></div><div className="kr-topbar-right"><button className="kr-button kr-primary kr-desktop-add" onClick={() => addEntry()}><Icon name="plus" size={17}/>เพิ่มรายการ</button><span className="kr-avatar kr-pao" title="กระเป๋าของเปา">ป</span></div></header>
      <main className="kr-content" id="kr-main-content">{readOnly && <div className="kr-info" role="status">{fromFile ? '???????????????????????????? ? ????????????????????????????????????????' : '????????????????????????? ? ?????????????? ?????????????????'}</div>}{!readOnly && window.location.pathname.startsWith('/obeast-expense-app/') && <div className="kr-info"><span>ข้อมูลจากเว็บเดิมยังอยู่แยกจากหน้านี้และยังไม่ย้ายอัตโนมัติ · <a href="/obeast-expense-app/legacy/">เปิดเว็บเดิมและข้อมูลเดิม</a></span></div>}{storageError && <div className="kr-error" role="alert">บันทึกลงเครื่องไม่ได้ ข้อมูลที่เพิ่มอาจหายเมื่อปิดหน้า กรุณาอนุญาตพื้นที่เก็บข้อมูลของเบราว์เซอร์</div>}
        {detail ? <DetailView item={detail}/> : <>{page === 'overview' && <Overview/>}
        {page === 'history' && <><PageHeading title="รายการย้อนหลัง" text="ทุกรายการของเปาและติม ค้นหาได้ในที่เดียว"/><section className="kr-card"><div className="kr-history-filters"><label className="kr-search"><Icon name="search"/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ค้นหาชื่อรายการ หมวดหมู่ หรือหมายเหตุ" aria-label="ค้นหารายการ"/></label><label><span>เดือน</span><select aria-label="เดือน" value={historyMonth} onChange={e => setHistoryMonth(e.target.value)}><option value="all">ทุกเดือน</option>{monthOptions.map(m => <option key={m} value={m}>{monthName(m)}</option>)}</select></label><label><span>คนจ่าย / เจ้าของ</span><select value={person} onChange={e => setPerson(e.target.value)}><option value="all">ทุกคน</option><option value="pao">เปา</option><option value="tim">ติม</option><option value="shared">รายการร่วม</option></select></label><label><span>โปรเจกต์</span><select value={project} onChange={e => setProject(e.target.value)}><option value="all">ทุกโปรเจกต์</option><option value="">รายการทั่วไป</option>{store.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div><div className="kr-section-head kr-space-top"><div className="kr-tabs" role="group" aria-label="ประเภทรายการ">{[['all','ทั้งหมด'],['expense','รายจ่าย'],['income','รายรับ']].map(([id,label]) => <button key={id} className={historyType === id ? 'active' : ''} aria-pressed={historyType === id} onClick={() => setHistoryType(id)}>{label}</button>)}</div><span className="kr-small">{filtered.length} รายการ</span></div>{filtered.length ? <TransactionList entries={filtered}/> : <Empty title="ไม่พบรายการในช่วงนี้" text="ลองเปลี่ยนคำค้นหาหรือตัวกรอง หรือเริ่มจดรายการใหม่" action="เพิ่มรายการ" onClick={() => addEntry()}/>}</section><p className="kr-page-note"><Icon name="info" size={16}/>ยอดบนรายการเป็นยอดเต็มของบิล · แตะรายการเพื่อดูส่วนที่แต่ละคนรับผิดชอบ</p></>}
        {page === 'shared' && <Shared/>}
        {page === 'goals' && <><PageHeading title="เป้าหมายออมเงิน" text="ไม่ต้องรีบ แค่ขยับเข้าใกล้ความฝันอีกนิดทุกเดือน" action="สร้างเป้าหมาย" onClick={() => setDialog({ kind: 'goal' })}/><button className="kr-link" onClick={() => setShowArchivedGoals(v=>!v)}>{showArchivedGoals?'ดูเป้าหมายปัจจุบัน':'ดูเป้าหมายที่เก็บถาวร'}</button><div className="kr-goals-grid">{store.goals.filter(g=>!!g.archived===showArchivedGoals).map(goal => <GoalCard key={goal.id} goal={goal}/>)}</div>{!store.goals.some(g=>!!g.archived===showArchivedGoals) && (showArchivedGoals ? <p className="kr-muted">ไม่มีเป้าหมายที่เก็บถาวร</p> : <Empty title="อยากเก็บเงินเพื่ออะไรดี?" text="ทริปเที่ยว เงินฉุกเฉิน หรือความฝันเล็ก ๆ เริ่มได้เลย" action="สร้างเป้าหมายแรก" onClick={() => setDialog({kind:'goal'})}/>)}<section className="kr-card kr-space-top"><h2>เติมความฝันไปแล้ว</h2>{store.deposits.length ? [...store.deposits].sort((a,b) => b.date.localeCompare(a.date)).map(d => <button key={d.id} className="kr-transaction" onClick={() => openDetail({kind:'goal',id:d.goalId})}><span className="kr-icon-tile kr-saving-tile"><Icon name="target"/></span><div><strong>{store.goals.find(g => g.id === d.goalId)?.name}</strong><small>{shortDate(d.date)} · จากกระเป๋าของเปา</small></div><strong className="kr-green">+฿{money(d.amount)}</strong></button>) : <p className="kr-muted">ยังไม่มีการเติมเงิน เริ่มจากจำนวนเล็ก ๆ ก็ได้</p>}<p className="kr-page-note">ยอดตั้งต้นไม่นับเป็นรายรับ · เงินออมที่เติมใหม่หักจากเงินเหลือใช้ของเปา</p></section></>}
        {page === 'projects' && <><PageHeading title="โปรเจกต์ของเรา" text="แยกงบทริปและโอกาสพิเศษ ออกจากค่าใช้จ่ายประจำวัน" action="สร้างโปรเจกต์" onClick={() => setDialog({ kind: 'project' })}/><button className="kr-link" onClick={() => setShowArchivedProjects(v=>!v)}>{showArchivedProjects?'ดูโปรเจกต์ปัจจุบัน':'ดูโปรเจกต์ที่เก็บถาวร'}</button><div className="kr-project-grid"><button className="kr-card kr-general-project" onClick={() => showProjectHistory('')}><span className="kr-icon-tile"><Icon name="home"/></span><h2>รายการทั่วไป</h2><p>อาหาร กาแฟ และทุกวันธรรมดาของเรา</p><span className="kr-link">ดูรายการทั่วไป <Icon name="chevron" size={15}/></span></button>{store.projects.filter(p=>!!p.archived===showArchivedProjects).map(p => {const spent = store.entries.filter(e => e.type === 'expense' && e.project === p.id).reduce((s,e)=>s+cents(e.amount),0)/100; const net = debt(store.entries,store.settlements,p.id).net; return <button type="button" className="kr-card kr-project-card kr-click-card" key={p.id} onClick={() => openDetail({kind:'project',id:p.id})} aria-label={`ดูรายละเอียด ${p.name}`}><div className="kr-section-head"><span className="kr-icon-tile kr-saving-tile"><Icon name={p.icon}/></span><span className="kr-tag">โปรเจกต์ · บาท</span></div><h2>{p.name}</h2><p>ใช้จ่ายไปแล้ว <strong>฿{money(spent)}</strong></p><Progress value={spent/p.budget*100} label={`งบประมาณ ${p.name}`}/><p className="kr-small">{spent > p.budget ? `เกินงบ ${money(spent-p.budget)} บาท` : `เหลืองบ ${money(p.budget-spent)} บาท`} · งบ {money(p.budget)} บาท</p><div className="kr-info"><Icon name="users" size={17}/>{debtText(net)}</div><span className="kr-link">ดูรายละเอียด ›</span></button>; })}</div><p className="kr-page-note"><Icon name="info" size={16}/>ต้นแบบนี้ใช้เงินบาททุกโปรเจกต์ · ดูรายการจากโปรเจกต์เพื่อแสดงทุกเดือน หรือเลือกเดือนในหน้ารายการย้อนหลัง</p></>}
        {page === 'categories' && <><PageHeading title="จัดการหมวดหมู่" text="จัดให้เข้ากับชีวิตเรา ซ่อนหมวดที่ไม่ใช้ได้เสมอ" action="เพิ่มหมวดหมู่" onClick={() => setDialog({ kind: 'category' })}/><section className="kr-card"><div className="kr-tabs" role="group" aria-label="ประเภทหมวดหมู่"><button aria-pressed={categoryType === 'expense'} className={categoryType === 'expense' ? 'active' : ''} onClick={() => setCategoryType('expense')}>รายจ่าย</button><button aria-pressed={categoryType === 'income'} className={categoryType === 'income' ? 'active' : ''} onClick={() => setCategoryType('income')}>รายรับ</button></div>{store.categories.filter(c => c.type === categoryType).map(c => <div className={`kr-category-row kr-click-card ${c.hidden ? 'kr-is-hidden' : ''}`} key={c.id} role="button" tabIndex={0} onClick={() => openDetail({kind:'category',id:c.id})} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openDetail({kind:'category',id:c.id});}}}><span className="kr-icon-tile"><Icon name={c.icon}/></span><div><strong>{c.name}</strong><small>{c.hidden ? 'ซ่อนจากหน้าเพิ่มรายการ' : 'แสดงในหน้าเพิ่มรายการ'}</small></div><button className="kr-icon-button" aria-label={`แก้ไขหมวด ${c.name}`} onClick={e => {e.stopPropagation();setDialog({ kind: 'category', category: c });}}><Icon name="edit" size={17}/></button><button className="kr-switch" role="switch" aria-label={`แสดงหมวด ${c.name}`} aria-checked={!c.hidden} onClick={e => {e.stopPropagation();setStore(s => ({...s,categories:s.categories.map(x => x.id === c.id ? {...x,hidden:!x.hidden} : x)}));setToast(c.hidden ? 'แสดงหมวดหมู่แล้ว' : 'ซ่อนหมวดหมู่แล้ว รายการเดิมยังอยู่');}}><span/></button></div>)}<p className="kr-page-note"><Icon name="info" size={16}/>การซ่อนหมวดหมู่ไม่ลบหรือเปลี่ยนรายการย้อนหลัง</p></section></>}
        </>}<footer className="kr-footer"><span><Icon name="leaf" size={14}/> กระเป๋าเรา · เก็บข้อมูลในเบราว์เซอร์นี้</span><button className="kr-link" onClick={inspectLegacy}>นำเข้าข้อมูลจากแอปเดิม</button></footer>{legacyError && <p className="kr-error" role="alert">{legacyError}</p>}
      </main>
    </div>
    <button className="kr-fab" aria-label="เพิ่มรายการ" onClick={() => addEntry()}><Icon name="plus" size={26}/><span>เพิ่มรายการ</span></button>
    <nav className="kr-bottom-nav" aria-label="เมนูบนมือถือ">{navigation.slice(0,4).map(n => <button key={n.page} onClick={() => navigate(n.page)} aria-current={page === n.page ? 'page' : undefined} className={page === n.page ? 'active' : ''}><Icon name={n.icon} size={21}/><span>{n.page === 'history' ? 'รายการ' : n.page === 'goals' ? 'เป้าหมาย' : n.label}</span></button>)}<button className={page === 'projects' || page === 'categories' ? 'active' : ''} onClick={() => navigate(page === 'projects' ? 'categories' : 'projects')}><Icon name={page === 'projects' ? 'settings' : 'plane'} size={21}/><span>{page === 'projects' ? 'หมวดหมู่' : 'โปรเจกต์'}</span></button></nav>
    {toast && <div className="kr-toast" role="status"><Icon name="check" size={18}/>{toast}</div>}
    {legacy && <Modal title="ตรวจข้อมูลก่อนนำเข้า" onClose={() => {setLegacy(null);setLegacyError('');}}><p>พบรายการบาท {legacy.mapped.store.entries.length} รายการ เงินออม {legacy.mapped.store.deposits.length} รายการ โปรเจกต์ {legacy.mapped.store.projects.length} และเป้าหมาย {legacy.mapped.store.goals.length}</p><p>รายการ JPY {legacy.mapped.excludedYen} รายการและโปรเจกต์ JPY ยังอยู่ในแอปเดิม ไม่นำมารวมกับเงินบาท ข้อมูลที่นำเข้าเป็นสำเนาครั้งเดียวและไม่ซิงก์กับแอปเดิม</p><p>งบรายเดือน รายการตั้งซ้ำ สถานะเก็บถาวรและเวลาในรายการยังใช้ได้ในแอปเดิม แต่ไม่ได้ย้ายมายังหน้านี้</p><p>ดาวน์โหลดสำเนาฐานเดิมก่อนนำเข้า จากนั้นตรวจยอดในทั้งสองแอป</p>{legacyError && <p className="kr-error" role="alert">{legacyError}</p>}<div className="kr-form-footer"><button className="kr-button kr-secondary" onClick={downloadLegacy}>ดาวน์โหลดสำรอง</button><button className="kr-button kr-primary" onClick={importLegacy}>นำเข้าสำเนา</button></div></Modal>}
    {dialog?.kind === 'entry' && <EntryForm store={store} initial={dialog.entry} initialShared={dialog.shared} initialCategory={dialog.category} initialProject={dialog.project} onClose={() => setDialog(null)} onCategories={() => {setDialog(null);navigate('categories');}} onDelete={entry => setDialog({kind: "delete-entry", entry})} onSave={entry => {setStore(s => ({...s,entries:dialog.entry ? s.entries.map(e => e.id === entry.id ? entry : e) : [entry,...s.entries]}));notify(dialog.entry ? 'แก้ไขรายการแล้ว' : 'บันทึกรายการแล้ว สบายใจได้');}}/>}
    {dialog?.kind === 'archive' && <Modal title="เก็บถาวร?" onClose={() => setDialog(null)}><p>รายการและยอดย้อนหลังจะยังคงอยู่ คุณสามารถคืนกลับได้จากรายการที่เก็บถาวร</p><div className="kr-form-footer"><button className="kr-button kr-secondary" onClick={() => setDialog(null)}>ยกเลิก</button><button className="kr-button kr-primary" onClick={() => {const target=dialog.target, id=dialog.id; setStore(s=>target==='goal'?{...s,goals:s.goals.map(g=>g.id===id?{...g,archived:true}:g)}:{...s,projects:s.projects.map(p=>p.id===id?{...p,archived:true}:p)});setDialog(null);setToast('เก็บถาวรแล้ว');}}>ยืนยันเก็บถาวร</button></div></Modal>}
    {dialog && (dialog.kind === 'delete-entry' || dialog.kind === 'cancel-payment') && <ConfirmationDialog dialog={dialog} store={store} onClose={() => setDialog(null)} onConfirm={() => { setStore(s => dialog.kind === 'delete-entry' ? {...s, entries:s.entries.filter(e => e.id !== dialog.entry.id)} : cancelPayment(s, dialog.transferId)); if (detail && (detail.kind === 'entry' || detail.kind === 'payment')) backDetail(); notify(dialog.kind === 'delete-entry' ? 'ลบรายการแล้ว ยอดคำนวณอัปเดตแล้ว' : 'ยกเลิกบันทึกการโอนแล้ว ยอดค้างคืนกลับแล้ว'); }}/>}
    {dialog && dialog.kind !== 'entry' && dialog.kind !== 'delete-entry' && dialog.kind !== 'cancel-payment' && dialog.kind !== 'archive' && <UtilityDialog dialog={dialog} store={store} sharedProject={sharedProject} onClose={() => setDialog(null)} onSave={(update, message) => {setStore(update);notify(message);}}/>}
  </div>;
}

function EntryForm({ store, initial, initialShared, initialCategory, initialProject, onClose, onSave, onCategories, onDelete }: { store: Store; initial?: Entry; initialShared?: boolean; initialCategory?: string; initialProject?: string; onClose: () => void; onSave: (entry: Entry) => void; onCategories: () => void; onDelete: (entry: Entry) => void }) {
  const [type, setType] = useState<'expense' | 'income'>(initial?.type || 'expense');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [shared, setShared] = useState(initial?.shared ?? initialShared ?? false);
  const [payer, setPayer] = useState<'pao' | 'tim'>(initial?.person || 'pao');
  const [mode, setMode] = useState<'half' | 'percent' | 'amount'>(initial?.shared && cents(initial.paoShare) !== Math.floor(cents(initial.amount)/2) ? 'amount' : 'half');
  const [custom, setCustom] = useState(initial ? String(initial.paoShare) : '50');
  const [categoryId, setCategoryId] = useState(initial?.category || initialCategory || 'food');
  const [date, setDate] = useState(initial?.date || today());
  const [projectId, setProjectId] = useState(initial?.project || initialProject || '');
  const [error, setError] = useState('');
  const categories = store.categories.filter(c => c.type === type && (!c.hidden || c.id === initial?.category));
  const numeric = Number(amount);
  const isShared = shared && type === 'expense';
  let split = { pao: 0, tim: 0 };
  try { split = shares(numeric, mode, Number(custom)); } catch { /* Inline error is displayed on save. */ }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!amount.trim() || !Number.isFinite(numeric) || numeric <= 0 || numeric > 999999999 || !/^\d+(\.\d{1,2})?$/.test(amount)) { setError('กรุณากรอกจำนวนเงินมากกว่า 0 และทศนิยมไม่เกิน 2 ตำแหน่ง'); return; }
    if (!categoryId || !categories.some(c => c.id === categoryId)) { setError('เลือกหมวดหมู่ก่อนบันทึก'); return; }
    if (!isCalendarDate(date)) { setError('กรุณาเลือกวันที่ให้ถูกต้อง'); return; }
    if (isShared) {
      if (!custom.trim() && mode !== 'half') { setError('กรอกส่วนของเปาให้ครบก่อนบันทึก'); return; }
      try { split = shares(numeric, mode, Number(custom)); } catch { setError(mode === 'percent' ? 'เปอร์เซ็นต์ส่วนของเปาต้องอยู่ระหว่าง 0–100%' : 'ส่วนของเปาต้องอยู่ระหว่าง 0 ถึงยอดบิลทั้งหมด'); return; }
    }
    const data = new FormData(e.currentTarget);
    onSave({id:initial?.id || uid(),type,amount:numeric,title:String(data.get('title') || '').trim() || categories.find(c=>c.id === categoryId)!.name,category:categoryId,date,account:String(data.get('account')),note:String(data.get('note') || '').trim(),person:payer,shared:isShared,paoShare:isShared ? split.pao : payer === 'pao' ? numeric : 0,project:projectId});
  }
  return <Modal title={initial ? 'แก้ไขรายการ' : 'จดอีกนิด สบายใจขึ้น'} subtitle="เรื่องเล็ก ๆ ที่ช่วยให้เราดูแลเงินได้ดีขึ้น" onClose={onClose} wide><form onSubmit={submit} noValidate>
    <div className="kr-segment" role="group" aria-label="ประเภทรายการ">{(['expense','income'] as const).map(t => <button type="button" key={t} className={type === t ? 'active' : ''} aria-pressed={type === t} onClick={() => {setType(t);setCategoryId(store.categories.find(c=>c.type===t&&!c.hidden)?.id || '');setError('');}}><Icon name={t}/>{t === 'expense' ? 'รายจ่าย' : 'รายรับ'}</button>)}</div>
    <div className="kr-amount-field"><label htmlFor="kr-amount">จำนวนเงิน (บาท)</label><div><span>฿</span><input id="kr-amount" inputMode="decimal" placeholder="0.00" autoComplete="off" value={amount} onChange={e=> {setAmount(e.target.value);setError('');}} aria-invalid={!!error} aria-describedby={error ? 'kr-entry-error' : undefined}/></div><div className="kr-quick-amounts">{[50,100,500,1000].map(n=><button type="button" key={n} onClick={()=>setAmount(String(n))}>{money(n)}</button>)}</div></div>
    {type === 'expense' && <div className="kr-segment kr-ownership" role="group" aria-label="กระเป๋ารายการ"><button type="button" className={!shared ? 'active' : ''} aria-pressed={!shared} onClick={()=>setShared(false)}><Icon name="wallet" size={18}/>ส่วนตัว</button><button type="button" className={shared ? 'active' : ''} aria-pressed={shared} onClick={()=>setShared(true)}><Icon name="users" size={18}/>หารกับแฟน</button></div>}
    <div className="kr-form-section"><div className="kr-section-head"><label>หมวดหมู่</label><button type="button" className="kr-link" onClick={onCategories}>จัดการหมวดหมู่</button></div><div className="kr-category-picker" role="group" aria-label="เลือกหมวดหมู่">{categories.map(c=><button type="button" key={c.id} className={categoryId===c.id ? 'active' : ''} aria-pressed={categoryId===c.id} onClick={()=>setCategoryId(c.id)}><Icon name={c.icon} size={23}/><span>{c.name}</span></button>)}</div>{!categories.length && <p className="kr-muted">ยังไม่มีหมวดที่แสดง กดจัดการหมวดหมู่เพื่อเพิ่มหรือเปิดใช้งาน</p>}</div>
    {isShared && <div className="kr-split-box"><div className="kr-section-head"><label>ใครจ่ายก่อน?</label><div className="kr-person-picker">{(['pao','tim'] as const).map(p=><button key={p} type="button" aria-pressed={payer===p} className={payer===p?'active':''} onClick={()=>setPayer(p)}><span className={`kr-avatar kr-${p}`}>{p==='pao'?'ป':'ต'}</span>{names[p]}</button>)}</div></div><label>แบ่งค่าใช้จ่ายอย่างไร?</label><div className="kr-split-options" role="group" aria-label="วิธีหารเงิน">{([['half','หารครึ่ง'],['percent','ตามเปอร์เซ็นต์'],['amount','กำหนดจำนวน']] as const).map(([m,label])=><button type="button" key={m} aria-pressed={mode===m} className={mode===m?'active':''} onClick={()=> {setMode(m);setCustom(m==='percent'?'50':String(numeric > 0 ? Math.floor(cents(numeric)/2)/100 : ''));setError('');}}>{label}</button>)}</div>{mode!=='half' && <label className="kr-field">ส่วนของเปา ({mode==='percent'?'%':'บาท'})<input inputMode="decimal" value={custom} onChange={e=>setCustom(e.target.value)}/></label>}<div className="kr-share-preview"><span>เปารับผิดชอบ <strong>฿{money(split.pao)}</strong></span><span>ติมรับผิดชอบ <strong>฿{money(split.tim)}</strong></span></div><p className="kr-small">{numeric > 0 ? `${payer==='pao'?'ติมค้างเปา':'เปาค้างติม'} ${money(payer==='pao'?split.tim:split.pao)} บาท จากรายการนี้` : 'กรอกยอดเงินเพื่อดูส่วนที่แต่ละคนรับผิดชอบ'}</p></div>}
    <div className="kr-form-grid"><label className="kr-field kr-field-full">ชื่อรายการ <span className="kr-optional">เว้นว่างเพื่อใช้ชื่อหมวดหมู่</span><input name="title" defaultValue={initial?.title} placeholder={type==='income'?'เช่น เงินเดือน':'เช่น ชาบูมื้อเย็น'} maxLength={100}/></label><label className="kr-field">วันที่<input type="date" value={date} onChange={e=>setDate(e.target.value)} required/></label><label className="kr-field">บัญชี<select name="account" defaultValue={initial?.account || 'kbank'}>{initial && !['kbank','cash','credit'].includes(initial.account) && <option value={initial.account}>{initial.account}</option>}<option value="kbank">กสิกรไทย</option><option value="cash">เงินสด</option><option value="credit">บัตรเครดิต</option></select></label>{!isShared && <label className="kr-field">เจ้าของรายการ<select value={payer} onChange={e=>setPayer(e.target.value as 'pao'|'tim')}><option value="pao">เปา</option><option value="tim">ติม</option></select></label>}<label className="kr-field">โปรเจกต์<select aria-label="โปรเจกต์" value={projectId} onChange={e=>setProjectId(e.target.value)}><option value="">รายการทั่วไป</option>{store.projects.filter(p=>!p.archived || p.id===initial?.project).map(p=><option key={p.id} value={p.id}>{p.name}{p.archived?' (เก็บถาวร)':''}</option>)}</select></label><label className="kr-field kr-field-full">หมายเหตุ <span className="kr-optional">ไม่บังคับ</span><input name="note" defaultValue={initial?.note} placeholder="มีอะไรอยากจำไว้ไหม?" maxLength={300}/></label></div>
    {error && <p className="kr-error" id="kr-entry-error" role="alert"><Icon name="info" size={18}/>{error}</p>}<div className="kr-form-footer">{initial && <button type="button" className="kr-button kr-danger-text kr-delete-entry" onClick={() => onDelete(initial)}>ลบรายการ</button>}<button type="button" className="kr-button kr-secondary" onClick={onClose}>ยกเลิก</button><button type="submit" className="kr-button kr-primary"><Icon name="check" size={18}/>{initial?'บันทึกการแก้ไข':'บันทึกรายการ'}</button></div>
  </form></Modal>;
}

function ConfirmationDialog({ dialog, store, onClose, onConfirm }: { dialog: Confirmation; store: Store; onClose: () => void; onConfirm: () => void }) {
  const payment = dialog.kind === 'cancel-payment' ? paymentHistory(store.settlements).find(s => s.id === dialog.transferId) : undefined;
  return <Modal title={dialog.kind === 'delete-entry' ? 'ลบรายการนี้?' : 'ยกเลิกบันทึกการโอน?'} onClose={onClose}>
    {dialog.kind === 'delete-entry' ? <><p><strong>{dialog.entry.title} · ฿{money(dialog.entry.amount)}</strong></p><p className="kr-page-note">ยอดรายรับ รายจ่าย และยอดค้างจะคำนวณใหม่ ประวัติการโอนที่บันทึกแล้วจะยังอยู่</p></> : <><p><strong>{payment ? `${names[payment.from]}โอน ฿${money(payment.amount)}` : 'บันทึกการโอนนี้'}</strong></p><p className="kr-page-note">ลบบันทึกการโอนทั้งครั้งและคืนยอดค้างให้ทุกโปรเจกต์ที่เกี่ยวข้อง การยกเลิกนี้ไม่มีการโอนเงินจริง</p></>}
    <div className="kr-form-footer"><button className="kr-button kr-secondary" onClick={onClose}>เก็บไว้</button><button className="kr-button kr-danger" onClick={onConfirm}>{dialog.kind === 'delete-entry' ? 'ยืนยันลบรายการ' : 'ยืนยันยกเลิกบันทึก'}</button></div>
  </Modal>;
}

function UtilityDialog({ dialog, store, sharedProject, onClose, onSave }: { dialog: Exclude<Dialog, {kind:'entry'} | Confirmation | null>; store: Store; sharedProject: string; onClose:()=>void; onSave:(store:Store,message:string)=>void }) {
  const [error,setError]=useState('');
  const [scope,setScope]=useState(sharedProject);
  const net=debt(store.entries,store.settlements,scope).net;
  const [paymentAmount, setPaymentAmount] = useState(String(Math.abs(net)));
  let preview = store.settlements.slice(0, 0);
  if (dialog.kind === 'settle') {
    try { preview = recordPayment(store, Number(paymentAmount), today(), scope, 'preview').settlements.slice(store.settlements.length); } catch { /* Invalid amounts are explained when submitted. */ }
  }
  const titles={settle:'บันทึกการโอนชำระ',deposit:'เติมเงินให้ความฝัน',goal:'ตั้งเป้าหมายใหม่',category:dialog.kind==='category'&&dialog.category?'แก้ไขหมวดหมู่':'เพิ่มหมวดหมู่',project:'สร้างโปรเจกต์ใหม่'};
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault(); const data=new FormData(e.currentTarget); const amount=Number(data.get('amount')); const raw=String(data.get('amount') || ''); const name=String(data.get('name') || '').trim();const date=dialog.kind==='settle'||dialog.kind==='deposit'?String(data.get('date')||''):today();
    if(dialog.kind==='settle'||dialog.kind==='deposit'||dialog.kind==='goal'||dialog.kind==='project'){
      if(!Number.isFinite(amount)||amount<=0||amount>999999999||!/^\d+(\.\d{1,2})?$/.test(raw)){setError('กรุณากรอกจำนวนเงินมากกว่า 0 และทศนิยมไม่เกิน 2 ตำแหน่ง');return;}
      if(!isCalendarDate(date)){setError('กรุณาเลือกวันที่ให้ถูกต้อง');return;}
    }
    if(dialog.kind==='settle'){
      if(cents(amount)>cents(Math.abs(net))){setError(`ยอดชำระต้องไม่เกินยอดค้าง ${money(Math.abs(net))} บาท ของขอบเขตนี้`);return;}
      try { onSave(recordPayment(store,amount,date,scope,uid()),'บันทึกการชำระแล้ว ยอดค้างอัปเดตเรียบร้อย'); }
      catch (error) { setError(error instanceof Error ? error.message : 'บันทึกการโอนไม่สำเร็จ'); }
    } else if(dialog.kind==='deposit'){
      onSave({...store,deposits:[...store.deposits,{id:uid(),goalId:dialog.goal.id,amount,date}]},'เติมเงินออมแล้ว ใกล้ความฝันอีกนิด');
    } else {
      if(!name){setError('กรุณากรอกชื่อก่อนบันทึก');return;}
      if(dialog.kind==='goal') { const goal = dialog.goal ? {...dialog.goal,name,target:amount,icon:String(data.get('icon'))} : {id:uid(),name,target:amount,opening:0,icon:String(data.get('icon'))}; onSave({...store,goals:dialog.goal ? store.goals.map(g=>g.id===goal.id?goal:g) : [...store.goals,goal]},dialog.goal?'แก้ไขเป้าหมายแล้ว':'สร้างเป้าหมายออมเงินแล้ว'); }
      if(dialog.kind==='project') { const project = dialog.project ? {...dialog.project,name,budget:amount} : {id:uid(),name,budget:amount,icon:'plane'}; onSave({...store,projects:dialog.project ? store.projects.map(p=>p.id===project.id?project:p) : [...store.projects,project]},dialog.project?'แก้ไขโปรเจกต์แล้ว':'สร้างโปรเจกต์แล้ว เลือกใช้ตอนจดรายการได้เลย'); }
      if(dialog.kind==='category'){
        const type=data.get('type') as 'income'|'expense';
        if(store.categories.some(c=>c.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()&&c.type===type&&c.id!==dialog.category?.id)){setError('มีหมวดหมู่ชื่อนี้แล้ว ลองใช้ชื่ออื่น');return;}
        const cat:Category={id:dialog.category?.id||uid(),name,icon:String(data.get('icon')),type,hidden:dialog.category?.hidden||false};
        onSave({...store,categories:dialog.category?store.categories.map(c=>c.id===cat.id?cat:c):[...store.categories,cat]},'บันทึกหมวดหมู่แล้ว');
      }
    }
  }
  return <Modal title={titles[dialog.kind]} onClose={onClose}><form onSubmit={submit} noValidate className="kr-utility-form">
    {dialog.kind==='settle' && <><label className="kr-field">ชำระยอดของ<select value={scope} onChange={e=>{setScope(e.target.value);setPaymentAmount(String(Math.abs(debt(store.entries,store.settlements,e.target.value).net)));setError('');}}><option value="all">ทุกโปรเจกต์ + ทั่วไป</option><option value="">รายการทั่วไป</option>{store.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div className="kr-info"><Icon name="users" size={20}/><strong>{debtText(net)}</strong></div><p className="kr-small">{scope === "all" ? "ยอดโอนจะหักรายการทั่วไปก่อน แล้วจึงหักโปรเจกต์ที่ค้างในทิศทางเดียวกัน ดูรายละเอียดด้านล่างก่อนบันทึก" : "ยอดโอนนี้จะลดหนี้ของขอบเขตที่เลือกและยอดรวมพร้อมกัน"}</p></>}
    {dialog.kind==='deposit' && <div className="kr-info"><Icon name={dialog.goal.icon}/><strong>{dialog.goal.name}</strong></div>}
    {['goal','project','category'].includes(dialog.kind) && <label className="kr-field">{dialog.kind==='goal'?'ชื่อเป้าหมาย':dialog.kind==='project'?'ชื่อโปรเจกต์':'ชื่อหมวดหมู่'}<input name="name" defaultValue={dialog.kind==='category'?dialog.category?.name:dialog.kind==='goal'?dialog.goal?.name:dialog.kind==='project'?dialog.project?.name:undefined} placeholder={dialog.kind==='goal'?'เช่น ทริปหน้าของเรา':dialog.kind==='project'?'เช่น ทริปเชียงใหม่':'เช่น สัตว์เลี้ยง'} maxLength={60}/></label>}
    {dialog.kind==='category' && <label className="kr-field">ประเภท<select name="type" defaultValue={dialog.category?.type || 'expense'} disabled={!!dialog.category}><option value="expense">รายจ่าย</option><option value="income">รายรับ</option></select>{dialog.category && <input type="hidden" name="type" value={dialog.category.type}/>}</label>}
    {(dialog.kind==='category'||dialog.kind==='goal') && <label className="kr-field">ไอคอน<select name="icon" defaultValue={dialog.kind==='category'?dialog.category?.icon||'wallet':dialog.goal?.icon||'plane'}>{[['wallet','กระเป๋า'],['food','อาหาร'],['coffee','กาแฟ'],['train','เดินทาง'],['bag','ถุงช้อปปิ้ง'],['home','บ้าน'],['receipt','บิล'],['plane','เครื่องบิน'],['heart','หัวใจ'],['target','เป้าหมาย'],['sparkles','ประกายดาว'],['grid','ทั่วไป'],['refresh','เงินคืน']].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
    {dialog.kind!=='category' && <label className="kr-field">{dialog.kind==='goal'?'ยอดเป้าหมาย (บาท)':dialog.kind==='project'?'งบประมาณ (บาท)':'จำนวนเงิน (บาท)'}<input key={dialog.kind==='settle'?scope:dialog.kind} name="amount" inputMode="decimal" placeholder="0.00" defaultValue={dialog.kind==='settle'&&net!==0?String(Math.abs(net)):dialog.kind==='goal'&&dialog.goal?String(dialog.goal.target):dialog.kind==='project'&&dialog.project?String(dialog.project.budget):''} onChange={e => {if(dialog.kind === 'settle') setPaymentAmount(e.target.value);setError('');}}/></label>}
    {dialog.kind==='settle' && preview.length > 0 && <div className="kr-payment-preview" aria-label="ยอดที่หักในแต่ละโปรเจกต์">{preview.map(item => <div key={item.id}><span>{store.projects.find(p => p.id === item.project)?.name || 'รายการทั่วไป'}</span><strong>฿{money(item.amount)}</strong></div>)}</div>}
    {(dialog.kind==='settle'||dialog.kind==='deposit') && <label className="kr-field">วันที่<input name="date" type="date" defaultValue={today()}/></label>}
    {dialog.kind==='settle'&&<p className="kr-page-note"><Icon name="info" size={16}/>เป็นการชำระยอดเดิม ไม่นับเป็นรายจ่ายหรือรายรับซ้ำ</p>}
    {dialog.kind==='deposit'&&<p className="kr-page-note"><Icon name="info" size={16}/>เงินนี้จะหักจากเงินเหลือใช้ของเปาในเดือนที่เติม และไม่ถูกนับเป็นรายจ่าย</p>}
    {error&&<p className="kr-error" role="alert">{error}</p>}<div className="kr-form-footer"><button type="button" className="kr-button kr-secondary" onClick={onClose}>ยกเลิก</button><button className="kr-button kr-primary" type="submit" disabled={dialog.kind==='settle'&&net===0}><Icon name="check" size={18}/>บันทึก</button></div>
  </form></Modal>;
}
